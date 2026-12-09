import { BEHIND_FROM, daysLabel, formatDays, parseDays, periodOf, routineAppliesOn, PERIODS } from "../shared/periods";
import type { BehindView, DayNote, DayTask, DayView, Period, Routine, Task, TodoView } from "../shared/types";
import { XP_DONE_AT_FROM, type Difficulty } from "../shared/xp";

/** Dia local (America/Sao_Paulo, -3 h fixo, sem horário de verão; o mesmo de shared/dates.ts) de done_at. */
export const DONE_DAY_SQL = "date(done_at, '-3 hours')";

export type TaskRow = {
  id: string;
  title: string;
  date: string | null;
  time: string | null;
  area: string | null;
  difficulty: string;
  done_at: string | null;
  moved_from_id: string | null;
  period: string | null;
  dismissed_at: string | null;
  routine_id: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Linha de fixa que não cobra o passado: desmarcada (ou pulada) não é "não feita" em nenhum lugar.
 * Só conta quando feita.
 */
export const UNCHARGED_SQL = "(routine_id IS NOT NULL AND done_at IS NULL)";

export function rowToTask(r: TaskRow): Task {
  return {
    id: r.id,
    title: r.title,
    date: r.date,
    time: r.time,
    area: r.area as Task["area"],
    difficulty: r.difficulty as Task["difficulty"],
    doneAt: r.done_at,
    movedFromId: r.moved_from_id,
    period: r.period as Period | null,
    dismissedAt: r.dismissed_at,
    routineId: r.routine_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function getTask(db: D1Database, id: string): Promise<Task | null> {
  const row = await db.prepare("SELECT * FROM tasks WHERE id = ?").bind(id).first<TaskRow>();
  return row ? rowToTask(row) : null;
}

export async function insertTask(db: D1Database, t: Task): Promise<void> {
  await db
    .prepare(
      "INSERT INTO tasks (id, title, date, time, area, difficulty, done_at, moved_from_id, period, dismissed_at, routine_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(t.id, t.title, t.date, t.time, t.area, t.difficulty, t.doneAt, t.movedFromId, t.period, t.dismissedAt, t.routineId, t.createdAt, t.updatedAt)
    .run();
}

export async function updateTask(db: D1Database, t: Task): Promise<void> {
  await db
    .prepare(
      "UPDATE tasks SET title = ?, date = ?, time = ?, area = ?, difficulty = ?, done_at = ?, period = ?, dismissed_at = ?, updated_at = ? WHERE id = ?",
    )
    .bind(t.title, t.date, t.time, t.area, t.difficulty, t.doneAt, t.period, t.dismissedAt, t.updatedAt, t.id)
    .run();
}

export async function tasksBetween(db: D1Database, from: string, to: string): Promise<Task[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM tasks WHERE date BETWEEN ? AND ? AND NOT ${UNCHARGED_SQL} ORDER BY date, time IS NULL, time, created_at, rowid`,
    )
    .bind(from, to)
    .all<TaskRow>();
  return results.map(rowToTask);
}

export async function notesBetween(db: D1Database, from: string, to: string): Promise<DayNote[]> {
  const { results } = await db
    .prepare("SELECT date, text FROM day_notes WHERE date BETWEEN ? AND ? ORDER BY date")
    .bind(from, to)
    .all<DayNote>();
  return results;
}

/** Lista "A fazer" de `date`: sem data e não feitas (mais antigas primeiro), sem data feitas nesse dia, e compromissos do dia. */
/** SQL do dia em que a tarefa feita conta XP (mesma regra de taskXpDay em shared/xp.ts). */
export const XP_DAY_SQL = `CASE WHEN date IS NULL OR ${DONE_DAY_SQL} >= '${XP_DONE_AT_FROM}' THEN ${DONE_DAY_SQL} ELSE date END`;

/** Tarefas do resumo: com dia na semana, mais as feitas que contam XP nela (dia local de done_at). */
export async function tasksForReport(db: D1Database, from: string, to: string): Promise<Task[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM tasks WHERE (date BETWEEN ?1 AND ?2 AND NOT ${UNCHARGED_SQL}) OR (done_at IS NOT NULL AND ${XP_DAY_SQL} BETWEEN ?1 AND ?2)
       ORDER BY date IS NULL, date, time IS NULL, time, created_at, rowid`,
    )
    .bind(from, to)
    .all<TaskRow>();
  return results.map(rowToTask);
}

/**
 * Lista "A fazer" de `date`: sem data e não feitas (mais antigas primeiro), sem data feitas nesse dia, e os
 * compromissos do dia. Nada passa de um dia para o outro: o que ficou para trás aparece só no aviso (behindOf).
 */
export async function todoOf(db: D1Database, date: string): Promise<TodoView> {
  const [undated, appointments] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM tasks WHERE date IS NULL AND (done_at IS NULL OR ${DONE_DAY_SQL} = ?)
         ORDER BY done_at IS NOT NULL, done_at, created_at, rowid`,
      )
      .bind(date)
      .all<TaskRow>(),
    db
      .prepare(
        `SELECT * FROM tasks WHERE date = ? AND NOT ${UNCHARGED_SQL}
         ORDER BY time IS NULL, time, created_at, rowid`,
      )
      .bind(date)
      .all<TaskRow>(),
  ]);
  return { date, undated: undated.results.map(rowToTask), appointments: appointments.results.map(rowToTask) };
}

// ---------------------------------------------------------------------------
// Fixas
// ---------------------------------------------------------------------------

export type RoutineRow = {
  id: string;
  title: string;
  period: string | null;
  time: string | null;
  area: string | null;
  difficulty: string;
  days: string;
  start_date: string;
  created_at: string;
  archived_at: string | null;
};

export const rowToRoutine = (r: RoutineRow): Routine => ({
  id: r.id,
  title: r.title,
  period: r.period as Period | null,
  time: r.time,
  area: r.area as Routine["area"],
  difficulty: r.difficulty as Difficulty,
  days: parseDays(r.days),
  startDate: r.start_date,
  createdAt: r.created_at,
  archivedAt: r.archived_at,
});

export async function getRoutine(db: D1Database, id: string): Promise<Routine | null> {
  const r = await db.prepare("SELECT * FROM routines WHERE id = ?").bind(id).first<RoutineRow>();
  return r ? rowToRoutine(r) : null;
}

/** Fixas ativas (não arquivadas), na ordem em que foram criadas. */
export async function activeRoutines(db: D1Database): Promise<Routine[]> {
  const { results } = await db
    .prepare("SELECT * FROM routines WHERE archived_at IS NULL ORDER BY created_at, rowid")
    .all<RoutineRow>();
  return results.map(rowToRoutine);
}

export async function saveRoutine(db: D1Database, r: Routine): Promise<void> {
  await db
    .prepare(
      `INSERT INTO routines (id, title, period, time, area, difficulty, days, start_date, created_at, archived_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
       ON CONFLICT(id) DO UPDATE SET title = ?2, period = ?3, time = ?4, area = ?5, difficulty = ?6, days = ?7, archived_at = ?10`,
    )
    .bind(r.id, r.title, r.period, r.time, r.area, r.difficulty, formatDays(r.days), r.startDate, r.createdAt, r.archivedAt)
    .run();
}

/** A tarefa de uma fixa num dia (a linha só existe depois de marcar, desmarcar ou pular). */
export async function routineTask(db: D1Database, routineId: string, date: string): Promise<Task | null> {
  const row = await db
    .prepare("SELECT * FROM tasks WHERE routine_id = ? AND date = ?")
    .bind(routineId, date)
    .first<TaskRow>();
  return row ? rowToTask(row) : null;
}

/**
 * Marca (done), desmarca (open) ou pula (skipped) a ocorrência de uma fixa num dia. Cria a linha na hora
 * (idempotente pelo índice único routine_id + date); desmarcar mantém a linha, só limpa done_at.
 */
export async function setRoutineState(
  db: D1Database,
  r: Routine,
  date: string,
  state: "done" | "open" | "skipped",
  nowISO: string,
): Promise<Task> {
  const createdAt = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO tasks (id, title, date, time, area, difficulty, done_at, moved_from_id, period, dismissed_at, routine_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, NULL, ?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), r.title, date, r.time, r.area, r.difficulty, r.period, r.id, createdAt, createdAt)
    .run();
  await db
    .prepare(
      `UPDATE tasks SET done_at = CASE WHEN ?1 = 'done' THEN COALESCE(done_at, ?2) ELSE NULL END,
         dismissed_at = CASE WHEN ?1 = 'skipped' THEN COALESCE(dismissed_at, ?2) ELSE NULL END,
         updated_at = ?3
       WHERE routine_id = ?4 AND date = ?5`,
    )
    .bind(state, nowISO, createdAt, r.id, date)
    .run();
  return (await routineTask(db, r.id, date))!;
}

// ---------------------------------------------------------------------------
// Ficou para trás
// ---------------------------------------------------------------------------

/** Condição SQL de isBehind (shared/periods.ts); ?1 = hoje. Já levada para outro dia (existe cópia) também sai. */
const BEHIND_SQL = `date IS NOT NULL AND date >= '${BEHIND_FROM}' AND date < ?1 AND done_at IS NULL AND dismissed_at IS NULL
  AND routine_id IS NULL AND NOT EXISTS (SELECT 1 FROM tasks c WHERE c.moved_from_id = tasks.id)`;

export async function behindOf(db: D1Database, today: string): Promise<BehindView> {
  const { results } = await db
    .prepare(`SELECT * FROM tasks WHERE ${BEHIND_SQL} ORDER BY date, time IS NULL, time, created_at, rowid`)
    .bind(today)
    .all<TaskRow>();
  const items = results.map(rowToTask);
  const byDay: Record<string, number> = {};
  for (const t of items) byDay[t.date!] = (byDay[t.date!] ?? 0) + 1;
  return { items, byDay };
}

/** "Entendi tudo": dispensa de uma vez tudo o que está no aviso. */
export async function dismissBehind(db: D1Database, today: string, nowISO: string): Promise<number> {
  const res = await db
    .prepare(`UPDATE tasks SET dismissed_at = ?2, updated_at = ?2 WHERE ${BEHIND_SQL}`)
    .bind(today, nowISO)
    .run();
  return res.meta.changes ?? 0;
}

// ---------------------------------------------------------------------------
// O dia em períodos
// ---------------------------------------------------------------------------

const RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };

/** Hora (sem hora por último), dificuldade (alta, média, baixa), criação. */
const inPeriod = (a: Task, b: Task) =>
  (a.time ?? "99:99").localeCompare(b.time ?? "99:99") ||
  (RANK[a.difficulty] ?? 1) - (RANK[b.difficulty] ?? 1) ||
  a.createdAt.localeCompare(b.createdAt);

/**
 * O dia `date` em manhã, tarde e noite (+ "sem período"), com a gaveta Solto.
 * Entram: tarefas com date = o dia; as sem data feitas nesse dia; a ocorrência de cada fixa que vale no dia
 * (sem criar linha) a partir de hoje (`today`): fixa não cobra o passado.
 * Fixas puladas (dismissed_at) e desmarcadas em dia passado não aparecem.
 */
export async function dayOf(db: D1Database, date: string, today: string): Promise<DayView> {
  const [rows, undatedDone, solto, routines, doneOn] = await Promise.all([
    db.prepare("SELECT * FROM tasks WHERE date = ?").bind(date).all<TaskRow>(),
    db
      .prepare(`SELECT * FROM tasks WHERE date IS NULL AND done_at IS NOT NULL AND ${DONE_DAY_SQL} = ?`)
      .bind(date)
      .all<TaskRow>(),
    db.prepare("SELECT * FROM tasks WHERE date IS NULL AND done_at IS NULL ORDER BY created_at, rowid").all<TaskRow>(),
    db.prepare("SELECT * FROM routines ORDER BY created_at, rowid").all<RoutineRow>(),
    db.prepare(`SELECT * FROM tasks WHERE done_at IS NOT NULL AND ${XP_DAY_SQL} = ?`).bind(date).all<TaskRow>(),
  ]);
  const routineById = new Map(routines.results.map((r) => [r.id, rowToRoutine(r)]));
  const items: DayTask[] = [];
  const withRow = new Set<string>();
  for (const row of [...rows.results, ...undatedDone.results]) {
    const task: DayTask = rowToTask(row);
    if (task.routineId) {
      withRow.add(task.routineId);
      // Fixa: só feita, ou aberta de hoje em diante (desmarcada no passado e pulada não aparecem).
      if (!task.doneAt && (date < today || task.dismissedAt)) continue;
      const r = routineById.get(task.routineId);
      if (r) task.fixed = daysLabel(r.days);
    }
    items.push(task);
  }
  // Ocorrências virtuais (sem linha no banco): hoje e dias futuros.
  if (date >= today) {
    for (const r of routineById.values()) {
      if (!routineAppliesOn(r, date) || withRow.has(r.id)) continue;
      items.push({
        id: `routine:${r.id}:${date}`,
        title: r.title,
        date,
        time: r.time,
        area: r.area,
        difficulty: r.difficulty,
        doneAt: null,
        movedFromId: null,
        period: r.period,
        dismissedAt: null,
        routineId: r.id,
        createdAt: r.createdAt,
        updatedAt: r.createdAt,
        virtual: true,
        fixed: daysLabel(r.days),
      });
    }
  }
  const view: DayView = {
    date,
    morning: [],
    afternoon: [],
    night: [],
    none: [],
    solto: solto.results.map(rowToTask),
    doneOther: [],
  };
  for (const t of items) (periodOf(t) ? view[periodOf(t)!] : view.none).push(t);
  for (const key of [...PERIODS, "none"] as const) view[key].sort(inPeriod);
  const shown = new Set(items.map((t) => t.id));
  view.doneOther = doneOn.results.map(rowToTask).filter((t) => !shown.has(t.id));
  return view;
}
