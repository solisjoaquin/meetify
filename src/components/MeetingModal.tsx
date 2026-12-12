import { useEffect, useRef, useState } from "react";
import { DIRECTORY, ME } from "../../shared/seed";
import type { Agent, AgentTrace, BusinessRule, MeetingDetail, QA } from "../../shared/types";
import { ContextSheet } from "./ContextSheet";
import { data } from "../data/source";
import { longDay, range } from "../lib/format";
import { AgentIcon, ArrowUp, Check, Close, Lines, Plus, Send, Spark, Video } from "./Icons";
import { avatarColors } from "./PeoplePicker";
import { DecisionsBlock, DefinitionSheet, QuestionsBlock, RuleText } from "./Definition";

interface Props {
  meetingId: string;
  agents: Agent[];
  rules: BusinessRule[];
  now: Date;
  onClose: () => void;
  onChanged: () => void;
  toast: (msg: string, kind?: "ok" | "error") => void;
}

type Sheet = null | "minutes" | "definition" | "context";
type ContextView = { agentId: string; trace: AgentTrace | null; question: string | null; answer?: string };

export function MeetingModal({ meetingId, agents, rules, now, onClose, onChanged, toast }: Props) {
  const [m, setM] = useState<MeetingDetail | null>(null);
  const [openAgent, setOpenAgent] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [thinking, setThinking] = useState<string[]>([]); // agentes respondiendo
  const [sheet, setSheet] = useState<Sheet>(null);
  const [adding, setAdding] = useState(false);
  const [targetMenu, setTargetMenu] = useState(false);
  const [ctx, setCtx] = useState<ContextView | null>(null);

  /** Abre el panel de contexto: de una respuesta (con su traza) o una vista previa del agente. */
  function showContext(agentId: string, qa?: QA) {
    setSheet("context");
    if (qa) {
      setCtx({ agentId, trace: qa.trace ?? null, question: qa.question, answer: qa.answer });
      return;
    }
    setCtx({ agentId, trace: null, question: null });
    data.previewContext(meetingId, agentId).then((trace) => setCtx((c) => (c && c.agentId === agentId && c.question === null ? { ...c, trace } : c)), fail);
  }
  const scrollRef = useRef<HTMLDivElement>(null);

  const agent = (id: string | null) => agents.find((a) => a.id === id);
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Something went wrong", "error");

  useEffect(() => {
    data.getMeeting(meetingId).then((d) => {
      setM(d);
      setOpenAgent(d.insights.find((i) => i.insight)?.agentId ?? d.agentIds[0] ?? null);
    }, fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (sheet) setSheet(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, onClose]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [m?.conversation.length, thinking.length]);

  async function update(p: Promise<MeetingDetail>) {
    try {
      setM(await p);
      onChanged();
    } catch (e) {
      fail(e);
    }
  }

  /** Recarga la reunión (y el estado del proyecto) después de cambiar la definición. */
  async function refresh() {
    setM(await data.getMeeting(meetingId));
    onChanged();
  }

  async function propose(agentId: string) {
    if (!m || thinking.length) return;
    setThinking([agentId]);
    try {
      const d = await data.agentPropose(m.id, agentId);
      await refresh();
      toast(d.conflicts.length ? `Proposal flagged: conflicts with ${d.conflicts.map((c) => c.ruleId).join(", ")}` : "New decision proposed");
    } catch (e) {
      fail(e);
    } finally {
      setThinking([]);
    }
  }

  async function ask(text: string, agentIds?: string[]) {
    if (!m || !text.trim() || thinking.length) return;
    const targets = agentIds ?? m.agentIds;
    if (!targets.length) return toast("Add at least one agent to the meeting", "error");
    setQuestion("");
    setThinking(targets);
    try {
      const answers = await data.ask(m.id, text.trim(), agentIds);
      setM((prev) =>
        prev && {
          ...prev,
          conversation: [...prev.conversation, ...answers],
          insights: prev.insights.map((i) => (answers.some((a) => a.agentId === i.agentId) ? { ...i, status: "Answered just now" } : i)),
        },
      );
    } catch (e) {
      fail(e);
    } finally {
      setThinking([]);
    }
  }

  if (!m)
    return (
      <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="modal" style={{ padding: 32, gap: 16 }}>
          <div className="skeleton" style={{ height: 40, width: 360 }} />
          <div className="skeleton" style={{ flex: 1 }} />
        </div>
      </div>
    );

  const prep = m.items.filter((i) => i.kind === "prep");
  const objectives = m.items.filter((i) => i.kind === "objective");
  const isDone = new Date(m.endsAt) <= now;
  const available = agents.filter((a) => !m.agentIds.includes(a.id));
  const groups = groupConversation(m.conversation);
  // Solo el organizador de la reunión aprueba o descarta decisiones (en la demo, el usuario es Joaquín).
  const isOrganizer = m.organizerEmail === ME.email;
  const organizerName = [...m.participants, ...DIRECTORY].find((p) => p.email === m.organizerEmail)?.name ?? m.organizerEmail;
  // El agente seleccionado (tarjeta abierta) es a quien va la pregunta; sin selección, a todos.
  const inMeeting = agents.filter((a) => m.agentIds.includes(a.id));
  const target = inMeeting.find((a) => a.id === openAgent) ?? null;

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal aria-label={m.title}>
        <header className="modal-head">
          <div>
            <div className="meta">
              <span className="tag">{m.initiativeName}</span>
              <span>{longDay(new Date(m.startsAt))} · {range(m.startsAt, m.endsAt)}</span>
              {m.minutesSentAt && <span className="tag sent">Minutes sent</span>}
            </div>
            <h2>{m.title}</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <People people={m.participants} />
            {!isDone && (
              <a className="btn btn-primary" href={m.meetingUrl} target="_blank" rel="noreferrer">
                <Video /> Join meeting
              </a>
            )}
            <button className="icon-btn" style={{ width: 38, height: 38 }} onClick={onClose} aria-label="Close">
              <Close />
            </button>
          </div>
        </header>

        <div className="modal-body">
          {/* ---- Agentes de la reunión ---- */}
          <aside className="agents-col">
            <div className="section-head" style={{ marginBottom: 0 }}>
              <span className="eyebrow">Agents in this meeting</span>
              <span className="muted" style={{ fontSize: 13 }}>{m.agentIds.length}</span>
            </div>

            {m.insights.map((ins) => {
              const a = agent(ins.agentId);
              if (!a) return null;
              const open = openAgent === a.id;
              const busy = thinking.includes(a.id);
              return (
                <div key={a.id} className={`agent-card${open ? " open" : ""}`} style={{ ["--agent" as string]: a.color }}>
                  <div className="row" role="button" tabIndex={0} style={{ cursor: "pointer" }}
                    onClick={() => setOpenAgent(open ? null : a.id)}
                    onKeyDown={(e) => e.key === "Enter" && setOpenAgent(open ? null : a.id)}>
                    <AgentIcon agent={a} small thinking={busy} />
                    <div className="agent-text">
                      <b>{a.name}</b>
                      <span style={{ fontSize: 12 }}>{busy ? "Thinking…" : ins.status}</span>
                    </div>
                    {!open && ins.insight && <i className="unread" style={{ background: a.color }} />}
                    <button className="remove" aria-label={`Remove ${a.name}`} title="Remove from meeting"
                      onClick={(e) => { e.stopPropagation(); update(data.removeAgent(m.id, a.id)); toast(`${a.name} left the meeting`); }}>
                      <Close size={10} color="#5B6660" />
                    </button>
                  </div>
                  {open && (
                    <>
                      {ins.insight ? <div className="insight">“{ins.insight}”</div> : <div className="insight muted">Listening to the meeting. Ask a question or request an action.</div>}
                      <div className="chips">
                        <button className="chip chip-strong" style={{ borderColor: a.color, color: a.color }} disabled={!!thinking.length}
                          onClick={() => propose(a.id)}>
                          <Plus size={9} color={a.color} /> Propose a decision
                        </button>
                        {[...ins.actions, "Summarize your position"].map((action) => (
                          <button key={action} className="chip" style={{ background: a.tint, color: a.color }} disabled={!!thinking.length}
                            onClick={() => ask(action, [a.id])}>
                            {action}
                          </button>
                        ))}
                      </div>
                      <button className="ctx-link" onClick={() => showContext(a.id)}>
                        What does {a.name.replace(" Agent", "")} know? <span aria-hidden>→</span>
                      </button>
                    </>
                  )}
                </div>
              );
            })}

            <div style={{ flex: 1 }} />
            <div style={{ position: "relative" }}>
              {adding && (
                <div className="popover" style={{ bottom: 56, left: 0, right: 0 }}>
                  <div className="title eyebrow">Add agent</div>
                  {available.length ? available.map((a) => (
                    <button key={a.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
                      onClick={() => { setAdding(false); update(data.addAgent(m.id, a.id)); setOpenAgent(a.id); toast(`${a.name} joined with the ${m.initiativeName} context`); }}>
                      <AgentIcon agent={a} small />
                      <span style={{ display: "flex", flexDirection: "column" }}>
                        <span>{a.name}</span>
                        <small>{a.description}</small>
                      </span>
                    </button>
                  )) : <div className="empty">Every agent is already in this meeting.</div>}
                </div>
              )}
              <button className="add-agent" onClick={() => setAdding((v) => !v)}>
                <Plus /> Add agent
              </button>
            </div>
          </aside>

          {/* ---- Detalle ---- */}
          <section className="detail">
            <div className="detail-scroll" ref={scrollRef}>
              <div className="initiative">
                <div>
                  <span className="eyebrow">Project · {m.project.phase === "planning" ? "In planning" : "Definition phase"}</span>
                  <b>{m.initiative.name} — {m.initiative.description}</b>
                  <small>
                    Meeting {m.initiative.meetingIndex} of {m.initiative.meetingTotal}
                    {m.initiative.lastDecision ? ` · Latest decision: ${m.initiative.lastDecision}` : ""}
                  </small>
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, flexShrink: 0 }}>
                  <button className="btn btn-soft" onClick={() => setSheet("definition")}>
                    <Lines /> Definition
                  </button>
                  <span className={`ready-pill${m.project.ready || m.project.phase === "planning" ? " ok" : ""}`}>
                    {m.project.phase === "planning" ? "In planning" : m.project.ready ? "Ready for planning" : `${m.project.blockers} ${m.project.blockers === 1 ? "check" : "checks"} pending`}
                  </span>
                </div>
              </div>

              {prep.length > 0 && (
                <div className="block">
                  <h3>Before the meeting <small>Prepared by your agents</small></h3>
                  {prep.map((p) => (
                    <div key={p.id} className="prep">
                      <i className="dot" style={{ background: agent(p.agentId)?.color ?? "#1F5E45" }} />
                      <span>{p.text}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="block">
                <h3>Goals <small>{objectives.filter((o) => o.done).length} of {objectives.length}</small></h3>
                {objectives.length === 0 && <p className="muted" style={{ fontSize: 14 }}>No goals yet.</p>}
                {objectives.map((o) => (
                  <button key={o.id} className={`check${o.done ? " on" : ""}`} role="checkbox" aria-checked={o.done}
                    onClick={() => {
                      setM({ ...m, items: m.items.map((i) => (i.id === o.id ? { ...i, done: !o.done } : i)) });
                      update(data.setItemDone(m.id, o.id, !o.done));
                    }}>
                    <span className="box">{o.done && <Check />}</span>
                    <span>{o.text}</span>
                  </button>
                ))}
              </div>

              <DecisionsBlock decisions={m.decisions} agents={agents} rules={rules} isOrganizer={isOrganizer} organizerName={organizerName}
                onPropose={async (text) => {
                  try {
                    const d = await data.proposeDecision(m.id, text);
                    await refresh();
                    toast(d.conflicts.length ? `Agents flagged a conflict with ${d.conflicts.map((c) => c.ruleId).join(", ")}` : "Decision proposed · no rule conflicts");
                  } catch (e) { fail(e); }
                }}
                onReview={async (id, status) => {
                  try {
                    await data.reviewDecision(id, status);
                    await refresh();
                    toast(status === "approved" ? "Decision approved · added to the project definition" : "Decision discarded");
                  } catch (e) { fail(e); }
                }} />

              <QuestionsBlock questions={m.questions} agents={agents} isOrganizer={isOrganizer}
                onAdd={async (text, blocking) => {
                  try { await data.addQuestion(m.id, text, blocking); await refresh(); } catch (e) { fail(e); }
                }}
                onResolve={async (id, resolution) => {
                  try { await data.resolveQuestion(id, resolution); await refresh(); toast("Question resolved"); } catch (e) { fail(e); }
                }} />

              {(groups.length > 0 || thinking.length > 0) && (
                <div className="block">
                  <h3>Conversation with agents</h3>
                  <div className="thread" style={{ marginTop: 10 }}>
                    {groups.map((g) => (
                      <div key={g.key} className="thread">
                        <div className="q"><b>You:</b> {g.question}</div>
                        {g.answers.map((qa) => {
                          const a = agent(qa.agentId);
                          return (
                            <div key={qa.id} className="answer">
                              {a && <AgentIcon agent={a} small />}
                              <div className="answer-body">
                                <p><b style={{ color: a?.color }}>{a?.name}</b><RuleText text={qa.answer} rules={rules} /></p>
                                {qa.trace && (
                                  <button className="ctx-link" onClick={() => showContext(qa.agentId, qa)}>
                                    View context{qa.trace.source === "mock" ? " · demo answer" : ` · ${qa.trace.model}`}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                    {thinking.map((id) => {
                      const a = agent(id);
                      return a ? (
                        <div key={id} className="answer">
                          <AgentIcon agent={a} small thinking />
                          <span className="typing" aria-label={`${a.name} is thinking`}><i /><i /><i /></span>
                        </div>
                      ) : null;
                    })}
                  </div>
                </div>
              )}
            </div>

            <form className="action-bar" onSubmit={(e) => { e.preventDefault(); ask(question, target ? [target.id] : undefined); }}>
              <label className="ask">
                <Spark />
                <input value={question} onChange={(e) => setQuestion(e.target.value)} disabled={!!thinking.length}
                  placeholder={target ? `Ask ${target.name}…` : "Ask all agents…"}
                  aria-label={target ? `Question for ${target.name}` : "Question for all agents"} />
                <AskTarget target={target} agents={inMeeting} open={targetMenu} setOpen={setTargetMenu}
                  onPick={(id) => { setOpenAgent(id); setTargetMenu(false); }} />
                <button type="submit" className="send" disabled={!question.trim() || !!thinking.length} aria-label={target ? `Ask ${target.name}` : "Ask all agents"}>
                  <ArrowUp />
                </button>
              </label>
              <button type="button" className="btn btn-dark" onClick={() => setSheet("minutes")}>
                <Send /> {m.minutesSentAt ? "View minutes" : "Send minutes"}
              </button>
            </form>
          </section>
        </div>

        {sheet === "minutes" && (
          <MinutesSheet meeting={m} onClose={() => setSheet(null)}
            onSent={(sentTo) => {
              setM({ ...m, minutesSentAt: new Date().toISOString() });
              setSheet(null);
              onChanged();
              toast(`Minutes sent to ${sentTo.length} participants`);
            }}
            fail={fail} />
        )}
        {sheet === "context" && ctx && agent(ctx.agentId) && (
          <ContextSheet agent={agent(ctx.agentId)!} trace={ctx.trace} question={ctx.question} answer={ctx.answer}
            onClose={() => { setSheet(null); setCtx(null); }} />
        )}
        {sheet === "definition" && (
          <DefinitionSheet initiativeId={m.initiativeId} meetingId={m.id} agents={agents} rules={rules}
            isProjectOrganizer={(email) => email === ME.email}
            onClose={() => setSheet(null)} onChanged={refresh} toast={toast} fail={fail} />
        )}
      </div>
    </div>
  );
}

function AskTarget({ target, agents, open, setOpen, onPick }: {
  target: Agent | null;
  agents: Agent[];
  open: boolean;
  setOpen: (v: boolean) => void;
  onPick: (id: string | null) => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open, setOpen]);
  if (!agents.length) return null;

  return (
    <span className="ask-target-wrap" ref={ref} onKeyDown={(e) => { if (e.key === "Escape" && open) { e.nativeEvent.stopPropagation(); setOpen(false); } }}>
      <button type="button" className="ask-target" aria-haspopup="listbox" aria-expanded={open}
        title={target ? `Asking ${target.name}` : "Asking all agents in this meeting"}
        style={target ? { ["--agent" as string]: target.color, ["--agent-tint" as string]: target.tint } : undefined}
        onClick={(e) => { e.preventDefault(); setOpen(!open); }}>
        <span className="muted">To</span>
        {target ? (
          <>
            <AgentIcon agent={target} size={22} />
            <b>{target.name}</b>
          </>
        ) : (
          <>
            <span className="ask-stack">{agents.map((a) => <AgentIcon key={a.id} agent={a} size={20} />)}</span>
            <b>All agents</b>
          </>
        )}
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden><path d="M2 3.5l3 3 3-3" stroke="#5B6660" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="popover ask-menu" role="listbox">
          <div className="title eyebrow">Ask</div>
          <button type="button" role="option" aria-selected={!target} className={!target ? "on" : ""} onClick={() => onPick(null)}>
            <span className="ask-stack">{agents.map((a) => <AgentIcon key={a.id} agent={a} size={20} />)}</span>
            <span><span>All agents</span><small>Everyone in this meeting answers</small></span>
          </button>
          {agents.map((a) => (
            <button type="button" role="option" key={a.id} aria-selected={target?.id === a.id} className={target?.id === a.id ? "on" : ""} onClick={() => onPick(a.id)}>
              <AgentIcon agent={a} size={26} />
              <span><span>{a.name}</span><small>{a.description}</small></span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

function People({ people }: { people: MeetingDetail["participants"] }) {
  const shown = people.slice(0, 3);
  const rest = people.length - shown.length;
  return (
    <div className="people" title={people.map((p) => p.name).join(", ")}>
      {shown.map((p) => {
        const [bg, fg] = avatarColors(p.email);
        return <span key={p.email} style={{ background: bg, color: fg }}>{p.initials}</span>;
      })}
      {rest > 0 && <span style={{ background: "#EEF1EF", color: "#5B6660" }}>+{rest}</span>}
    </div>
  );
}

function groupConversation(conv: QA[]) {
  const groups: { key: string; question: string; answers: QA[] }[] = [];
  for (const qa of conv) {
    const last = groups[groups.length - 1];
    if (last && last.question === qa.question && Math.abs(+new Date(last.answers[0].createdAt) - +new Date(qa.createdAt)) < 60000) last.answers.push(qa);
    else groups.push({ key: qa.id, question: qa.question, answers: [qa] });
  }
  return groups;
}

// ---------- Minuta ----------

function MinutesSheet({ meeting, onClose, onSent, fail }: { meeting: MeetingDetail; onClose: () => void; onSent: (to: string[]) => void; fail: (e: unknown) => void }) {
  const [text, setText] = useState<string | null>(meeting.minutes);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (meeting.minutes) return;
    data.draftMinutes(meeting.id).then(setText, fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="sheet" role="dialog" aria-label="Minutes">
      <div className="sheet-head">
        <h3>Minutes</h3>
        <button className="icon-btn" onClick={onClose} aria-label="Close minutes"><Close /></button>
      </div>
      <div className="sheet-body">
        {text === null ? (
          <>
            <span className="source-note">Your agents are drafting the minutes from the meeting context…</span>
            {[80, 60, 90, 70, 50, 85].map((w, i) => <div key={i} className="skeleton" style={{ height: 14, width: `${w}%`, borderRadius: 6 }} />)}
          </>
        ) : (
          <>
            <span className="source-note">Review and edit before sending. Recipients: {meeting.participants.map((p) => p.name.split(" ")[0]).join(", ")}.</span>
            <textarea className="minutes-edit" value={text} onChange={(e) => setText(e.target.value)} readOnly={!!meeting.minutesSentAt} />
          </>
        )}
      </div>
      <div className="sheet-foot">
        {meeting.minutesSentAt ? (
          <span className="source-note">Sent to {meeting.participants.length} participants</span>
        ) : (
          <>
            <button className="btn btn-ghost" disabled={text === null || sending} onClick={() => { setText(null); data.draftMinutes(meeting.id).then(setText, fail); }}>
              Regenerate
            </button>
            <button className="btn btn-primary" disabled={!text?.trim() || sending}
              onClick={async () => {
                setSending(true);
                try { onSent((await data.sendMinutes(meeting.id, text!)).sentTo); } catch (e) { fail(e); setSending(false); }
              }}>
              <Send /> {sending ? "Sending…" : `Send to ${meeting.participants.length} participants`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
