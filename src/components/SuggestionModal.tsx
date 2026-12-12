// Detalle de una reunión sugerida: por qué se sugiere, agenda, pendientes y quién va.
// El organizador la confirma (se crea la reunión) u omite (no vuelve a aparecer).

import { useEffect, useState } from "react";
import { DIRECTORY, ME } from "../../shared/seed";
import type { Agent, BusinessRule, MeetingSuggestion, PendingKind } from "../../shared/types";
import { longDay, range } from "../lib/format";
import { RuleChip } from "./Definition";
import { AgentIcon, Check, Close, Spark } from "./Icons";
import { avatarColors } from "./PeoplePicker";

interface Props {
  suggestion: MeetingSuggestion;
  agents: Agent[];
  rules: BusinessRule[];
  onClose: () => void;
  onConfirm: () => Promise<void>;
  onDismiss: () => Promise<void>;
}

const KIND_LABEL: Record<PendingKind, string> = {
  question: "Open question",
  conflict: "Rule conflict",
  decision: "Decision to review",
  goal: "Open goal",
};

export function SuggestionModal({ suggestion: s, agents, rules, onClose, onConfirm, onDismiss }: Props) {
  const [busy, setBusy] = useState<"confirm" | "dismiss" | null>(null);
  const agent = (id: string | null) => agents.find((a) => a.id === id);
  const isOrganizer = s.organizerEmail === ME.email;
  const organizerName = [...s.participants, ...DIRECTORY].find((p) => p.email === s.organizerEmail)?.name ?? s.organizerEmail;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  async function run(kind: "confirm" | "dismiss", fn: () => Promise<void>) {
    setBusy(kind);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal sug-modal" role="dialog" aria-label={`Suggested meeting: ${s.title}`}>
        <header className="modal-head">
          <div>
            <div className="meta">
              <span className="sug-tag"><Spark color="#1F5E45" /> Suggested follow-up</span>
              <span className="tag">{s.initiativeName}</span>
            </div>
            <h2>{s.title}</h2>
            <div className="meta" style={{ marginTop: 6 }}>
              <span>{longDay(new Date(s.startsAt))} · {range(s.startsAt, s.endsAt)}</span>
              <span>·</span>
              <span>{s.shifted ? `Moved from ${new Date(s.originStartsAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })} to avoid a clash` : `Same slot as “${s.originTitle}”`}</span>
            </div>
          </div>
          <button className="icon-btn" style={{ width: 38, height: 38 }} onClick={onClose} aria-label="Close" disabled={!!busy}><Close /></button>
        </header>

        <div className="sug-body">
          <section className="sug-why">
            <span className="eyebrow">Why this meeting</span>
            <p>{s.rationale}</p>
            <small>{s.source === "ai" ? "Drafted by your agents with AI from last week's pending work." : "Drafted from last week's pending work (demo mode, no AI)."}</small>
          </section>

          <section>
            <span className="eyebrow">Proposed agenda</span>
            <ol className="sug-agenda">
              {s.agenda.map((a, i) => {
                const ag = agent(a.agentId);
                return (
                  <li key={i}>
                    <span className="sug-num">{i + 1}</span>
                    <span className="sug-text">{a.text}</span>
                    {ag ? <span className="sug-lead" title={`Led by ${ag.name}`}><AgentIcon agent={ag} size={20} /> {ag.name.replace(" Agent", "")}</span> : <span className="sug-lead muted">Team</span>}
                  </li>
                );
              })}
            </ol>
          </section>

          <section>
            <span className="eyebrow">Pending from last week · {s.pending.length}</span>
            <div className="sug-pending">
              {s.pending.map((p, i) => (
                <div key={i} className="sug-p">
                  <span className={`sug-kind k-${p.kind}${p.blocking ? " k-blocking" : ""}`}>{p.blocking ? "Blocking question" : KIND_LABEL[p.kind]}</span>
                  <div>
                    <p>{p.text}</p>
                    <small>
                      {p.sourceMeetingTitle ?? "Earlier meeting"}
                      {p.ruleIds?.map((id) => <RuleChip key={id} id={id} rules={rules} />)}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="sug-who">
            <div>
              <span className="eyebrow">Agents</span>
              <div className="sug-row">
                {s.agentIds.map((id) => agent(id) && <span key={id} className="sug-chip"><AgentIcon agent={agent(id)!} size={20} />{agent(id)!.name}</span>)}
              </div>
            </div>
            <div>
              <span className="eyebrow">People · {s.participants.length}</span>
              <div className="sug-row">
                {s.participants.map((p) => {
                  const [bg, fg] = avatarColors(p.email);
                  return <span key={p.email} className="sug-person" title={`${p.name}${p.role ? ` · ${p.role}` : ""}`} style={{ background: bg, color: fg }}>{p.initials}</span>;
                })}
              </div>
            </div>
          </section>
        </div>

        <div className="sheet-foot">
          <span className="source-note" style={{ marginRight: "auto" }}>
            {isOrganizer ? "Confirming creates the meeting with this agenda as its goals." : `Only ${organizerName}, the organizer of “${s.originTitle}”, can confirm or skip it.`}
          </span>
          <button className="btn btn-ghost" disabled={!isOrganizer || !!busy} onClick={() => run("dismiss", onDismiss)}>
            {busy === "dismiss" ? "Skipping…" : "Skip"}
          </button>
          <button className="btn btn-primary" disabled={!isOrganizer || !!busy} onClick={() => run("confirm", onConfirm)}>
            <Check size={12} /> {busy === "confirm" ? "Confirming…" : "Confirm meeting"}
          </button>
        </div>
      </div>
    </div>
  );
}
