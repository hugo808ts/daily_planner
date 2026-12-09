import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { addDays } from "../../shared/dates";

// Dia próprio no futuro (relógio falso no navegador e X-Test-Today no servidor), longe dos outros specs.
// As tarefas são criadas agora (data real), então "na lista há N dias" aparece.
const TODAY = "2030-07-17";
const TOMORROW = addDays(TODAY, 1);
const SHOTS = process.env.SHOTS_DIR ?? "test-results";

const created: string[] = [];

async function open(page: Page, day: string) {
  await page.clock.install({ time: new Date(`${day}T10:00:00-03:00`) });
  await page.route("**/api/**", (route) => route.continue({ headers: { ...route.request().headers(), "x-test-today": day } }));
  await page.goto("/#hoje");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hoje");
}

async function seed(request: APIRequestContext, data: Record<string, unknown>) {
  const res = await request.post("/api/tasks", { data });
  expect(res.status()).toBe(201);
  const { task } = await res.json();
  created.push(task.id);
  return task;
}

const period = (page: Page, id: "morning" | "afternoon" | "night" | "none") => page.getByTestId(`period-${id}`);
const row = (scope: Page | ReturnType<Page["getByTestId"]>, title: string) => scope.getByRole("listitem").filter({ hasText: title });
const soltoChip = (page: Page) => page.getByTestId("solto-chip");

test.describe.configure({ mode: "serial" });

test.afterAll(async ({ request }) => {
  const { solto } = await (await request.get(`/api/day?date=${TODAY}`, { headers: { "x-test-today": TODAY } })).json();
  for (const t of solto) if (/Afazer/.test(t.title) && !created.includes(t.id)) created.push(t.id);
  for (const id of created) await request.delete(`/api/tasks/${id}`);
});

test("Solto: captura sem dia vai para a gaveta, jogar no período dá XP hoje, compromisso na tarde", async ({ page, request }) => {
  await seed(request, { title: "Comprar presente Afazer", area: "personal", difficulty: "low" });
  await seed(request, { title: "Dentista Afazer", date: TODAY, time: "15:00", area: "personal" });
  await seed(request, { title: "Amanhã Afazer", date: TOMORROW });
  await open(page, TODAY);

  await test.step("compromisso de hoje cai na tarde pela hora; o de amanhã não aparece; o solto fica na gaveta", async () => {
    await expect(row(period(page, "afternoon"), "Dentista Afazer")).toContainText("15:00");
    await expect(row(page, "Amanhã Afazer")).toHaveCount(0);
    await expect(row(page, "Comprar presente Afazer")).toHaveCount(0); // a gaveta está fechada
    await expect(soltoChip(page)).toContainText("Solto");
    await soltoChip(page).click();
    const sheet = page.getByRole("dialog", { name: /^Solto/ });
    await expect(row(sheet, "Comprar presente Afazer").getByTestId("task-age")).toHaveText(/^na lista há \d+ dias$/);
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await expect(sheet).toBeHidden();
  });

  await test.step("frase sem dia: a folha vem em Sem data e a tarefa entra no Solto, não no dia", async () => {
    await page.getByRole("textbox", { name: "Captura rápida" }).fill("estudar cálculo capítulo 4 Afazer");
    await page.getByRole("button", { name: "Enviar" }).click();
    const sheet = page.getByRole("dialog", { name: "Confirmar captura" });
    await expect(sheet.getByRole("radio", { name: "Sem data" })).toHaveAttribute("aria-checked", "true");
    await expect(sheet.getByRole("button", { name: /^Dia:/ })).toHaveCount(0);
    await expect(sheet).toContainText("Fica na lista até você marcar.");
    await sheet.getByRole("button", { name: /^Pôr na lista · \d+ XP$/ }).click();
    await expect(sheet).toBeHidden();
    await expect(row(page, "Estudar cálculo capítulo 4 Afazer")).toHaveCount(0);
    const { solto } = await (await request.get(`/api/day?date=${TODAY}`, { headers: { "x-test-today": TODAY } })).json();
    expect(solto.find((t: { title: string }) => t.title === "Estudar cálculo capítulo 4 Afazer")).toMatchObject({ date: null });
  });

  await test.step("jogar do Solto para a manhã de hoje com um toque; marcar risca e soma o XP no topo", async () => {
    await expect(page.getByTestId("day-xp")).toHaveText("0 feitas · +0 XP");
    await soltoChip(page).click();
    const gaveta = page.getByRole("dialog", { name: /^Solto/ });
    await gaveta.getByRole("button", { name: "Manhã de hoje: Comprar presente Afazer" }).click();
    await gaveta.getByRole("button", { name: "Fechar" }).click();
    await expect(row(period(page, "morning"), "Comprar presente Afazer")).toBeVisible();
    await page.getByRole("checkbox", { name: "Marcar como feita: Comprar presente Afazer" }).click();
    const done = row(page, "Comprar presente Afazer");
    await expect(done).toHaveAttribute("data-status", "done");
    await expect(done.getByTestId("task-xp")).toHaveText("+10 XP");
    await expect(page.getByTestId("day-xp")).toHaveText("1 feita · +10 XP");
    await page.reload();
    await expect(row(page, "Comprar presente Afazer")).toHaveAttribute("data-status", "done");
    await expect(page.getByTestId("day-xp")).toHaveText("1 feita · +10 XP");
  });

  await page.waitForTimeout(1000); // XpPop some
  await page.screenshot({ path: `${SHOTS}/afazer-hoje.png`, animations: "disabled", scale: "css" });
});

test("No dia seguinte: a feita some, a solta continua no Solto e o compromisso de ontem vai para o aviso", async ({ page }) => {
  await open(page, TOMORROW);
  await expect(page.getByTestId("day-xp")).toHaveText("0 feitas · +0 XP");
  await expect(row(page, "Comprar presente Afazer")).toHaveCount(0);
  // Nada passa de um dia para o outro: o compromisso de ontem não feito sai da lista e fica só no aviso.
  await expect(row(period(page, "afternoon"), "Dentista Afazer")).toHaveCount(0);
  await expect(page.getByTestId("behind-notice")).toBeVisible();
  await expect(row(period(page, "none"), "Amanhã Afazer")).toBeVisible();
  await soltoChip(page).click();
  const gaveta = page.getByRole("dialog", { name: /^Solto/ });
  await expect(row(gaveta, "Estudar cálculo capítulo 4 Afazer")).toBeVisible();
  await expect(row(gaveta, "Comprar presente Afazer")).toHaveCount(0);
  await gaveta.getByRole("button", { name: "Fechar" }).click();
  await page.getByTestId("behind-notice").click();
  await expect(row(page.getByRole("dialog", { name: "Ficou para trás" }), "Dentista Afazer")).toBeVisible();
});
