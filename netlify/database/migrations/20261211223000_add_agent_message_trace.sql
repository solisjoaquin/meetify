-- Traza de cada respuesta de un agente: exactamente qué recibió el modelo.
-- Sirve para revisar si el agente respondió por el contexto y para ajustar prompts.
-- source: 'ai' (respondió el modelo vía AI Gateway) o 'mock' (respuesta de ejemplo, sin modelo).

ALTER TABLE agent_messages
  ADD COLUMN system_prompt TEXT,
  ADD COLUMN user_prompt   TEXT,
  ADD COLUMN source        TEXT CHECK (source IN ('ai', 'mock')),
  ADD COLUMN model         TEXT;
