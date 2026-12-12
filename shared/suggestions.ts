// Reuniones sugeridas para la semana próxima, a partir de lo que quedó pendiente.
// La usan el modo mock (en el navegador) y el backend.
//
// Reglas:
// - Una sugerencia por proyecto con reuniones esta semana y pendientes.
// - Pendientes: preguntas abiertas, decisiones con conflicto, decisiones sin revisar
//   y goals sin cumplir de reuniones que ya terminaron.
// - Horario: mismo día y hora que la última reunión del proyecto esta semana, con una
//   duración de hasta 1 hora. Si choca, se corre en pasos de 30 min dentro de 08:00–20:00.
// - Si el proyecto ya tiene una reunión la semana próxima, no se sugiere otra.

import type {
  Agent,
  BusinessRule,
  Decision,
  Initiative,
  MeetingItem,
  MeetingSuggestion,
  OpenQuestion,
  Participant,
  PendingItem,
  SuggestionAgendaItem,
} from "./types";

export interface WeekMeeting {
  id: string;
  title: string;
  initiativeId: string;
  startsAt: string;
  endsAt: string;
  organizerEmail: string;
  participants: Participant[];
  agentIds: string[];
  items: MeetingItem[];
}

export interface ProjectState {
  initiative: Initiative;
  decisions: Decision[];
  questions: OpenQuestion[];
}

export type SuggestionCandidate = Omit<MeetingSuggestion, "title" | "agenda" | "rationale" | "source"> & { signature: string };

const MIN = 60000;
const WORK_START = 8 * 60;
const WORK_END = 20 * 60;
const MAX_DURATION = 60;
const ORDER: Record<string, number> = { blocking: 0, conflict: 1, decision: 2, question: 3, goal: 4 };

/** Hora local (minutos del día) y día de la semana de una fecha, en una zona horaria dada. */
function localParts(d: Date, timeZone?: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { minutes: Number(get("hour")) * 60 + Number(get("minute")), weekday: get("weekday") };
}

const overlapsAny = (start: number, end: number, busy: { start: number; end: number }[]) => busy.some((b) => start < b.end && b.start < end);

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Mismo día y hora una semana después. Si choca o queda fuera de 08:00–20:00, busca
 * sin salir de esa semana: más tarde el mismo día, más temprano el mismo día y después
 * los demás días hábiles.
 */
export function scheduleSlot(originStart: Date, durationMin: number, busy: { start: number; end: number }[], timeZone?: string) {
  const ideal = originStart.getTime() + 7 * 24 * 60 * MIN;
  const { minutes, weekday } = localParts(new Date(ideal), timeZone);
  const dayStart = ideal - minutes * MIN; // medianoche local del día ideal
  const wd = Math.max(0, WEEKDAYS.indexOf(weekday));
  const lastStart = WORK_END - durationMin;
  const free = (startMin: number, offsetDays: number) => {
    const start = dayStart + offsetDays * 24 * 60 * MIN + startMin * MIN;
    return overlapsAny(start, start + durationMin * MIN, busy) ? null : start;
  };

  const attempts: [number, number][] = []; // [minuto del día, desplazamiento en días]
  if (wd <= 4) {
    const from = Math.min(Math.max(minutes, WORK_START), lastStart);
    for (let m = from; m <= lastStart; m += 30) attempts.push([m, 0]);
    for (let m = from - 30; m >= WORK_START; m -= 30) attempts.push([m, 0]);
  }
  const otherDays = [...Array.from({ length: Math.max(0, 4 - wd) }, (_, i) => i + 1), ...Array.from({ length: Math.min(wd, 5) }, (_, i) => -(i + 1))];
  for (const d of otherDays) if (wd + d >= 0 && wd + d <= 4) for (let m = 9 * 60; m <= lastStart; m += 30) attempts.push([m, d]);

  for (const [m, d] of attempts) {
    const start = free(m, d);
    if (start !== null) return { start: new Date(start), end: new Date(start + durationMin * MIN), shifted: start !== ideal };
  }
  return { start: new Date(ideal), end: new Date(ideal + durationMin * MIN), shifted: false }; // semana llena: se deja el horario ideal
}

