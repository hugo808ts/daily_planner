import { expect, test, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { addDays } from "../../shared/dates";

// Dia próprio no futuro (relógio falso no navegador e X-Test-Today no servidor), longe dos outros specs:
// quarta-feira 2031-03-12. Seg 10 e ter 11 ficam para trás; sex 14 é o "outro dia".
const TODAY = "2031-03-12";
const MON = addDays(TODAY, -2);
const TUE = addDays(TODAY, -1);
const FRI = addDays(TODAY, 2);
const H = { "x-test-today": TODAY };
const SHOTS = process.env.SHOTS_DIR ?? "test-results";

const tasks: string[] = [];
const routines: string[] = [];

async function open(page: Page) {
  await page.clock.install({ time: new Date(`${TODAY}T10:00:00-03:00`) });
  await page.route("**/api/**", (route) => route.continue({ headers: { ...route.request().headers(), ...H } }));
  await page.goto("/#hoje");
  await expect(page.getByRole("heading", { level: 1, name: "Hoje" })).toBeVisible();
}

async function seed(request: APIRequestContext, data: Record<string, unknown>) {
  const res = await request.post("/api/tasks", { data, headers: H });
  expect(res.status()).toBe(201);
  const { task } = await res.json();
  tasks.push(task.id);
  return task;
}

const period = (page: Page, id: "morning" | "afternoon" | "night" | "none") => page.getByTestId(`period-${id}`);
const row = (scope: Page | Locator, title: string) => scope.getByRole("listitem").filter({ hasText: title });
const dayButton = (page: Page, weekday: string) =>
  page.getByRole("navigation", { name: "Dias da semana" }).getByRole("button", { name: new RegExp(`^${weekday}`) });
const gaveta = (page: Page) => page.getByRole("dialog", { name: /^Solto/ });

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  // O D1 do e2e é um só: tarefas de outros arquivos entre o corte e 2031 contariam no aviso.
  await request.post("/api/behind/dismiss", { headers: H });
});

test.afterAll(async ({ request }) => {
  for (const id of tasks) await request.delete(`/api/tasks/${id}`);
  for (const id of routines) await request.delete(`/api/routines/${id}`);
});

