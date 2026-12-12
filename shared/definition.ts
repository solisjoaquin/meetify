// Lógica de la fase de definición, compartida por el modo mock y el backend.

import type { Agent, BusinessRule, Decision, Initiative, OpenQuestion, Readiness, ReadinessCheck, ScopeItem } from "./types";
import { citedRuleIds, ruleRef } from "./rules";

interface ReadinessInput {
  scope: ScopeItem[];
  scopeApprovedAt: string | null;
  decisions: Decision[];
  questions: OpenQuestion[];
  agentIds: string[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Filtro para pasar de definición a planificación:
 * alcance aprobado, sin preguntas bloqueantes, decisiones revisadas y
 * visto bueno de cada agente de dominio (ningún conflicto con sus reglas).
 */
export function computeReadiness(input: ReadinessInput, agents: Agent[], rules: BusinessRule[]): Readiness {
  const blocking = input.questions.filter((q) => q.blocking && !q.resolvedAt);
  const pending = input.decisions.filter((d) => d.status === "proposed");
  const live = input.decisions.filter((d) => d.status !== "discarded");

  const checks: ReadinessCheck[] = [
    {
      id: "scope",
      label: "Scope approved by the organizer",
      ok: !!input.scopeApprovedAt && input.scope.length > 0,
      detail: input.scope.length === 0 ? "No scope items yet" : input.scopeApprovedAt ? "Approved" : "Waiting for approval",
    },
    {
      id: "questions",
      label: "No blocking open questions",
      ok: blocking.length === 0,
      detail: blocking.length ? plural(blocking.length, "blocking question") : "All clear",
    },
    {
      id: "decisions",
      label: "Every proposed decision reviewed",
      ok: pending.length === 0,
      detail: pending.length ? `${plural(pending.length, "decision")} awaiting review` : "All reviewed",
    },
    ...input.agentIds.map((agentId): ReadinessCheck => {
      const agent = agents.find((a) => a.id === agentId);
      const domainRules = new Set(rules.filter((r) => r.agentId === agentId).map((r) => r.id));
      const conflicts = live.flatMap((d) => d.conflicts).filter((c) => domainRules.has(c.ruleId));
      return {
        id: `agent-${agentId}`,
        agentId,
        label: `${agent?.name ?? agentId} sign-off`,
        ok: conflicts.length === 0,
        detail: conflicts.length ? `Conflicts with ${[...new Set(conflicts.map((c) => c.ruleId))].join(", ")}` : "No rule conflicts",
      };
    }),
  ];
  const blockers = checks.filter((c) => !c.ok).length;
  return { ready: blockers === 0, blockers, checks };
}

/** Propuestas de ejemplo de cada agente (modo mock y respaldo sin IA). */
export function mockProposal(agent: Agent, initiative: Initiative, existing: string[], rules: BusinessRule[]) {
  const pricing = initiative.id === "pricing-2027";
  const byArea: Record<string, string[]> = {
    finance: pricing
      ? ["Raise the Pro plan to $24/month from the next billing cycle [FIN-01] [FIN-03]", "Keep migrated Starter accounts at a 10% discount for 3 months [FIN-02]"]
      : [`Cap ${initiative.name} spend at the approved Q1 budget [FIN-01]`, `Review ${initiative.name} costs monthly against forecast [FIN-03]`],
    business: pricing
      ? ["Notify customers 30 days before the new price applies [BUS-01]", "Announce the change together with the new reporting feature [BUS-03]"]
      : [`Validate ${initiative.name} with 3 key accounts before launch [BUS-03]`, `Share ${initiative.name} progress with sales every two weeks [BUS-01]`],
    tech: pricing
      ? ["Migrate the 1,200 Starter accounts behind a feature flag over 2 sprints [TECH-01]", "Release the new plans in the first week of the quarter [TECH-02]"]
      : [`Ship ${initiative.name} behind a feature flag with rollback [TECH-01]`, `Keep the current ${initiative.name} API version alive for 12 months [TECH-03]`],
  };
  const options = byArea[agent.area] ?? [`Agree on next steps for ${initiative.name}`];
  const raw = options.find((o) => !existing.includes(stripCitations(o))) ?? options[0];
  return {
    text: stripCitations(raw),
    rules: citedRuleIds(raw).map((id) => ruleRef(rules, id)).filter((r): r is NonNullable<typeof r> => !!r),
  };
}

export const stripCitations = (text: string) => text.replace(/\s*\[(?:FIN|BUS|TECH)-\d{2}\]/g, "").trim();
