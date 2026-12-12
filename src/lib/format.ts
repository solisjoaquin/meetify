const LOCALE = "en-US";

export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit", hour12: false });

export const range = (a: string, b: string) => `${time(a)} – ${time(b)}`;

export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

export const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri"];

export function weekTitle(monday: Date) {
  const friday = addDays(monday, 4);
  const month = (d: Date) => d.toLocaleDateString(LOCALE, { month: "long" });
  return monday.getMonth() === friday.getMonth()
    ? `${month(monday)} ${monday.getDate()} — ${friday.getDate()}`
    : `${month(monday)} ${monday.getDate()} — ${month(friday)} ${friday.getDate()}`;
}

export function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y.getTime()) / 86400000 + 1) / 7);
}

export const longDay = (d: Date) => d.toLocaleDateString(LOCALE, { weekday: "short", month: "short", day: "numeric" });

export function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m} min`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
