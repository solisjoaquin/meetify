-- Reuniones sugeridas para la semana próxima, a partir de los pendientes de la semana.
-- Se guardan para:
--   1. no volver a sugerir lo que el organizador confirmó u omitió, y
--   2. no regenerar con IA en cada carga: si los pendientes no cambiaron (misma firma),
--      se reutiliza el contenido guardado.

CREATE TABLE meeting_suggestions (
  id            TEXT PRIMARY KEY,                 -- sug-<proyecto>-<lunes YYYY-MM-DD>
  initiative_id TEXT NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  week_key      TEXT NOT NULL,                    -- lunes de la semana sugerida
  status        TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'confirmed', 'dismissed')),
  signature     TEXT NOT NULL,                    -- horario + pendientes; si cambia, se regenera
  payload       JSONB NOT NULL,                   -- MeetingSuggestion
  meeting_id    TEXT REFERENCES meetings(id) ON DELETE SET NULL,  -- reunión creada al confirmar
  decided_by    TEXT,
  decided_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX meeting_suggestions_week_idx ON meeting_suggestions (week_key);
