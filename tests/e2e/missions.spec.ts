import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { isoWeekday } from "../../shared/workout";

// Semana própria e antiga (junho de 2020), longe das datas dos outros specs.
// As missões da migração agora são fixas (começam em 2026-12-10), então só valem em datas depois dela.
const TODAY = "2020-06-03"; // quarta
const H = { "x-test-today": TODAY };

/** O D1 do e2e é um só por execução: sai sem treinos nem sessão aberta (o layout espera "Monte sua semana"). */
async function resetWorkout(request: APIRequestContext) {
  const view = await (await request.get("/api/workout", { headers: H })).json();
  if (view.openSession) await request.delete(`/api/workout/sessions/${view.openSession.id}`, { headers: H });
  for (const t of view.templates) await request.delete(`/api/workout/templates/${t.id}`, { headers: H });
}

async function openToday(page: Page) {
  await page.clock.install({ time: new Date(`${TODAY}T10:00:00-03:00`) });
  await page.route("**/api/**", (route) => route.continue({ headers: { ...route.request().headers(), ...H } }));
  await page.goto("/#hoje");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hoje");
}

test.describe.configure({ mode: "serial" });

test.afterAll(async ({ request }) => {
  await resetWorkout(request);
});

test("as 2 missões da migração viraram fixas 'todo dia' e saíram do Hoje como cartão", async ({ page, request }) => {
  const { routines } = await (await request.get("/api/routines")).json();
  const mine = routines.filter((r: { title: string }) => /^(Ler 10 páginas|Meditar 10 min)$/.test(r.title));
  expect(mine.map((r: { title: string; difficulty: string }) => [r.title, r.difficulty]).sort()).toEqual([
    ["Ler 10 páginas", "medium"],
    ["Meditar 10 min", "low"],
  ]);
  await page.route("**/api/**", (route) => route.continue({ headers: { ...route.request().headers(), "x-test-today": "2031-08-04" } }));
  await page.clock.install({ time: new Date("2031-08-04T10:00:00-03:00") });
  await page.goto("/#hoje");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hoje");
  await expect(page.getByRole("region", { name: /Rotina do dia/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Marcar como feita: Ler 10 páginas" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Marcar como feita: Meditar 10 min" })).toBeVisible();
});

test("INICIAR no treino do dia abre o Treino com a sessão aberta", async ({ page, request }) => {
  await resetWorkout(request);
  const t = (await (await request.post("/api/workout/templates", { data: { name: "Treino C", focus: "Perna" }, headers: H })).json()).template;
  for (const name of ["Agachamento", "Leg press"]) {
    const ex = await request.post(`/api/workout/templates/${t.id}/exercises`, {
      data: { name, sets: 3, reps: 10, weightG: 60000 },
      headers: H,
    });
    expect(ex.status()).toBe(201);
  }
  expect((await request.put("/api/workout/plan", { data: { days: [{ weekday: isoWeekday(TODAY), templateId: t.id }] }, headers: H })).ok()).toBe(true);

  await openToday(page);
  const start = page.getByRole("button", { name: "Iniciar treino: Treino C · Perna" });
  await expect(start).toBeVisible();
  await expect(page.getByText("2 exercícios · Física")).toBeVisible();
  await start.click();
  await expect(page).toHaveURL(/#treino$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Treino");
  const view = await (await request.get("/api/workout", { headers: H })).json();
  expect(view.openSession).toMatchObject({ templateId: t.id, date: TODAY });

  // De volta ao Hoje: o compromisso vira CONTINUAR.
  await page.getByRole("navigation", { name: "Seções" }).getByRole("button", { name: "Hoje" }).click();
  await expect(page.getByRole("button", { name: "Continuar treino: Treino C" })).toBeVisible();
});
