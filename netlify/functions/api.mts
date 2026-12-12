// API de Oatmeet: una sola función de Netlify con un router chico.
//
//   GET    /api/health
//   GET    /api/people
//   GET    /api/week?start=<ISO lunes>&tz=<offset min>
//   POST   /api/meetings                          { NewMeetingInput }
//   GET    /api/meetings/:id
//   PATCH  /api/meetings/:id/items/:itemId        { done }
//   POST   /api/meetings/:id/agents               { agentId }
//   DELETE /api/meetings/:id/agents/:agentId
//   POST   /api/meetings/:id/ask                  { question, agentIds? }
//   POST   /api/meetings/:id/minutes/draft
//   POST   /api/meetings/:id/minutes/send         { minutes }
//   GET    /api/meetings/:id/initiative-summary?refresh=1
//   POST   /api/demo/reset                        { tz }
//
//   Definición del proyecto (los agentes proponen, el organizador decide):
//   GET    /api/rules
//   GET    /api/projects/:id/definition
//   POST   /api/projects/:id/scope                { text, inScope }
//   POST   /api/projects/:id/scope/approve
//   POST   /api/projects/:id/phase                { phase: "planning" }
//   POST   /api/meetings/:id/decisions            { text }
//   POST   /api/meetings/:id/agents/:agentId/propose
//   GET    /api/meetings/:id/agents/:agentId/context   vista previa del contexto del agente
//   POST   /api/decisions/:id/review              { status: "approved" | "discarded" }
//   POST   /api/meetings/:id/questions            { text, blocking }
//   POST   /api/questions/:id/resolve             { resolution }
//
//   Reuniones sugeridas (semana próxima, a partir de los pendientes):
//   GET    /api/suggestions?week=<ISO lunes>&tz=<offset min>
//   POST   /api/suggestions/:id/confirm
//   POST   /api/suggestions/:id/dismiss

import type { Config } from "@netlify/functions";
import type { NewMeetingInput } from "../../shared/types";
import { aiEnabled } from "../lib/ai";
import * as agents from "../lib/agents";
import * as repo from "../lib/repo";

const json = (data: unknown, status = 200) => Response.json(data, { status });
const fail = (status: number, error: string) => json({ error }, status);

