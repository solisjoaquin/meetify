// Implementación real: llama a la Netlify Function /api (Netlify Database + AI Gateway).

import type { DataSource } from "./source";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error ?? `Request failed (${res.status})`);
  return payload as T;
}

const post = (body?: unknown): RequestInit => ({ method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const tz = () => -new Date().getTimezoneOffset();

export const httpSource: DataSource = {
  kind: "netlify",
  getWeek: (start) => call(`/week?start=${encodeURIComponent(start.toISOString())}&tz=${tz()}`),
  listPeople: () => call(`/people`),
  getMeeting: (id) => call(`/meetings/${id}`),
  createMeeting: (input) => call(`/meetings`, post(input)),
  setItemDone: (id, itemId, done) => call(`/meetings/${id}/items/${itemId}`, { method: "PATCH", body: JSON.stringify({ done }) }),
  addAgent: (id, agentId) => call(`/meetings/${id}/agents`, post({ agentId })),
  removeAgent: (id, agentId) => call(`/meetings/${id}/agents/${agentId}`, { method: "DELETE" }),
  ask: (id, question, agentIds) => call(`/meetings/${id}/ask`, post({ question, agentIds })),
  previewContext: (id, agentId) => call(`/meetings/${id}/agents/${agentId}/context`),
  draftMinutes: async (id) => (await call<{ minutes: string }>(`/meetings/${id}/minutes/draft`, post())).minutes,
  sendMinutes: (id, minutes) => call(`/meetings/${id}/minutes/send`, post({ minutes })),
  initiativeSummary: (id, refresh) => call(`/meetings/${id}/initiative-summary${refresh ? "?refresh=1" : ""}`),
  getDefinition: (id) => call(`/projects/${id}/definition`),
  proposeDecision: (meetingId, text) => call(`/meetings/${meetingId}/decisions`, post({ text })),
  agentPropose: (meetingId, agentId) => call(`/meetings/${meetingId}/agents/${agentId}/propose`, post()),
  reviewDecision: (id, status) => call(`/decisions/${id}/review`, post({ status })),
  addQuestion: (meetingId, text, blocking) => call(`/meetings/${meetingId}/questions`, post({ text, blocking })),
  resolveQuestion: (id, resolution) => call(`/questions/${id}/resolve`, post({ resolution })),
  addScopeItem: (id, text, inScope) => call(`/projects/${id}/scope`, post({ text, inScope })),
  approveScope: (id) => call(`/projects/${id}/scope/approve`, post()),
  startPlanning: (id) => call(`/projects/${id}/phase`, post({ phase: "planning" })),
  getSuggestions: (weekStart) => call(`/suggestions?week=${encodeURIComponent(weekStart.toISOString())}&tz=${tz()}`),
  confirmSuggestion: (id) => call(`/suggestions/${id}/confirm`, post()),
  dismissSuggestion: async (id) => {
    await call(`/suggestions/${id}/dismiss`, post());
  },
  resetDemo: async () => {
    await call(`/demo/reset`, post({ tz: tz() }));
  },
};