/** Pendientes de un proyecto, ordenados por prioridad. */
export function collectPending(meetings: WeekMeeting[], project: ProjectState, rules: BusinessRule[], now: Date): PendingItem[] {
  const title = (id: string | null) => meetings.find((m) => m.id === id)?.title ?? null;
  const ruleOwner = (ruleId: string) => rules.find((r) => r.id === ruleId)?.agentId ?? null;
  const items: PendingItem[] = [];

  for (const q of project.questions.filter((x) => !x.resolvedAt))
    items.push({ kind: "question", text: q.text, blocking: q.blocking, sourceMeetingId: q.meetingId, sourceMeetingTitle: title(q.meetingId), agentId: q.raisedByAgent ? q.raisedBy : null });

  for (const d of project.decisions.filter((x) => x.status === "proposed")) {
    const conflict = d.conflicts.length > 0;
    items.push({
      kind: conflict ? "conflict" : "decision",
      text: d.text,
      sourceMeetingId: d.meetingId,
      sourceMeetingTitle: d.meetingTitle ?? title(d.meetingId),
      agentId: conflict ? ruleOwner(d.conflicts[0].ruleId) : d.proposedByAgent ? d.proposedBy : null,
      ruleIds: conflict ? d.conflicts.map((c) => c.ruleId) : d.rules.map((r) => r.id),
    });
  }

  // Goals sin cumplir, solo de reuniones que ya terminaron.
  for (const m of meetings.filter((x) => new Date(x.endsAt) <= now))
    for (const g of m.items.filter((i) => i.kind === "objective" && !i.done))
      items.push({ kind: "goal", text: g.text, sourceMeetingId: m.id, sourceMeetingTitle: m.title, agentId: null });

  const rank = (p: PendingItem) => (p.kind === "question" && p.blocking ? ORDER.blocking : ORDER[p.kind]);
  return items.sort((a, b) => rank(a) - rank(b));
}

interface CandidateInput {
  weekKey: string; // fecha del lunes de la semana sugerida (YYYY-MM-DD)
  currentWeek: WeekMeeting[];
  nextWeek: { initiativeId: string; startsAt: string; endsAt: string }[];
  projects: ProjectState[];
  rules: BusinessRule[];
  now: Date;
  timeZone?: string;
}

export function buildCandidates(input: CandidateInput): SuggestionCandidate[] {
  const busy = input.nextWeek.map((m) => ({ start: +new Date(m.startsAt), end: +new Date(m.endsAt) }));
  const out: SuggestionCandidate[] = [];
  const projectIds = [...new Set(input.currentWeek.map((m) => m.initiativeId))];

  for (const initiativeId of projectIds) {
    if (input.nextWeek.some((m) => m.initiativeId === initiativeId)) continue; // ya tiene reunión agendada
    const project = input.projects.find((p) => p.initiative.id === initiativeId);
    if (!project) continue;
    const meetings = input.currentWeek.filter((m) => m.initiativeId === initiativeId).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const pending = collectPending(meetings, project, input.rules, input.now);
    if (!pending.length) continue;

    const origin = meetings[meetings.length - 1];
    const duration = Math.min(MAX_DURATION, Math.max(30, Math.round((+new Date(origin.endsAt) - +new Date(origin.startsAt)) / MIN)));
    const slot = scheduleSlot(new Date(origin.startsAt), duration, busy, input.timeZone);
    busy.push({ start: +slot.start, end: +slot.end });

    const participants = meetings.flatMap((m) => m.participants).filter((p, i, all) => all.findIndex((x) => x.email === p.email) === i);
    const basedOn = [...new Set(pending.map((p) => p.sourceMeetingTitle).filter((t): t is string => !!t))];

    out.push({
      id: `sug-${initiativeId}-${input.weekKey}`,
      initiativeId,
      initiativeName: project.initiative.name,
      startsAt: slot.start.toISOString(),
      endsAt: slot.end.toISOString(),
      shifted: slot.shifted,
      originMeetingId: origin.id,
      originTitle: origin.title,
      originStartsAt: origin.startsAt,
      basedOn: basedOn.length ? basedOn : [origin.title],
      organizerEmail: origin.organizerEmail,
      participants,
      agentIds: [...new Set(meetings.flatMap((m) => m.agentIds))].sort(),
      pending,
      signature: [slot.start.toISOString(), ...pending.map((p) => `${p.kind}:${p.text}`)].join("|"),
    });
  }
  return out;
}

// ---------- Contenido: título, agenda y motivo ----------

