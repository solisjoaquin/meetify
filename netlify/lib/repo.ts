// Acceso a Netlify Database. Toda la lectura/escritura de la app pasa por acá.

import { getDatabase } from "@netlify/database";
import { computeReadiness } from "../../shared/definition";
import type { SeedRule } from "../../shared/rules";
import { AGENT_PERSONAS, DIRECTORY, ME, buildSeed } from "../../shared/seed";
import type { WeekMeeting } from "../../shared/suggestions";
import type {
  MeetingSuggestion,
  AgentTrace,
  BusinessRule,
  Decision,
  Definition,
  OpenQuestion,
  RuleConflict,
  RuleRef,
  ScopeItem,
  Agent,
  AgentInsight,
  Initiative,
  InitiativeSummary,
  MeetingDetail,
  MeetingItem,
  MeetingSummary,
  NewMeetingInput,
  Participant,
  QA,
  WeekData,
} from "../../shared/types";

const db = getDatabase();

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());
const isoOrNull = (v: unknown) => (v == null ? null : iso(v));
const json = <T>(v: unknown, fallback: T): T => (v == null ? fallback : typeof v === "string" ? JSON.parse(v) : (v as T));
const id = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

type Row = Record<string, unknown>;

// ---------- Lecturas ----------

export async function listAgents(): Promise<Agent[]> {
  const rows = await db.sql<Row>`SELECT id, name, area, color, tint, description FROM agents ORDER BY id`;
  return rows.map((r) => ({ id: String(r.id), name: String(r.name), area: String(r.area), color: String(r.color), tint: String(r.tint), description: String(r.description) }));
}

export async function listInitiatives(): Promise<Initiative[]> {
  const rows = await db.sql<Row>`SELECT id, name, description, last_decision FROM initiatives ORDER BY name`;
  return rows.map((r) => ({ id: String(r.id), name: String(r.name), description: String(r.description), lastDecision: (r.last_decision as string) ?? null }));
}

export async function listPeople(): Promise<Participant[]> {
  const rows = await db.sql<Row>`SELECT email, name, initials, role FROM people ORDER BY is_guest, name`;
  return rows.map((r) => ({ email: String(r.email), name: String(r.name), initials: String(r.initials), role: (r.role as string) ?? undefined }));
}

export async function getWeek(start: Date, utcOffsetMin = 0): Promise<WeekData> {
  await seedIfEmpty(utcOffsetMin);
  const end = new Date(start.getTime() + 7 * 86400000);
  const rows = await db.sql<Row>`
    SELECT m.id, m.title, m.initiative_id, i.name AS initiative_name, m.starts_at, m.ends_at, m.minutes_sent_at,
      COALESCE((SELECT json_agg(agent_id ORDER BY agent_id) FROM meeting_agents ma WHERE ma.meeting_id = m.id), '[]') AS agent_ids,
      (SELECT count(*) FROM meeting_items it WHERE it.meeting_id = m.id AND it.kind = 'objective' AND NOT it.done)::int AS open_objectives,
      EXISTS (SELECT 1 FROM meeting_agents ma WHERE ma.meeting_id = m.id AND ma.insight IS NOT NULL) AS has_insights
    FROM meetings m JOIN initiatives i ON i.id = m.initiative_id
    WHERE m.starts_at >= ${start} AND m.starts_at < ${end}
    ORDER BY m.starts_at`;
  const [agents, initiatives, rules] = await Promise.all([listAgents(), listInitiatives(), listRules()]);
  return { start: start.toISOString(), meetings: rows.map(toSummary), agents, initiatives, rules };
}

function toSummary(r: Row): MeetingSummary {
  return {
    id: String(r.id),
    title: String(r.title),
    initiativeId: String(r.initiative_id),
    initiativeName: String(r.initiative_name),
    startsAt: iso(r.starts_at),
    endsAt: iso(r.ends_at),
    agentIds: json<string[]>(r.agent_ids, []),
    minutesSentAt: isoOrNull(r.minutes_sent_at),
    openObjectives: Number(r.open_objectives ?? 0),
    hasInsights: Boolean(r.has_insights),
  };
}