async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const method = req.method;

  try {
    if (parts[0] === "health") return json({ ok: true, ai: aiEnabled() });

    if (parts[0] === "people" && method === "GET") return json(await repo.listPeople());

    if (parts[0] === "rules" && method === "GET") return json(await repo.listRules());

    if (parts[0] === "suggestions") {
      if (!parts[1] && method === "GET") {
        const week = new Date(url.searchParams.get("week") ?? "");
        if (Number.isNaN(+week)) return fail(400, "Missing week");
        return json(await agents.suggestionsForWeek(week, Number(url.searchParams.get("tz") ?? 0)));
      }
      if (parts[1] && parts[2] === "confirm" && method === "POST") return json(await agents.confirmSuggestion(parts[1]), 201);
      if (parts[1] && parts[2] === "dismiss" && method === "POST") {
        await agents.dismissSuggestion(parts[1]);
        return json({ ok: true });
      }
    }

    // ---- Proyecto / definición ----
    if (parts[0] === "projects" && parts[1]) {
      const def = await repo.getDefinition(parts[1]);
      if (!def) return fail(404, "Project not found");
      const [, , sub, action] = parts;
      const isOrganizer = def.organizerEmail === agents.currentUser().email;

      if (sub === "definition" && method === "GET") return json(def);

      if (sub === "scope" && !action && method === "POST") {
        if (!isOrganizer) return fail(403, "Only the project organizer can change the scope");
        const { text, inScope = true } = await body<{ text: string; inScope?: boolean }>(req);
        if (!text?.trim()) return fail(400, "Missing scope text");
        await repo.addScopeItem(def.initiative.id, text.trim(), Boolean(inScope));
        return json(await repo.getDefinition(def.initiative.id));
      }

      if (sub === "scope" && action === "approve" && method === "POST") {
        if (!isOrganizer) return fail(403, "Only the project organizer can approve the scope");
        if (!def.scope.length) return fail(400, "Add at least one scope item first");
        await repo.approveScope(def.initiative.id);
        return json(await repo.getDefinition(def.initiative.id));
      }

      if (sub === "phase" && method === "POST") {
        if (!isOrganizer) return fail(403, "Only the project organizer can move the project to planning");
        if (!def.readiness.ready) return fail(409, `Not ready yet: ${def.readiness.blockers} checks pending`);
        await repo.setPhase(def.initiative.id, "planning");
        return json(await repo.getDefinition(def.initiative.id));
      }
    }

    // ---- Revisar decisiones y resolver preguntas (solo el organizador) ----
    if (parts[0] === "decisions" && parts[2] === "review" && method === "POST") {
      const decision = await repo.getDecision(parts[1]);
      if (!decision) return fail(404, "Decision not found");
      const organizer = decision.meetingId
        ? await repo.meetingOrganizer(decision.meetingId)
        : (await repo.getDefinition(decision.initiativeId))?.organizerEmail;
      if (organizer !== agents.currentUser().email) return fail(403, "Only the organizer can review decisions");
      const { status } = await body<{ status: "approved" | "discarded" }>(req);
      if (status !== "approved" && status !== "discarded") return fail(400, "Invalid status");
      if (status === "approved" && decision.conflicts.length)
        return fail(409, `Resolve the conflict with ${decision.conflicts.map((c) => c.ruleId).join(", ")} before approving`);
      return json(await repo.reviewDecision(decision.id, status, agents.currentUser().name));
    }

    if (parts[0] === "questions" && parts[2] === "resolve" && method === "POST") {
      const q = await repo.getQuestion(parts[1]);
      if (!q) return fail(404, "Question not found");
      const organizer = q.meetingId
        ? await repo.meetingOrganizer(q.meetingId)
        : (await repo.getDefinition(q.initiativeId))?.organizerEmail;
      if (organizer !== agents.currentUser().email) return fail(403, "Only the organizer can resolve questions");
      const { resolution = "" } = await body<{ resolution?: string }>(req);
      return json(await repo.resolveQuestion(q.id, resolution.trim()));
    }

    if (parts[0] === "week" && method === "GET") {
      const start = new Date(url.searchParams.get("start") ?? Date.now());
      const tz = Number(url.searchParams.get("tz") ?? 0);
      return json(await repo.getWeek(start, tz));
    }

    if (parts[0] === "demo" && parts[1] === "reset" && method === "POST") {
      const { tz = 0 } = await body<{ tz?: number }>(req);
      await repo.resetDemo(new Date(), tz);
      return json({ ok: true });
    }

    if (parts[0] === "meetings") {
      if (parts.length === 1 && method === "POST") {
        const input = await body<NewMeetingInput>(req);
        if (!input.title || !input.initiativeId || !input.startsAt || !input.endsAt) return fail(400, "Missing meeting details");
        const id = await repo.createMeeting({ ...input, agentIds: input.agentIds ?? [], participants: input.participants ?? [], objectives: input.objectives ?? [] });
        return json(await repo.getMeeting(id), 201);
      }

      const meetingId = parts[1];
      const meeting = meetingId ? await repo.getMeeting(meetingId) : null;
      if (!meeting) return fail(404, "Meeting not found");
      const [, , sub, subId] = parts;

      if (!sub && method === "GET") return json(meeting);

      if (sub === "items" && subId && method === "PATCH") {
        const { done } = await body<{ done: boolean }>(req);
        await repo.setItemDone(meeting.id, subId, Boolean(done));
        return json(await repo.getMeeting(meeting.id));
      }

      if (sub === "decisions" && method === "POST") {
        const { text } = await body<{ text: string }>(req);
        if (!text?.trim()) return fail(400, "Missing decision text");
        return json(await agents.proposeByPerson(meeting, text.trim()), 201);
      }

      if (sub === "agents" && subId && parts[4] === "context" && method === "GET")
        return json(await agents.previewPrompt(meeting, subId));

      if (sub === "agents" && subId && parts[4] === "propose" && method === "POST")
        return json(await agents.proposeByAgent(meeting, subId), 201);

      if (sub === "questions" && method === "POST") {
        const { text, blocking = false } = await body<{ text: string; blocking?: boolean }>(req);
        if (!text?.trim()) return fail(400, "Missing question text");
        return json(
          await repo.insertQuestion({ initiativeId: meeting.initiativeId, meetingId: meeting.id, text: text.trim(), raisedBy: agents.currentUser().name, raisedByAgent: false, blocking: Boolean(blocking) }),
          201,
        );
      }

      if (sub === "agents" && method === "POST") {
        const { agentId } = await body<{ agentId: string }>(req);
        if (!agentId) return fail(400, "Missing agentId");
        await repo.addAgent(meeting.id, agentId);
        return json(await repo.getMeeting(meeting.id));
      }

      if (sub === "agents" && subId && method === "DELETE") {
        await repo.removeAgent(meeting.id, subId);
        return json(await repo.getMeeting(meeting.id));
      }

      if (sub === "ask" && method === "POST") {
        const { question, agentIds } = await body<{ question: string; agentIds?: string[] }>(req);
        if (!question?.trim()) return fail(400, "Missing question");
        return json(await agents.askAgents(meeting, question.trim(), agentIds));
      }

      if (sub === "minutes" && subId === "draft" && method === "POST") return json({ minutes: await agents.draftMinutes(meeting) });

      if (sub === "minutes" && subId === "send" && method === "POST") {
        const { minutes } = await body<{ minutes: string }>(req);
        if (!minutes?.trim()) return fail(400, "Minutes are empty");
        return json(await agents.sendMinutes(meeting, minutes));
      }

      if (sub === "initiative-summary" && method === "GET")
        return json(await agents.initiativeSummary(meeting, url.searchParams.get("refresh") === "1"));
    }

    return fail(404, "Route not found");
  } catch (e) {
    console.error(e);
    const message = e instanceof Error ? e.message : "Unexpected error";
    const status = /^Only the organizer/.test(message) ? 403 : /no longer available|already (confirmed|reviewed)/.test(message) ? 409 : 500;
    return fail(status, message);
  }
};

export const config: Config = { path: "/api/*" };
