// Llamadas al modelo vía Netlify AI Gateway.
// En Netlify el Gateway inyecta ANTHROPIC_API_KEY y ANTHROPIC_BASE_URL, así que el SDK
// se instancia sin argumentos. Si el Gateway no está activo (o AI_MODE=mock), el backend
// usa las respuestas mock de shared/brain.ts para que la demo nunca se rompa.

import Anthropic from "@anthropic-ai/sdk";

export function env(key: string): string | undefined {
  const g = globalThis as { Netlify?: { env: { get(k: string): string | undefined } } };
  return g.Netlify?.env.get(key) ?? process.env[key];
}

export function aiEnabled(): boolean {
  if (env("AI_MODE") === "mock") return false;
  return Boolean(env("ANTHROPIC_BASE_URL") || env("ANTHROPIC_API_KEY"));
}

// El modelo es configurable: los modelos disponibles cambian, revisá
// https://api.netlify.com/api/v1/ai-gateway/providers/detailed
export const model = () => env("AI_MODEL") ?? "claude-sonnet-5-5";

let client: Anthropic | null = null;

export async function complete(system: string, prompt: string, maxTokens = 500): Promise<string> {
  client ??= new Anthropic();
  const message = await client.messages.create({
    model: model(),
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: prompt }],
  });
  return message.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}