const agendaLine = (p: PendingItem) =>
  p.kind === "question"
    ? `${p.blocking ? "Unblock" : "Answer"}: ${p.text}`
    : p.kind === "conflict"
      ? `Rework “${p.text}” to comply with ${p.ruleIds?.join(", ")}`
      : p.kind === "decision"
        ? `Approve or discard: ${p.text}`
        : `Close goal: ${p.text}`;

/** Contenido sin IA: plantillas a partir de los pendientes. */
export function mockSuggestionContent(c: SuggestionCandidate): Pick<MeetingSuggestion, "title" | "agenda" | "rationale" | "source"> {
  const has = (k: string, blocking?: boolean) => c.pending.some((p) => p.kind === k && (blocking === undefined || !!p.blocking === blocking));
  const title = has("question", true)
    ? `Unblock ${c.initiativeName}`
    : has("conflict") || has("decision")
      ? `${c.initiativeName} decisions review`
      : `${c.initiativeName} follow-up`;
  const counts = (["question", "conflict", "decision", "goal"] as const)
    .map((k) => [k, c.pending.filter((p) => p.kind === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${{ question: "open question", conflict: "rule conflict", decision: "decision to review", goal: "open goal" }[k]}${n > 1 ? "s" : ""}`);
  return {
    title,
    agenda: c.pending.slice(0, 5).map((p): SuggestionAgendaItem => ({ text: agendaLine(p), agentId: p.agentId })),
    rationale: `${c.basedOn.join(", ")} left ${counts.join(", ")}.`,
    source: "mock",
  };
}

export const SUGGESTION_SYSTEM = [
  "You are Oatmeet's planning assistant, working with the domain agents (tech, finance, business).",
  "Meetings are the analysis phase of a project. Draft ONE follow-up meeting for next week that closes the project's pending work.",
  'Reply ONLY with JSON: {"title": string, "rationale": string, "agenda": [{"text": string, "agentId": "tech" | "finance" | "business" | null}]}.',
  "title: max 6 words. rationale: one sentence on why this meeting is needed. agenda: 3 to 5 items ordered by priority — blocking questions, rule conflicts, decisions awaiting review, then unfinished goals. agentId is the domain agent best placed to lead the item, or null.",
  "Write in English. Do not invent facts beyond the pending items and project context.",
].join("\n");

export function suggestionPrompt(c: SuggestionCandidate, project: Initiative, agents: Agent[]): string {
  const name = (id: string | null) => agents.find((a) => a.id === id)?.name ?? "—";
  return [
    `Project: ${project.name} — ${project.description}`,
    project.lastDecision ? `Latest decision: ${project.lastDecision}` : "",
    `Agents involved: ${c.agentIds.map(name).join(", ")}`,
    `Previous meeting: ${c.originTitle}. Meetings this week with pending work: ${c.basedOn.join(", ")}.`,
    "Pending items:",
    ...c.pending.map(
      (p) =>
        `- [${p.kind}${p.blocking ? ", blocking" : ""}] ${p.text}${p.ruleIds?.length ? ` (rules: ${p.ruleIds.join(", ")})` : ""}${p.sourceMeetingTitle ? ` — from ${p.sourceMeetingTitle}` : ""}${p.agentId ? ` — raised by ${name(p.agentId)}` : ""}`,
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Interpreta la respuesta del modelo; si falla, devuelve null para usar las plantillas. */
export function parseSuggestionContent(raw: string, validAgents: string[]): Pick<MeetingSuggestion, "title" | "agenda" | "rationale"> | null {
  try {
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    if (!j.title || !Array.isArray(j.agenda) || !j.agenda.length) return null;
    return {
      title: String(j.title).slice(0, 80),
      rationale: String(j.rationale ?? ""),
      agenda: j.agenda.slice(0, 5).map((a: { text?: unknown; agentId?: unknown }) => ({
        text: String(a.text ?? ""),
        agentId: validAgents.includes(String(a.agentId)) ? String(a.agentId) : null,
      })),
    };
  } catch {
    return null;
  }
}

/** Puntos previos de la reunión confirmada: los pendientes que lleva cada agente. */
export const prepFromPending = (pending: PendingItem[]) =>
  pending
    .filter((p) => p.agentId)
    .slice(0, 5)
    .map((p) => ({ agentId: p.agentId, text: `Pending from ${p.sourceMeetingTitle ?? "last week"}: ${p.text}` }));
