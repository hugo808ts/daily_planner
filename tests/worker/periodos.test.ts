import { env, SELF } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays } from "../../shared/dates";
import { BEHIND_FROM } from "../../shared/periods";

const BASE = "http://localhost";
/** Dia de hoje fixo para o servidor (X-Test-Today vale em DEV local), a partir do corte. */
const TODAY = addDays(BEHIND_FROM, 11); // 2026-12-21, segunda-feira (o resumo conta de segunda a sábado)
const call = (method: string, path: string, body?: unknown, today: string | null = TODAY) => {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (today) headers["X-Test-Today"] = today;
  return SELF.fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
};
const j = async (res: Response) => (await res.json()) as any;
const task = async (body: object) => (await j(await call("POST", "/api/tasks", body))).task;
const day = async (date = TODAY) => j(await call("GET", `/api/day?date=${date}`));
const titles = (list: any[]) => list.map((t) => t.title);

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM tasks"), env.DB.prepare("DELETE FROM routines")]);
});

describe("GET /api/day: períodos", () => {
  it("usa o período escolhido, senão a hora (antes de 12h manhã, até 18h tarde, depois noite) e 'sem período'", async () => {
    await task({ title: "A manhã", date: TODAY, period: "morning" });
    await task({ title: "B 11h59", date: TODAY, time: "11:59" });
    await task({ title: "C meio-dia", date: TODAY, time: "12:00" });
    await task({ title: "D 17h59", date: TODAY, time: "17:59" });
    await task({ title: "E 18h", date: TODAY, time: "18:00" });
    await task({ title: "F escolhida vence a hora", date: TODAY, time: "08:00", period: "night" });
    await task({ title: "G nada", date: TODAY });
    await task({ title: "H outro dia", date: addDays(TODAY, 1), period: "morning" });
    const v = await day();
    expect(titles(v.morning)).toEqual(["B 11h59", "A manhã"]); // com hora primeiro
    expect(titles(v.afternoon)).toEqual(["C meio-dia", "D 17h59"]);
    expect(titles(v.night)).toEqual(["F escolhida vence a hora", "E 18h"]);
    expect(titles(v.none)).toEqual(["G nada"]);
    expect((await call("GET", "/api/day?date=2026-13-01")).status).toBe(400);
  });

  it("Solto = sem data e não feitas; feita hoje fica no dia (riscada) e some amanhã", async () => {
    const open = await task({ title: "Solta" });
    const done = await task({ title: "Solta e feita" });
    await call("PATCH", `/api/tasks/${done.id}`, { done: true });
    const v = await day();
    expect(titles(v.solto)).toEqual(["Solta"]);
    expect(titles(v.none)).toEqual(["Solta e feita"]);
    expect(v.none[0].doneAt).not.toBeNull();
    const next = await day(addDays(TODAY, 1));
    expect(titles(next.none)).toEqual([]);
    expect(next.solto.map((t: any) => t.id)).toEqual([open.id]);
  });

  it("jogar do Solto para um período de hoje (PATCH date + period) tira da gaveta", async () => {
    const t = await task({ title: "Solta" });
    const res = await j(await call("PATCH", `/api/tasks/${t.id}`, { date: TODAY, period: "afternoon" }));
    expect(res.task).toMatchObject({ date: TODAY, period: "afternoon" });
    const v = await day();
    expect(v.solto).toEqual([]);
    expect(titles(v.afternoon)).toEqual(["Solta"]);
    expect((await call("PATCH", `/api/tasks/${t.id}`, { period: "madrugada" })).status).toBe(400);
  });

  it("planejar outro dia: só aparece naquele dia", async () => {
    await task({ title: "Futura", date: addDays(TODAY, 3), period: "night" });
    expect(titles((await day()).night)).toEqual([]);
    expect(titles((await day(addDays(TODAY, 3))).night)).toEqual(["Futura"]);
  });

  it("'Já fiz' de um dia passado conta XP hoje e aparece em doneOther", async () => {
    const t = await task({ title: "Velha", date: addDays(TODAY, -3), difficulty: "high" });
    await call("PATCH", `/api/tasks/${t.id}`, { done: true });
    const v = await day();
    expect(v.doneOther.map((x: any) => x.id)).toEqual([t.id]);
    expect([...v.morning, ...v.afternoon, ...v.night, ...v.none]).toEqual([]);
    // O dia antigo mostra a tarefa feita, riscada.
    expect(titles((await day(addDays(TODAY, -3))).none)).toEqual(["Velha"]);
  });
});

