import type { Agent } from "../../shared/types";

type P = { size?: number; color?: string };

export const Logo = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
    <rect width="28" height="28" rx="8" fill="#1F5E45" />
    <path d="M7 19V9l7 6 7-6v10" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Search = ({ size = 16, color = "#5B6660" }: P) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden>
    <circle cx="7" cy="7" r="5" stroke={color} strokeWidth="1.6" fill="none" />
    <path d="M11 11l3 3" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const Plus = ({ size = 12, color = "#111814" }: P) => (
  <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden>
    <path d="M6 1v10M1 6h10" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const Close = ({ size = 14, color = "#111814" }: P) => (
  <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden>
    <path d="M2 2l10 10M12 2L2 12" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const Chevron = ({ dir = "right" }: { dir?: "left" | "right" }) => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
    <path d={dir === "left" ? "M9 2L4 7l5 5" : "M5 2l5 5-5 5"} stroke="#111814" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Check = ({ size = 12, color = "#fff" }: P) => (
  <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden>
    <path d="M2.5 6.2l2.3 2.3 4.7-5" stroke={color} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const Video = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <rect x="1.5" y="4" width="9" height="8" rx="2" stroke="#fff" strokeWidth="1.5" fill="none" />
    <path d="M10.5 7l4-2.5v7l-4-2.5" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinejoin="round" />
  </svg>
);

export const Lines = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
    <path d="M2 3h10M2 7h10M2 11h6" stroke="#111814" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const Spark = ({ color = "#1F5E45" }: P) => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
    <path d="M8 1.5l1.6 4.9 4.9 1.6-4.9 1.6L8 14.5l-1.6-4.9L1.5 8l4.9-1.6z" fill={color} />
  </svg>
);

export const Send = ({ color = "#fff" }: P) => (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
    <path d="M2 8l12-6-4 13-2.5-5z" stroke={color} strokeWidth="1.5" fill="none" strokeLinejoin="round" />
  </svg>
);

export const ArrowUp = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
    <path d="M7 12V2M3 6l4-4 4 4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Contorno de "nube" con 8 lóbulos para el personaje de los agentes (viewBox 48×48). */
const BLOB_PATH = (() => {
  const n = 8, cx = 24, cy = 24.5, R = 17, r = 7;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + Math.PI / n;
    const wobble = i % 2 ? 0.6 : -0.4; // un poco irregular, más orgánico
    return [cx + (R + wobble) * Math.cos(a), cy + (R + wobble) * Math.sin(a)];
  });
  const f = (v: number) => v.toFixed(2);
  return `M${f(pts[0][0])} ${f(pts[0][1])} ` + pts.map((_, i) => {
    const [x, y] = pts[(i + 1) % n];
    return `A${r} ${r} 0 0 1 ${f(x)} ${f(y)}`;
  }).join(" ") + "Z";
})();

/** Personaje de agente: nube con ojos, en el color del agente. */
export function AgentIcon({ agent, small, size, thinking }: { agent: Agent; small?: boolean; size?: number; thinking?: boolean }) {
  const px = size ?? (small ? 34 : 38);
  return (
    <span className={`agent-icon${thinking ? " thinking" : ""}`} style={{ width: px, height: px }} aria-hidden>
      <svg width={px} height={px} viewBox="0 0 48 48">
        <path d={BLOB_PATH} fill="#fff" stroke={agent.color} strokeWidth="2.6" strokeLinejoin="round" />
        <g className="agent-eyes">
          <ellipse cx="19.2" cy="24.5" rx="3.5" ry="5.4" fill={agent.color} />
          <ellipse cx="28.8" cy="24.5" rx="3.5" ry="5.4" fill={agent.color} />
        </g>
      </svg>
    </span>
  );
}
