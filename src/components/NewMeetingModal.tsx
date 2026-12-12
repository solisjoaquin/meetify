import { useEffect, useMemo, useState } from "react";
import { ME, startOfWeek } from "../../shared/seed";
import type { Agent, Initiative, MeetingSummary, Participant } from "../../shared/types";
import { data } from "../data/source";
import { DAY_END, DAY_START, overlaps } from "../lib/calendar";
import { range } from "../lib/format";
import { DatePicker } from "./DatePicker";
import { AgentIcon, Close } from "./Icons";
import { PeoplePicker } from "./PeoplePicker";

interface Props {
  now: Date;
  agents: Agent[];
  initiatives: Initiative[];
  onClose: () => void;
  onCreated: (id: string, startsAt: string) => void;
  toast: (msg: string, kind?: "ok" | "error") => void;
}

const pad = (n: number) => String(n).padStart(2, "0");
const toHHMM = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const at = (day: Date, hhmm: string) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), ...(hhmm.split(":").map(Number) as [number, number]));

/** Último minuto válido para terminar una reunión (las reuniones no cruzan la medianoche). */
const LAST_MINUTE = Math.min(DAY_END * 60, 24 * 60 - 1);

/** Primer hueco razonable: la próxima media hora de hoy, o el próximo día hábil a las 09:00. */
function defaultSlot(now: Date) {
  let day = startOfDay(now);
  let start = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 30) * 30;
  if (start < DAY_START * 60) start = DAY_START * 60;
  if (isWeekend(day) || start + 30 > LAST_MINUTE) {
    do day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    while (isWeekend(day));
    start = 9 * 60;
  }
  return { day, start: toHHMM(start), end: toHHMM(start + 30) };
}

