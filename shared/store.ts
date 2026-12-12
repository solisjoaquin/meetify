// Conversiones de un registro guardado a lo que consume la UI.
// Las usa el modo mock; el backend arma los mismos objetos desde SQL.

import { computeReadiness } from "./definition";
import { toPublicRule } from "./rules";
import type { SeedStore, StoredDefinition, StoredMeeting } from "./seed";
import type { Definition, MeetingDetail, MeetingSummary } from "./types";

export function toSummary(m: StoredMeeting, store: SeedStore): MeetingSummary {
  const initiative = store.initiatives.find((i) => i.id === m.initiativeId);
  return {
    id: m.id,
    title: m.title,
    initiativeId: m.initiativeId,
    initiativeName: initiative?.name ?? "",
    startsAt: m.startsAt,
    endsAt: m.endsAt,
    agentIds: m.agentIds,
    minutesSentAt: m.minutesSentAt,
    openObjectives: m.items.filter((i) => i.kind === "objective" && !i.done).length,
    hasInsights: m.insights.some((i) => i.insight),
  };
}

export function toDefinition(def: StoredDefinition, store: SeedStore): Definition {
  const initiative = store.initiatives.find((i) => i.id === def.initiativeId)!;
  // Los agentes del proyecto son los dominios presentes en sus reuniones.
  const agentIds = [...new Set(store.meetings.filter((m) => m.initiativeId === def.initiativeId).flatMap((m) => m.agentIds))].sort();
  const lastApproved = def.decisions.filter((d) => d.status === "approved").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))[0];
  return {
    initiative: { ...initiative, lastDecision: lastApproved?.text ?? initiative.lastDecision },
    phase: def.phase,
    organizerEmail: def.organizerEmail,
    scopeApprovedAt: def.scopeApprovedAt,
    scope: def.scope,
    decisions: def.decisions,
    questions: def.questions,
    agentIds,
    readiness: computeReadiness({ ...def, agentIds }, store.agents, store.rules.map(toPublicRule)),
  };
}

export function toDetail(m: StoredMeeting, store: SeedStore): MeetingDetail {
  const def = toDefinition(store.definitions.find((d) => d.initiativeId === m.initiativeId)!, store);
  const sameInitiative = store.meetings
    .filter((x) => x.initiativeId === m.initiativeId)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return {
    ...toSummary(m, store),
    meetingUrl: m.meetingUrl,
    participants: m.participants,
    organizerEmail: m.organizerEmail,
    items: m.items,
    insights: m.insights.filter((i) => m.agentIds.includes(i.agentId)),
    initiative: {
      ...def.initiative,
      meetingIndex: sameInitiative.findIndex((x) => x.id === m.id) + 1,
      meetingTotal: Math.max(sameInitiative.length, 1),
    },
    minutes: m.minutes,
    conversation: m.conversation,
    decisions: def.decisions.filter((d) => d.meetingId === m.id),
    questions: def.questions.filter((q) => q.meetingId === m.id),
    project: { phase: def.phase, ready: def.readiness.ready, blockers: def.readiness.blockers },
  };
}