test("Solto: um toque joga para hoje; 'Outro dia' leva para outro dia e período", async ({ page, request }) => {
  await seed(request, { title: "Solto Um Per" });
  await seed(request, { title: "Solto Dois Per" });
  await open(page);

  await test.step("a gaveta lista o que não tem dia", async () => {
    await expect(page.getByTestId("solto-chip")).toContainText("Solto");
    await expect(row(page, "Solto Um Per")).toHaveCount(0);
    await page.getByTestId("solto-chip").click();
    await expect(row(gaveta(page), "Solto Um Per")).toBeVisible();
    await expect(row(gaveta(page), "Solto Dois Per")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/periodos-solto.png`, animations: "disabled", scale: "css" });
  });

  await test.step("tarde de hoje com um toque", async () => {
    await gaveta(page).getByRole("button", { name: "Tarde de hoje: Solto Um Per" }).click();
    await expect(row(gaveta(page), "Solto Um Per")).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("Tarde de hoje");
    await gaveta(page).getByRole("button", { name: "Fechar" }).click();
    await expect(row(period(page, "afternoon"), "Solto Um Per")).toBeVisible();
  });

  await test.step("outro dia: sexta, à noite", async () => {
    await page.getByTestId("solto-chip").click();
    await gaveta(page).getByRole("button", { name: "Outro dia: Solto Dois Per" }).click();
    const pick = page.getByRole("dialog", { name: "Colocar em outro dia" });
    await pick.getByRole("radio", { name: new RegExp(`^sex ${Number(FRI.slice(8))}$`) }).click();
    await pick.getByRole("button", { name: "Noite" }).click();
    await expect(pick).toBeHidden();
    await expect(row(gaveta(page), "Solto Dois Per")).toHaveCount(0);
    await gaveta(page).getByRole("button", { name: "Fechar" }).click();
    await expect(row(page, "Solto Dois Per")).toHaveCount(0); // hoje não tem
    await dayButton(page, "sex").click();
    await expect(row(period(page, "night"), "Solto Dois Per")).toBeVisible();
  });
});

test("Solto: segurar o item abre a escolha de outro dia, sem abrir o editor nem jogar no período", async ({ page, request }) => {
  await seed(request, { title: "Solto Segura Per" });
  await open(page);
  await page.getByTestId("solto-chip").click();
  const title = gaveta(page).getByRole("button", { name: /Solto Segura Per/ }).first();
  await title.hover();
  await page.mouse.down();
  await page.clock.runFor(700);
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "Colocar em outro dia" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Editar tarefa" })).toHaveCount(0);
  await page.getByRole("dialog", { name: "Colocar em outro dia" }).getByRole("button", { name: "Fechar" }).click();
  // Nada foi jogado: o item continua no Solto.
  await expect(row(gaveta(page), "Solto Segura Per")).toBeVisible();
  await gaveta(page).getByRole("button", { name: "Fechar" }).click();
  await expect(row(page, "Solto Segura Per")).toHaveCount(0);
});

test("Planejar outro dia: abrir o dia na faixa e adicionar num período; só aparece naquele dia", async ({ page }) => {
  await open(page);
  await dayButton(page, "qui").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Amanhã");
  await page.getByRole("button", { name: "Adicionar à manhã" }).click();
  const sheet = page.getByRole("dialog", { name: "Adicionar na manhã" });
  await sheet.getByLabel("Título").fill("Planejada Per");
  await sheet.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(row(period(page, "morning"), "Planejada Per")).toBeVisible();
  await dayButton(page, "qua").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hoje");
  await expect(row(page, "Planejada Per")).toHaveCount(0);
  await dayButton(page, "qui").click();
  await expect(row(page, "Planejada Per")).toBeVisible();
});

test("Fixa seg · qua · sex: aparece sozinha nos dias certos, marcar não duplica, pular não apaga a regra", async ({ page, request }) => {
  await open(page);

  await test.step("criar a fixa", async () => {
    await page.getByRole("button", { name: "Fixas" }).click();
    const sheet = page.getByRole("dialog"); // o nome muda da lista (Fixas) para o formulário (Nova fixa)
    await sheet.getByRole("button", { name: "Nova fixa" }).click();
    await sheet.getByLabel("Título").fill("Fixa Per");
    await sheet.getByRole("radio", { name: "Tarde" }).click();
    await sheet.getByLabel(/^Horário/).fill("16:00");
    await sheet.getByRole("button", { name: "Todo dia" }).click(); // desliga todos
    for (const d of ["segunda", "quarta", "sexta"]) await sheet.getByRole("button", { name: d }).click();
    await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(sheet.getByRole("list", { name: "Fixas" })).toContainText("Fixa Per");
    await expect(sheet.getByRole("list", { name: "Fixas" })).toContainText("seg · qua · sex");
    await sheet.getByRole("button", { name: "Fechar" }).click();
    const { routines: list } = await (await request.get("/api/routines")).json();
    routines.push(...list.filter((r: { title: string }) => r.title === "Fixa Per").map((r: { id: string }) => r.id));
  });

  await test.step("aparece hoje (quarta) na tarde, com a hora e o rótulo; não na terça nem na quinta; sim na sexta", async () => {
    const fixa = row(period(page, "afternoon"), "Fixa Per");
    await expect(fixa).toContainText("16:00");
    await expect(fixa.getByTestId("task-fixed")).toHaveText("seg · qua · sex");
    await dayButton(page, "qui").click();
    await expect(row(page, "Fixa Per")).toHaveCount(0);
    await dayButton(page, "ter").click();
    await expect(row(page, "Fixa Per")).toHaveCount(0); // fixa não cobra o passado
    await dayButton(page, "sex").click();
    await expect(row(period(page, "afternoon"), "Fixa Per")).toBeVisible();
    await dayButton(page, "qua").click();
  });

  await test.step("marcar uma vez: conta XP e não duplica, nem depois de recarregar", async () => {
    await page.getByRole("checkbox", { name: "Marcar como feita: Fixa Per" }).click();
    await expect(row(page, "Fixa Per")).toHaveAttribute("data-status", "done");
    await expect(page.getByTestId("day-xp")).toContainText("+25 XP");
    await page.reload();
    await expect(row(page, "Fixa Per")).toHaveCount(1);
    await expect(row(page, "Fixa Per")).toHaveAttribute("data-status", "done");
    const day = await (await request.get(`/api/day?date=${TODAY}`, { headers: H })).json();
    expect(day.afternoon.filter((t: { title: string }) => t.title === "Fixa Per")).toHaveLength(1);
    // Desmarcar tira o XP e mantém uma só.
    await page.getByRole("checkbox", { name: "Desfazer conclusão: Fixa Per" }).click();
    await expect(row(page, "Fixa Per")).toHaveAttribute("data-status", "pending");
    await expect(row(page, "Fixa Per")).toHaveCount(1);
  });

  await test.step("pular na sexta: o dia fica sem ela e a regra continua", async () => {
    await dayButton(page, "sex").click();
    await row(page, "Fixa Per").getByRole("button", { name: /Fixa Per/ }).click();
    const sheet = page.getByRole("dialog", { name: "Editar fixa" });
    await sheet.getByRole("button", { name: "Pular neste dia" }).click();
    await expect(sheet).toBeHidden();
    await expect(row(page, "Fixa Per")).toHaveCount(0);
    const { routines: list } = await (await request.get("/api/routines")).json();
    expect(list.some((r: { title: string }) => r.title === "Fixa Per")).toBe(true);
    await dayButton(page, "qua").click();
    await expect(row(page, "Fixa Per")).toHaveCount(1);
  });
});

test("Ficou para trás: aviso, ponto vermelho, 'Entendi' só tira do aviso, 'Já fiz' conta hoje", async ({ page, request }) => {
  await seed(request, { title: "Atrasada Um Per", date: MON });
  await seed(request, { title: "Atrasada Dois Per", date: MON, difficulty: "medium" });
  await seed(request, { title: "Atrasada Tres Per", date: TUE, time: "10:00" });
  await seed(request, { title: "Hoje Per", date: TODAY, period: "morning" });
  await seed(request, { title: "Solto Tres Per" });
  await seed(request, { title: "Solto Quatro Per" });
  await open(page);

  await test.step("o aviso conta 3 e a faixa tem ponto vermelho em seg e ter; nada passou para hoje", async () => {
    const notice = page.getByTestId("behind-notice");
    await expect(notice).toContainText("3 coisas ficaram para trás");
    await expect(dayButton(page, "seg").getByTestId("behind-dot")).toBeVisible();
    await expect(dayButton(page, "ter").getByTestId("behind-dot")).toBeVisible();
    await expect(dayButton(page, "qua").getByTestId("behind-dot")).toHaveCount(0);
    await expect(row(page, "Atrasada Um Per")).toHaveCount(0);
    await expect(row(period(page, "morning"), "Hoje Per")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/periodos-celular.png`, animations: "disabled", scale: "css" });
  });

  const sheet = page.getByRole("dialog", { name: "Ficou para trás" });
  await test.step("a folha lista os 3 com Entendi e Já fiz", async () => {
    await page.getByTestId("behind-notice").click();
    await expect(sheet.getByTestId("behind-list").getByRole("listitem")).toHaveCount(3);
    await page.screenshot({ path: `${SHOTS}/periodos-aviso.png`, animations: "disabled", scale: "css" });
  });

  await test.step("Entendi: sai do aviso e do ponto vermelho, mas continua vermelha e 'não feita' no dia antigo", async () => {
    await sheet.getByRole("button", { name: "Entendi: Atrasada Um Per" }).click();
    await expect(sheet.getByTestId("behind-list").getByRole("listitem")).toHaveCount(2);
    await sheet.getByRole("button", { name: "Entendi: Atrasada Dois Per" }).click();
    await expect(sheet.getByTestId("behind-list").getByRole("listitem")).toHaveCount(1);
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await expect(page.getByTestId("behind-notice")).toContainText("1 coisa ficou para trás");
    await expect(dayButton(page, "seg").getByTestId("behind-dot")).toHaveCount(0);
    await dayButton(page, "seg").click();
    const old = row(page, "Atrasada Um Per");
    await expect(old).toHaveAttribute("data-status", "not_done");
    await expect(old).toContainText("não feita");
    const week = await (await request.get(`/api/week?start=${MON}`, { headers: H })).json();
    expect(week.tasks.find((t: { title: string }) => t.title === "Atrasada Um Per")).toMatchObject({ doneAt: null });
    await dayButton(page, "qua").click();
  });

  await test.step("Já fiz: marca feita hoje, XP de hoje, e a tarefa continua no dia antigo", async () => {
    await page.getByTestId("behind-notice").click();
    await sheet.getByRole("button", { name: "Já fiz: Atrasada Tres Per" }).click();
    await expect(page.getByTestId("behind-notice")).toHaveCount(0);
    await expect(page.getByTestId("day-xp")).toContainText("+25 XP");
    await expect(row(page, "Atrasada Tres Per")).toHaveCount(0);
    await dayButton(page, "ter").click();
    await expect(row(page, "Atrasada Tres Per")).toHaveAttribute("data-status", "done");
    await dayButton(page, "qua").click();
  });
});

