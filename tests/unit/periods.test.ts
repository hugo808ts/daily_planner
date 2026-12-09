import { describe, expect, it } from "vitest";
import { BEHIND_FROM, daysLabel, isBehind, parseDays, periodOf, periodOfTime, routineAppliesOn } from "../../shared/periods";
import { weekdayIndex } from "../../shared/dates";

describe("periodOfTime / periodOf", () => {
  it("antes de 12h manhã, 12h até 17h59 tarde, 18h em diante noite", () => {
    expect(periodOfTime("00:00")).toBe("morning");
    expect(periodOfTime("11:59")).toBe("morning");
    expect(periodOfTime("12:00")).toBe("afternoon");
    expect(periodOfTime("17:59")).toBe("afternoon");
    expect(periodOfTime("18:00")).toBe("night");
    expect(periodOfTime("23:59")).toBe("night");
  });
  it("o período escolhido vence a hora; sem nenhum dos dois é null", () => {
    expect(periodOf({ period: "night", time: "08:00" })).toBe("night");
    expect(periodOf({ period: null, time: "08:00" })).toBe("morning");
    expect(periodOf({ period: null, time: null })).toBeNull();
  });
});

describe("isBehind", () => {
  const base = { date: "2026-12-12", doneAt: null, dismissedAt: null, routineId: null };
  it("dia passado desde o corte, não feita, sem Entendi, sem fixa", () => {
    expect(isBehind(base, "2026-12-13")).toBe(true);
    expect(isBehind(base, "2026-12-12")).toBe(false); // hoje não é "para trás"
    expect(isBehind({ ...base, date: "2026-12-09" }, "2026-12-13")).toBe(false); // antes do corte
    expect(isBehind({ ...base, date: BEHIND_FROM }, "2026-12-13")).toBe(true);
    expect(isBehind({ ...base, doneAt: "x" }, "2026-12-13")).toBe(false);
    expect(isBehind({ ...base, dismissedAt: "x" }, "2026-12-13")).toBe(false);
    expect(isBehind({ ...base, routineId: "r" }, "2026-12-13")).toBe(false);
    expect(isBehind({ ...base, date: null }, "2026-12-13")).toBe(false);
  });
});

describe("fixas", () => {
  it("weekdayIndex: 0 = domingo", () => {
    expect(weekdayIndex("2026-12-06")).toBe(0);
    expect(weekdayIndex("2026-12-09")).toBe(3);
  });
  it("rótulo dos dias e leitura do texto do banco", () => {
    expect(daysLabel([0, 1, 2, 3, 4, 5, 6])).toBe("todo dia");
    expect(daysLabel([5, 1, 3])).toBe("seg · qua · sex");
    expect(daysLabel([0, 6])).toBe("sáb · dom");
    expect(parseDays("1,3,5")).toEqual([1, 3, 5]);
    expect(parseDays("5,1,1,9,x")).toEqual([1, 5]);
  });
  it("vale no dia certo, depois de começar e enquanto não arquivada", () => {
    const r = { days: [1, 3], startDate: "2026-12-14", archivedAt: null };
    expect(routineAppliesOn(r, "2026-12-14")).toBe(true); // segunda
    expect(routineAppliesOn(r, "2026-12-15")).toBe(false); // terça
    expect(routineAppliesOn(r, "2026-12-09")).toBe(false); // quarta, mas antes de começar
    expect(routineAppliesOn({ ...r, archivedAt: "x" }, "2026-12-16")).toBe(false);
  });
});
