import { Hono } from "hono";
import { z } from "zod";
import { isRealDate, weekDays, weekStart } from "../../shared/dates";
import { DAY_NOTE_MAX, TASK_TITLE_MAX, TASK_TITLE_MIN } from "../../shared/limits";
import { taskStatus } from "../../shared/status";
import type { Task } from "../../shared/types";
import { DIFFICULTIES } from "../../shared/xp";
import { behindOf, dayOf, dismissBehind, getTask, insertTask, notesBetween, tasksBetween, todoOf, updateTask } from "../db";
import { badRequest, readBody, serverNowISO, serverToday, type Ctx } from "../http";
import type { Env } from "../index";

const NOT_FOUND = "Tarefa não encontrada.";

const dateSchema = z.string({ error: "Data inválida." }).refine(isRealDate, "Data inválida (use AAAA-MM-DD).");
const timeSchema = z
  .string({ error: "Horário inválido." })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (use HH:MM).");
const periodSchema = z.enum(["morning", "afternoon", "night"], { error: "Período inválido." });
const areaSchema = z.enum(["work", "school", "personal"], { error: "Área inválida." });
const difficultySchema = z.enum(DIFFICULTIES, { error: "Dificuldade inválida." });
const titleSchema = z
  .string({ error: "Título inválido." })
  .trim()
  .min(TASK_TITLE_MIN, "Informe um título.")
  .max(TASK_TITLE_MAX, `O título deve ter no máximo ${TASK_TITLE_MAX} caracteres.`);

const createSchema = z.object({
  title: titleSchema,
  /** null ou ausente = sem data (lista "A fazer"). */
  date: dateSchema.nullish(),
  time: timeSchema.nullish(),
  /** null ou ausente = pela hora (ou "Sem período"). */
  period: periodSchema.nullish(),
  area: areaSchema.nullish(),
  difficulty: difficultySchema.optional(),
});
const patchSchema = z.object({
  title: titleSchema.optional(),
  date: dateSchema.nullable().optional(),
  time: timeSchema.nullable().optional(),
  period: periodSchema.nullable().optional(),
  area: areaSchema.nullable().optional(),
  difficulty: difficultySchema.optional(),
  done: z.boolean({ error: "Valor inválido." }).optional(),
  /** true = "Entendi" (some do aviso "ficou para trás"); false volta ao aviso. */
  dismissed: z.boolean({ error: "Valor inválido." }).optional(),
});
const moveSchema = z.object({ date: dateSchema });
const noteSchema = z.object({
  text: z
    .string({ error: "Texto inválido." })
    .max(DAY_NOTE_MAX, `A anotação deve ter no máximo ${DAY_NOTE_MAX} caracteres.`),
});

const notFound = (c: Ctx) => c.json({ error: NOT_FOUND }, 404);

export const taskRoutes = new Hono<{ Bindings: Env }>();

taskRoutes.get("/api/week", async (c) => {
  const startParam = c.req.query("start");
  if (!startParam || !isRealDate(startParam)) {
    return badRequest(c, "Informe start=AAAA-MM-DD.", { start: "Data inválida (use AAAA-MM-DD)." });
  }
  const start = weekStart(startParam);
  const days = weekDays(start);
  const [tasks, notes] = await Promise.all([
    tasksBetween(c.env.DB, days[0], days[6]),
    notesBetween(c.env.DB, days[0], days[6]),
  ]);
  return c.json({ start, days, tasks, notes });
});

/** O dia em manhã, tarde e noite + gaveta Solto (sem data) + ocorrências das fixas do dia. */
taskRoutes.get("/api/day", async (c) => {
  const today = serverToday(c);
  const date = c.req.query("date") ?? today;
  if (!isRealDate(date)) return badRequest(c, "Informe date=AAAA-MM-DD.", { date: "Data inválida (use AAAA-MM-DD)." });
  return c.json(await dayOf(c.env.DB, date, today));
});

/** O que ficou para trás (dias passados desde o corte, não feitas, sem "Entendi") e a contagem por dia. */
taskRoutes.get("/api/behind", async (c) => c.json(await behindOf(c.env.DB, serverToday(c))));

/** "Entendi tudo": some tudo do aviso. As tarefas continuam vermelhas no dia delas e "não feitas" no resumo. */
taskRoutes.post("/api/behind/dismiss", async (c) =>
  c.json({ dismissed: await dismissBehind(c.env.DB, serverToday(c), serverNowISO(c)) }),
);