test("Entendi tudo: some o aviso de uma vez", async ({ page, request }) => {
  await seed(request, { title: "Atrasada Quatro Per", date: MON });
  await seed(request, { title: "Atrasada Cinco Per", date: TUE });
  await open(page);
  await expect(page.getByTestId("behind-notice")).toContainText("2 coisas ficaram para trás");
  await page.getByTestId("behind-notice").click();
  await page.getByRole("dialog", { name: "Ficou para trás" }).getByRole("button", { name: "Entendi tudo" }).click();
  await expect(page.getByTestId("behind-notice")).toHaveCount(0);
  await expect(dayButton(page, "seg").getByTestId("behind-dot")).toHaveCount(0);
});

test.describe("computador", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test("o Solto é uma coluna ao lado do dia e joga para o período com um toque", async ({ page, request }) => {
    await seed(request, { title: "Solto Desk Per" });
    await open(page);
    const today = page.getByTestId("today-pane");
    const solto = page.getByTestId("solto-pane");
    await expect(solto).toBeVisible();
    await expect(page.getByTestId("solto-chip")).toHaveCount(0); // no computador não há gaveta de baixo
    const [t, s] = [await today.boundingBox(), await solto.boundingBox()];
    expect(s!.x).toBeGreaterThanOrEqual(t!.x + t!.width - 1);
    await expect(row(solto, "Solto Desk Per")).toBeVisible();
    await solto.getByRole("button", { name: "Manhã de hoje: Solto Desk Per" }).click();
    await expect(row(period(page, "morning"), "Solto Desk Per")).toBeVisible();
    await expect(row(solto, "Solto Desk Per")).toHaveCount(0);
    await expect(today.getByRole("textbox", { name: "Captura rápida" })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/periodos-desktop.png`, animations: "disabled", scale: "css" });
  });
});
