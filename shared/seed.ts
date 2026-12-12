// Datos de demo. Se generan relativos a la semana actual para que la demo
// siempre muestre "esta semana". Los usa el modo mock (en el navegador) y
// también el backend para sembrar Netlify Database (POST /api/demo/reset).

import type { Agent, AgentInsight, Decision, Initiative, MeetingItem, OpenQuestion, Participant, Phase, QA, ScopeItem } from "./types";
import { RULES, checkHeuristics, type SeedRule } from "./rules";

export const AGENTS: Agent[] = [
  { id: "tech", name: "Tech Agent", area: "tech", color: "#2D5B8A", tint: "#E3ECF5", description: "Architecture and roadmap" },
  { id: "finance", name: "Finance Agent", area: "finance", color: "#B07A16", tint: "#F6EDDB", description: "Budget, costs, forecast" },
  { id: "business", name: "Business Agent", area: "business", color: "#8A3F5C", tint: "#F3E4EA", description: "Market, customers, OKRs" },
];

/** Instrucciones de sistema de cada agente para el modelo (AI Gateway). */
export const AGENT_PERSONAS: Record<string, string> = {
  tech:
    "You are the Oatmeet Tech Agent. You represent engineering in meetings: architecture, roadmap, technical debt, implementation risks and effort estimates.",
  finance:
    "You are the Oatmeet Finance Agent. You represent finance: budget, margins, costs, forecast and the financial impact of every decision.",
  business:
    "You are the Oatmeet Business Agent. You represent the business: market, competitors, customers, positioning and OKRs.",
};

export const INITIATIVES: Initiative[] = [
  { id: "pricing-2027", name: "Pricing 2027", description: "New plans for small businesses", lastDecision: "Retire the Starter plan" },
  { id: "app-v3", name: "Mobile App v3", description: "Full redesign of the mobile app", lastDecision: "Launch a closed beta in January" },
  { id: "pagos-2027", name: "Payments 2027", description: "New checkout and public payments API", lastDecision: "Use a single payment provider" },
  { id: "latam", name: "LATAM Expansion", description: "Entering Mexico and Colombia", lastDecision: "Prioritize Mexico in Q1" },
  { id: "plan-anual", name: "Annual Plan", description: "2027 budget and forecast", lastDecision: null },
  { id: "plataforma", name: "Platform", description: "Reliability and incidents", lastDecision: "Weekly on-call rotation" },
  { id: "equipo", name: "Team", description: "1:1s and team growth", lastDecision: null },
  { id: "serie-a", name: "Series A", description: "Fundraising", lastDecision: "Close the round before March" },
];

/** Directorio del equipo: las personas reales que se pueden invitar a una reunión. */
export const DIRECTORY: Participant[] = [
  { name: "Joaquín Solís", email: "joaquin@oatmeet.demo", initials: "JS", role: "Product Lead" },
  { name: "Lucía Méndez", email: "lucia@oatmeet.demo", initials: "LM", role: "Head of Finance" },
  { name: "Tomás Rivas", email: "tomas@oatmeet.demo", initials: "TR", role: "Engineering Manager" },
  { name: "Ana Paz", email: "ana@oatmeet.demo", initials: "AP", role: "Head of Sales" },
  { name: "Diego Ferro", email: "diego@oatmeet.demo", initials: "DF", role: "Staff Engineer" },
  { name: "Valentina Ruiz", email: "valentina@oatmeet.demo", initials: "VR", role: "Product Designer" },
  { name: "Martín Correa", email: "martin@oatmeet.demo", initials: "MC", role: "CEO" },
  { name: "Sofía Herrera", email: "sofia@oatmeet.demo", initials: "SH", role: "Customer Success" },
  { name: "Nicolás Bravo", email: "nicolas@oatmeet.demo", initials: "NB", role: "Data Analyst" },
  { name: "Camila Ortiz", email: "camila@oatmeet.demo", initials: "CO", role: "Marketing Manager" },
];

/** El usuario de la demo (organizador de las reuniones). */
export const ME = DIRECTORY[0];
const PEOPLE = DIRECTORY;

export interface StoredMeeting {
  id: string;
  title: string;
  initiativeId: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string;
  participants: Participant[];
  organizerEmail: string;
  agentIds: string[];
  insights: AgentInsight[];
  items: MeetingItem[];
  minutes: string | null;
  minutesSentAt: string | null;
  conversation: QA[];
}

/** Definición de un proyecto (iniciativa). */
export interface StoredDefinition {
  initiativeId: string;
  phase: Phase;
  organizerEmail: string;
  scopeApprovedAt: string | null;
  scope: ScopeItem[];
  decisions: Decision[];
  questions: OpenQuestion[];
}

