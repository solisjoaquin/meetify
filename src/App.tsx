import { useCallback, useEffect, useState } from "react";
import { startOfWeek } from "../shared/seed";
import type { WeekData } from "../shared/types";
import { MeetingModal } from "./components/MeetingModal";
import { AgentRulesModal } from "./components/Definition";
import { NewMeetingModal } from "./components/NewMeetingModal";
import { Sidebar } from "./components/Sidebar";
import { WeekGrid } from "./components/WeekGrid";
import { Chevron, Logo, Search } from "./components/Icons";
import { data } from "./data/source";
import { addDays, isoWeek, weekTitle } from "./lib/format";

type Toast = { id: number; msg: string; kind: "ok" | "error" };

export default function App() {
  const [now, setNow] = useState(() => new Date());
  const [monday, setMonday] = useState(() => startOfWeek(new Date()));
  const [week, setWeek] = useState<WeekData | null>(null);
  const [thisWeek, setThisWeek] = useState<WeekData | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [rulesFor, setRulesFor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((msg: string, kind: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  // Reloj para la línea de "ahora" y los estados de las reuniones.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const load = useCallback(async () => {
    try {
      const current = startOfWeek(new Date());
      const viewed = await data.getWeek(monday);
      setWeek(viewed);
      setThisWeek(+monday === +current ? viewed : await data.getWeek(current));
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't load the week", "error");
    }
  }, [monday, toast]);

  useEffect(() => {
    setWeek(null);
    load();
  }, [load]);

  async function assign(agentId: string, meetingId: string) {
    const agent = thisWeek?.agents.find((a) => a.id === agentId);
    try {
      await data.addAgent(meetingId, agentId);
      toast(`${agent?.name ?? "Agent"} joined the meeting`);
      load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't add the agent", "error");
    }
  }

  async function reset() {
    await data.resetDemo();
    setMonday(startOfWeek(new Date()));
    await load();
    toast("Demo reset");
  }

  const agents = week?.agents ?? thisWeek?.agents ?? [];
  const rules = week?.rules ?? thisWeek?.rules ?? [];
  const rulesAgent = agents.find((a) => a.id === rulesFor);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo /> Meetify
          <span className={`mode-pill${data.kind === "netlify" ? " live" : ""}`} title="Data source (VITE_DATA_SOURCE)">
            {data.kind === "netlify" ? "Netlify" : "Demo mode"}
          </span>
        </div>
        <div className="topbar-actions">
          <label className="search">
            <Search />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search meetings or initiatives" />
          </label>
          <button className="btn btn-primary" onClick={() => setCreating(true)} disabled={!week}>+ New meeting</button>
          <button className="avatar" title="Reset demo" onClick={reset}>JS</button>
        </div>
      </header>

      <div className="body">
        <Sidebar agents={agents} meetings={thisWeek?.meetings ?? []} now={now} onOpen={setOpenId} onAssign={assign}
          ruleCount={(id) => rules.filter((r) => r.agentId === id).length} onShowRules={setRulesFor} />

        <main className="main">
          <div className="week-head">
            <div>
              <span className="eyebrow">Week {isoWeek(monday)}</span>
              <h1>{weekTitle(monday)}</h1>
            </div>
            <div className="week-controls">
              <div className="segmented" role="tablist">
                <button disabled title="Coming soon">Day</button>
                <button className="on" role="tab" aria-selected>Week</button>
                <button disabled title="Coming soon">Month</button>
              </div>
              <button className="icon-btn" aria-label="Previous week" onClick={() => setMonday(addDays(monday, -7))}><Chevron dir="left" /></button>
              <button className="btn btn-ghost" style={{ padding: "7px 12px", fontSize: 13 }} onClick={() => setMonday(startOfWeek(new Date()))}>Today</button>
              <button className="icon-btn" aria-label="Next week" onClick={() => setMonday(addDays(monday, 7))}><Chevron /></button>
            </div>
          </div>
          <WeekGrid monday={monday} meetings={week?.meetings ?? null} agents={agents} now={now} query={query} onOpen={setOpenId} />
        </main>
      </div>

      {rulesAgent && <AgentRulesModal agent={rulesAgent} rules={rules} onClose={() => setRulesFor(null)} />}
      {openId && <MeetingModal meetingId={openId} agents={agents} rules={rules} now={now} onClose={() => setOpenId(null)} onChanged={load} toast={toast} />}
      {creating && week && (
        <NewMeetingModal now={now} agents={agents} initiatives={week.initiatives} toast={toast}
          onClose={() => setCreating(false)}
          onCreated={(id, startsAt) => {
            setCreating(false);
            // Llevar el calendario a la semana de la reunión creada.
            const target = startOfWeek(new Date(startsAt));
            if (+target === +monday) load();
            else setMonday(target);
            setOpenId(id);
          }} />
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast${t.kind === "error" ? " error" : ""}`}>{t.msg}</div>)}
      </div>
    </div>
  );
}
