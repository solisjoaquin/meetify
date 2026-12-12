-- Esquema inicial de Meetify (Netlify Database / Postgres).
-- Se aplica automáticamente en cada deploy. Localmente: `netlify database migrations apply`.
-- Los datos de demo NO se cargan acá: se siembran desde la app con POST /api/demo/reset
-- (o automáticamente la primera vez que la base está vacía), relativos a la semana actual.

CREATE TABLE agents (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  area        TEXT NOT NULL,
  color       TEXT NOT NULL,
  tint        TEXT NOT NULL,
  description TEXT NOT NULL,
  persona     TEXT NOT NULL DEFAULT ''
);

CREATE TABLE initiatives (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  description        TEXT NOT NULL DEFAULT '',
  last_decision      TEXT,
  summary            JSONB,
  summary_updated_at TIMESTAMPTZ
);

CREATE TABLE meetings (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  initiative_id   TEXT NOT NULL REFERENCES initiatives(id),
  starts_at       TIMESTAMPTZ NOT NULL,
  ends_at         TIMESTAMPTZ NOT NULL,
  meeting_url     TEXT NOT NULL DEFAULT '',
  participants    JSONB NOT NULL DEFAULT '[]',
  minutes         TEXT,
  minutes_sent_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX meetings_starts_at_idx ON meetings (starts_at);
CREATE INDEX meetings_initiative_idx ON meetings (initiative_id);

-- Agentes asignados a cada reunión + el contexto/insight que llevan.
CREATE TABLE meeting_agents (
  meeting_id   TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  agent_id     TEXT NOT NULL REFERENCES agents(id),
  status       TEXT NOT NULL DEFAULT 'Escuchando',
  insight      TEXT,
  actions      JSONB NOT NULL DEFAULT '[]',
  context_docs INT NOT NULL DEFAULT 0,
  PRIMARY KEY (meeting_id, agent_id)
);

-- Puntos previos (prep) y objetivos de cada reunión.
CREATE TABLE meeting_items (
  id         TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('prep', 'objective')),
  text       TEXT NOT NULL,
  agent_id   TEXT REFERENCES agents(id),
  done       BOOLEAN NOT NULL DEFAULT false,
  position   INT NOT NULL DEFAULT 0
);
CREATE INDEX meeting_items_meeting_idx ON meeting_items (meeting_id);

-- Memoria de los agentes: preguntas y respuestas dentro de cada reunión.
CREATE TABLE agent_messages (
  id         TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  agent_id   TEXT NOT NULL REFERENCES agents(id),
  question   TEXT NOT NULL,
  answer     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX agent_messages_meeting_idx ON agent_messages (meeting_id, created_at);
