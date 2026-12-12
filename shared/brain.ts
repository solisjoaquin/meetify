// "Cerebro" de los agentes.
// - Los builders de prompts los usa el backend para llamar al modelo vía Netlify AI Gateway.
// - Las funciones mock* generan respuestas creíbles sin IA: las usa el modo mock del
//   navegador y también el backend como respaldo si el AI Gateway no está activo.

import { rulesFor } from "./rules";
import type { Agent, BusinessRule, Definition, InitiativeSummary, MeetingDetail } from "./types";
import { AGENT_PERSONAS } from "./seed";

// En el navegador se usa la zona horaria local. En el servidor (Netlify corre en UTC)
// se usa APP_TIMEZONE, así el agente habla de los mismos horarios que ve el usuario.
const timeZone = typeof process !== "undefined" && process.env ? process.env.APP_TIMEZONE || "America/Argentina/Cordoba" : undefined;

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone });

// ---------- Prompts (IA real) ----------

const rulesBlock = (rules: BusinessRule[]) => rules.map((r) => `- [${r.id} v${r.version}] ${r.statement} (source: ${r.source})`).join("\n");

export function agentSystemPrompt(agent: Agent, rules: BusinessRule[] = []): string {
  return [
    AGENT_PERSONAS[agent.id] ?? `You are ${agent.name}, a specialist in ${agent.description}.`,
    "Meetings are the analysis phase of a project: they shape its definition (scope, decisions, open questions) before planning.",
    "You take part alongside people and other agents, and you carry the project's context from one meeting to the next.",
    "You propose and advise; the meeting organizer decides. Never present something as decided unless it is an approved decision.",
    rules.length ? `Business rules of your domain:\n${rulesBlock(rules)}` : "",
    "When a rule applies, cite it in brackets, e.g. [FIN-01]. If a proposal breaks a rule, say so clearly.",
    "Always answer in English, in 2 to 4 sentences, concrete and actionable.",
    "Base your answer on the provided context; if a data point is missing, say so and propose how to get it. Never invent figures that are not in the context.",
  ]
    .filter(Boolean)
    .join("\n");
}

export const PROPOSAL_INSTRUCTIONS =
  'Propose ONE concrete decision for this project from your domain, consistent with your business rules and not repeating existing decisions. Reply ONLY with JSON: {"text": string, "ruleIds": string[]} — "text" is one sentence without rule ids, "ruleIds" lists the rules it relies on.';

export function conflictSystemPrompt(rules: BusinessRule[]): string {
  return [
    "You check proposed project decisions against business rules.",
    `Rules:\n${rulesBlock(rules)}`,
    'Reply ONLY with JSON: {"conflicts": [{"ruleId": string, "reason": string}]}. Only include real violations; an empty list if there are none. Reasons are one short sentence in English.',
  ].join("\n");
}

export interface RelatedMeeting {
  title: string;
  startsAt: string;
  minutes: string | null;
}

/**
 * Contexto que recibe un agente. Combina tres capas:
 * 1. la definición del proyecto (memoria compartida: alcance, decisiones aprobadas, preguntas abiertas),
 * 2. la reunión actual,
 * 3. reuniones anteriores (minutas) y la conversación reciente.
 */
