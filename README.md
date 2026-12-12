# Oatmeet
> **Nota:** este proyecto antes se llamaba **Meetify**. Cambió a **Oatmeet** porque ese nombre ya estaba en uso. Si ves referencias a "meetify" (por ejemplo, en el nombre del repositorio o de la primera migración), se trata del mismo proyecto.

Reuniones de la semana con **agentes** (Tech, Finanzas, Business) que llevan el contexto de cada iniciativa, preparan puntos previos, responden preguntas, redactan la minuta y resumen la iniciativa.

## Correr la demo (modo mock)

```bash
npm install
cp .env.example .env      # VITE_DATA_SOURCE=mock
npm run dev               # http://localhost:5173
```

En modo mock todo corre en el navegador. No necesita Netlify. Los datos se generan relativos a la **semana actual**, y la reunión "Revisión pricing Q1" queda siempre como la próxima de hoy. Hacé clic en el avatar **JS** para reiniciar la demo.

Qué se puede probar:
- Grilla semanal con navegación entre semanas, búsqueda y línea de "ahora".
- Resumen del día, con la próxima reunión y el botón Empezar/Unirse.
- Agentes: con **+** sumás un agente a una reunión próxima.
- Reunión abierta:
  - Agentes con su insight y acciones rápidas.
  - Agregar y quitar agentes.
  - Tildar objetivos.
  - Preguntar a los agentes.
  - **Consultar resumen** de la iniciativa.
  - **Enviar minuta**: generar, editar y enviar.
- **Nueva reunión** con selector de **personas**: buscá por nombre, rol o email en el directorio del equipo, o escribí un email completo para invitar a alguien de afuera. Se maneja con teclado: ↑↓ para elegir, Enter para agregar y Backspace para quitar.

La interfaz está en inglés. Los agentes también responden en inglés, tanto en modo mock como con IA real.

## Modelo de dominio

```
Proyecto (initiative) ──► Definición ──[filtro]──► Plan ──► Action
                            ▲   │                              │
        meetings ───────────┘   │                              │
        (goals, agenda)         └── cambios ◄──────────────────┘
   agentes por dominio: reglas de negocio + memoria
```

- **Las meetings son la fase de análisis.** Cada reunión pertenece a un proyecto y alimenta su **definición**:
  - alcance (qué entra y qué no);
  - decisiones;
  - preguntas abiertas.
- **Los agentes son por dominio** (Tech, Finance, Business) y comparten sus **reglas de negocio** entre todos los proyectos. En cada reunión:
  - citan sus reglas, por ejemplo `[FIN-01]`;
  - proponen decisiones;
  - revisan cada propuesta, sea de un agente o de una persona, contra las reglas.
- **El agente propone y el organizador decide.**
  - Solo el organizador de la reunión aprueba o descarta las decisiones.
  - Una decisión que choca con una regla no se puede aprobar: hay que reformularla o descartarla.
  - Cada decisión guarda las reglas que cita y su versión.
- **Filtro para pasar a planificación.** Se pasa cuando se cumplen todas estas condiciones:
  - el alcance está aprobado por el organizador del proyecto;
  - no quedan preguntas abiertas que bloqueen;
  - todas las decisiones propuestas fueron revisadas;
  - cada agente de dominio da su visto bueno, es decir, no hay conflictos con sus reglas.

  El organizador del proyecto hace el pase con **Start planning**.
- **Reglas de ejemplo**: están en `shared/rules.ts`. Algunas traen un chequeo simple que detecta conflictos sin IA. Con el AI Gateway activo, el agente de cada dominio además revisa con el modelo, y se combinan los dos resultados.
- **En esta etapa:** Plan y Action quedan fuera de la demo. Una vez en planificación, los cambios deberían volver a la definición como pedidos de cambio.

## Reuniones sugeridas para la semana próxima