export async function getMeeting(meetingId: string): Promise<MeetingDetail | null> {
  const [m] = await db.sql<Row>`
    SELECT m.*, i.name AS initiative_name, i.description AS initiative_description, i.last_decision,
      COALESCE((SELECT json_agg(agent_id ORDER BY agent_id) FROM meeting_agents ma WHERE ma.meeting_id = m.id), '[]') AS agent_ids,
      (SELECT count(*) FROM meeting_items it WHERE it.meeting_id = m.id AND it.kind = 'objective' AND NOT it.done)::int AS open_objectives,
      EXISTS (SELECT 1 FROM meeting_agents ma WHERE ma.meeting_id = m.id AND ma.insight IS NOT NULL) AS has_insights,
      (SELECT count(*) FROM meetings x WHERE x.initiative_id = m.initiative_id AND x.starts_at <= m.starts_at)::int AS meeting_index,
      (SELECT count(*) FROM meetings x WHERE x.initiative_id = m.initiative_id)::int AS meeting_total
    FROM meetings m JOIN initiatives i ON i.id = m.initiative_id
    WHERE m.id = ${meetingId}`;
  if (!m) return null;

  const [items, insights, messages] = await Promise.all([
    db.sql<Row>`SELECT id, kind, text, agent_id, done FROM meeting_items WHERE meeting_id = ${meetingId} ORDER BY kind DESC, position`,
    db.sql<Row>`SELECT agent_id, status, insight, actions, context_docs FROM meeting_agents WHERE meeting_id = ${meetingId} ORDER BY agent_id`,
    db.sql<Row>`SELECT * FROM agent_messages WHERE meeting_id = ${meetingId} ORDER BY created_at`,
  ]);

  const def = await getDefinition(String(m.initiative_id));
  return {
    ...toSummary(m),
    meetingUrl: String(m.meeting_url),
    organizerEmail: String(m.organizer_email ?? ME.email),
    decisions: def?.decisions.filter((d) => d.meetingId === meetingId) ?? [],
    questions: def?.questions.filter((q) => q.meetingId === meetingId) ?? [],
    project: { phase: def?.phase ?? "definition", ready: def?.readiness.ready ?? false, blockers: def?.readiness.blockers ?? 0 },
    participants: json<Participant[]>(m.participants, []),
    items: items.map(
      (r): MeetingItem => ({ id: String(r.id), kind: r.kind as MeetingItem["kind"], text: String(r.text), agentId: (r.agent_id as string) ?? null, done: Boolean(r.done) }),
    ),
    insights: insights.map(
      (r): AgentInsight => ({
        agentId: String(r.agent_id),
        status: String(r.status),
        insight: (r.insight as string) ?? null,
        actions: json<string[]>(r.actions, []),
        contextDocs: Number(r.context_docs),
      }),
    ),
    initiative: {
      id: String(m.initiative_id),
      name: String(m.initiative_name),
      description: String(m.initiative_description),
      lastDecision: def?.initiative.lastDecision ?? (m.last_decision as string) ?? null,
      meetingIndex: Number(m.meeting_index),
      meetingTotal: Number(m.meeting_total),
    },
    minutes: (m.minutes as string) ?? null,
    conversation: messages.map(toQA),
  };
}

/** Reuniones anteriores de la misma iniciativa: es el "contexto" que llevan los agentes. */
export async function relatedMeetings(initiativeId: string, before: string) {
  const rows = await db.sql<Row>`
    SELECT title, starts_at, minutes FROM meetings
    WHERE initiative_id = ${initiativeId} AND starts_at < ${new Date(before)}
    ORDER BY starts_at DESC LIMIT 5`;
  return rows.map((r) => ({ title: String(r.title), startsAt: iso(r.starts_at), minutes: (r.minutes as string) ?? null }));
}

export async function initiativeMeetingTitles(initiativeId: string): Promise<string[]> {
  const rows = await db.sql<Row>`SELECT title FROM meetings WHERE initiative_id = ${initiativeId} ORDER BY starts_at`;
  return rows.map((r) => String(r.title));
}

