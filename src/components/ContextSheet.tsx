// Panel "Ver contexto": exactamente qué recibió (o recibiría) un agente.
// Sirve para evaluar si la respuesta sale del contexto y para ajustar los prompts.

import { useState } from "react";
import type { Agent, AgentTrace } from "../../shared/types";
import { AgentIcon, Close } from "./Icons";

interface Props {
  agent: Agent;
  trace: AgentTrace | null; // null = cargando
  question: string | null; // null = vista previa (todavía no se preguntó)
  answer?: string;
  onClose: () => void;
}

const approxTokens = (s: string) => Math.round(s.length / 4);

export function ContextSheet({ agent, trace, question, answer, onClose }: Props) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* el portapapeles puede no estar disponible */
    }
  };

  const total = trace ? approxTokens(trace.system) + approxTokens(trace.user) : 0;
  const sections = trace ? trace.user.split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3).replace(/\s*\(.*$/, "")) : [];

  return (
    <div className="sheet sheet-wide" role="dialog" aria-label={`${agent.name} context`}>
      <div className="sheet-head">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <AgentIcon agent={agent} size={36} />
          <div>
            <span className="eyebrow">{question === null ? "Context preview" : "Context of this answer"}</span>
            <h3 style={{ marginTop: 2 }}>{agent.name}</h3>
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close context"><Close /></button>
      </div>

      <div className="sheet-body">
        {!trace ? (
          [80, 95, 60, 90, 70].map((w, i) => <div key={i} className="skeleton" style={{ height: 14, width: `${w}%`, borderRadius: 6 }} />)
        ) : (
          <>
            <div className={`ctx-source ${trace.source}`}>
              {trace.source === "ai" ? (
                <>
                  <b>{question === null ? `Will be sent to ${trace.model}` : `Answered by ${trace.model}`}</b>
                  <span>via Netlify AI Gateway. The model keeps no memory: this is everything it saw.</span>
                </>
              ) : (
                <>
                  <b>{question === null ? "Demo mode: no model will be called" : "Demo answer: no model was called"}</b>
                  <span>This is the exact context the model will receive once you switch to Netlify. The answer itself is a canned example.</span>
                </>
              )}
            </div>

            <div className="ctx-stats">
              <span><b>~{total.toLocaleString("en-US")}</b> tokens</span>
              <span><b>{sections.length}</b> context sections</span>
              <span>{sections.join(" · ")}</span>
            </div>

            {question !== null && (
              <div className="ctx-block">
                <div className="ctx-head"><span className="eyebrow">Question</span></div>
                <p className="ctx-q">{question}</p>
                {answer && (
                  <>
                    <div className="ctx-head" style={{ marginTop: 10 }}><span className="eyebrow">Answer</span></div>
                    <p className="ctx-q muted">{answer}</p>
                  </>
                )}
              </div>
            )}

            <PromptBlock title="Role and business rules" subtitle="System prompt" text={trace.system} copied={copied === "system"} onCopy={() => copy("system", trace.system)} />
            <PromptBlock title="Context" subtitle="User message" text={trace.user} copied={copied === "user"} onCopy={() => copy("user", trace.user)} />
          </>
        )}
      </div>
    </div>
  );
}

function PromptBlock({ title, subtitle, text, copied, onCopy }: { title: string; subtitle: string; text: string; copied: boolean; onCopy: () => void }) {
  return (
    <div className="ctx-block">
      <div className="ctx-head">
        <span className="eyebrow">{title}</span>
        <span className="muted" style={{ fontSize: 12 }}>{subtitle} · ~{approxTokens(text).toLocaleString("en-US")} tokens</span>
        <button className="link" style={{ marginLeft: "auto", fontSize: 12 }} onClick={onCopy}>{copied ? "Copied" : "Copy"}</button>
      </div>
      <div className="ctx-pre">
        {text.split("\n").map((line, i) =>
          line.startsWith("# ") || line.startsWith("## ") ? (
            <div key={i} className={line.startsWith("# ") ? "ctx-h1" : "ctx-h2"}>{line.replace(/^#+\s/, "")}</div>
          ) : (
            <div key={i} className={line.trim() === "" ? "ctx-gap" : /^[A-Z][^:]{0,60}:$/.test(line) ? "ctx-label" : undefined}>{line || " "}</div>
          ),
        )}
      </div>
    </div>
  );
}