export interface SeedStore {
  agents: Agent[];
  initiatives: Initiative[];
  meetings: StoredMeeting[];
  rules: SeedRule[];
  definitions: StoredDefinition[];
}

interface SeedDef {
  key: string;
  title: string;
  initiativeId: string;
  day: number; // 0 = lunes
  start: string;
  end: string;
  startDate?: Date; // horario exacto (pisa day/start/end)
  endDate?: Date;
  agents: string[];
  people: number;
  organizer?: string; // email; por defecto el usuario de la demo
  prep?: [string, string][]; // [agentId, texto]
  objectives?: [string, boolean][];
  insights?: Partial<Record<string, Omit<AgentInsight, "agentId">>>;
  minutesSent?: boolean;
}

/** Lunes 00:00 (hora local del navegador) de la semana de `d`. */
export function startOfWeek(d: Date): Date {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7;
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - day);
  return x;
}

/**
 * Genera la demo. `utcOffsetMin` es la zona horaria del usuario (minutos a sumar a UTC,
 * p. ej. -180 para Argentina): así el servidor, que corre en UTC, siembra los mismos
 * horarios que vería el usuario.
 */
export function buildSeed(now = new Date(), utcOffsetMin = -now.getTimezoneOffset()): SeedStore {
  const shift = utcOffsetMin * 60000;
  const local = new Date(now.getTime() + shift); // "hora local" leída con getUTC*
  const weekday = (local.getUTCDay() + 6) % 7;
  const mondayLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - weekday);
  const at = (day: number, t: string) => {
    const [h, m] = t.split(":").map(Number);
    return new Date(mondayLocal + day * 86400000 + (h * 60 + m) * 60000 - shift);
  };
  const hhmm = (d: Date) => {
    const l = new Date(d.getTime() + shift);
    return `${String(l.getUTCHours()).padStart(2, "0")}:${String(l.getUTCMinutes()).padStart(2, "0")}`;
  };
  const today = weekday <= 4 ? weekday : 4;

  // La reunión destacada ("Revisión pricing Q1") siempre queda como la próxima de hoy.
  let featuredStart = at(today, "16:45");
  if (weekday === today && now > featuredStart) {
    const q = 15 * 60000;
    featuredStart = new Date(Math.ceil((now.getTime() + 60000) / q) * q);
  }
  const featuredEnd = new Date(featuredStart.getTime() + 45 * 60000);

  const defs: SeedDef[] = [
    { key: "lun-daily", title: "Product daily", initiativeId: "app-v3", day: 0, start: "09:30", end: "10:00", agents: ["tech"], people: 4 },
    { key: "lun-kickoff", title: "Checkout kickoff", initiativeId: "pagos-2027", day: 0, start: "11:00", end: "12:00", agents: ["tech", "finance", "business"], people: 5 },
    { key: "lun-ventas", title: "Sales sync", initiativeId: "latam", day: 0, start: "15:00", end: "15:45", agents: ["business"], people: 3 },
    { key: "mar-presupuesto", title: "Q1 budget close", initiativeId: "plan-anual", day: 1, start: "10:00", end: "11:00", agents: ["finance", "business"], people: 4 },
    { key: "mar-incidentes", title: "Incident review", initiativeId: "plataforma", day: 1, start: "15:30", end: "16:00", agents: ["tech"], people: 3 },
    { key: "mar-1a1", title: "1:1 with Lucía", initiativeId: "equipo", day: 1, start: "17:00", end: "17:30", agents: ["business"], people: 2, organizer: "lucia@oatmeet.demo" },
    { key: "mie-daily", title: "Product daily", initiativeId: "app-v3", day: 2, start: "09:30", end: "10:00", agents: ["tech"], people: 4 },
    { key: "mie-demo", title: "Investor demo", initiativeId: "serie-a", day: 2, start: "11:30", end: "12:30", agents: ["finance", "business"], people: 3, organizer: "martin@oatmeet.demo" },
    { key: "mie-api", title: "Public API design", initiativeId: "pagos-2027", day: 2, start: "16:00", end: "17:00", agents: ["tech"], people: 3 },
    // Superposición a propósito, para mostrar cómo se ven dos reuniones a la vez.
    { key: "mie-design", title: "Design review", initiativeId: "pagos-2027", day: 2, start: "16:30", end: "17:15", agents: ["business"], people: 3 },
    { key: "vie-daily", title: "Product daily", initiativeId: "app-v3", day: 4, start: "09:30", end: "10:00", agents: ["tech"], people: 4 },
    { key: "vie-retro", title: "Sprint retro", initiativeId: "app-v3", day: 4, start: "15:00", end: "16:00", agents: ["tech", "business"], people: 5 },
    { key: "vie-forecast", title: "Monthly forecast", initiativeId: "plan-anual", day: 4, start: "16:30", end: "17:00", agents: ["finance"], people: 3 },
  ].filter((d) => d.day !== today) as SeedDef[]; // el día de hoy usa su propia agenda (abajo)

  // Reuniones de hoy (como en el diseño): daily, workshop y la destacada.
  defs.push(
    {
      key: "hoy-daily", title: "Product daily", initiativeId: "app-v3", day: today, start: "09:30", end: "10:00",
      agents: ["tech"], people: 4, minutesSent: true,
    },
    {
      key: "hoy-workshop", title: "2027 roadmap workshop", initiativeId: "app-v3", day: today, start: "12:00", end: "14:45",
      agents: ["tech", "business"], people: 5,
      objectives: [["Prioritize the top 5 H1 epics", true], ["Assign an owner to each epic", false], ["Agree on a beta date", false]],
    },
    {
      key: "hoy-pricing", title: "Q1 pricing review", initiativeId: "pricing-2027", day: today,
      start: hhmm(featuredStart), end: hhmm(featuredEnd), startDate: featuredStart, endDate: featuredEnd, agents: ["finance", "business", "tech"], people: 5,
      prep: [
        ["finance", "Gross margin on the Pro plan dropped to 61% after infrastructure costs went up."],
        ["business", "3 of our 5 direct competitors raised prices in November; none lost visible market share."],
        ["tech", "Changing the plan means migrating 1,200 accounts; estimated at 2 sprints."],
      ],
      objectives: [
        ["Validate last quarter's churn data", true],
        ["Decide the final Pro plan price", false],
        ["Set the date to notify customers", false],
      ],
      insights: {
        finance: {
          status: "Context: 12 docs · 4 meetings",
          insight: "Raising Pro to $24 keeps margin at 68% even if churn rises 2 pts.",
          actions: ["Show margin", "Run scenario"],
          contextDocs: 12,
        },
        business: { status: "2 new suggestions", insight: "Announcing the increase together with the new reporting feature lowers churn risk.", actions: ["Compare competitors", "Customer message"], contextDocs: 8 },
        tech: { status: "Listening", insight: null, actions: ["Migration plan"], contextDocs: 5 },
      },
    },
  );

  const meetings: StoredMeeting[] = defs.map((d, i) => {
    const initiative = INITIATIVES.find((x) => x.id === d.initiativeId)!;
    const startsAt = d.startDate ?? at(d.day, d.start);
    const endsAt = d.endDate ?? at(d.day, d.end);
    const prep = d.prep ?? defaultPrep(d, initiative);
    const objectives = d.objectives ?? defaultObjectives(d, initiative, endsAt < now);
    return {
      id: `m-${d.key}`,
      title: d.title,
      initiativeId: d.initiativeId,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      meetingUrl: `https://meet.oatmeet.demo/${d.key}`,
      participants: d.organizer && !PEOPLE.slice(0, d.people).some((p) => p.email === d.organizer)
        ? [...PEOPLE.slice(0, d.people - 1), PEOPLE.find((p) => p.email === d.organizer)!]
        : PEOPLE.slice(0, d.people),
      organizerEmail: d.organizer ?? ME.email,
      agentIds: d.agents,
      insights: d.agents.map((agentId) => ({
        agentId,
        status: "Listening",
        insight: null,
        actions: [],
        contextDocs: 3,
        ...(d.insights?.[agentId] ?? {}),
      })),
      items: [
        ...prep.map(([agentId, text], p) => ({ id: `i-${i}-p${p}`, kind: "prep" as const, text, agentId, done: false })),
        ...objectives.map(([text, done], o) => ({ id: `i-${i}-o${o}`, kind: "objective" as const, text, agentId: null, done })),
      ],
      minutes: null,
      minutesSentAt: d.minutesSent || d.day < today ? endsAt.toISOString() : null,
      conversation: [],
    };
  });

  meetings.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return { agents: AGENTS, initiatives: INITIATIVES, meetings, rules: RULES, definitions: buildDefinitions(meetings, now) };
}