export async function initiativeMinutes(initiativeId: string) {
  const rows = await db.sql<Row>`SELECT title, starts_at, minutes FROM meetings WHERE initiative_id = ${initiativeId} ORDER BY starts_at`;
  return rows.map((r) => ({ title: String(r.title), startsAt: iso(r.starts_at), minutes: (r.minutes as string) ?? null }));
}

export async function getCachedSummary(initiativeId: string): Promise<InitiativeSummary | null> {
  const [r] = await db.sql<Row>`SELECT summary FROM initiatives WHERE id = ${initiativeId} AND summary_updated_at > now() - interval '1 hour'`;
  return r?.summary ? json<InitiativeSummary>(r.summary, null as never) : null;
}

// ---------- Escrituras ----------

export async function setItemDone(meetingId: string, itemId: string, done: boolean) {
  await db.sql`UPDATE meeting_items SET done = ${done} WHERE id = ${itemId} AND meeting_id = ${meetingId}`;
}

export async function addAgent(meetingId: string, agentId: string) {
  await db.sql`
    INSERT INTO meeting_agents (meeting_id, agent_id, status, context_docs)
    VALUES (${meetingId}, ${agentId}, 'Just added', 0)
    ON CONFLICT DO NOTHING`;
}

export async function removeAgent(meetingId: string, agentId: string) {
  await db.sql`DELETE FROM meeting_agents WHERE meeting_id = ${meetingId} AND agent_id = ${agentId}`;
}

export async function saveAnswer(meetingId: string, agentId: string, question: string, answer: string, trace?: AgentTrace): Promise<QA> {
  const [r] = await db.sql<Row>`
    INSERT INTO agent_messages (id, meeting_id, agent_id, question, answer, system_prompt, user_prompt, source, model)
    VALUES (${id("q")}, ${meetingId}, ${agentId}, ${question}, ${answer},
      ${trace?.system ?? null}, ${trace?.user ?? null}, ${trace?.source ?? null}, ${trace?.model ?? null})
    RETURNING *`;
  await db.sql`UPDATE meeting_agents SET status = 'Answered just now' WHERE meeting_id = ${meetingId} AND agent_id = ${agentId}`;
  return toQA(r);
}

function toQA(r: Row): QA {
  return {
    id: String(r.id),
    agentId: String(r.agent_id),
    question: String(r.question),
    answer: String(r.answer),
    createdAt: iso(r.created_at),
    trace: r.user_prompt
      ? { system: String(r.system_prompt ?? ""), user: String(r.user_prompt), source: r.source === "ai" ? "ai" : "mock", model: (r.model as string) ?? null }
      : undefined,
  };
}

export async function saveMinutes(meetingId: string, minutes: string, sent: boolean) {
  if (sent) await db.sql`UPDATE meetings SET minutes = ${minutes}, minutes_sent_at = now() WHERE id = ${meetingId}`;
  else await db.sql`UPDATE meetings SET minutes = ${minutes} WHERE id = ${meetingId}`;
}

export async function saveSummary(summary: InitiativeSummary) {
  await db.sql`UPDATE initiatives SET summary = ${JSON.stringify(summary)}::jsonb, summary_updated_at = now() WHERE id = ${summary.initiativeId}`;
}

export async function createMeeting(input: NewMeetingInput): Promise<string> {
  const meetingId = id("m");
  // El organizador siempre participa; se evitan emails repetidos.
  const participants = [ME, ...input.participants].filter((p, i, all) => all.findIndex((x) => x.email.toLowerCase() === p.email.toLowerCase()) === i);
  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO meetings (id, title, initiative_id, starts_at, ends_at, meeting_url, participants, organizer_email)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [meetingId, input.title, input.initiativeId, input.startsAt, input.endsAt, `https://meet.oatmeet.demo/${meetingId}`, JSON.stringify(participants), ME.email],
    );
    // Los invitados nuevos quedan en el directorio para la próxima vez.
    for (const p of participants)
      await client.query(
        `INSERT INTO people (email, name, initials, role, is_guest) VALUES ($1, $2, $3, $4, true) ON CONFLICT (email) DO NOTHING`,
        [p.email, p.name, p.initials, p.role ?? null],
      );
    for (const agentId of input.agentIds)
      await client.query(`INSERT INTO meeting_agents (meeting_id, agent_id) VALUES ($1, $2)`, [meetingId, agentId]);
    for (const [i, p] of (input.prep ?? []).entries())
      await client.query(`INSERT INTO meeting_items (id, meeting_id, kind, text, agent_id, position) VALUES ($1, $2, 'prep', $3, $4, $5)`, [id("i"), meetingId, p.text, p.agentId, i]);
    for (const [i, text] of input.objectives.entries())
      await client.query(`INSERT INTO meeting_items (id, meeting_id, kind, text, position) VALUES ($1, $2, 'objective', $3, $4)`, [id("i"), meetingId, text, i]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  return meetingId;
}

