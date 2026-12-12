-- Fase de definición del proyecto.
-- Las meetings alimentan la definición (alcance, decisiones, preguntas abiertas).
-- Los agentes son por dominio y tienen reglas de negocio; proponen, el organizador decide.

-- Proyecto (iniciativa): fase y organizador.
ALTER TABLE initiatives
  ADD COLUMN phase TEXT NOT NULL DEFAULT 'definition' CHECK (phase IN ('definition', 'planning')),
  ADD COLUMN organizer_email TEXT,
  ADD COLUMN scope_approved_at TIMESTAMPTZ;

-- Organizador de cada reunión: es quien aprueba o descarta sus decisiones.
ALTER TABLE meetings ADD COLUMN organizer_email TEXT;

-- Reglas de negocio por dominio (agente). Versionadas para saber con qué regla se decidió.
CREATE TABLE business_rules (
  id        TEXT PRIMARY KEY,               -- "FIN-01"
  agent_id  TEXT NOT NULL REFERENCES agents(id),
  statement TEXT NOT NULL,
  source    TEXT NOT NULL,
  owner     TEXT NOT NULL,
  version   INT NOT NULL DEFAULT 1,
  heuristic JSONB                           -- chequeo sin IA (opcional)
);
CREATE INDEX business_rules_agent_idx ON business_rules (agent_id);

CREATE TABLE scope_items (
  id            TEXT PRIMARY KEY,
  initiative_id TEXT NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  text          TEXT NOT NULL,
  in_scope      BOOLEAN NOT NULL DEFAULT true,
  position      INT NOT NULL DEFAULT 0
);
CREATE INDEX scope_items_initiative_idx ON scope_items (initiative_id);

CREATE TABLE decisions (
  id                TEXT PRIMARY KEY,
  initiative_id     TEXT NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  meeting_id        TEXT REFERENCES meetings(id) ON DELETE SET NULL,
  meeting_title     TEXT,                   -- se conserva aunque la reunión se borre
  text              TEXT NOT NULL,
  proposed_by       TEXT NOT NULL,          -- agent id o nombre de la persona
  proposed_by_agent BOOLEAN NOT NULL DEFAULT false,
  rules             JSONB NOT NULL DEFAULT '[]',   -- [{id, version}] citadas
  conflicts         JSONB NOT NULL DEFAULT '[]',   -- [{ruleId, reason}]
  status            TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved', 'discarded')),
  decided_by        TEXT,
  decided_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX decisions_initiative_idx ON decisions (initiative_id, created_at);
CREATE INDEX decisions_meeting_idx ON decisions (meeting_id);

CREATE TABLE open_questions (
  id              TEXT PRIMARY KEY,
  initiative_id   TEXT NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  meeting_id      TEXT REFERENCES meetings(id) ON DELETE SET NULL,
  text            TEXT NOT NULL,
  raised_by       TEXT NOT NULL,
  raised_by_agent BOOLEAN NOT NULL DEFAULT false,
  blocking        BOOLEAN NOT NULL DEFAULT false,
  resolved_at     TIMESTAMPTZ,
  resolution      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX open_questions_initiative_idx ON open_questions (initiative_id, created_at);
