import { Hono } from "hono";
import { z } from "zod";
import { isRealDate } from "../../shared/dates";
import { TASK_TITLE_MAX, TASK_TITLE_MIN } from "../../shared/limits";
import { routineAppliesOn } from "../../shared/periods";
import type { Routine } from "../../shared/types";
import { DIFFICULTIES } from "../../shared/xp";
import { activeRoutines, getRoutine, saveRoutine, setRoutineState } from "../db";
import { badRequest, readBody, serverNowISO, serverToday, type Ctx } from "../http";
import type { Env } from "../index";

const NOT_FOUND = "Fixa não encontrada.";
const FIXAS_MAX = 30;

const title = z
  .string({ error: "Título inválido." })
  .trim()
  .min(TASK_TITLE_MIN, "Informe um título.")
  .max(TASK_TITLE_MAX, `O título deve ter no máximo ${TASK_TITLE_MAX} caracteres.`);
const period = z.enum(["morning", "afternoon", "night"], { error: "Período inválido." });
const time = z.string({ error: "Horário inválido." }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (use HH:MM).");
const area = z.enum(["work", "school", "personal"], { error: "Área inválida." });
const difficulty = z.enum(DIFFICULTIES, { error: "Dificuldade inválida." });
const days = z
  .array(z.number({ error: "Dia inválido." }).int("Dia inválido.").min(0, "Dia inválido.").max(6, "Dia inválido."), {
    error: "Escolha os dias.",
  })
  .min(1, "Escolha ao menos um dia.")
  .max(7)
  .transform((d) => [...new Set(d)].sort((a, b) => a - b));

const createSchema = z.object({
  title,
  period: period.nullish(),
  time: time.nullish(),
  area: area.nullish(),
  difficulty: difficulty.optional(),
  days,
});
const patchSchema = z.object({
  title: title.optional(),
  period: period.nullable().optional(),
  time: time.nullable().optional(),
  area: area.nullable().optional(),
  difficulty: difficulty.optional(),
  days: days.optional(),
});
const stateSchema = z.object({ state: z.enum(["done", "open", "skipped"], { error: "Estado inválido." }) });

const notFound = (c: Ctx) => c.json({ error: NOT_FOUND }, 404);

export const routineRoutes = new Hono<{ Bindings: Env }>();

routineRoutes.get("/api/routines", async (c) => c.json({ routines: await activeRoutines(c.env.DB) }));

routineRoutes.post("/api/routines", async (c) => {
  const body = await readBody(c, createSchema);
  if (!body.ok) return body.res;
  if ((await activeRoutines(c.env.DB)).length >= FIXAS_MAX) {
    return c.json({ error: `No máximo ${FIXAS_MAX} fixas. Arquive uma para criar outra.` }, 409);
  }
  const d = body.data;
  const routine: Routine = {
    id: crypto.randomUUID(),
    title: d.title,
    period: d.period ?? null,
    time: d.time ?? null,
    area: d.area ?? null,
    difficulty: d.difficulty ?? "medium",
    days: d.days,
    startDate: serverToday(c),
    createdAt: new Date().toISOString(),
    archivedAt: null,
  };
  await saveRoutine(c.env.DB, routine);
  return c.json({ routine }, 201);
});

routineRoutes.patch("/api/routines/:id", async (c) => {
  const body = await readBody(c, patchSchema);
  if (!body.ok) return body.res;
  const r = await getRoutine(c.env.DB, c.req.param("id"));
  if (!r || r.archivedAt) return notFound(c);
  const p = body.data;
  const next: Routine = {
    ...r,
    title: p.title ?? r.title,
    period: p.period === undefined ? r.period : p.period,
    time: p.time === undefined ? r.time : p.time,
    area: p.area === undefined ? r.area : p.area,
    difficulty: p.difficulty ?? r.difficulty,
    days: p.days ?? r.days,
  };
  await saveRoutine(c.env.DB, next);
  return c.json({ routine: next });
});

/** Arquiva: some de hoje em diante; o que já foi feito continua no histórico. */
routineRoutes.delete("/api/routines/:id", async (c) => {
  const r = await getRoutine(c.env.DB, c.req.param("id"));
  if (!r || r.archivedAt) return notFound(c);
  await saveRoutine(c.env.DB, { ...r, archivedAt: new Date().toISOString() });
  return c.json({ id: r.id });
});

/**
 * Marca (done), desmarca (open) ou pula (skipped) a ocorrência da fixa num dia. Cria a tarefa na hora
 * (uma por fixa por dia); desmarcar mantém a linha, só limpa done_at (sem XP).
 */
routineRoutes.put("/api/routines/:id/days/:date", async (c) => {
  const date = c.req.param("date");
  if (!isRealDate(date)) return badRequest(c, "Data inválida.", { date: "Data inválida (use AAAA-MM-DD)." });
  const body = await readBody(c, stateSchema);
  if (!body.ok) return body.res;
  const r = await getRoutine(c.env.DB, c.req.param("id"));
  if (!r) return notFound(c);
  const state = body.data.state;
  const existing = await c.env.DB.prepare("SELECT 1 AS x FROM tasks WHERE routine_id = ? AND date = ?").bind(r.id, date).first();
  // Arquivada ou fora dos dias dela só aceita mexer numa ocorrência que já existe.
  if ((r.archivedAt || !routineAppliesOn(r, date)) && !existing) {
    return badRequest(c, "Essa fixa não vale nesse dia.", { date: "A fixa não vale nesse dia." });
  }
  if (state === "done" && date > serverToday(c)) {
    return badRequest(c, "Não dá para marcar um dia futuro.", { date: "Escolha hoje." });
  }
  const task = await setRoutineState(c.env.DB, r, date, state, serverNowISO(c));
  return c.json({ task });
});
