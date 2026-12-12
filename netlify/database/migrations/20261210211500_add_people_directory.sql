-- Directorio de personas reales que se pueden invitar a reuniones.
-- Se llena con el equipo de la demo (POST /api/demo/reset) y con cada invitado
-- nuevo que se agrega por email al crear una reunión.

CREATE TABLE people (
  email      TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  initials   TEXT NOT NULL,
  role       TEXT,
  is_guest   BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- La app pasó a inglés: estado por defecto de un agente en una reunión.
ALTER TABLE meeting_agents ALTER COLUMN status SET DEFAULT 'Listening';
