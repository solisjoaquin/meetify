// Implementación mock: todo en memoria del navegador, con latencia simulada.
// Replica el comportamiento de /api para probar la experiencia sin Netlify.

import { buildAgentPrompt, meetingContext, mockAnswer, mockMinutes, mockSummary } from "../../shared/brain";
import { mockProposal } from "../../shared/definition";
import { checkHeuristics, toPublicRule } from "../../shared/rules";
import { DIRECTORY, ME, buildSeed, startOfWeek, type SeedStore, type StoredDefinition, type StoredMeeting } from "../../shared/seed";
import { buildCandidates, mockSuggestionContent, prepFromPending } from "../../shared/suggestions";
import type { Decision, MeetingSuggestion, Participant } from "../../shared/types";
import { toDefinition, toDetail, toSummary } from "../../shared/store";
import type { DataSource } from "./source";

let store: SeedStore = buildSeed();
let people: Participant[] = [...DIRECTORY]; // directorio + invitados agregados por email
// Sugerencias ya confirmadas u omitidas (no vuelven a aparecer) y las últimas calculadas.
let suggestionStatus = new Map<string, "confirmed" | "dismissed">();
let lastSuggestions = new Map<string, MeetingSuggestion>();
const DAY = 86400000;
const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms + Math.random() * ms * 0.5));
const clone = <T>(v: T): T => structuredClone(v);
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

function find(id: string): StoredMeeting {
  const m = store.meetings.find((x) => x.id === id);
  if (!m) throw new Error("Meeting not found");
  return m;
}
const detail = (id: string) => clone(toDetail(find(id), store));

/** Mismo contexto que arma el backend: definición del proyecto + reunión + minutas previas. */
function contextFor(m: StoredMeeting) {
  const d = toDetail(m, store);
  const related = store.meetings
    .filter((x) => x.initiativeId === m.initiativeId && x.startsAt < m.startsAt)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
    .slice(0, 5)
    .map((x) => ({ title: x.title, startsAt: x.startsAt, minutes: x.minutes }));
  const def = toDefinition(findDef(m.initiativeId), store);
  return { detail: d, context: meetingContext(d, store.agents, related, def) };
}

function findDef(initiativeId: string): StoredDefinition {
  const d = store.definitions.find((x) => x.initiativeId === initiativeId);
  if (!d) throw new Error("Project not found");
  return d;
}
const definition = (initiativeId: string) => clone(toDefinition(findDef(initiativeId), store));
const publicRules = () => store.rules.map(toPublicRule);

function findDecision(id: string): { def: StoredDefinition; decision: Decision } {
  for (const def of store.definitions) {
    const decision = def.decisions.find((d) => d.id === id);
    if (decision) return { def, decision };
  }
  throw new Error("Decision not found");
}

/** Solo el organizador decide: el de la reunión, o el del proyecto si la decisión no tiene reunión. */
function assertOrganizer(def: StoredDefinition, meetingId: string | null, what: string) {
  const organizer = meetingId ? find(meetingId).organizerEmail : def.organizerEmail;
  if (organizer !== ME.email) {
    const name = DIRECTORY.find((p) => p.email === organizer)?.name ?? organizer;
    throw new Error(`Only the organizer (${name}) can ${what}`);
  }
}

