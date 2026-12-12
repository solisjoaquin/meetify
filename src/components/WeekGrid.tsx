import { useEffect, useRef } from "react";
import type { Agent, MeetingSuggestion, MeetingSummary } from "../../shared/types";
import { Spark } from "./Icons";
import { DAY_END, DAY_START, HOUR_PX, SCROLL_TO_HOUR, layoutDay, minutesOfDay, verticalBox } from "../lib/calendar";
import { DAY_SHORT, addDays, plural, range, sameDay, time } from "../lib/format";

interface Props {
  monday: Date;
  meetings: MeetingSummary[] | null; // null = cargando
  agents: Agent[];
  now: Date;
  query: string;
  onOpen: (id: string) => void;
  suggestions?: MeetingSuggestion[]; // reuniones sugeridas (solo en la semana próxima)
  onOpenSuggestion?: (id: string) => void;
}

const HOURS = Array.from({ length: DAY_END - DAY_START }, (_, i) => DAY_START + i);

export function WeekGrid({ monday, meetings, agents, now, query, onOpen, suggestions = [], onOpenSuggestion }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const days = DAY_SHORT.map((label, i) => ({ label, date: addDays(monday, i) }));
  const showsToday = days.some((d) => sameDay(d.date, now));
  const nextUp = meetings?.find((m) => new Date(m.endsAt) > now && sameDay(new Date(m.startsAt), now));
  const nowMin = minutesOfDay(now);
  const nowVisible = showsToday && nowMin >= DAY_START * 60 && nowMin <= DAY_END * 60;
  const nowTop = ((nowMin - DAY_START * 60) / 60) * HOUR_PX;

  // Semana actual: centrar cerca de la hora actual. Otras semanas: arrancar a las 08:00.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = nowVisible ? Math.max(0, nowTop - el.clientHeight / 3) : (SCROLL_TO_HOUR - DAY_START) * HOUR_PX;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [+monday]);

  return (
    <div className="cal">
      <div className="cal-head">
        <div className="cal-gutter" />
        {days.map(({ label, date }) => {
          const isToday = sameDay(date, now);
          return (
            <div key={label} className={`cal-day-head${isToday ? " today" : ""}`}>
              <span>{label}{isToday ? " · Today" : ""}</span>
              <b>{date.getDate()}</b>
            </div>
          );
        })}
      </div>

      <div className="cal-body" ref={scrollRef}>
        <div className="cal-inner" style={{ height: (DAY_END - DAY_START) * HOUR_PX }}>
          <div className="cal-gutter" aria-hidden>
            {HOURS.map((h) => (
              <span key={h} className="cal-hour" style={{ top: (h - DAY_START) * HOUR_PX }}>
                {String(h).padStart(2, "0")}:00
              </span>
            ))}
          </div>

          {days.map(({ label, date }) => {
            const isToday = sameDay(date, now);
            const list = (meetings ?? []).filter((m) => sameDay(new Date(m.startsAt), date));
            const sugList = suggestions.filter((sg) => sameDay(new Date(sg.startsAt), date));
            const layout = layoutDay([...list, ...sugList]);
            return (
              <section key={label} className={`cal-day${isToday ? " today" : ""}`} aria-label={`${label} ${date.getDate()}`}>
                {meetings === null && <div className="skeleton" style={{ position: "absolute", top: HOUR_PX * 1.5, left: 6, right: 6, height: HOUR_PX }} />}

                {list.map((m) => {
                  const { top, height } = verticalBox(m);
                  const { col, cols } = layout.get(m.id) ?? { col: 0, cols: 1 };
                  const done = new Date(m.endsAt) <= now;
                  const live = new Date(m.startsAt) <= now && !done;
                  const match = !q || m.title.toLowerCase().includes(q) || m.initiativeName.toLowerCase().includes(q);
                  const minsToStart = Math.max(1, Math.round((+new Date(m.startsAt) - +now) / 60000));
                  const status = !isToday ? "" : done ? " · Done" : live ? " · Live" : m.id === nextUp?.id && minsToStart <= 180 ? ` · In ${minsToStart} min` : "";
                  const size = height < 40 ? "xs" : height < 85 ? "sm" : "md";
                  const cls = ["ev", `ev-${size}`, done && (isToday ? "done" : "past"), m.id === nextUp?.id && "next-up", !match && "dim", cols > 1 && "overlap"]
                    .filter(Boolean)
                    .join(" ");
                  const foot = done ? (m.minutesSentAt ? "Minutes sent" : m.openObjectives ? plural(m.openObjectives, "open goal") : "Minutes pending") : m.initiativeName;
                  return (
                    <button
                      key={m.id}
                      className={cls}
                      style={{ top: top + 1, height: height - 2, left: `calc(${(col / cols) * 100}% + 4px)`, width: `calc(${100 / cols}% - 7px)` }}
                      title={`${m.title}\n${range(m.startsAt, m.endsAt)} · ${m.initiativeName}${cols > 1 ? "\nOverlaps with another meeting" : ""}`}
                      onClick={() => onOpen(m.id)}
                    >
                      {size === "xs" ? (
                        <span className="ev-line">
                          <span className="ev-time">{time(m.startsAt)}</span> <span className="ev-title">{m.title}</span>
                        </span>
                      ) : (
                        <>
                          <span className="ev-row">
                            <span className="ev-time">{range(m.startsAt, m.endsAt)}{cols === 1 ? status : ""}</span>
                            {cols === 1 && <Dots ids={m.agentIds} agents={agents} />}
                          </span>
                          <span className="ev-title" style={{ WebkitLineClamp: height >= 72 ? 2 : 1 }}>{m.title}</span>
                          {size === "md" && cols === 1 && <span className="ev-foot">{foot}</span>}
                        </>
                      )}
                    </button>
                  );
                })}

                {sugList.map((sg) => {
                  const { top, height } = verticalBox(sg);
                  const { col, cols } = layout.get(sg.id) ?? { col: 0, cols: 1 };
                  const match = !q || sg.title.toLowerCase().includes(q) || sg.initiativeName.toLowerCase().includes(q);
                  const size = height < 40 ? "xs" : height < 85 ? "sm" : "md";
                  return (
                    <button
                      key={sg.id}
                      className={`ev ev-${size} suggested${match ? "" : " dim"}`}
                      style={{ top: top + 1, height: height - 2, left: `calc(${(col / cols) * 100}% + 4px)`, width: `calc(${100 / cols}% - 7px)` }}
                      title={`Suggested: ${sg.title}\n${range(sg.startsAt, sg.endsAt)} · ${sg.pending.length} pending items from ${sg.basedOn.join(", ")}`}
                      onClick={() => onOpenSuggestion?.(sg.id)}
                    >
                      {size === "xs" ? (
                        <span className="ev-line"><Spark color="#1F5E45" /> <span className="ev-title">{sg.title}</span></span>
                      ) : (
                        <>
                          <span className="ev-row">
                            <span className="ev-time"><span className="sug-label"><Spark color="#1F5E45" /> Suggested</span> · {time(sg.startsAt)}</span>
                            {cols === 1 && <Dots ids={sg.agentIds} agents={agents} />}
                          </span>
                          <span className="ev-title" style={{ WebkitLineClamp: height >= 72 ? 2 : 1 }}>{sg.title}</span>
                          {size === "md" && cols === 1 && <span className="ev-foot">{sg.pending.length} pending · {sg.initiativeName}</span>}
                        </>
                      )}
                    </button>
                  );
                })}

                {isToday && nowVisible && (
                  <div className="cal-now" style={{ top: nowTop }} aria-label={`Now, ${time(now.toISOString())}`}>
                    <i />
                    <span>{time(now.toISOString())}</span>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function Dots({ ids, agents }: { ids: string[]; agents: Agent[] }) {
  return (
    <span className="dots" aria-label={ids.map((id) => agents.find((a) => a.id === id)?.name).join(", ")}>
      {ids.map((id) => (
        <i key={id} style={{ background: agents.find((a) => a.id === id)?.color ?? "#ccc" }} />
      ))}
    </span>
  );
}