export function meetingContext(detail: MeetingDetail, agents: Agent[], related: RelatedMeeting[] = [], definition?: Definition | null): string {
  const name = (id: string | null) => agents.find((a) => a.id === id)?.name ?? "Team";
  const who = (id: string, byAgent: boolean) => (byAgent ? name(id) : id);
  const prep = detail.items.filter((i) => i.kind === "prep");
  const objectives = detail.items.filter((i) => i.kind === "objective");
  const where = (meetingId: string | null, title: string | null) => (meetingId === detail.id ? "this meeting" : title ?? "an earlier meeting");
  const section = (title: string, lines: string[]) => (lines.length ? [title, ...lines] : []);

  const projectLines = definition
    ? [
        `## Project definition (${definition.phase === "planning" ? "in planning" : "definition phase"})`,
        ...section(`Scope (${definition.scopeApprovedAt ? "approved by the organizer" : "not approved yet"}):`, [
          ...definition.scope.filter((s) => s.inScope).map((s) => `- In: ${s.text}`),
          ...definition.scope.filter((s) => !s.inScope).map((s) => `- Out: ${s.text}`),
        ]),
        ...section(
          "Approved decisions:",
          definition.decisions
            .filter((d) => d.status === "approved")
            .map((d) => `- ${d.text} (${where(d.meetingId, d.meetingTitle)}${d.rules.length ? `; rules ${d.rules.map((r) => `${r.id} v${r.version}`).join(", ")}` : ""})`),
        ),
        ...section(
          "Open questions in the project:",
          definition.questions
            .filter((q) => !q.resolvedAt)
            .map((q) => `- ${q.blocking ? "[blocking] " : ""}${q.text} (raised by ${who(q.raisedBy, q.raisedByAgent)} in ${where(q.meetingId, null)})`),
        ),
        ...section(
          "Resolved questions:",
          definition.questions.filter((q) => q.resolvedAt && q.resolution).map((q) => `- ${q.text} → ${q.resolution}`),
        ),
      ]
    : [`Initiative: ${detail.initiative.name} — ${detail.initiative.description}`];

  return [
    `# Project: ${detail.initiative.name} — ${detail.initiative.description}`,
    ...projectLines,
    "",
    `## This meeting: ${detail.title} (${fmtDate(detail.startsAt)}), meeting ${detail.initiative.meetingIndex} of ${detail.initiative.meetingTotal}`,
    `Participants: ${detail.participants.map((p) => (p.role ? `${p.name} (${p.role})` : p.name)).join(", ")}.`,
    `Agents present: ${detail.agentIds.map(name).join(", ")}.`,
    ...section("Pre-meeting notes:", prep.map((p) => `- (${name(p.agentId)}) ${p.text}`)),
    ...section("Goals:", objectives.map((o) => `- [${o.done ? "x" : " "}] ${o.text}`)),
    ...section(
      "Decisions raised in this meeting:",
      detail.decisions.map((d) => `- (${d.status}) ${d.text} — proposed by ${who(d.proposedBy, d.proposedByAgent)}${d.conflicts.length ? `; conflicts: ${d.conflicts.map((c) => `${c.ruleId} (${c.reason})`).join("; ")}` : ""}`),
    ),
    ...(related.length ? ["", "## Previous meetings in this project"] : []),
    ...related.map((r) => `- ${r.title} (${fmtDate(r.startsAt)})${r.minutes ? `: ${r.minutes.slice(0, 600)}` : " — no minutes"}`),
    ...(detail.conversation.length ? ["", "## Recent conversation in this meeting"] : []),
    ...detail.conversation.slice(-6).map((q) => `- Q: ${q.question}\n  ${name(q.agentId)}: ${q.answer}`),
  ].join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Prompt completo de una pregunta a un agente: lo usan el backend (IA real) y la traza del modo mock. */
export function buildAgentPrompt(agent: Agent, rules: BusinessRule[], context: string, question: string) {
  return {
    system: agentSystemPrompt(agent, rulesFor(rules, agent.id)),
    user: `${context}\n\n## Question from the team\n${question}`,
  };
}

export const MINUTES_SYSTEM =
  "You are the Oatmeet note-taker. Write clear meeting minutes in English with these sections: Context, Decisions, Goals (done and pending), Agent input, and Next steps with an owner. Plain text with bullets, 250 words max.";

export const SUMMARY_SYSTEM =
  'You are the Oatmeet analyst. Summarize an initiative from its meetings. Reply ONLY with valid JSON: {"summary": string, "decisions": string[], "nextSteps": string[]}. In English, brief.';

// ---------- Respuestas mock ----------

export function mockAnswer(agent: Agent, question: string, detail: MeetingDetail): string {
  const q = question.toLowerCase();
  const myPrep = detail.items.find((i) => i.kind === "prep" && i.agentId === agent.id)?.text;
  const pending = detail.items.filter((i) => i.kind === "objective" && !i.done).map((i) => i.text);
  const next = pending[0] ? `To move forward on “${pending[0]}”, ` : "";

  if (agent.area === "finance") {
    if (/(margin|price|pricing|scenario|cost|budget|raise|\$)/.test(q))
      return `Based on the ${detail.initiative.name} numbers: at $24 the Pro plan margin lands at 68%; at $22 it drops to 64%, still above our 60% floor [FIN-01]. Even with 2 extra points of churn, net monthly revenue grows about 9%. ${next}I'd set $24 from the next billing cycle [FIN-03] and review churn after 60 days.`;
    return `${myPrep ? `Reminder: ${myPrep} ` : ""}${next}I need to confirm the allocated budget before we commit to dates. I can prepare a base case and a conservative case for the next meeting.`;
  }
  if (agent.area === "business") {
    if (/(competitor|customer|message|market|churn|price|pricing)/.test(q))
      return `The competitors who raised prices paired it with a visible improvement, so we should announce the change alongside the new reporting feature. I suggest giving customers 30 days' notice [BUS-01] and keeping enterprise contracts on their current price until renewal [BUS-02].`;
    return `${myPrep ? `${myPrep} ` : ""}${next}customer impact is the most sensitive part: I'd validate the message with 3 key accounts before announcing it.`;
  }
  if (agent.area === "tech") {
    if (/(migrat|timeline|date|risk|implement|sprint)/.test(q))
      return `We can migrate the accounts in 2 sprints behind a per-plan feature flag with a tested rollback [TECH-01], with no downtime. The main risk is prorated billing, and we shouldn't release in the last week of the quarter [TECH-02].`;
    return `${myPrep ? `${myPrep} ` : ""}${next}engineering sees no blockers if we decide this week; any change after the 20th pushes delivery back one sprint.`;
  }
  return `Noted: "${question}". I'll cross-check it with the ${detail.initiative.name} context and bring an answer to the next meeting.`;
}

export function mockMinutes(detail: MeetingDetail, agents: Agent[]): string {
  const name = (id: string | null) => agents.find((a) => a.id === id)?.name ?? "Team";
  const prep = detail.items.filter((i) => i.kind === "prep");
  const objectives = detail.items.filter((i) => i.kind === "objective");
  const done = objectives.filter((o) => o.done);
  const pending = objectives.filter((o) => !o.done);
  const owners = detail.participants.map((p) => p.name.split(" ")[0]);
  return [
    `Minutes — ${detail.title}`,
    `${fmtDate(detail.startsAt)} · ${detail.initiative.name}`,
    `Participants: ${detail.participants.map((p) => p.name).join(", ")}`,
    "",
    "Context",
    ...prep.map((p) => `• ${p.text} (${name(p.agentId)})`),
    "",
    "Goals completed",
    ...(done.length ? done.map((o) => `✓ ${o.text}`) : ["• None yet"]),
    "",
    "Agent input",
    ...detail.insights.filter((i) => i.insight).map((i) => `• ${name(i.agentId)}: ${i.insight}`),
    ...detail.conversation.slice(-3).map((q) => `• ${name(q.agentId)} on "${q.question}": ${q.answer}`),
    "",
    "Next steps",
    ...(pending.length
      ? pending.map((o, i) => `→ ${o.text} — owner: ${owners[i % owners.length]}`)
      : ["→ Nothing pending. Close the initiative at the next review."]),
  ].join("\n");
}

export function mockSummary(detail: Pick<MeetingDetail, "initiative">, meetingTitles: string[]): InitiativeSummary {
  const ini = detail.initiative;
  return {
    initiativeId: ini.id,
    summary: `${ini.name} (${ini.description.toLowerCase()}) has ${meetingTitles.length === 1 ? "1 meeting" : `${meetingTitles.length} meetings`} on record: ${meetingTitles.join(", ")}. The current focus is closing the main decision and aligning how it's communicated to customers.`,
    decisions: [ini.lastDecision ?? "No decisions recorded yet", "The Finance and Business agents review every proposal before it's announced"],
    nextSteps: ["Close the open goals at the next meeting", "Send the minutes to all participants", "Review metrics after 30 days"],
    source: "mock",
  };
}
