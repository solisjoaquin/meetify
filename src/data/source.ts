// Contrato único de datos del frontend. La UI solo habla con `DataSource`;
// cambiar de mock a Netlify es cambiar VITE_DATA_SOURCE, sin tocar componentes.

import type { AgentTrace, Decision, Definition, MeetingSuggestion, InitiativeSummary, MeetingDetail, NewMeetingInput, OpenQuestion, Participant, QA, WeekData } from "../../shared/types";
import { httpSource } from "./httpSource";
import { mockSource } from "./mockSource";

export interface DataSource {
  readonly kind: "mock" | "netlify";
  getWeek(start: Date): Promise<WeekData>;
  listPeople(): Promise<Participant[]>;
  getMeeting(id: string): Promise<MeetingDetail>;
  createMeeting(input: NewMeetingInput): Promise<MeetingDetail>;
  setItemDone(meetingId: string, itemId: string, done: boolean): Promise<MeetingDetail>;
  addAgent(meetingId: string, agentId: string): Promise<MeetingDetail>;
  removeAgent(meetingId: string, agentId: string): Promise<MeetingDetail>;
  ask(meetingId: string, question: string, agentIds?: string[]): Promise<QA[]>;
  /** Lo que recibiría el agente si le preguntás ahora (rol, reglas y contexto). */
  previewContext(meetingId: string, agentId: string): Promise<AgentTrace>;
  draftMinutes(meetingId: string): Promise<string>;
  sendMinutes(meetingId: string, minutes: string): Promise<{ sentTo: string[] }>;
  initiativeSummary(meetingId: string, refresh?: boolean): Promise<InitiativeSummary>;
  // Definición del proyecto: los agentes proponen, el organizador decide.
  getDefinition(initiativeId: string): Promise<Definition>;
  proposeDecision(meetingId: string, text: string): Promise<Decision>;
  agentPropose(meetingId: string, agentId: string): Promise<Decision>;
  reviewDecision(decisionId: string, status: "approved" | "discarded"): Promise<Decision>;
  addQuestion(meetingId: string, text: string, blocking: boolean): Promise<OpenQuestion>;
  resolveQuestion(questionId: string, resolution: string): Promise<OpenQuestion>;
  addScopeItem(initiativeId: string, text: string, inScope: boolean): Promise<Definition>;
  approveScope(initiativeId: string): Promise<Definition>;
  startPlanning(initiativeId: string): Promise<Definition>;
  // Reuniones sugeridas para la semana próxima (a partir de los pendientes de esta semana).
  getSuggestions(weekStart: Date): Promise<MeetingSuggestion[]>;
  confirmSuggestion(id: string): Promise<MeetingDetail>;
  dismissSuggestion(id: string): Promise<void>;
  resetDemo(): Promise<void>;
}

export const data: DataSource = import.meta.env.VITE_DATA_SOURCE === "netlify" ? httpSource : mockSource;
