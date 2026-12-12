// Reglas de negocio de ejemplo, por dominio.
// Cada regla puede traer una "heurística": un chequeo simple que detecta conflictos
// sin IA. En modo Netlify, el agente del dominio además revisa con el modelo
// (netlify/lib/agents.ts) y se combinan ambos resultados.

import type { BusinessRule, RuleConflict, RuleRef } from "./types";

export type Heuristic =
  | { kind: "minPrice"; keyword: string; min: number }
  | { kind: "maxDiscount"; max: number }
  | { kind: "minNoticeDays"; min: number }
  | { kind: "requiresWord"; when: string; requires: string[] } // when: expresión regular
  | { kind: "forbidsCombo"; when: string[]; with: string[] };

export interface SeedRule extends BusinessRule {
  heuristic?: Heuristic;
}

export const RULES: SeedRule[] = [
  {
    id: "FIN-01", agentId: "finance", version: 2, owner: "Lucía Méndez", source: "Pricing policy 2026",
    statement: "Every paid plan must keep a gross margin of at least 60%. For the Pro plan that means a price of $22/month or more.",
    heuristic: { kind: "minPrice", keyword: "pro", min: 22 },
  },
  {
    id: "FIN-02", agentId: "finance", version: 1, owner: "Lucía Méndez", source: "Discount policy",
    statement: "Discounts above 15% need CFO approval before they're offered.",
    heuristic: { kind: "maxDiscount", max: 15 },
  },
  {
    id: "FIN-03", agentId: "finance", version: 1, owner: "Lucía Méndez", source: "Billing handbook",
    statement: "Price changes only take effect at the start of a billing cycle.",
  },
  {
    id: "BUS-01", agentId: "business", version: 1, owner: "Ana Paz", source: "Customer commitments",
    statement: "Customers get at least 30 days' notice before any price increase.",
    heuristic: { kind: "minNoticeDays", min: 30 },
  },
  {
    id: "BUS-02", agentId: "business", version: 1, owner: "Ana Paz", source: "Enterprise contracts",
    statement: "Enterprise contracts keep their current price until renewal.",
    heuristic: { kind: "forbidsCombo", when: ["enterprise"], with: ["raise", "increase", "new price", "migrate"] },
  },
  {
    id: "BUS-03", agentId: "business", version: 1, owner: "Camila Ortiz", source: "Brand guidelines",
    statement: "Every customer-facing change needs a message approved by Marketing.",
  },
  {
    id: "TECH-01", agentId: "tech", version: 3, owner: "Tomás Rivas", source: "Engineering standards",
    statement: "Data migrations run behind a feature flag with a tested rollback.",
    heuristic: { kind: "requiresWord", when: "\\bmigrat(?:e|es|ing|ion)\\b", requires: ["flag"] },
  },
  {
    id: "TECH-02", agentId: "tech", version: 1, owner: "Tomás Rivas", source: "Release calendar",
    statement: "No production releases during the last week of a quarter.",
    heuristic: { kind: "forbidsCombo", when: ["release", "launch", "deploy", "ship"], with: ["end of the quarter", "end of quarter", "last week of"] },
  },
  {
    id: "TECH-03", agentId: "tech", version: 1, owner: "Diego Ferro", source: "API guidelines",
    statement: "Public APIs stay backward compatible for at least 12 months.",
  },
];

/** Reglas públicas (sin heurística), para la UI y los prompts. */
export const toPublicRule = ({ heuristic: _h, ...rule }: SeedRule): BusinessRule => rule;

export const rulesFor = (rules: BusinessRule[], agentId: string) => rules.filter((r) => r.agentId === agentId);

export const ruleRef = (rules: BusinessRule[], id: string): RuleRef | null => {
  const r = rules.find((x) => x.id === id);
  return r ? { id: r.id, version: r.version } : null;
};

/** Ids de regla citados en un texto: "… [FIN-01]". */
export const RULE_ID = /\b(?:FIN|BUS|TECH)-\d{2}\b/g;
export const citedRuleIds = (text: string) => [...new Set(text.match(RULE_ID) ?? [])];

/** Chequeo determinístico de conflictos. */
export function checkHeuristics(text: string, rules: SeedRule[]): RuleConflict[] {
  const t = text.toLowerCase();
  const out: RuleConflict[] = [];
  for (const r of rules) {
    const h = r.heuristic;
    if (!h) continue;
    if (h.kind === "minPrice" && t.includes(h.keyword)) {
      for (const m of t.matchAll(/\$\s?(\d+(?:\.\d+)?)/g))
        if (Number(m[1]) < h.min) out.push({ ruleId: r.id, reason: `$${m[1]} is below the $${h.min} floor that keeps margin at 60%.` });
    }
    if (h.kind === "maxDiscount") {
      for (const m of t.matchAll(/(\d+)\s?%\s*(?:off|discount)/g))
        if (Number(m[1]) > h.max) out.push({ ruleId: r.id, reason: `A ${m[1]}% discount is above ${h.max}% and needs CFO approval first.` });
    }
    if (h.kind === "minNoticeDays" && /(notice|notify|announce)/.test(t)) {
      for (const m of t.matchAll(/(\d+)\s*days?/g))
        if (Number(m[1]) < h.min) out.push({ ruleId: r.id, reason: `${m[1]} days of notice is less than the required ${h.min}.` });
    }
    if (h.kind === "requiresWord" && new RegExp(h.when).test(t) && !h.requires.some((w) => t.includes(w)))
      out.push({ ruleId: r.id, reason: "The migration doesn't mention a feature flag or rollback." });
    if (h.kind === "forbidsCombo" && h.when.some((w) => t.includes(w)) && h.with.some((w) => t.includes(w)))
      out.push({ ruleId: r.id, reason: `This goes against: “${r.statement}”` });
  }
  // una sola entrada por regla
  return out.filter((c, i) => out.findIndex((x) => x.ruleId === c.ruleId) === i);
}