// ---------- Datos de demo ----------

async function seedIfEmpty(utcOffsetMin: number) {
  const [r] = await db.sql<Row>`SELECT count(*)::int AS n FROM meetings`;
  if (Number(r?.n ?? 0) === 0) await resetDemo(new Date(), utcOffsetMin);
}

/** Borra y vuelve a sembrar la demo, relativa a la semana actual. */
export async function resetDemo(now = new Date(), utcOffsetMin = 0) {
  const seed = buildSeed(now, utcOffsetMin);
  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM meeting_suggestions");
    await client.query("DELETE FROM decisions");
    await client.query("DELETE FROM open_questions");
    await client.query("DELETE FROM scope_items");
    await client.query("DELETE FROM meetings");
    await client.query("DELETE FROM people WHERE is_guest");
    for (const p of DIRECTORY)
      await client.query(
        `INSERT INTO people (email, name, initials, role) VALUES ($1,$2,$3,$4)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, initials = EXCLUDED.initials, role = EXCLUDED.role, is_guest = false`,
        [p.email, p.name, p.initials, p.role ?? null],
      );
    for (const a of seed.agents)
      await client.query(
        `INSERT INTO agents (id, name, area, color, tint, description, persona) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, area = EXCLUDED.area, color = EXCLUDED.color,
           tint = EXCLUDED.tint, description = EXCLUDED.description, persona = EXCLUDED.persona`,
        [a.id, a.name, a.area, a.color, a.tint, a.description, AGENT_PERSONAS[a.id] ?? ""],
      );
    for (const i of seed.initiatives)
      await client.query(
        `INSERT INTO initiatives (id, name, description, last_decision) VALUES ($1,$2,$3,$4)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
           last_decision = EXCLUDED.last_decision, summary = NULL, summary_updated_at = NULL`,
        [i.id, i.name, i.description, i.lastDecision],
      );
    for (const m of seed.meetings) {
      await client.query(
        `INSERT INTO meetings (id, title, initiative_id, starts_at, ends_at, meeting_url, participants, minutes, minutes_sent_at, organizer_email)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)`,
        [m.id, m.title, m.initiativeId, m.startsAt, m.endsAt, m.meetingUrl, JSON.stringify(m.participants), m.minutes, m.minutesSentAt, m.organizerEmail],
      );
      for (const ins of m.insights)
        await client.query(
          `INSERT INTO meeting_agents (meeting_id, agent_id, status, insight, actions, context_docs) VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
          [m.id, ins.agentId, ins.status, ins.insight, JSON.stringify(ins.actions), ins.contextDocs],
        );
      for (const [pos, it] of m.items.entries())
        await client.query(
          `INSERT INTO meeting_items (id, meeting_id, kind, text, agent_id, done, position) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [`${m.id}-${it.id}`, m.id, it.kind, it.text, it.agentId, it.done, pos],
        );
    }
    // Reglas de negocio por dominio.
    for (const r of seed.rules)
      await client.query(
        `INSERT INTO business_rules (id, agent_id, statement, source, owner, version, heuristic) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
         ON CONFLICT (id) DO UPDATE SET agent_id = EXCLUDED.agent_id, statement = EXCLUDED.statement, source = EXCLUDED.source,
           owner = EXCLUDED.owner, version = EXCLUDED.version, heuristic = EXCLUDED.heuristic`,
        [r.id, r.agentId, r.statement, r.source, r.owner, r.version, r.heuristic ? JSON.stringify(r.heuristic) : null],
      );
    // Definición de cada proyecto.
    for (const d of seed.definitions) {
      await client.query(`UPDATE initiatives SET phase = $2, organizer_email = $3, scope_approved_at = $4 WHERE id = $1`,
        [d.initiativeId, d.phase, d.organizerEmail, d.scopeApprovedAt]);
      for (const [pos, it] of d.scope.entries())
        await client.query(`INSERT INTO scope_items (id, initiative_id, text, in_scope, position) VALUES ($1,$2,$3,$4,$5)`,
          [it.id, d.initiativeId, it.text, it.inScope, pos]);
      for (const x of d.decisions)
        await client.query(
          `INSERT INTO decisions (id, initiative_id, meeting_id, meeting_title, text, proposed_by, proposed_by_agent, rules, conflicts, status, decided_by, decided_at, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13)`,
          [x.id, x.initiativeId, x.meetingId, x.meetingTitle, x.text, x.proposedBy, x.proposedByAgent, JSON.stringify(x.rules),
            JSON.stringify(x.conflicts), x.status, x.decidedBy, x.decidedAt, x.createdAt],
        );
      for (const q of d.questions)
        await client.query(
          `INSERT INTO open_questions (id, initiative_id, meeting_id, text, raised_by, raised_by_agent, blocking, resolved_at, resolution)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [q.id, q.initiativeId, q.meetingId, q.text, q.raisedBy, q.raisedByAgent, q.blocking, q.resolvedAt, q.resolution],
        );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}


// ---------- Definición del proyecto ----------

export async function listRules(): Promise<BusinessRule[]> {
  const rows = await db.sql<Row>`SELECT id, agent_id, statement, source, owner, version FROM business_rules ORDER BY id`;
  return rows.map((r) => ({ id: String(r.id), agentId: String(r.agent_id), statement: String(r.statement), source: String(r.source), owner: String(r.owner), version: Number(r.version) }));
}

/** Reglas con su heurística (solo backend), para el chequeo de conflictos sin IA. */
export async function listRulesWithHeuristics(): Promise<SeedRule[]> {
  const rows = await db.sql<Row>`SELECT id, agent_id, statement, source, owner, version, heuristic FROM business_rules ORDER BY id`;
  return rows.map((r) => ({
    id: String(r.id), agentId: String(r.agent_id), statement: String(r.statement), source: String(r.source), owner: String(r.owner),
    version: Number(r.version), heuristic: json<SeedRule["heuristic"]>(r.heuristic, undefined),
  }));
}

const toDecision = (r: Row): Decision => ({
  id: String(r.id),
  initiativeId: String(r.initiative_id),
  meetingId: (r.meeting_id as string) ?? null,
  meetingTitle: (r.meeting_title as string) ?? null,
  text: String(r.text),
  proposedBy: String(r.proposed_by),
  proposedByAgent: Boolean(r.proposed_by_agent),
  rules: json<RuleRef[]>(r.rules, []),
  conflicts: json<RuleConflict[]>(r.conflicts, []),
  status: r.status as Decision["status"],
  decidedBy: (r.decided_by as string) ?? null,
  decidedAt: isoOrNull(r.decided_at),
  createdAt: iso(r.created_at),
});

const toQuestion = (r: Row): OpenQuestion => ({
  id: String(r.id),
  initiativeId: String(r.initiative_id),
  meetingId: (r.meeting_id as string) ?? null,
  text: String(r.text),
  raisedBy: String(r.raised_by),
  raisedByAgent: Boolean(r.raised_by_agent),
  blocking: Boolean(r.blocking),
  resolvedAt: isoOrNull(r.resolved_at),
  resolution: (r.resolution as string) ?? null,
});

export async function getDefinition(initiativeId: string): Promise<Definition | null> {
  const [i] = await db.sql<Row>`SELECT * FROM initiatives WHERE id = ${initiativeId}`;
  if (!i) return null;
  const [scope, decisions, questions, agentRows, agents, rules] = await Promise.all([
    db.sql<Row>`SELECT id, text, in_scope FROM scope_items WHERE initiative_id = ${initiativeId} ORDER BY position`,
    db.sql<Row>`SELECT * FROM decisions WHERE initiative_id = ${initiativeId} ORDER BY created_at`,
    db.sql<Row>`SELECT * FROM open_questions WHERE initiative_id = ${initiativeId} ORDER BY created_at`,
    db.sql<Row>`SELECT DISTINCT ma.agent_id FROM meeting_agents ma JOIN meetings m ON m.id = ma.meeting_id WHERE m.initiative_id = ${initiativeId} ORDER BY 1`,
    listAgents(),
    listRules(),
  ]);
  const def = {
    scope: scope.map((r): ScopeItem => ({ id: String(r.id), text: String(r.text), inScope: Boolean(r.in_scope) })),
    scopeApprovedAt: isoOrNull(i.scope_approved_at),
    decisions: decisions.map(toDecision),
    questions: questions.map(toQuestion),
    agentIds: agentRows.map((r) => String(r.agent_id)),
  };
  const lastApproved = def.decisions.filter((d) => d.status === "approved").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))[0];
  return {
    ...def,
    initiative: { id: String(i.id), name: String(i.name), description: String(i.description), lastDecision: lastApproved?.text ?? (i.last_decision as string) ?? null },
    phase: (i.phase as Definition["phase"]) ?? "definition",
    organizerEmail: String(i.organizer_email ?? ME.email),
    readiness: computeReadiness(def, agents, rules),
  };
}

export async function insertDecision(d: Omit<Decision, "id" | "createdAt" | "status" | "decidedBy" | "decidedAt">): Promise<Decision> {
  const [r] = await db.sql<Row>`
    INSERT INTO decisions (id, initiative_id, meeting_id, meeting_title, text, proposed_by, proposed_by_agent, rules, conflicts)
    VALUES (${id("d")}, ${d.initiativeId}, ${d.meetingId}, ${d.meetingTitle}, ${d.text}, ${d.proposedBy}, ${d.proposedByAgent},
      ${JSON.stringify(d.rules)}::jsonb, ${JSON.stringify(d.conflicts)}::jsonb)
    RETURNING *`;
  return toDecision(r);
}

export async function getDecision(decisionId: string): Promise<Decision | null> {
  const [r] = await db.sql<Row>`SELECT * FROM decisions WHERE id = ${decisionId}`;
  return r ? toDecision(r) : null;
}

export async function reviewDecision(decisionId: string, status: "approved" | "discarded", by: string): Promise<Decision> {
  const [r] = await db.sql<Row>`
    UPDATE decisions SET status = ${status}, decided_by = ${by}, decided_at = now()
    WHERE id = ${decisionId} AND status = 'proposed' RETURNING *`;
  if (!r) throw new Error("This decision was already reviewed");
  return toDecision(r);
}

export async function insertQuestion(q: Pick<OpenQuestion, "initiativeId" | "meetingId" | "text" | "raisedBy" | "raisedByAgent" | "blocking">): Promise<OpenQuestion> {
  const [r] = await db.sql<Row>`
    INSERT INTO open_questions (id, initiative_id, meeting_id, text, raised_by, raised_by_agent, blocking)
    VALUES (${id("q")}, ${q.initiativeId}, ${q.meetingId}, ${q.text}, ${q.raisedBy}, ${q.raisedByAgent}, ${q.blocking})
    RETURNING *`;
  return toQuestion(r);
}

export async function getQuestion(questionId: string): Promise<OpenQuestion | null> {
  const [r] = await db.sql<Row>`SELECT * FROM open_questions WHERE id = ${questionId}`;
  return r ? toQuestion(r) : null;
}

export async function resolveQuestion(questionId: string, resolution: string): Promise<OpenQuestion> {
  const [r] = await db.sql<Row>`
    UPDATE open_questions SET resolved_at = now(), resolution = ${resolution || null}
    WHERE id = ${questionId} RETURNING *`;
  return toQuestion(r);
}

export async function addScopeItem(initiativeId: string, text: string, inScope: boolean) {
  await db.sql`
    INSERT INTO scope_items (id, initiative_id, text, in_scope, position)
    VALUES (${id("s")}, ${initiativeId}, ${text}, ${inScope}, (SELECT count(*) FROM scope_items WHERE initiative_id = ${initiativeId}))`;
  // Un cambio de alcance obliga a volver a aprobarlo.
  await db.sql`UPDATE initiatives SET scope_approved_at = NULL WHERE id = ${initiativeId}`;
}

export async function approveScope(initiativeId: string) {
  await db.sql`UPDATE initiatives SET scope_approved_at = now() WHERE id = ${initiativeId}`;
}

export async function setPhase(initiativeId: string, phase: Definition["phase"]) {
  await db.sql`UPDATE initiatives SET phase = ${phase} WHERE id = ${initiativeId}`;
}

export async function meetingOrganizer(meetingId: string): Promise<string | null> {
  const [r] = await db.sql<Row>`SELECT organizer_email FROM meetings WHERE id = ${meetingId}`;
  return r ? String(r.organizer_email ?? ME.email) : null;
}

// ---------- Reuniones sugeridas ----------

/** Reuniones de un rango con sus ítems: insumo para detectar pendientes. */
export async function meetingsWithItems(from: Date, to: Date): Promise<WeekMeeting[]> {
  const rows = await db.sql<Row>`
    SELECT m.id, m.title, m.initiative_id, m.starts_at, m.ends_at, m.organizer_email, m.participants,
      COALESCE((SELECT json_agg(agent_id ORDER BY agent_id) FROM meeting_agents ma WHERE ma.meeting_id = m.id), '[]') AS agent_ids,
      COALESCE((SELECT json_agg(json_build_object('id', it.id, 'kind', it.kind, 'text', it.text, 'agentId', it.agent_id, 'done', it.done) ORDER BY it.position)
        FROM meeting_items it WHERE it.meeting_id = m.id), '[]') AS items
    FROM meetings m
    WHERE m.starts_at >= ${from} AND m.starts_at < ${to}
    ORDER BY m.starts_at`;
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    initiativeId: String(r.initiative_id),
    startsAt: iso(r.starts_at),
    endsAt: iso(r.ends_at),
    organizerEmail: String(r.organizer_email ?? ME.email),
    participants: json<Participant[]>(r.participants, []),
    agentIds: json<string[]>(r.agent_ids, []),
    items: json<MeetingItem[]>(r.items, []),
  }));
}

export interface SuggestionRow {
  id: string;
  status: "suggested" | "confirmed" | "dismissed";
  signature: string;
  payload: MeetingSuggestion;
}

export async function listSuggestionRows(weekKey: string): Promise<SuggestionRow[]> {
  const rows = await db.sql<Row>`SELECT id, status, signature, payload FROM meeting_suggestions WHERE week_key = ${weekKey}`;
  return rows.map((r) => ({ id: String(r.id), status: r.status as SuggestionRow["status"], signature: String(r.signature), payload: json<MeetingSuggestion>(r.payload, null as never) }));
}

export async function getSuggestionRow(id: string): Promise<SuggestionRow | null> {
  const [r] = await db.sql<Row>`SELECT id, status, signature, payload FROM meeting_suggestions WHERE id = ${id}`;
  return r ? { id: String(r.id), status: r.status as SuggestionRow["status"], signature: String(r.signature), payload: json<MeetingSuggestion>(r.payload, null as never) } : null;
}

/** Guarda (o actualiza) una sugerencia vigente. Las ya confirmadas u omitidas no se tocan. */
export async function saveSuggestion(s: MeetingSuggestion, weekKey: string, signature: string) {
  await db.sql`
    INSERT INTO meeting_suggestions (id, initiative_id, week_key, signature, payload)
    VALUES (${s.id}, ${s.initiativeId}, ${weekKey}, ${signature}, ${JSON.stringify(s)}::jsonb)
    ON CONFLICT (id) DO UPDATE SET signature = EXCLUDED.signature, payload = EXCLUDED.payload, updated_at = now()
    WHERE meeting_suggestions.status = 'suggested'`;
}

export async function decideSuggestion(id: string, status: "confirmed" | "dismissed", by: string, meetingId: string | null) {
  const [r] = await db.sql<Row>`
    UPDATE meeting_suggestions SET status = ${status}, decided_by = ${by}, decided_at = now(), meeting_id = ${meetingId}, updated_at = now()
    WHERE id = ${id} AND status = 'suggested' RETURNING id`;
  if (!r) throw new Error("This suggestion was already confirmed or skipped");
}
