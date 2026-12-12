// Acciones de los agentes: responder preguntas, redactar minutas y resumir iniciativas.
// Usa IA real (AI Gateway) cuando está disponible y respuestas mock como respaldo.

import {
  buildAgentPrompt,
  PROPOSAL_INSTRUCTIONS,
  conflictSystemPrompt,
  MINUTES_SYSTEM,
  SUMMARY_SYSTEM,
  agentSystemPrompt,
  meetingContext,
  mockAnswer,
  mockMinutes,
  mockSummary,
} from "../../shared/brain";
import { mockProposal, stripCitations } from "../../shared/definition";
import { checkHeuristics, ruleRef, rulesFor, toPublicRule } from "../../shared/rules";
import { ME } from "../../shared/seed";
import type { AgentTrace, Decision, InitiativeSummary, MeetingDetail, QA, RuleConflict } from "../../shared/types";
import { aiEnabled, complete, model } from "./ai";
import * as repo from "./repo";

/** Todo lo que un agente necesita como contexto: definición del proyecto, reunión, minutas previas y reglas. */
async function loadContext(meeting: MeetingDetail) {
  const [agents, rules, related, definition] = await Promise.all([
    repo.listAgents(),
    repo.listRules(),
    repo.relatedMeetings(meeting.initiativeId, meeting.startsAt),
    repo.getDefinition(meeting.initiativeId),
  ]);
  return { agents, rules, context: meetingContext(meeting, agents, related, definition) };
}

/** Vista previa: lo que recibiría un agente si le preguntás ahora. */
export async function previewPrompt(meeting: MeetingDetail, agentId: string): Promise<AgentTrace> {
  const { agents, rules, context } = await loadContext(meeting);
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) throw new Error("Agent not found");
  const { system, user } = buildAgentPrompt(agent, rules, context, "(your question goes here)");
  return { system, user, source: aiEnabled() ? "ai" : "mock", model: aiEnabled() ? model() : null };
}

export async function askAgents(meeting: MeetingDetail, question: string, agentIds?: string[]): Promise<QA[]> {
  const { agents, rules, context } = await loadContext(meeting);
  const targets = agents.filter((a) => meeting.agentIds.includes(a.id) && (!agentIds?.length || agentIds.includes(a.id)));

  // Los agentes responden en paralelo, cada uno con su rol y sus reglas.
  // Cada respuesta guarda su traza: exactamente qué recibió el modelo.
  const answers = await Promise.all(
    targets.map(async (agent) => {
      const prompt = buildAgentPrompt(agent, rules, context, question);
      let answer: string;
      let trace: AgentTrace = { ...prompt, source: "mock", model: null };
      if (aiEnabled()) {
        try {
          answer = await complete(prompt.system, prompt.user, 350);
          trace = { ...prompt, source: "ai", model: model() };
        } catch (e) {
          console.error(`AI error (${agent.id}):`, e);
          answer = mockAnswer(agent, question, meeting);
        }
      } else {
        answer = mockAnswer(agent, question, meeting);
      }
      return repo.saveAnswer(meeting.id, agent.id, question, answer, trace);
    }),
  );
  return answers;
}

export async function draftMinutes(meeting: MeetingDetail): Promise<string> {
  const { agents, context } = await loadContext(meeting);
  let minutes: string;
  if (aiEnabled()) {
    try {
      minutes = await complete(MINUTES_SYSTEM, context, 700);
    } catch (e) {
      console.error("AI error (minutes):", e);
      minutes = mockMinutes(meeting, agents);
    }
  } else {
    minutes = mockMinutes(meeting, agents);
  }
  await repo.saveMinutes(meeting.id, minutes, false);
  return minutes;
}

/**
 * Envía la minuta a los participantes.
 * Hoy la guarda y la marca como enviada. Para mandar emails reales, conectá acá un
 * proveedor de correo (Resend, Postmark, SendGrid...) leyendo su API key con env().
 */
export async function sendMinutes(meeting: MeetingDetail, minutes: string): Promise<{ sentTo: string[] }> {
  await repo.saveMinutes(meeting.id, minutes, true);
  const sentTo = meeting.participants.map((p) => p.email);
  console.log(`[minutes] ${meeting.title} → ${sentTo.join(", ")}`);
  return { sentTo };
}

