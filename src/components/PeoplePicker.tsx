import { useEffect, useMemo, useRef, useState } from "react";
import type { Participant } from "../../shared/types";
import { Close, Plus, Search } from "./Icons";

interface Props {
  people: Participant[] | null; // directorio (null = cargando)
  organizer: Participant;
  value: Participant[];
  onChange: (value: Participant[]) => void;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AVATAR_COLORS = [["#DCE7E1", "#1F5E45"], ["#EADFD0", "#7A5410"], ["#E3ECF5", "#2D5B8A"], ["#F3E4EA", "#8A3F5C"], ["#E9E6F2", "#4B3F7A"]];

export function avatarColors(email: string) {
  let h = 0;
  for (const c of email) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

/** Arma un invitado a partir de un email: "maria.gomez@acme.com" → "Maria Gomez". */
export function guestFromEmail(email: string): Participant {
  const local = email.split("@")[0];
  const words = local.split(/[._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  const name = words.join(" ") || email;
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase();
  return { name, email: email.toLowerCase(), initials, role: "Guest" };
}

export function Avatar({ person, size = 28 }: { person: Participant; size?: number }) {
  const [bg, fg] = avatarColors(person.email);
  return (
    <span className="pp-avatar" style={{ width: size, height: size, background: bg, color: fg, fontSize: size < 26 ? 10 : 11 }}>
      {person.initials}
    </span>
  );
}

export function PeoplePicker({ people, organizer, value, onChange }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const taken = useMemo(() => new Set([organizer, ...value].map((p) => p.email.toLowerCase())), [organizer, value]);
  const q = query.trim().toLowerCase();

  const matches = useMemo(
    () =>
      (people ?? [])
        .filter((p) => !taken.has(p.email.toLowerCase()))
        .filter((p) => !q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || p.role?.toLowerCase().includes(q))
        .slice(0, 6),
    [people, taken, q],
  );
  const canInvite = EMAIL.test(q) && !taken.has(q) && !(people ?? []).some((p) => p.email.toLowerCase() === q);
  const options: Participant[] = canInvite ? [...matches, guestFromEmail(q)] : matches;

  useEffect(() => setActive(0), [q]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function add(p: Participant) {
    onChange([...value, p]);
    setQuery("");
    setActive(0);
    setOpen(false); // se vuelve a abrir al escribir o con ↓
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault(); // no enviar el formulario
      if (open && options[active]) add(options[active]);
    } else if (e.key === "Backspace" && !query && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === "Escape" && open) {
      e.nativeEvent.stopPropagation(); // que no cierre el modal
      setOpen(false);
    }
  }

  return (
    <div className="pp" ref={rootRef}>
      <div className={`pp-box${open ? " focus" : ""}`} onClick={() => { inputRef.current?.focus(); setOpen(true); }}>
        <span className="pp-chip locked" title="You're the organizer">
          <Avatar person={organizer} size={22} />
          {organizer.name.split(" ")[0]} <span className="muted">· Organizer</span>
        </span>
        {value.map((p) => (
          <span key={p.email} className="pp-chip" title={p.email}>
            <Avatar person={p} size={22} />
            {p.name}
            {p.role === "Guest" && <span className="muted">· Guest</span>}
            <button type="button" aria-label={`Remove ${p.name}`} onClick={(e) => { e.stopPropagation(); onChange(value.filter((x) => x.email !== p.email)); }}>
              <Close size={9} color="#5B6660" />
            </button>
          </span>
        ))}
        <span className="pp-input">
          {value.length === 0 && <Search size={14} />}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
            onKeyDown={onKeyDown}
            placeholder={value.length ? "Add more…" : "Add people by name or email"}
            role="combobox"
            aria-expanded={open}
            aria-controls="pp-list"
            aria-autocomplete="list"
          />
        </span>
      </div>

      {open && (
        <div className="pp-menu" id="pp-list" role="listbox">
          {people === null && <div className="pp-empty">Loading team…</div>}
          {people !== null && options.length === 0 && (
            <div className="pp-empty">{q ? "No one matches. Type a full email to invite a guest." : "Everyone in the directory is already invited."}</div>
          )}
          {options.map((p, i) => {
            const invite = canInvite && i === options.length - 1;
            return (
              <button
                type="button"
                key={p.email}
                role="option"
                aria-selected={i === active}
                className={`pp-option${i === active ? " active" : ""}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(p)}
              >
                {invite ? <span className="pp-avatar pp-invite"><Plus size={11} color="#1F5E45" /></span> : <Avatar person={p} />}
                <span className="pp-text">
                  <b>{invite ? `Invite ${p.email}` : p.name}</b>
                  <small>{invite ? "Guest · will receive the minutes by email" : [p.role, p.email].filter(Boolean).join(" · ")}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