function defaultPrep(d: SeedDef, initiative: Initiative): [string, string][] {
  const lines: Record<string, string> = {
    tech: `3 open ${initiative.name} tickets are blocking the next release.`,
    finance: `${initiative.name} spend is 8% under budget this month.`,
    business: `Two key accounts asked about ${initiative.name} progress this week.`,
  };
  return d.agents.map((a) => [a, lines[a] ?? `Updated context for ${initiative.name}.`]);
}

function defaultObjectives(d: SeedDef, initiative: Initiative, past: boolean): [string, boolean][] {
  return [
    [`Review ${initiative.name} progress`, past],
    ["Agree on next steps and owners", past],
  ];
}

// ---------- Definiciones de ejemplo ----------

function buildDefinitions(meetings: StoredMeeting[], now: Date): StoredDefinition[] {
  const meeting = (key: string) => meetings.find((m) => m.id === `m-${key}`);
  const ago = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();
  const pricing = meeting("hoy-pricing");
  const workshop = meeting("hoy-workshop");

  const decision = (d: Partial<Decision> & Pick<Decision, "id" | "initiativeId" | "text" | "proposedBy" | "proposedByAgent">): Decision => ({
    meetingId: null,
    meetingTitle: null,
    rules: [],
    status: "proposed",
    decidedBy: null,
    decidedAt: null,
    createdAt: ago(1),
    ...d,
    conflicts: d.conflicts ?? checkHeuristics(d.text, RULES),
  });

  const defs: StoredDefinition[] = INITIATIVES.map((i) => ({
    initiativeId: i.id,
    phase: "definition",
    organizerEmail: ME.email,
    scopeApprovedAt: null,
    scope: [],
    decisions: [],
    questions: [],
  }));
  const def = (id: string) => defs.find((d) => d.initiativeId === id)!;

  // Pricing 2027: en plena definición, con trabajo pendiente.
  Object.assign(def("pricing-2027"), {
    scope: [
      { id: "s-p1", text: "New Pro and Business plans for small businesses", inScope: true },
      { id: "s-p2", text: "Migration of existing Starter accounts", inScope: true },
      { id: "s-p3", text: "Customer communication plan", inScope: true },
      { id: "s-p4", text: "Enterprise contracts (they keep their price until renewal)", inScope: false },
      { id: "s-p5", text: "Changes to the free trial", inScope: false },
    ],
    decisions: [
      decision({ id: "d-p1", initiativeId: "pricing-2027", text: "Retire the Starter plan", proposedBy: "business", proposedByAgent: true,
        rules: [{ id: "BUS-01", version: 1 }], status: "approved", decidedBy: ME.name, decidedAt: ago(7), createdAt: ago(8), meetingTitle: "Pricing kickoff" }),
      decision({ id: "d-p2", initiativeId: "pricing-2027", meetingId: pricing?.id ?? null, meetingTitle: pricing?.title ?? null,
        text: "Raise the Pro plan to $24/month from the next billing cycle", proposedBy: "finance", proposedByAgent: true,
        rules: [{ id: "FIN-01", version: 2 }, { id: "FIN-03", version: 1 }] }),
      decision({ id: "d-p3", initiativeId: "pricing-2027", meetingId: pricing?.id ?? null, meetingTitle: pricing?.title ?? null,
        text: "Give migrated Starter accounts 20% off for their first 3 months", proposedBy: "Ana Paz", proposedByAgent: false }),
    ],
    questions: [
      { id: "q-p1", initiativeId: "pricing-2027", meetingId: pricing?.id ?? null, text: "Do enterprise customers on the Pro plan keep their current price?",
        raisedBy: "business", raisedByAgent: true, blocking: true, resolvedAt: null, resolution: null },
      { id: "q-p2", initiativeId: "pricing-2027", meetingId: pricing?.id ?? null, text: "Which reporting features ship with the new plans?",
        raisedBy: "Tomás Rivas", raisedByAgent: false, blocking: false, resolvedAt: null, resolution: null },
    ],
  });

  // App móvil v3: definición cerrada, lista para planificar.
  Object.assign(def("app-v3"), {
    scopeApprovedAt: ago(3),
    scope: [
      { id: "s-a1", text: "Redesigned home, calendar and meeting screens", inScope: true },
      { id: "s-a2", text: "Offline mode for meeting notes", inScope: true },
      { id: "s-a3", text: "Tablet layouts", inScope: false },
    ],
    decisions: [
      decision({ id: "d-a1", initiativeId: "app-v3", meetingId: workshop?.id ?? null, meetingTitle: workshop?.title ?? null,
        text: "Launch a closed beta in January with 50 customers", proposedBy: "business", proposedByAgent: true,
        rules: [{ id: "BUS-03", version: 1 }], status: "approved", decidedBy: ME.name, decidedAt: ago(1) }),
      decision({ id: "d-a2", initiativeId: "app-v3", meetingId: workshop?.id ?? null, meetingTitle: workshop?.title ?? null,
        text: "Ship the new navigation behind a feature flag with rollback", proposedBy: "tech", proposedByAgent: true,
        rules: [{ id: "TECH-01", version: 3 }], status: "approved", decidedBy: ME.name, decidedAt: ago(1) }),
    ],
    questions: [
      { id: "q-a1", initiativeId: "app-v3", meetingId: workshop?.id ?? null, text: "Do we support Android 11?", raisedBy: "tech", raisedByAgent: true,
        blocking: true, resolvedAt: ago(1), resolution: "Yes, Android 11 and later." },
    ],
  });

  return defs;
}
