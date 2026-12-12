// Tipos compartidos entre el frontend (src/) y las funciones de Netlify (netlify/).

export type AgentId = string;

export interface Agent {
  id: AgentId;
  name: string;
  area: "tech" | "finance" | "business" | (string & {});
  color: string; // color principal del agente
  tint: string; // fondo suave del agente
  description: string;
}

export interface Initiative {
  id: string;
  name: string;
  description: string;
  lastDecision: string | null;
}

/** A real person: team member from the directory or an invited guest. */
export interface Participant {
  name: string;
  email: string;
  initials: string;
  role?: string;
}

/** Lo que necesita la grilla semanal. */
export interface MeetingSummary {
  id: string;
  title: string;
  initiativeId: string;
  initiativeName: string;
  startsAt: string; // ISO
  endsAt: string; // ISO
  agentIds: AgentId[];
  minutesSentAt: string | null;
  openObjectives: number;
  hasInsights: boolean;
}

export interface MeetingItem {
  id: string;
  kind: "prep" | "objective";
  text: string;
  agentId: AgentId | null;
  done: boolean;
}

/** Estado de un agente dentro de una reunión: el contexto que lleva y lo que propone. */
export interface AgentInsight {
  agentId: AgentId;
  status: string; // "Escuchando", "2 sugerencias nuevas", ...
  insight: string | null;
  actions: string[];
  contextDocs: number;
}

/** Exactamente lo que recibió el agente para dar una respuesta (para revisar y ajustar prompts). */
export interface AgentTrace {
  system: string; // rol + reglas de negocio de su dominio
  user: string; // contexto armado + pregunta
  source: "ai" | "mock"; // "mock": no se llamó al modelo; este es el contexto que recibiría
  model: string | null;
}

export interface QA {
  id: string;
  agentId: AgentId;
  question: string;
  answer: string;
  createdAt: string;
  trace?: AgentTrace;
}

export interface MeetingDetail extends MeetingSummary {
  meetingUrl: string;
  organizerEmail: string; // solo el organizador aprueba o descarta decisiones
  decisions: Decision[]; // decisiones surgidas en esta reunión
  questions: OpenQuestion[]; // preguntas abiertas en esta reunión
  project: { phase: Phase; ready: boolean; blockers: number };
  participants: Participant[];
  items: MeetingItem[];
  insights: AgentInsight[];
  initiative: Initiative & { meetingIndex: number; meetingTotal: number };
  minutes: string | null;
  conversation: QA[];
}

export interface InitiativeSummary {
  initiativeId: string;
  summary: string;
  decisions: string[];
  nextSteps: string[];
  source: "ai" | "mock";
}

export interface WeekData {
  start: string; // ISO del lunes 00:00 local
  meetings: MeetingSummary[];
  agents: Agent[];
  initiatives: Initiative[];
  rules: BusinessRule[];
}

export interface NewMeetingInput {
  title: string;
  initiativeId: string;
  startsAt: string;
  endsAt: string;
  agentIds: AgentId[];
  participants: Participant[];
  objectives: string[];
  prep?: { agentId: AgentId | null; text: string }[]; // puntos previos (p. ej. al confirmar una sugerencia)
}

// ---------- Definición (fase de análisis del proyecto) ----------
// Una "initiative" es el proyecto. Las meetings alimentan su definición:
// alcance, decisiones y preguntas abiertas. Los agentes proponen; el organizador decide.

/** Regla de negocio de un dominio (los agentes son por dominio y comparten sus reglas entre proyectos). */
export interface BusinessRule {
  id: string; // "FIN-01"
  agentId: AgentId; // dominio
  statement: string;
  source: string;
  owner: string;
  version: number;
}

export interface RuleRef {
  id: string;
  version: number;
}

export interface RuleConflict {
  ruleId: string;
  reason: string;
}

export type DecisionStatus = "proposed" | "approved" | "discarded";

export interface Decision {
  id: string;
  initiativeId: string;
  meetingId: string | null;
  meetingTitle: string | null;
  text: string;
  proposedBy: string; // agentId o nombre de la persona
  proposedByAgent: boolean;
  rules: RuleRef[]; // reglas citadas, con la versión vigente al proponer
  conflicts: RuleConflict[];
  status: DecisionStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface OpenQuestion {
  id: string;
  initiativeId: string;
  meetingId: string | null;
  text: string;
  raisedBy: string;
  raisedByAgent: boolean;
  blocking: boolean;
  resolvedAt: string | null;
  resolution: string | null;
}

export interface ScopeItem {
  id: string;
  text: string;
  inScope: boolean;
}

export type Phase = "definition" | "planning";

export interface ReadinessCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  agentId?: AgentId;
}

export interface Readiness {
  ready: boolean;
  blockers: number;
  checks: ReadinessCheck[];
}

export interface Definition {
  initiative: Initiative;
  phase: Phase;
  organizerEmail: string; // organizador del proyecto: aprueba alcance y pase a planificación
  scopeApprovedAt: string | null;
  scope: ScopeItem[];
  decisions: Decision[];
  questions: OpenQuestion[];
  agentIds: AgentId[]; // dominios involucrados (agentes de sus reuniones)
  readiness: Readiness;
}

// ---------- Reuniones sugeridas ----------
// Al terminar la semana, los agentes sugieren un follow-up por proyecto para la
// semana próxima, armado con los puntos que quedaron pendientes.

export type PendingKind = "question" | "conflict" | "decision" | "goal";

export interface PendingItem {
  kind: PendingKind;
  text: string;
  sourceMeetingId: string | null;
  sourceMeetingTitle: string | null;
  agentId: AgentId | null; // agente que lo levantó o al que le toca
  blocking?: boolean;
  ruleIds?: string[];
}

export interface SuggestionAgendaItem {
  text: string;
  agentId: AgentId | null; // agente que lleva ese punto
}

export interface MeetingSuggestion {
  id: string;
  initiativeId: string;
  initiativeName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  shifted: boolean; // se corrió del horario original porque chocaba
  originMeetingId: string;
  originTitle: string;
  originStartsAt: string;
  basedOn: string[]; // reuniones de la semana con pendientes
  organizerEmail: string;
  participants: Participant[];
  agentIds: AgentId[];
  agenda: SuggestionAgendaItem[];
  pending: PendingItem[];
  rationale: string;
  source: "ai" | "mock";
}