export function NewMeetingModal({ now, agents, initiatives, onClose, onCreated, toast }: Props) {
  const initial = useMemo(() => defaultSlot(now), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [title, setTitle] = useState("");
  const [initiativeId, setInitiativeId] = useState(initiatives[0]?.id ?? "");
  const [day, setDay] = useState(initial.day);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [directory, setDirectory] = useState<Participant[] | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [agentIds, setAgentIds] = useState<string[]>([]);
  const [objectives, setObjectives] = useState("");
  const [saving, setSaving] = useState(false);
  const [weekMeetings, setWeekMeetings] = useState<{ key: number; list: MeetingSummary[] } | null>(null);

  useEffect(() => {
    data.listPeople().then(setDirectory, () => setDirectory([]));
  }, []);

  // Reuniones de la semana elegida, para detectar superposiciones.
  const weekKey = +startOfWeek(day);
  useEffect(() => {
    if (weekMeetings?.key === weekKey) return;
    data.getWeek(new Date(weekKey)).then((w) => setWeekMeetings({ key: weekKey, list: w.meetings }), () => {});
  }, [weekKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // ---- Validaciones ----
  const startsAt = at(day, start);
  const endsAt = at(day, end);
  const timeError =
    !start || !end
      ? "Choose a start and end time."
      : endsAt <= startsAt
        ? "End time must be after the start time."
        : toMin(start) < DAY_START * 60 || toMin(end) > LAST_MINUTE
          ? `Meetings must start and end on the same day (${pad(DAY_START)}:00–${toHHMM(LAST_MINUTE)}).`
          : startsAt < now
            ? "That start time has already passed."
            : null;

  const conflicts =
    !timeError && weekMeetings?.key === weekKey
      ? weekMeetings.list.filter((m) => overlaps(m, { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }))
      : [];

  // Al mover el inicio, el fin se corre manteniendo la duración.
  function changeStart(value: string) {
    const duration = toMin(end) - toMin(start);
    setStart(value);
    if (value && duration > 0) setEnd(toHHMM(Math.min(toMin(value) + duration, LAST_MINUTE)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (timeError) return;
    setSaving(true);
    try {
      const m = await data.createMeeting({
        title: title.trim(),
        initiativeId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        agentIds,
        participants,
        objectives: objectives.split("\n").map((s) => s.trim()).filter(Boolean),
      });
      toast(conflicts.length ? `Meeting created · overlaps with “${conflicts[0].title}”` : participants.length ? `Meeting created · ${participants.length + 1} people invited` : "Meeting created");
      onCreated(m.id, m.startsAt);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't create the meeting", "error");
      setSaving(false);
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal form-modal" onSubmit={submit} role="dialog" aria-label="New meeting" noValidate>
        <header className="modal-head" style={{ alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 24 }}>New meeting</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Close /></button>
        </header>
        <div className="form">
          <label className="field">
            Title
            <input required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Metrics review" />
          </label>
          <label className="field">
            Initiative
            <select value={initiativeId} onChange={(e) => setInitiativeId(e.target.value)}>
              {initiatives.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>

          <div>
            <div className="row-3">
              <div className="field">
                Date
                <DatePicker value={day} onChange={setDay} isDisabled={(d) => d < startOfDay(now) || isWeekend(d)} />
              </div>
              <label className="field">
                Start
                <input type="time" step={900} min={`${pad(DAY_START)}:00`} max={toHHMM(LAST_MINUTE)} value={start}
                  onChange={(e) => changeStart(e.target.value)} aria-invalid={!!timeError} className={timeError ? "invalid" : ""} />
              </label>
              <label className="field">
                End
                <input type="time" step={900} min={`${pad(DAY_START)}:00`} max={toHHMM(LAST_MINUTE)} value={end}
                  onChange={(e) => setEnd(e.target.value)} aria-invalid={!!timeError} className={timeError ? "invalid" : ""} />
              </label>
            </div>
            {timeError && <p className="field-error" role="alert">{timeError}</p>}
            {conflicts.length > 0 && (
              <div className="conflict" role="status">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M8 1.5l6.5 12h-13z" fill="none" stroke="#9A6410" strokeWidth="1.5" strokeLinejoin="round" /><path d="M8 6v3.5" stroke="#9A6410" strokeWidth="1.6" strokeLinecap="round" /><circle cx="8" cy="11.6" r=".9" fill="#9A6410" /></svg>
                <div>
                  <b>This overlaps with {conflicts.length === 1 ? "another meeting" : `${conflicts.length} meetings`}</b>
                  {conflicts.map((c) => <span key={c.id}>{c.title} · {range(c.startsAt, c.endsAt)}</span>)}
                  <small>You can still create it — both will show side by side in the calendar.</small>
                </div>
              </div>
            )}
          </div>

          <div className="field">
            <span>People <span className="muted" style={{ fontWeight: 400 }}>({participants.length + 1})</span></span>
            <PeoplePicker people={directory} organizer={ME} value={participants} onChange={setParticipants} />
          </div>
          <div className="field">
            Agents
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {agents.map((a) => {
                const on = agentIds.includes(a.id);
                return (
                  <button key={a.id} type="button" className={`toggle-agent${on ? " on" : ""}`} aria-pressed={on}
                    style={{ ["--agent" as string]: a.color, ["--agent-tint" as string]: a.tint }}
                    onClick={() => setAgentIds(on ? agentIds.filter((x) => x !== a.id) : [...agentIds, a.id])}>
                    <AgentIcon agent={a} small /> {a.name}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="field">
            <span>Goals <span className="muted" style={{ fontWeight: 400 }}>(one per line)</span></span>
            <textarea rows={2} value={objectives} onChange={(e) => setObjectives(e.target.value)} placeholder={"Assign owners\nAgree on a delivery date"} />
          </label>
        </div>
        <div className="sheet-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!title.trim() || !!timeError || saving}>
            {saving ? "Creating…" : conflicts.length ? "Create anyway" : "Create meeting"}
          </button>
        </div>
      </form>
    </div>
  );
}