export const mockSource: DataSource = {
  kind: "mock",

  async getWeek(start) {
    await wait(250);
    const end = start.getTime() + 7 * 86400000;
    const meetings = store.meetings
      .filter((m) => +new Date(m.startsAt) >= start.getTime() && +new Date(m.startsAt) < end)
      .map((m) => toSummary(m, store));
    return clone({ start: start.toISOString(), meetings, agents: store.agents, initiatives: store.initiatives, rules: publicRules() });
  },

  async listPeople() {
    await wait(150);
    return clone(people);
  },

  async getMeeting(id) {
    await wait(200);
    return detail(id);
  },

  async createMeeting(input) {
    await wait(300);
    const id = uid("m");
    const participants = [ME, ...input.participants].filter((p, i, all) => all.findIndex((x) => x.email.toLowerCase() === p.email.toLowerCase()) === i);
    for (const p of participants) if (!people.some((x) => x.email.toLowerCase() === p.email.toLowerCase())) people.push(p);
    store.meetings.push({
      id,
      title: input.title,
      initiativeId: input.initiativeId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      meetingUrl: `https://meet.meetify.demo/${id}`,
      participants,
      organizerEmail: ME.email,
      agentIds: input.agentIds,
      insights: input.agentIds.map((agentId) => ({ agentId, status: "Preparing context", insight: null, actions: [], contextDocs: 0 })),
      items: [
        ...(input.prep ?? []).map((p) => ({ id: uid("i"), kind: "prep" as const, text: p.text, agentId: p.agentId, done: false })),
        ...input.objectives.map((text) => ({ id: uid("i"), kind: "objective" as const, text, agentId: null, done: false })),
      ],
      minutes: null,
      minutesSentAt: null,
      conversation: [],
    });
    store.meetings.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return detail(id);
  },

  async setItemDone(id, itemId, done) {
    await wait(120);
    const item = find(id).items.find((i) => i.id === itemId);
    if (item) item.done = done;
    return detail(id);
  },

  async addAgent(id, agentId) {
    await wait(250);
    const m = find(id);
    if (!m.agentIds.includes(agentId)) {
      m.agentIds.push(agentId);
      m.insights.push({ agentId, status: "Just added", insight: null, actions: [], contextDocs: 0 });
    }
    return detail(id);
  },

  async removeAgent(id, agentId) {
    await wait(200);
    const m = find(id);
    m.agentIds = m.agentIds.filter((a) => a !== agentId);
    m.insights = m.insights.filter((i) => i.agentId !== agentId);
    return detail(id);
  },

  async ask(id, question, agentIds) {
    await wait(900);
    const m = find(id);
    const { detail: d, context } = contextFor(m);
    const targets = store.agents.filter((a) => m.agentIds.includes(a.id) && (!agentIds?.length || agentIds.includes(a.id)));
    const answers = targets.map((agent) => ({
      id: uid("q"),
      agentId: agent.id,
      question,
      answer: mockAnswer(agent, question, d),
      createdAt: new Date().toISOString(),
      // Sin modelo: es el contexto que recibiría en modo Netlify.
      trace: { ...buildAgentPrompt(agent, publicRules(), context, question), source: "mock" as const, model: null },
    }));
    m.conversation.push(...answers);
    for (const a of answers) {
      const ins = m.insights.find((i) => i.agentId === a.agentId);
      if (ins) ins.status = "Answered just now";
    }
    return clone(answers);
  },

  async previewContext(id, agentId) {
    await wait(150);
    const agent = store.agents.find((a) => a.id === agentId);
    if (!agent) throw new Error("Agent not found");
    const { context } = contextFor(find(id));
    return { ...buildAgentPrompt(agent, publicRules(), context, "(your question goes here)"), source: "mock", model: null };
  },

  async draftMinutes(id) {
    await wait(1100);
    const m = find(id);
    m.minutes = mockMinutes(toDetail(m, store), store.agents);
    return m.minutes;
  },

  async sendMinutes(id, minutes) {
    await wait(700);
    const m = find(id);
    m.minutes = minutes;
    m.minutesSentAt = new Date().toISOString();
    return { sentTo: m.participants.map((p) => p.email) };
  },

  async initiativeSummary(id) {
    await wait(1000);
    const d = toDetail(find(id), store);
    const titles = store.meetings.filter((x) => x.initiativeId === d.initiativeId).map((x) => x.title);
    return mockSummary(d, titles);
  },

  // ---------- Definición del proyecto ----------

  async getDefinition(initiativeId) {
    await wait(250);
    return definition(initiativeId);
  },

  async proposeDecision(meetingId, text) {
    await wait(400);
    const m = find(meetingId);
    const decision: Decision = {
      id: uid("d"),
      initiativeId: m.initiativeId,
      meetingId,
      meetingTitle: m.title,
      text: text.trim(),
      proposedBy: ME.name,
      proposedByAgent: false,
      rules: [],
      conflicts: checkHeuristics(text, store.rules), // los agentes revisan cada propuesta contra sus reglas
      status: "proposed",
      decidedBy: null,
      decidedAt: null,
      createdAt: new Date().toISOString(),
    };
    findDef(m.initiativeId).decisions.push(decision);
    return clone(decision);
  },

  async agentPropose(meetingId, agentId) {
    await wait(1000);
    const m = find(meetingId);
    const agent = store.agents.find((a) => a.id === agentId);
    if (!agent || !m.agentIds.includes(agentId)) throw new Error("That agent isn't in this meeting");
    const def = findDef(m.initiativeId);
    const initiative = store.initiatives.find((i) => i.id === m.initiativeId)!;
    const proposal = mockProposal(agent, initiative, def.decisions.map((d) => d.text), publicRules());
    const decision: Decision = {
      id: uid("d"),
      initiativeId: m.initiativeId,
      meetingId,
      meetingTitle: m.title,
      text: proposal.text,
      proposedBy: agent.id,
      proposedByAgent: true,
      rules: proposal.rules,
      conflicts: checkHeuristics(proposal.text, store.rules),
      status: "proposed",
      decidedBy: null,
      decidedAt: null,
      createdAt: new Date().toISOString(),
    };
    def.decisions.push(decision);
    const ins = m.insights.find((i) => i.agentId === agentId);
    if (ins) ins.status = "Proposed a decision";
    return clone(decision);
  },

  async reviewDecision(decisionId, status) {
    await wait(300);
    const { def, decision } = findDecision(decisionId);
    assertOrganizer(def, decision.meetingId, "review decisions");
    if (decision.status !== "proposed") throw new Error("This decision was already reviewed");
    if (status === "approved" && decision.conflicts.length)
      throw new Error(`Resolve the conflict with ${decision.conflicts.map((c) => c.ruleId).join(", ")} before approving`);
    decision.status = status;
    decision.decidedBy = ME.name;
    decision.decidedAt = new Date().toISOString();
    return clone(decision);
  },

  async addQuestion(meetingId, text, blocking) {
    await wait(300);
    const m = find(meetingId);
    const q = { id: uid("q"), initiativeId: m.initiativeId, meetingId, text: text.trim(), raisedBy: ME.name, raisedByAgent: false, blocking, resolvedAt: null, resolution: null };
    findDef(m.initiativeId).questions.push(q);
    return clone(q);
  },

  async resolveQuestion(questionId, resolution) {
    await wait(300);
    for (const def of store.definitions) {
      const q = def.questions.find((x) => x.id === questionId);
      if (!q) continue;
      assertOrganizer(def, q.meetingId, "resolve questions");
      q.resolvedAt = new Date().toISOString();
      q.resolution = resolution.trim() || null;
      return clone(q);
    }
    throw new Error("Question not found");
  },

  async addScopeItem(initiativeId, text, inScope) {
    await wait(250);
    const def = findDef(initiativeId);
    assertOrganizer(def, null, "change the scope");
    def.scope.push({ id: uid("s"), text: text.trim(), inScope });
    def.scopeApprovedAt = null; // un cambio de alcance requiere volver a aprobarlo
    return definition(initiativeId);
  },

  async approveScope(initiativeId) {
    await wait(300);
    const def = findDef(initiativeId);
    assertOrganizer(def, null, "approve the scope");
    if (!def.scope.length) throw new Error("Add at least one scope item first");
    def.scopeApprovedAt = new Date().toISOString();
    return definition(initiativeId);
  },

  async startPlanning(initiativeId) {
    await wait(400);
    const def = findDef(initiativeId);
    assertOrganizer(def, null, "move the project to planning");
    const current = toDefinition(def, store);
    if (!current.readiness.ready) throw new Error(`Not ready yet: ${current.readiness.blockers} checks pending`);
    def.phase = "planning";
    return definition(initiativeId);
  },

  // ---------- Reuniones sugeridas ----------

  async getSuggestions(weekStart) {
    await wait(300);
    const thisMonday = startOfWeek(new Date());
    if (+startOfWeek(weekStart) !== +thisMonday + 7 * DAY) return []; // solo para la semana próxima
    const inRange = (iso: string, from: number) => +new Date(iso) >= from && +new Date(iso) < from + 7 * DAY;
    const candidates = buildCandidates({
      weekKey: dateKey(weekStart),
      currentWeek: store.meetings.filter((m) => inRange(m.startsAt, +thisMonday)),
      nextWeek: store.meetings.filter((m) => inRange(m.startsAt, +weekStart)),
      projects: store.definitions.map((d) => ({ initiative: store.initiatives.find((i) => i.id === d.initiativeId)!, decisions: d.decisions, questions: d.questions })),
      rules: publicRules(),
      now: new Date(),
    });
    const list = candidates
      .filter((c) => !suggestionStatus.has(c.id))
      .map(({ signature: _s, ...c }): MeetingSuggestion => ({ ...c, ...mockSuggestionContent({ ...c, signature: "" }) }));
    lastSuggestions = new Map(list.map((s) => [s.id, s]));
    return clone(list);
  },

  async confirmSuggestion(id) {
    const s = lastSuggestions.get(id);
    if (!s || suggestionStatus.has(id)) throw new Error("This suggestion is no longer available");
    if (s.organizerEmail !== ME.email) {
      const name = DIRECTORY.find((p) => p.email === s.organizerEmail)?.name ?? s.organizerEmail;
      throw new Error(`Only the organizer (${name}) can confirm this meeting`);
    }
    const created = await this.createMeeting({
      title: s.title,
      initiativeId: s.initiativeId,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      agentIds: s.agentIds,
      participants: s.participants,
      objectives: s.agenda.map((a) => a.text),
      prep: prepFromPending(s.pending),
    });
    suggestionStatus.set(id, "confirmed");
    return created;
  },

  async dismissSuggestion(id) {
    await wait(200);
    suggestionStatus.set(id, "dismissed");
  },

  async resetDemo() {
    await wait(200);
    store = buildSeed();
    people = [...DIRECTORY];
    suggestionStatus = new Map();
    lastSuggestions = new Map();
  },
};