Cuando una semana termina con trabajo pendiente, los agentes sugieren un follow-up por proyecto para la semana siguiente. Las sugerencias se ven distintas en el calendario: borde punteado, fondo rayado y la etiqueta *Suggested*. Desde la semana actual hay un aviso que lleva a ellas.

- **Pendientes que cuentan**: preguntas abiertas, decisiones con conflicto, decisiones sin revisar y goals sin cumplir de reuniones que ya terminaron.
- **Horario**: el mismo día y hora que la última reunión del proyecto esa semana, con una duración de hasta 1 hora. Si choca, se corre al siguiente hueco libre entre las 08:00 y las 20:00, sin salir de esa semana.
- **Contenido**: con el AI Gateway activo, título, motivo y agenda los redactan los agentes, indicando quién lleva cada punto. Sin IA se arman con plantillas.
- **Confirmar u omitir**: decide el organizador de la reunión de origen. Al confirmar, se crea la reunión con la agenda como goals y los pendientes como puntos previos de cada agente. Una sugerencia confirmada u omitida no vuelve a aparecer esa semana.
- **Sin duplicados**: si el proyecto ya tiene una reunión la semana próxima, no se sugiere otra.
- **Sin regenerar de más**: en modo Netlify las sugerencias se guardan con una firma de sus pendientes. Mientras los pendientes no cambien, se reutiliza el contenido y no se vuelve a llamar al modelo.

## Arquitectura

```
shared/                 código común a frontend y backend
  types.ts              modelo de datos
  seed.ts               datos de demo (semana actual) + personas de los agentes
  brain.ts              prompts para la IA + respuestas mock
  rules.ts              reglas de negocio de ejemplo + chequeo de conflictos sin IA
  definition.ts         filtro "listo para planificar" + propuestas mock de los agentes
  suggestions.ts        reuniones sugeridas: pendientes, horario, plantillas y prompt
  store.ts              helpers del modo mock
src/
  data/source.ts        interfaz DataSource: lo ÚNICO que usa la UI
  data/mockSource.ts    implementación en memoria (VITE_DATA_SOURCE=mock)
  data/httpSource.ts    implementación real contra /api (VITE_DATA_SOURCE=netlify)
  components/           UI (semana, sidebar, modal de reunión, nueva reunión)
netlify/
  functions/api.mts     API REST (una función con router, ruta /api/*)
  lib/repo.ts           consultas a Netlify Database (@netlify/database)
  lib/ai.ts             Netlify AI Gateway (SDK de Anthropic, sin API key)
  lib/agents.ts         preguntar a los agentes, minuta y resumen (IA con respaldo mock)
  database/migrations/  esquema SQL (incluye la tabla people), se aplica solo en cada deploy
```

Pasar de mock a Netlify es cambiar `VITE_DATA_SOURCE`. Los componentes no cambian.

## Conectar Netlify Database + AI Gateway

1. Instalá la CLI: `npm i -g netlify-cli` (versión 26 o superior). Después corré `netlify login` y `netlify init`.
2. **Activá el AI Gateway**: necesita un deploy a producción. Corré `netlify deploy --prod` una vez. El `netlify.toml` ya pone `VITE_DATA_SOURCE=netlify` en el build.
3. La base de datos se crea sola porque `@netlify/database` está en `package.json`. Las migraciones de `netlify/database/migrations` se aplican en cada deploy.
4. Desarrollo local con todo real:
   ```bash
   netlify database migrations apply   # aplica el esquema en la base local
   VITE_DATA_SOURCE=netlify netlify dev
   ```
5. La primera carga de `/api/week` con la base vacía siembra la demo. Para reiniciarla: `POST /api/demo/reset` (o el avatar JS).