/** Lista "A fazer" do dia: sem data (pendentes + feitas nesse dia) e compromissos do dia. */
taskRoutes.get("/api/todo", async (c) => {
  const date = c.req.query("date") ?? serverToday(c);
  if (!isRealDate(date)) return badRequest(c, "Informe date=AAAA-MM-DD.", { date: "Data inválida (use AAAA-MM-DD)." });
  return c.json(await todoOf(c.env.DB, date));
});

taskRoutes.post("/api/tasks", async (c) => {
  const body = await readBody(c, createSchema);
  if (!body.ok) return body.res;
  const now = new Date().toISOString();
  const task: Task = {
    id: crypto.randomUUID(),
    title: body.data.title,
    date: body.data.date ?? null,
    time: body.data.time ?? null,
    area: body.data.area ?? null,
    difficulty: body.data.difficulty ?? "medium",
    doneAt: null,
    movedFromId: null,
    period: body.data.period ?? null,
    dismissedAt: null,
    routineId: null,
    createdAt: now,
    updatedAt: now,
  };
  await insertTask(c.env.DB, task);
  return c.json({ task }, 201);
});

taskRoutes.patch("/api/tasks/:id", async (c) => {
  const body = await readBody(c, patchSchema);
  if (!body.ok) return body.res;
  const task = await getTask(c.env.DB, c.req.param("id"));
  if (!task) return notFound(c);
  const p = body.data;
  const now = new Date().toISOString();
  if (task.routineId && p.date !== undefined && p.date !== task.date) {
    return c.json({ error: "Fixa não muda de dia. Pule neste dia." }, 409);
  }
  const next: Task = {
    ...task,
    title: p.title ?? task.title,
    date: p.date === undefined ? task.date : p.date,
    time: p.time === undefined ? task.time : p.time,
    period: p.period === undefined ? task.period : p.period,
    area: p.area === undefined ? task.area : p.area,
    difficulty: p.difficulty ?? task.difficulty,
    doneAt: p.done === undefined ? task.doneAt : p.done ? (task.doneAt ?? serverNowISO(c)) : null,
    dismissedAt: p.dismissed === undefined ? task.dismissedAt : p.dismissed ? (task.dismissedAt ?? serverNowISO(c)) : null,
    updatedAt: now,
  };
  await updateTask(c.env.DB, next);
  return c.json({ task: next });
});

taskRoutes.delete("/api/tasks/:id", async (c) => {
  const id = c.req.param("id");
  const res = await c.env.DB.prepare("DELETE FROM tasks WHERE id = ?").bind(id).run();
  if (!res.meta.changes) return notFound(c);
  return c.json({ id });
});

taskRoutes.post("/api/tasks/:id/move", async (c) => {
  const body = await readBody(c, moveSchema);
  if (!body.ok) return body.res;
  const task = await getTask(c.env.DB, c.req.param("id"));
  if (!task) return notFound(c);
  if (body.data.date < serverToday(c)) return c.json({ error: "Escolha hoje ou um dia futuro." }, 400);
  if (task.doneAt) return c.json({ error: "Tarefa já concluída." }, 409);
  if (task.routineId) return c.json({ error: "Fixa não muda de dia. Pule neste dia." }, 409);
  const now = new Date().toISOString();
  if (taskStatus(task) === "not_done") {
    const existing = await c.env.DB.prepare("SELECT 1 AS x FROM tasks WHERE moved_from_id = ? LIMIT 1").bind(task.id).first();
    if (existing) return c.json({ error: "Essa tarefa já foi levada para outro dia." }, 409);
    const copy: Task = {
      ...task,
      id: crypto.randomUUID(),
      date: body.data.date,
      movedFromId: task.id,
      dismissedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await insertTask(c.env.DB, copy);
    return c.json({ task: copy, copied: true });
  }
  const moved: Task = { ...task, date: body.data.date, updatedAt: now };
  await updateTask(c.env.DB, moved);
  return c.json({ task: moved, copied: false });
});

taskRoutes.put("/api/day-notes/:date", async (c) => {
  const date = c.req.param("date");
  if (!isRealDate(date)) return badRequest(c, "Data inválida.", { date: "Data inválida (use AAAA-MM-DD)." });
  const body = await readBody(c, noteSchema);
  if (!body.ok) return body.res;
  const text = body.data.text.trim();
  if (!text) {
    await c.env.DB.prepare("DELETE FROM day_notes WHERE date = ?").bind(date).run();
    return c.json({ note: null });
  }
  await c.env.DB.prepare(
    "INSERT INTO day_notes (date, text) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET text = excluded.text",
  )
    .bind(date, text)
    .run();
  return c.json({ note: { date, text } });
});
