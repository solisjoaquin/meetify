import { useEffect, useRef, useState } from "react";
import { addDays, sameDay } from "../lib/format";
import { Chevron } from "./Icons";

interface Props {
  value: Date;
  onChange: (d: Date) => void;
  /** Días que no se pueden elegir (pasados, fines de semana…). */
  isDisabled?: (d: Date) => boolean;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function DatePicker({ value, onChange, isDisabled }: Props) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const rootRef = useRef<HTMLDivElement>(null);
  const today = startOfDay(new Date());

  useEffect(() => {
    if (!open) return;
    setMonth(new Date(value.getFullYear(), value.getMonth(), 1));
    const close = (e: MouseEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Grilla de 6 semanas que empieza el lunes anterior (o igual) al día 1.
  const first = addDays(month, -((month.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const prevDisabled = new Date(month.getFullYear(), month.getMonth(), 0) < today;

  return (
    <div className="dp" ref={rootRef} onKeyDown={(e) => { if (e.key === "Escape" && open) { e.nativeEvent.stopPropagation(); setOpen(false); } }}>
      <button type="button" className={`dp-trigger${open ? " focus" : ""}`} onClick={() => setOpen((v) => !v)} aria-haspopup="dialog" aria-expanded={open}>
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
          <rect x="2" y="3" width="12" height="11" rx="2" stroke="#5B6660" strokeWidth="1.5" fill="none" />
          <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="#5B6660" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        {value.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: value.getFullYear() !== today.getFullYear() ? "numeric" : undefined })}
      </button>

      {open && (
        <div className="dp-pop" role="dialog" aria-label="Choose a date">
          <div className="dp-head">
            <button type="button" className="icon-btn" disabled={prevDisabled} aria-label="Previous month"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
              <Chevron dir="left" />
            </button>
            <b>{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</b>
            <button type="button" className="icon-btn" aria-label="Next month"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
              <Chevron />
            </button>
          </div>
          <div className="dp-grid">
            {WEEKDAYS.map((d) => <span key={d} className="dp-wd">{d}</span>)}
            {cells.map((d) => {
              const disabled = isDisabled?.(d) ?? false;
              const cls = ["dp-day", d.getMonth() !== month.getMonth() && "other", sameDay(d, today) && "today", sameDay(d, value) && "on"].filter(Boolean).join(" ");
              return (
                <button type="button" key={+d} className={cls} disabled={disabled} aria-pressed={sameDay(d, value)}
                  aria-label={d.toDateString()}
                  onClick={() => { onChange(d); setOpen(false); }}>
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="dp-foot">
            <span className="muted">Weekdays only · Mon–Fri</span>
            <button type="button" className="link" disabled={isDisabled?.(today)} onClick={() => { onChange(today); setOpen(false); }}>Today</button>
          </div>
        </div>
      )}
    </div>
  );
}