describe("todoOf: nada passa de um dia para o outro", () => {
  it("tarefa de ontem não feita não vem para a lista de hoje", async () => {
    await task({ title: "Ontem", date: addDays(TODAY, -1) });
    await task({ title: "Hoje", date: TODAY });
    const view = await j(await call("GET", `/api/todo?date=${TODAY}`));
    expect(titles(view.appointments)).toEqual(["Hoje"]);
    expect(titles((await day()).none)).toEqual(["Hoje"]);
  });
});

describe("ficou para trás", () => {
  it("só conta do corte em diante: enxurrada de outubro fica de fora", async () => {
    await task({ title: "Outubro", date: "2026-10-15" });
    await task({ title: "Véspera do corte", date: addDays(BEHIND_FROM, -1) });
    const a = await task({ title: "No corte", date: BEHIND_FROM, time: "09:00" });
    const b = await task({ title: "Depois", date: addDays(BEHIND_FROM, 2) });
    await task({ title: "Hoje", date: TODAY });
    await task({ title: "Amanhã", date: addDays(TODAY, 1) });
    await task({ title: "Solta" });
    const v = await j(await call("GET", "/api/behind"));
    expect(v.items.map((t: any) => t.id)).toEqual([a.id, b.id]);
    expect(v.byDay).toEqual({ [BEHIND_FROM]: 1, [addDays(BEHIND_FROM, 2)]: 1 });
  });

  it("feitas, dispensadas e já levadas para outro dia saem do aviso; fixa não cobra o passado", async () => {
    const d = BEHIND_FROM;
    const done = await task({ title: "Feita", date: d });
    await call("PATCH", `/api/tasks/${done.id}`, { done: true });
    const gone = await task({ title: "Entendi", date: d });
    await call("PATCH", `/api/tasks/${gone.id}`, { dismissed: true });
    const moved = await task({ title: "Levada", date: d });
    expect((await call("POST", `/api/tasks/${moved.id}/move`, { date: addDays(TODAY, 1) })).status).toBe(200);
    const left = await task({ title: "Fica", date: d });
    const r = (await j(await call("POST", "/api/routines", { title: "Fixa", days: [0, 1, 2, 3, 4, 5, 6] }))).routine;
    await call("PUT", `/api/routines/${r.id}/days/${d}`, { state: "open" }, d); // linha de fixa aberta no passado
    const v = await j(await call("GET", "/api/behind"));
    expect(titles(v.items)).toEqual(["Fica"]);
    expect(v.items[0].id).toBe(left.id);
  });

  it("'Entendi' só tira do aviso: continua não feita no dia e no resumo, e vermelha no dia passado", async () => {
    // O resumo usa o relógio real do servidor: a data tem de ser anterior a hoje de verdade.
    const d = "2026-12-01";
    const t = await task({ title: "Esquecida", date: d, time: "10:00" });
    const patched = (await j(await call("PATCH", `/api/tasks/${t.id}`, { dismissed: true }))).task;
    expect(patched.dismissedAt).not.toBeNull();
    // O dia passado ainda mostra a tarefa, não feita.
    expect(titles((await day(d)).morning)).toEqual(["Esquecida"]);
    // E o resumo da semana continua contando como não feita.
    const rep = await j(await call("GET", `/api/report?start=${d}`));
    expect(rep.report.notDone).toBe(1);
    expect(titles(rep.report.notDoneTasks)).toEqual(["Esquecida"]);
  });

  it("dispensar tira do aviso e dispensar de novo (dismissed false) devolve", async () => {
    const t = await task({ title: "Esquecida", date: BEHIND_FROM });
    expect((await j(await call("GET", "/api/behind"))).items).toHaveLength(1);
    await call("PATCH", `/api/tasks/${t.id}`, { dismissed: true });
    expect((await j(await call("GET", "/api/behind"))).items).toEqual([]);
    await call("PATCH", `/api/tasks/${t.id}`, { dismissed: false });
    expect((await j(await call("GET", "/api/behind"))).items).toHaveLength(1);
  });

  it("'Entendi tudo' dispensa tudo de uma vez; 'Já fiz' marca feita hoje e o XP vale hoje", async () => {
    const d = BEHIND_FROM;
    const a = await task({ title: "A", date: d });
    await task({ title: "B", date: addDays(d, 1) });
    await task({ title: "C", date: addDays(d, 2) });
    const fez = (await j(await call("PATCH", `/api/tasks/${a.id}`, { done: true }))).task;
    expect(fez.date).toBe(d); // continua no dia antigo
    expect(fez.doneAt).toBe(`${TODAY}T15:00:00.000Z`); // marcada "hoje" (X-Test-Today)
    const res = await j(await call("POST", "/api/behind/dismiss"));
    expect(res.dismissed).toBe(2);
    expect((await j(await call("GET", "/api/behind"))).items).toEqual([]);
    const v = await day();
    expect(v.doneOther.map((x: any) => x.id)).toEqual([a.id]);
  });
});

