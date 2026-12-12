-- La app pasó a llamarse Oatmeet.
-- Actualiza los datos de demo ya guardados: emails (@meetify.demo → @oatmeet.demo) y
-- links de reunión (meet.meetify.demo → meet.oatmeet.demo). Así el usuario actual
-- (joaquin@oatmeet.demo) sigue coincidiendo con los organizadores guardados.
-- Las trazas históricas de los agentes (agent_messages) no se modifican.

-- Directorio de personas (email es la clave primaria).
UPDATE people p
SET email = replace(p.email, '@meetify.demo', '@oatmeet.demo')
WHERE p.email LIKE '%@meetify.demo'
  AND NOT EXISTS (SELECT 1 FROM people x WHERE x.email = replace(p.email, '@meetify.demo', '@oatmeet.demo'));
DELETE FROM people WHERE email LIKE '%@meetify.demo';

-- Reuniones: organizador, participantes y link.
UPDATE meetings
SET organizer_email = replace(organizer_email, '@meetify.demo', '@oatmeet.demo')
WHERE organizer_email LIKE '%@meetify.demo';

UPDATE meetings
SET participants = replace(participants::text, '@meetify.demo', '@oatmeet.demo')::jsonb
WHERE participants::text LIKE '%@meetify.demo%';

UPDATE meetings
SET meeting_url = replace(meeting_url, 'meet.meetify.demo', 'meet.oatmeet.demo')
WHERE meeting_url LIKE '%meet.meetify.demo%';

-- Proyectos: organizador.
UPDATE initiatives
SET organizer_email = replace(organizer_email, '@meetify.demo', '@oatmeet.demo')
WHERE organizer_email LIKE '%@meetify.demo';

-- Sugerencias guardadas: participantes y organizador dentro del contenido.
UPDATE meeting_suggestions
SET payload = replace(payload::text, '@meetify.demo', '@oatmeet.demo')::jsonb
WHERE payload::text LIKE '%@meetify.demo%';
