import { useEffect, useRef, useState } from "react";
import type { Agent, MeetingSummary } from "../../shared/types";
import { duration, longDay, plural, sameDay, time } from "../lib/format";
import { AgentIcon, Plus } from "./Icons";

interface Props {
  agents: Agent[];
  meetings: MeetingSummary[]; // reuniones de la semana actual
  now: Date;
  onOpen: (id: string) => void;
  onAssign: (agentId: string, meetingId: string) => void;
  ruleCount: (agentId: string) => number;
  onShowRules: (agentId: string) => void;
  suggestionCount: number;
  onShowSuggestions: () => void;
}

export function Sidebar({ agents, meetings, now, onOpen, onAssign, ruleCount, onShowRules, suggestionCount, onShowSuggestions }: Props) {
  const today = meetings.filter((m) => sameDay(new Date(m.startsAt), now));
  const done = today.filter((m) => new Date(m.endsAt) <= now);
  const next = today.find((m) => new Date(m.endsAt) > now);
  const minutes = today.reduce((acc, m) => acc + (+new Date(m.endsAt) - +new Date(m.startsAt)) / 60000, 0);
  const pending = today.reduce((acc, m) => acc + m.openObjectives, 0);
  const inProgress = next && new Date(next.startsAt) <= now;

  // Feed de acciones que proponen los agentes.
  const feed: { color: string; text: string; meetingId: string }[] = [];
  for (const m of done.filter((m) => !m.minutesSentAt))
    feed.push({ color: agents.find((a) => a.id === m.agentIds[0])?.color ?? "#1F5E45", text: `Minutes for “${m.title}” are ready to send`, meetingId: m.id });
  const upcoming = meetings.filter((m) => new Date(m.startsAt) > now && m.hasInsights);
  for (const m of upcoming.slice(0, 2))
    feed.push({ color: agents.find((a) => a.id === "finance" && m.agentIds.includes(a.id))?.color ?? agents.find((a) => a.id === m.agentIds[0])?.color ?? "#1F5E45", text: `Context prepared for “${m.title}” (${time(m.startsAt)})`, meetingId: m.id });

  return (
    <aside className="sidebar">
      <section className="day-card" aria-label="Daily summary">
        <div className="head">
          <span className="eyebrow">Today at a glance</span>
          <span>{longDay(now)}</span>
        </div>
        <div>
          <div className="day-big">{plural(today.length, "meeting")}</div>
          <div className="day-sub">
            {today.length
              ? `${done.length} of ${today.length} done · ${duration(minutes)} in meetings · ${plural(pending, "open goal")}`
              : "No meetings today. A good day for deep work."}
          </div>
        </div>
        <div className="progress" aria-hidden>
          <div style={{ width: `${today.length ? (done.length / today.length) * 100 : 0}%` }} />
        </div>
        {next ? (
          <div className="next">
            <div>
              <small>{inProgress ? "In progress" : "Up next"} · {time(next.startsAt)}</small>
              <strong>{next.title}</strong>
            </div>
            <button className="btn" onClick={() => onOpen(next.id)}>{inProgress ? "Review" : "Start"}</button>
          </div>
        ) : today.length ? (
          <div className="next"><strong>No more meetings today</strong></div>
        ) : null}
      </section>

      <section>
        <div className="section-head">
          <h2>Agents</h2>
          <span className="link">{agents.length} available</span>
        </div>
        {agents.map((a) => (
          <AgentRow key={a.id} agent={a} meetings={meetings.filter((m) => new Date(m.endsAt) > now)} onAssign={onAssign}
            rules={ruleCount(a.id)} onShowRules={() => onShowRules(a.id)} />
        ))}
      </section>

      {(feed.length > 0 || suggestionCount > 0) && (
        <section className="actions-feed">
          <span className="eyebrow">From your agents</span>
          {suggestionCount > 0 && (
            <button className="feed-item" onClick={onShowSuggestions}>
              <i className="dot" style={{ background: "transparent", border: "1.5px dashed #1F5E45" }} />
              <span>{suggestionCount} {suggestionCount === 1 ? "meeting suggested" : "meetings suggested"} for next week from pending work</span>
            </button>
          )}
          {feed.map((f, i) => (
            <button key={i} className="feed-item" onClick={() => onOpen(f.meetingId)}>
              <i className="dot" style={{ background: f.color }} />
              <span>{f.text}</span>
            </button>
          ))}
        </section>
      )}
    </aside>
  );
}

function AgentRow({ agent, meetings, onAssign, rules, onShowRules }: {
  agent: Agent;
  meetings: MeetingSummary[];
  onAssign: Props["onAssign"];
  rules: number;
  onShowRules: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const candidates = meetings.filter((m) => !m.agentIds.includes(agent.id)).slice(0, 6);

  return (
    <div className="agent-row" ref={ref}>
      <button className="agent-open" onClick={onShowRules} aria-label={`${agent.name}: view business rules`}>
        <AgentIcon agent={agent} />
        <span className="agent-text">
          <b>{agent.name}</b>
          <span>{agent.description}</span>
          <small className="agent-rules">{rules} business {rules === 1 ? "rule" : "rules"}</small>
        </span>
      </button>
      <button className="plus" aria-label={`Add ${agent.name} to a meeting`} onClick={() => setOpen((v) => !v)}>
        <Plus />
      </button>
      {open && (
        <div className="popover" style={{ top: 48, right: 0 }}>
          <div className="title eyebrow">Add to a meeting</div>
          {candidates.length ? (
            candidates.map((m) => (
              <button key={m.id} onClick={() => { onAssign(agent.id, m.id); setOpen(false); }}>
                <span>{m.title}</span>
                <small>{longDay(new Date(m.startsAt))} · {time(m.startsAt)}</small>
              </button>
            ))
          ) : (
            <div className="empty">Already in every upcoming meeting.</div>
          )}
        </div>
      )}
    </div>
  );
}