Variables opcionales en las funciones:
- `AI_MODE=mock` fuerza respuestas mock aunque el Gateway esté activo.
- `APP_TIMEZONE` es la zona horaria con la que los agentes leen los horarios. Por defecto es `America/Argentina/Cordoba`; hace falta porque Netlify corre en UTC.
- `AI_MODEL` define el modelo. Por defecto es `claude-sonnet-5-5`. La lista de modelos disponibles cambia; consultala en https://api.netlify.com/api/v1/ai-gateway/providers/detailed.

Si el Gateway falla o no está activo, los agentes responden con el mock. La demo no se rompe.

### Endpoints

| Método | Ruta | Uso |
|---|---|---|
| GET | `/api/health` | estado y si la IA está activa |
| GET | `/api/people` | directorio de personas (equipo + invitados) |
| GET | `/api/week?start=&tz=` | reuniones de la semana + agentes + iniciativas |
| POST | `/api/meetings` | crear reunión |
| GET | `/api/meetings/:id` | detalle completo |
| PATCH | `/api/meetings/:id/items/:itemId` | tildar objetivo |
| POST / DELETE | `/api/meetings/:id/agents[/:agentId]` | sumar o quitar agente |
| POST | `/api/meetings/:id/ask` | preguntar a los agentes (IA) |
| POST | `/api/meetings/:id/minutes/draft` | redactar minuta (IA) |
| POST | `/api/meetings/:id/minutes/send` | guardar y marcar como enviada |
| GET | `/api/meetings/:id/initiative-summary` | resumen de la iniciativa (IA, cache 1 h) |
| POST | `/api/demo/reset` | resembrar la demo |
| GET | `/api/rules` | reglas de negocio por dominio |
| GET | `/api/projects/:id/definition` | alcance, decisiones, preguntas y filtro |
| POST | `/api/projects/:id/scope` | agregar ítem de alcance (organizador del proyecto) |
| POST | `/api/projects/:id/scope/approve` | aprobar alcance (organizador del proyecto) |
| POST | `/api/projects/:id/phase` | pasar a planificación (requiere filtro en verde) |
| POST | `/api/meetings/:id/decisions` | una persona propone una decisión |
| POST | `/api/meetings/:id/agents/:agentId/propose` | un agente propone una decisión |
| POST | `/api/decisions/:id/review` | aprobar o descartar (organizador de la reunión) |
| POST | `/api/meetings/:id/questions` | agregar pregunta abierta |
| POST | `/api/questions/:id/resolve` | resolver pregunta (organizador) |
| GET | `/api/meetings/:id/agents/:agentId/context` | vista previa del contexto del agente |
| GET | `/api/suggestions?week=&tz=` | reuniones sugeridas para la semana próxima |
| POST | `/api/suggestions/:id/confirm` | confirmar: crea la reunión (organizador) |
| POST | `/api/suggestions/:id/dismiss` | omitir: no vuelve a sugerirse (organizador) |

## Costos y límites

Netlify Database y el AI Gateway funcionan en los planes con créditos, incluido el Free. Ambos **consumen créditos**: la base por cómputo y transferencia, la IA por tokens. Para una demo el consumo es bajo. Aun así, conviene mirar el uso en el panel de Netlify.

## Pendiente para producción

- **Envío de minutas por email**: `netlify/lib/agents.ts → sendMinutes()` hoy guarda la minuta y la marca como enviada. Ahí se conecta un proveedor de correo.
- **Usuarios y login**: hoy el usuario actual es siempre Joaquín (`currentUser()` en `netlify/lib/agents.ts`). Es el organizador de casi todas las reuniones; "Investor demo" y "1:1 with Lucía" tienen otro organizador, para ver la restricción. Con login real, `currentUser()` sale de `context.user`.
- **Administrar reglas**: hoy las reglas vienen del seed. Falta una pantalla para editarlas y versionarlas.
- **Directorio real**: hoy el equipo sale de `DIRECTORY` en `shared/seed.ts` y se carga en la tabla `people`. Para producción, sincronizalo desde Google Workspace, Slack o tu proveedor de identidad.
- Vistas Día y Mes.