describe("fixas", () => {
  const mk = async (body: object = {}) =>
    (await j(await call("POST", "/api/routines", { title: "Treinar", days: [1, 3, 5], ...body }))).routine;

  it("cria, valida, edita e arquiva", async () => {
    const r = await mk({ period: "afternoon", time: "16:00", difficulty: "high" });
    expect(r).toMatchObject({ title: "Treinar", period: "afternoon", time: "16:00", days: [1, 3, 5], startDate: TODAY, archivedAt: null });
    expect((await call("POST", "/api/routines", { title: "x", days: [] })).status).toBe(400);
    expect((await call("POST", "/api/routines", { title: "x", days: [7] })).status).toBe(400);
    expect((await call("POST", "/api/routines", { title: " ", days: [1] })).status).toBe(400);
    const edited = (await j(await call("PATCH", `/api/routines/${r.id}`, { title: "Treinar perna", days: [5, 1, 1] }))).routine;
    expect(edited).toMatchObject({ title: "Treinar perna", days: [1, 5] });
    expect((await j(await call("GET", "/api/routines"))).routines).toHaveLength(1);
    expect((await call("DELETE", `/api/routines/${r.id}`)).status).toBe(200);
    expect((await j(await call("GET", "/api/routines"))).routines).toEqual([]);
    expect((await call("DELETE", `/api/routines/${r.id}`)).status).toBe(404);
  });

  it("aparece sozinha nos dias certos e no período combinado, sem criar linha", async () => {
    // 2026-12-14 é segunda: segunda, quarta e sexta (1, 3, 5).
    await mk({ period: "afternoon", time: "16:00" });
    await call("PATCH", "/api/routines/none", {}); // 404 inofensivo
    const mon = "2026-12-21";
    const fri = addDays(mon, 4);
    const sat = addDays(mon, 5);
    const onMon = await j(await call("GET", `/api/day?date=${mon}`, undefined, mon));
    expect(onMon.afternoon).toHaveLength(1);
    expect(onMon.afternoon[0]).toMatchObject({ title: "Treinar", time: "16:00", virtual: true, fixed: "seg · qua · sex", routineId: expect.any(String) });
    expect((await j(await call("GET", `/api/day?date=${fri}`, undefined, mon))).afternoon).toHaveLength(1);
    expect((await j(await call("GET", `/api/day?date=${sat}`, undefined, mon))).afternoon).toHaveLength(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM tasks").first<{ n: number }>())!.n).toBe(0);
  });

  it("não cobra o passado nem aparece antes de começar", async () => {
    const r = await mk({ days: [0, 1, 2, 3, 4, 5, 6] });
    expect((await day(addDays(TODAY, -1))).none).toEqual([]);
    expect(titles((await day(addDays(TODAY, 1))).none)).toEqual(["Treinar"]);
    expect(r.startDate).toBe(TODAY);
  });

  it("marcar cria a tarefa; marcar de novo não duplica (UNIQUE routine_id + date); desmarcar limpa done_at e mantém a linha", async () => {
    const r = await mk({ days: [0, 1, 2, 3, 4, 5, 6], difficulty: "low" });
    const put = (state: string, date = TODAY) => call("PUT", `/api/routines/${r.id}/days/${date}`, { state });
    const a = (await j(await put("done"))).task;
    expect(a).toMatchObject({ routineId: r.id, date: TODAY, title: "Treinar", difficulty: "low" });
    expect(a.doneAt).toBe(`${TODAY}T15:00:00.000Z`);
    const b = (await j(await put("done"))).task;
    expect(b.id).toBe(a.id);
    expect(b.doneAt).toBe(a.doneAt);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM tasks WHERE routine_id = ?").bind(r.id).first<{ n: number }>())!.n).toBe(1);
    // O banco recusa uma segunda linha da mesma fixa no mesmo dia.
    await expect(
      env.DB.prepare(
        "INSERT INTO tasks (id, title, date, difficulty, routine_id, created_at, updated_at) VALUES ('dup', 'x', ?, 'low', ?, 'c', 'u')",
      )
        .bind(TODAY, r.id)
        .run(),
    ).rejects.toThrow();
    // No dia: a linha de verdade (feita) no lugar da virtual.
    let v = await day();
    expect(v.none).toHaveLength(1);
    expect(v.none[0]).toMatchObject({ id: a.id, fixed: "todo dia" });
    expect(v.none[0].doneAt).not.toBeNull();
    // Desmarcar: some o XP, a linha fica, e continua uma só tarefa na tela.
    const c = (await j(await put("open"))).task;
    expect(c).toMatchObject({ id: a.id, doneAt: null, dismissedAt: null });
    v = await day();
    expect(v.none.map((t: any) => t.id)).toEqual([a.id]);
    expect(v.doneOther).toEqual([]);
    // Futuro: pode pular e marcar antes (como uma tarefa de outro dia); o XP conta no dia em que marca.
    expect((await put("skipped", addDays(TODAY, 1))).status).toBe(200);
    const early = (await j(await put("done", addDays(TODAY, 1)))).task;
    expect(early).toMatchObject({ date: addDays(TODAY, 1), dismissedAt: null });
    expect(early.doneAt).toBe(`${TODAY}T15:00:00.000Z`);
    // Fora dos dias dela (aqui todo dia vale), arquivada ou inexistente não cria linha.
    expect((await call("PUT", "/api/routines/nope/days/" + TODAY, { state: "done" })).status).toBe(404);
    expect((await call("PUT", `/api/routines/${r.id}/days/2026-02-30`, { state: "done" })).status).toBe(400);
  });

  it("pular cria a tarefa dispensada: o dia não mostra, a regra continua, e o passado não cobra", async () => {
    const r = await mk({ days: [0, 1, 2, 3, 4, 5, 6] });
    const s = (await j(await call("PUT", `/api/routines/${r.id}/days/${TODAY}`, { state: "skipped" }))).task;
    expect(s.dismissedAt).not.toBeNull();
    expect((await day()).none).toEqual([]);
    expect(titles((await day(addDays(TODAY, 1))).none)).toEqual(["Treinar"]);
    expect((await j(await call("GET", "/api/routines"))).routines).toHaveLength(1);
    // Desfazer o pulo.
    await call("PUT", `/api/routines/${r.id}/days/${TODAY}`, { state: "open" });
    expect(titles((await day()).none)).toEqual(["Treinar"]);
    // Fixa aberta ou pulada em dia passado não aparece, não entra no aviso nem no resumo.
    const past = BEHIND_FROM;
    await env.DB.prepare("UPDATE tasks SET date = ? WHERE routine_id = ?").bind(past, r.id).run();
    expect((await day(past)).none).toEqual([]);
    expect((await j(await call("GET", "/api/behind"))).items).toEqual([]);
    expect((await j(await call("GET", `/api/report?start=${past}`))).report.notDone).toBe(0);
    expect((await j(await call("GET", `/api/week?start=${past}`))).tasks).toEqual([]);
  });

  it("fixa não muda de dia (PATCH date e /move dão 409) e o XP da feita conta uma vez, no dia", async () => {
    const r = await mk({ days: [0, 1, 2, 3, 4, 5, 6], difficulty: "high" });
    const t = (await j(await call("PUT", `/api/routines/${r.id}/days/${TODAY}`, { state: "open" }))).task;
    expect((await call("PATCH", `/api/tasks/${t.id}`, { date: addDays(TODAY, 1) })).status).toBe(409);
    expect((await call("POST", `/api/tasks/${t.id}/move`, { date: addDays(TODAY, 1) })).status).toBe(409);
    await call("PUT", `/api/routines/${r.id}/days/${TODAY}`, { state: "done" });
    const rep = await j(await call("GET", `/api/report?start=${TODAY}`));
    expect(rep.report.done).toBe(1);
    expect(rep.report.xp).toBe(50);
  });
});

describe("migração 0007", () => {
  it("colunas novas, índice único e tabela de fixas existem", async () => {
    const cols = (await env.DB.prepare("PRAGMA table_info(tasks)").all<{ name: string }>()).results.map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(["period", "dismissed_at", "routine_id"]));
    const idx = await env.DB.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_tasks_routine_day'").first<{ sql: string }>();
    expect(idx?.sql).toMatch(/UNIQUE/i);
    expect(idx?.sql).toMatch(/routine_id IS NOT NULL/i);
  });

  it("missões ativas viram fixas 'todo dia' com a dificuldade mais próxima, sem tocar mission_checks e sem XP em dobro", async () => {
    const m = env.TEST_MIGRATIONS.find((x) => x.name.startsWith("0007"));
    expect(m).toBeDefined();
    // O leitor de migrações junta o INSERT e o UPDATE num só texto: separa de novo.
    const copy = m!.queries
      .filter((q) => /INSERT INTO routines/.test(q))
      .flatMap((q) => q.split(";").map((x) => x.trim()).filter(Boolean));
    expect(copy).toHaveLength(2);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM mission_checks"),
      env.DB.prepare("DELETE FROM missions"),
      env.DB.prepare("DELETE FROM routines"),
    ]);
    const mission = (id: string, title: string, attr: string, xp: number, start: string, archived: string | null) =>
      env.DB.prepare(
        "INSERT INTO missions (id, title, attribute, xp, position, start_date, archived_date, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, 'c', 'u')",
      ).bind(id, title, attr, xp, start, archived);
    await env.DB.batch([
      mission("m5", "Cinco", "fisica", 5, "2026-11-01", null),
      mission("m10", "Dez", "espiritual", 10, "2026-11-01", null),
      mission("m20", "Vinte", "mental", 20, "2026-11-01", null),
      mission("m35", "Trinta e cinco", "profissional", 35, "2026-11-01", null),
      mission("m50", "Cinquenta", "financeira", 50, "2026-11-01", null),
      mission("mold", "Arquivada", "mental", 20, "2026-11-01", "2026-11-20"),
      env.DB.prepare("INSERT INTO mission_checks (mission_id, date, done_at) VALUES ('m20', '2026-12-09', 'x'), ('m20', '2026-12-08', 'x'), ('mold', '2026-11-10', 'x')"),
    ]);
    await env.DB.batch(copy.map((q) => env.DB.prepare(q)));
    const rows = (await env.DB.prepare("SELECT * FROM routines ORDER BY id").all<any>()).results;
    expect(rows.map((r) => [r.id, r.difficulty, r.area, r.days, r.start_date, r.period, r.archived_at])).toEqual([
      ["m10", "low", null, "0,1,2,3,4,5,6", BEHIND_FROM, null, null],
      ["m20", "medium", "school", "0,1,2,3,4,5,6", BEHIND_FROM, null, null],
      ["m35", "high", "work", "0,1,2,3,4,5,6", BEHIND_FROM, null, null],
      ["m5", "low", null, "0,1,2,3,4,5,6", BEHIND_FROM, null, null],
      ["m50", "high", null, "0,1,2,3,4,5,6", BEHIND_FROM, null, null],
    ]);
    // mission_checks intacto: o XP passado fica.
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM mission_checks").first<{ n: number }>())!.n).toBe(3);
    // Sem XP em dobro: a missão deixa de valer no corte (nem dá para marcar), e a fixa passa a valer nele.
    const archived = (await env.DB.prepare("SELECT archived_date FROM missions WHERE id = 'm20'").first<{ archived_date: string }>())!;
    expect(archived.archived_date).toBe(BEHIND_FROM);
    expect((await call("PUT", `/api/missions/m20/checks/${BEHIND_FROM}`, { done: true }, BEHIND_FROM)).status).toBe(400);
    expect((await call("PUT", "/api/missions/m20/checks/2026-12-09", { done: true }, "2026-12-09")).status).toBe(200);
    // A já arquivada não vira fixa.
    expect(rows.find((r) => r.id === "mold")).toBeUndefined();
    // Uma fixa migrada vira tarefa com o mesmo XP e conta uma vez.
    await call("PUT", `/api/routines/m20/days/${BEHIND_FROM}`, { state: "done" }, BEHIND_FROM);
    const week = await j(await call("GET", `/api/progress?start=${BEHIND_FROM}`, undefined, BEHIND_FROM));
    expect(week.weekXp).toBe(25);
  });
});
