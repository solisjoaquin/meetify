// Fase de definición del proyecto: decisiones, preguntas abiertas, alcance,
// filtro "listo para planificar" y reglas de negocio de cada agente.

import { Fragment, useEffect, useState } from "react";
import { RULE_ID } from "../../shared/rules";
import type { Agent, BusinessRule, Decision, Definition, InitiativeSummary, OpenQuestion } from "../../shared/types";
import { data } from "../data/source";
import { longDay } from "../lib/format";
import { AgentIcon, Check, Close, Plus } from "./Icons";

type Fail = (e: unknown) => void;

// ---------- Reglas ----------

export function RuleChip({ id, rules, version }: { id: string; rules: BusinessRule[]; version?: number }) {
  const rule = rules.find((r) => r.id === id);
  const stale = rule && version && version < rule.version;
  return (
    <span className={`rule-chip${stale ? " stale" : ""}`} tabIndex={0}
      title={rule ? `${rule.id} v${rule.version} · ${rule.statement}\nSource: ${rule.source} · Owner: ${rule.owner}${stale ? `\nCited at v${version}; the rule has changed since.` : ""}` : id}>
      {id}{version ? <small>v{version}</small> : null}
    </span>
  );
}

/** Texto con citas de reglas ("… [FIN-01]") convertidas en etiquetas con su enunciado. */
export function RuleText({ text, rules }: { text: string; rules: BusinessRule[] }) {
  const parts = text.split(/(\[(?:FIN|BUS|TECH)-\d{2}\])/g);
  return (
    <>
      {parts.map((p, i) => {
        const id = p.match(RULE_ID)?.[0];
        return id && p.startsWith("[") ? <RuleChip key={i} id={id} rules={rules} /> : <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

const who = (id: string, byAgent: boolean, agents: Agent[]) => (byAgent ? agents.find((a) => a.id === id)?.name ?? id : id);

function ProposerBadge({ id, byAgent, agents }: { id: string; byAgent: boolean; agents: Agent[] }) {
  const agent = byAgent ? agents.find((a) => a.id === id) : undefined;
  return (
    <span className="proposer">
      {agent ? <AgentIcon agent={agent} size={18} /> : <span className="proposer-dot" />}
      {who(id, byAgent, agents)}
    </span>
  );
}

const STATUS_LABEL = { proposed: "Proposed", approved: "Approved", discarded: "Discarded" } as const;

// ---------- Decisiones ----------

interface DecisionsProps {
  decisions: Decision[];
  agents: Agent[];
  rules: BusinessRule[];
  isOrganizer: boolean;
  organizerName: string;
  onPropose: (text: string) => Promise<void>;
  onReview: (id: string, status: "approved" | "discarded") => Promise<void>;
}

export function DecisionsBlock({ decisions, agents, rules, isOrganizer, organizerName, onPropose, onReview }: DecisionsProps) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const pending = decisions.filter((d) => d.status === "proposed").length;

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="block">
      <h3>Decisions <small>{pending ? `${pending} awaiting review` : decisions.length ? "All reviewed" : "None yet"}</small></h3>
      <p className="block-note">
        Agents propose and check every proposal against their business rules. {isOrganizer ? "As the organizer, you approve or discard." : `Only ${organizerName}, the organizer, can approve or discard.`}
      </p>
      <div className="dec-list">
        {decisions.map((d) => (
          <div key={d.id} className={`dec ${d.status}`}>
            <span className={`dec-status ${d.status}`}>{STATUS_LABEL[d.status]}</span>
            <div className="dec-body">
              <p className="dec-text">{d.text}</p>
              <div className="dec-meta">
                <ProposerBadge id={d.proposedBy} byAgent={d.proposedByAgent} agents={agents} />
                {d.rules.map((r) => <RuleChip key={r.id} id={r.id} version={r.version} rules={rules} />)}
                {d.decidedBy && d.status !== "proposed" && <span className="muted">· {d.status === "approved" ? "Approved" : "Discarded"} by {d.decidedBy}</span>}
              </div>
              {d.conflicts.map((c) => (
                <div key={c.ruleId} className="dec-conflict">
                  <WarnIcon /> <span>Conflicts with <RuleChip id={c.ruleId} rules={rules} />: {c.reason}</span>
                </div>
              ))}
            </div>
            {d.status === "proposed" && isOrganizer && (
              <div className="dec-actions">
                <button className="btn btn-primary btn-sm" disabled={!!busy || d.conflicts.length > 0}
                  title={d.conflicts.length ? "Resolve the rule conflict first: edit the proposal or discard it" : "Approve and add to the project definition"}
                  onClick={() => run(d.id + "a", () => onReview(d.id, "approved"))}>
                  <Check size={11} /> Approve
                </button>
                <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => run(d.id + "d", () => onReview(d.id, "discarded"))}>
                  Discard
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      <form className="inline-add" onSubmit={(e) => { e.preventDefault(); if (text.trim()) run("new", async () => { await onPropose(text.trim()); setText(""); }); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Propose a decision…" disabled={!!busy} aria-label="Propose a decision" />
        <button className="btn btn-soft btn-sm" disabled={!text.trim() || !!busy}>{busy === "new" ? "Checking rules…" : "Propose"}</button>
      </form>
    </div>
  );
}

// ---------- Preguntas abiertas ----------

interface QuestionsProps {
  questions: OpenQuestion[];
  agents: Agent[];
  isOrganizer: boolean;
  onAdd: (text: string, blocking: boolean) => Promise<void>;
  onResolve: (id: string, resolution: string) => Promise<void>;
}

export function QuestionsBlock({ questions, agents, isOrganizer, onAdd, onResolve }: QuestionsProps) {
  const [text, setText] = useState("");
  const [blocking, setBlocking] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const open = questions.filter((q) => !q.resolvedAt);
  const blockingOpen = open.filter((q) => q.blocking).length;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="block">
      <h3>Open questions <small>{blockingOpen ? `${blockingOpen} blocking` : open.length ? `${open.length} open` : "None open"}</small></h3>
      <div className="dec-list">
        {questions.map((q) => (
          <div key={q.id} className={`dec q${q.resolvedAt ? " resolved" : ""}`}>
            <span className={`dec-status ${q.resolvedAt ? "approved" : q.blocking ? "blocking" : "proposed"}`}>{q.resolvedAt ? "Resolved" : q.blocking ? "Blocking" : "Open"}</span>
            <div className="dec-body">
              <p className="dec-text">{q.text}</p>
              <div className="dec-meta">
                <ProposerBadge id={q.raisedBy} byAgent={q.raisedByAgent} agents={agents} />
                {q.resolution && <span className="muted">→ {q.resolution}</span>}
              </div>
              {resolving === q.id && (
                <form className="inline-add" style={{ marginTop: 8 }}
                  onSubmit={(e) => { e.preventDefault(); run(async () => { await onResolve(q.id, answer); setResolving(null); setAnswer(""); }); }}>
                  <input autoFocus value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Answer (optional)" aria-label="Answer" />
                  <button className="btn btn-primary btn-sm" disabled={busy}>Resolve</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResolving(null)}>Cancel</button>
                </form>
              )}
            </div>
            {!q.resolvedAt && isOrganizer && resolving !== q.id && (
              <div className="dec-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => { setResolving(q.id); setAnswer(""); }}>Resolve</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <form className="inline-add" onSubmit={(e) => { e.preventDefault(); if (text.trim()) run(async () => { await onAdd(text.trim(), blocking); setText(""); setBlocking(false); }); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add an open question…" aria-label="Add an open question" />
        <label className="mini-check"><input type="checkbox" checked={blocking} onChange={(e) => setBlocking(e.target.checked)} /> Blocking</label>
        <button className="btn btn-soft btn-sm" disabled={!text.trim() || busy}>Add</button>
      </form>
    </div>
  );
}

// ---------- Hoja de definición del proyecto ----------

interface SheetProps {
  initiativeId: string;
  meetingId: string;
  agents: Agent[];
  rules: BusinessRule[];
  isProjectOrganizer: (email: string) => boolean;
  onClose: () => void;
  onChanged: () => void;
  toast: (msg: string, kind?: "ok" | "error") => void;
  fail: Fail;
}

export function DefinitionSheet({ initiativeId, meetingId, agents, rules, isProjectOrganizer, onClose, onChanged, toast, fail }: SheetProps) {
  const [def, setDef] = useState<Definition | null>(null);
  const [summary, setSummary] = useState<InitiativeSummary | null>(null);
  const [scopeText, setScopeText] = useState("");
  const [inScope, setInScope] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    data.getDefinition(initiativeId).then(setDef, fail);
    data.initiativeSummary(meetingId).then(setSummary, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initiativeId]);

  async function act(p: Promise<Definition>, msg?: string) {
    setBusy(true);
    try {
      setDef(await p);
      onChanged();
      if (msg) toast(msg);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const agent = (id?: string) => agents.find((a) => a.id === id);
  const organizer = def ? isProjectOrganizer(def.organizerEmail) : false;
  const approved = def?.decisions.filter((d) => d.status === "approved") ?? [];
  const proposed = def?.decisions.filter((d) => d.status === "proposed") ?? [];
  const discarded = def?.decisions.filter((d) => d.status === "discarded") ?? [];
  const openQs = def?.questions.filter((q) => !q.resolvedAt) ?? [];

  return (
    <div className="sheet sheet-wide" role="dialog" aria-label="Project definition">
      <div className="sheet-head">
        <div>
          <span className="eyebrow">Project definition</span>
          <h3 style={{ marginTop: 4 }}>{def?.initiative.name ?? "…"}</h3>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {def && <span className={`phase-pill ${def.phase}`}>{def.phase === "planning" ? "In planning" : "Definition"}</span>}
          <button className="icon-btn" onClick={onClose} aria-label="Close definition"><Close /></button>
        </div>
      </div>

      <div className="sheet-body">
        {!def ? (
          [90, 70, 85, 60, 75].map((w, i) => <div key={i} className="skeleton" style={{ height: 14, width: `${w}%`, borderRadius: 6 }} />)
        ) : (
          <>
            {/* Filtro: definición → planificación */}
            <section className={`gate${def.readiness.ready ? " ready" : ""}`} aria-label="Readiness for planning">
              <div className="gate-head">
                <b>{def.phase === "planning" ? "Moved to planning" : def.readiness.ready ? "Ready for planning" : "Not ready for planning"}</b>
                {!def.readiness.ready && <span>{def.readiness.blockers} {def.readiness.blockers === 1 ? "check" : "checks"} pending</span>}
              </div>
              {def.readiness.checks.map((c) => (
                <div key={c.id} className={`gate-check${c.ok ? " ok" : ""}`}>
                  {c.agentId && agent(c.agentId) ? <AgentIcon agent={agent(c.agentId)!} size={20} /> : <span className="gate-dot">{c.ok ? <Check size={10} /> : null}</span>}
                  <span className="gate-label">{c.label}</span>
                  <span className="gate-detail">{c.detail}</span>
                </div>
              ))}
            </section>

            {summary && <p style={{ margin: 0 }} className="muted">{summary.summary}</p>}

            <section>
              <div className="sheet-sec-head">
                <span className="eyebrow">Scope</span>
                {def.scopeApprovedAt ? (
                  <span className="ok-text"><Check size={10} color="#1F5E45" /> Approved {longDay(new Date(def.scopeApprovedAt))}</span>
                ) : organizer && def.scope.length > 0 ? (
                  <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(data.approveScope(def.initiative.id), "Scope approved")}>Approve scope</button>
                ) : (
                  <span className="muted" style={{ fontSize: 12 }}>Not approved</span>
                )}
              </div>
              {def.scope.length === 0 && <p className="muted" style={{ margin: "6px 0" }}>No scope items yet.</p>}
              <ul className="scope-list">
                {def.scope.map((s) => (
                  <li key={s.id} className={s.inScope ? "in" : "out"}>
                    <span className="scope-mark">{s.inScope ? <Check size={10} color="#1F5E45" /> : <Close size={8} color="#8A3F5C" />}</span>
                    {s.text}
                  </li>
                ))}
              </ul>
              {organizer && def.phase === "definition" && (
                <form className="inline-add" onSubmit={(e) => { e.preventDefault(); if (scopeText.trim()) act(data.addScopeItem(def.initiative.id, scopeText.trim(), inScope)).then(() => setScopeText("")); }}>
                  <input value={scopeText} onChange={(e) => setScopeText(e.target.value)} placeholder="Add a scope item…" aria-label="Add a scope item" />
                  <div className="segmented sm">
                    <button type="button" className={inScope ? "on" : ""} onClick={() => setInScope(true)}>In</button>
                    <button type="button" className={!inScope ? "on" : ""} onClick={() => setInScope(false)}>Out</button>
                  </div>
                  <button className="btn btn-soft btn-sm" disabled={!scopeText.trim() || busy}><Plus size={10} /></button>
                </form>
              )}
            </section>

            <section>
              <div className="sheet-sec-head">
                <span className="eyebrow">Decisions</span>
                <span className="muted" style={{ fontSize: 12 }}>{approved.length} approved · {proposed.length} proposed{discarded.length ? ` · ${discarded.length} discarded` : ""}</span>
              </div>
              {approved.length === 0 && <p className="muted" style={{ margin: "6px 0" }}>No approved decisions yet.</p>}
              <ul className="def-list">
                {approved.map((d) => (
                  <li key={d.id}>
                    <span>{d.text}</span>
                    <small>
                      {d.meetingTitle ?? "Earlier meeting"} · {d.decidedBy}
                      {d.rules.map((r) => <RuleChip key={r.id} id={r.id} version={r.version} rules={rules} />)}
                    </small>
                  </li>
                ))}
              </ul>
              {proposed.length > 0 && <p className="block-note" style={{ marginTop: 8 }}>{proposed.length} proposed {proposed.length === 1 ? "decision is" : "decisions are"} waiting for review in {[...new Set(proposed.map((d) => d.meetingTitle ?? "a meeting"))].join(", ")}.</p>}
            </section>

            <section>
              <div className="sheet-sec-head">
                <span className="eyebrow">Open questions</span>
                <span className="muted" style={{ fontSize: 12 }}>{openQs.length} open</span>
              </div>
              {openQs.length === 0 && <p className="muted" style={{ margin: "6px 0" }}>Nothing open.</p>}
              <ul className="def-list">
                {openQs.map((q) => (
                  <li key={q.id}>
                    <span>{q.blocking && <span className="dec-status blocking" style={{ marginRight: 6 }}>Blocking</span>}{q.text}</span>
                    <small>Raised by {who(q.raisedBy, q.raisedByAgent, agents)}</small>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>

      <div className="sheet-foot">
        {def?.phase === "planning" ? (
          <span className="source-note">This project is in planning. Changes go back to definition as change requests.</span>
        ) : (
          <>
            <span className="source-note" style={{ marginRight: "auto" }}>
              {organizer ? "The organizer moves the project to planning when every check passes." : "Only the project organizer can move it to planning."}
            </span>
            <button className="btn btn-primary" disabled={!def?.readiness.ready || !organizer || busy}
              title={def && !def.readiness.ready ? "Complete the pending checks first" : undefined}
              onClick={() => def && act(data.startPlanning(def.initiative.id), "Project moved to planning")}>
              Start planning
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Reglas de un agente ----------

export function AgentRulesModal({ agent, rules, onClose }: { agent: Agent; rules: BusinessRule[]; onClose: () => void }) {
  const mine = rules.filter((r) => r.agentId === agent.id);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal rules-modal" role="dialog" aria-label={`${agent.name} business rules`}>
        <header className="modal-head" style={{ alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <AgentIcon agent={agent} size={52} />
            <div>
              <h2 style={{ margin: 0, fontSize: 24 }}>{agent.name}</h2>
              <span className="muted" style={{ fontSize: 14 }}>{agent.description}</span>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Close /></button>
        </header>
        <div className="form" style={{ gap: 4 }}>
          <span className="eyebrow">Business rules · {mine.length}</span>
          <p className="block-note" style={{ margin: "4px 0 10px" }}>
            This agent works by domain: the same rules apply to every project. It cites them in meetings, flags proposals that break them and signs off the definition when nothing conflicts.
          </p>
          {mine.map((r) => (
            <div key={r.id} className="rule-row">
              <RuleChip id={r.id} rules={rules} />
              <div>
                <p>{r.statement}</p>
                <small>v{r.version} · {r.source} · Owner: {r.owner}</small>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function WarnIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden style={{ flexShrink: 0, marginTop: 2 }}>
      <path d="M8 1.5l6.5 12h-13z" fill="none" stroke="#A3362A" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 6v3.5" stroke="#A3362A" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="11.6" r=".9" fill="#A3362A" />
    </svg>
  );
}