export async function initiativeSummary(meeting: MeetingDetail, refresh = false): Promise<InitiativeSummary> {
  if (!refresh) {
    const cached = await repo.getCachedSummary(meeting.initiativeId);
    if (cached) return cached;
  }
  const history = await repo.initiativeMinutes(meeting.initiativeId);
  let summary: InitiativeSummary = mockSummary(meeting, history.map((h) => h.title));

  if (aiEnabled()) {
    try {
      const prompt = [
        `Initiative: ${meeting.initiative.name} — ${meeting.initiative.description}`,
        meeting.initiative.lastDecision ? `Latest recorded decision: ${meeting.initiative.lastDecision}` : "",
        "Meetings:",
        ...history.map((h) => `- ${h.title} (${h.startsAt})${h.minutes ? `\n  Minutes: ${h.minutes.slice(0, 800)}` : ""}`),
      ].join("\n");
      const raw = await complete(SUMMARY_SYSTEM, prompt, 600);
      const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
      summary = {
        initiativeId: meeting.initiativeId,
        summary: String(parsed.summary ?? summary.summary),
        decisions: Array.isArray(parsed.decisions) ? parsed.decisions.map(String) : summary.decisions,
        nextSteps: Array.isArray(parsed.nextSteps) ? parsed.nextSteps.map(String) : summary.nextSteps,
        source: "ai",
      };
    } catch (e) {
      console.error("AI error (summary):", e);
    }
  }
  await repo.saveSummary(summary);
  return summary;
}

// ---------- Definición: propuestas y conflictos ----------

/** Usuario actual. En la demo es siempre el organizador; con login real, salir de context.user. */
export const currentUser = () => ME;

const parseJson = <T>(raw: string): T => JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as T;

/**
 * Revisa un texto contra las reglas de negocio: heurística siempre (determinística)
 * y, si el AI Gateway está activo, también el modelo. Se combinan sin duplicar reglas.
 */
export async function checkConflicts(text: string): Promise<RuleConflict[]> {
  const rules = await repo.listRulesWithHeuristics();
  const found = checkHeuristics(text, rules);
  if (aiEnabled()) {
    try {
      const raw = await complete(conflictSystemPrompt(rules.map(toPublicRule)), `Proposed decision: ${text}`, 300);
      const { conflicts } = parseJson<{ conflicts: RuleConflict[] }>(raw);
      const valid = new Set(rules.map((r) => r.id));
      for (const c of conflicts ?? [])
        if (valid.has(c.ruleId) && !found.some((f) => f.ruleId === c.ruleId)) found.push({ ruleId: c.ruleId, reason: String(c.reason) });
    } catch (e) {
      console.error("AI error (conflicts):", e);
    }
  }
  return found;
}

/** Una persona propone una decisión; los agentes la revisan contra sus reglas. */
export async function proposeByPerson(meeting: MeetingDetail, text: string): Promise<Decision> {
  return repo.insertDecision({
    initiativeId: meeting.initiativeId,
    meetingId: meeting.id,
    meetingTitle: meeting.title,
    text,
    proposedBy: currentUser().name,
    proposedByAgent: false,
    rules: [],
    conflicts: await checkConflicts(text),
  });
}

/** Un agente propone una decisión de su dominio, basada en sus reglas. */
export async function proposeByAgent(meeting: MeetingDetail, agentId: string): Promise<Decision> {
  const [agents, rules, def] = await Promise.all([repo.listAgents(), repo.listRules(), repo.getDefinition(meeting.initiativeId)]);
  const agent = agents.find((a) => a.id === agentId);
  if (!agent || !meeting.agentIds.includes(agentId)) throw new Error("That agent isn't in this meeting");
  const existing = def?.decisions.map((d) => d.text) ?? [];

  let proposal = mockProposal(agent, meeting.initiative, existing, rules);
  if (aiEnabled()) {
    try {
      const related = await repo.relatedMeetings(meeting.initiativeId, meeting.startsAt);
      const context = [
        meetingContext(meeting, agents, related, def),
        existing.length ? `Existing decisions:\n${existing.map((t) => `- ${t}`).join("\n")}` : "",
        PROPOSAL_INSTRUCTIONS,
      ].filter(Boolean).join("\n\n");
      const raw = await complete(agentSystemPrompt(agent, rulesFor(rules, agent.id)), context, 300);
      const parsed = parseJson<{ text: string; ruleIds?: string[] }>(raw);
      if (parsed.text)
        proposal = {
          text: stripCitations(String(parsed.text)),
          rules: (parsed.ruleIds ?? []).map((id) => ruleRef(rules, id)).filter((r): r is NonNullable<typeof r> => !!r),
        };
    } catch (e) {
      console.error(`AI error (proposal ${agent.id}):`, e);
    }
  }

  return repo.insertDecision({
    initiativeId: meeting.initiativeId,
    meetingId: meeting.id,
    meetingTitle: meeting.title,
    text: proposal.text,
    proposedBy: agent.id,
    proposedByAgent: true,
    rules: proposal.rules,
    conflicts: await checkConflicts(proposal.text),
  });
}
