// Lógica del calendario: horario visible, posición de cada reunión y superposiciones.

export const DAY_START = 0; // 00:00
export const DAY_END = 24; // 24:00 (el día completo)
export const HOUR_PX = 60;
/** Hora a la que se posiciona la vista cuando no se muestra el día de hoy. */
export const SCROLL_TO_HOUR = 8;

interface Timed {
  id: string;
  startsAt: string;
  endsAt: string;
}

const t = (iso: string) => new Date(iso).getTime();

/** Minutos desde las 00:00 locales. */
export const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** Posición vertical (px) de una reunión dentro del día, recortada al horario visible. */
export function verticalBox(m: Timed) {
  const min = DAY_START * 60;
  const max = DAY_END * 60;
  const s = Math.min(Math.max(minutesOfDay(new Date(m.startsAt)), min), max - 15);
  const e = Math.min(Math.max(minutesOfDay(new Date(m.endsAt)), s + 15), max);
  return { top: ((s - min) / 60) * HOUR_PX, height: ((e - s) / 60) * HOUR_PX };
}

export const overlaps = (a: { startsAt: string; endsAt: string }, b: { startsAt: string; endsAt: string }) =>
  t(a.startsAt) < t(b.endsAt) && t(b.startsAt) < t(a.endsAt);

/**
 * Reparte reuniones superpuestas en columnas, como Google Calendar:
 * cada grupo de reuniones que se pisan comparte el ancho del día.
 */
export function layoutDay<T extends Timed>(list: T[]): Map<string, { col: number; cols: number }> {
  const sorted = [...list].sort((a, b) => t(a.startsAt) - t(b.startsAt) || t(b.endsAt) - t(a.endsAt));
  const result = new Map<string, { col: number; cols: number }>();
  let cluster: T[] = [];
  let clusterEnd = 0;

  const flush = () => {
    const colEnds: number[] = [];
    const placed = cluster.map((m) => {
      let col = colEnds.findIndex((end) => end <= t(m.startsAt));
      if (col === -1) col = colEnds.push(0) - 1;
      colEnds[col] = t(m.endsAt);
      return [m, col] as const;
    });
    for (const [m, col] of placed) result.set(m.id, { col, cols: colEnds.length });
    cluster = [];
    clusterEnd = 0;
  };

  for (const m of sorted) {
    if (cluster.length && t(m.startsAt) >= clusterEnd) flush();
    cluster.push(m);
    clusterEnd = Math.max(clusterEnd, t(m.endsAt));
  }
  if (cluster.length) flush();
  return result;
}
