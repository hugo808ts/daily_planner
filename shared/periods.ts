import { weekdayIndex, weekdayShort } from "./dates";
import type { Period, Task } from "./types";

/*
 * Hoje por períodos: regras puras (Worker e tela usam as mesmas).
 */

export const PERIODS = ["morning", "afternoon", "night"] as const satisfies readonly Period[];

export const PERIOD_LABEL: Readonly<Record<Period, string>> = { morning: "Manhã", afternoon: "Tarde", night: "Noite" };
/** Bloco no fim do dia para o que não tem período nem hora. */
export const NO_PERIOD_LABEL = "Sem período";

/**
 * Dia em que a mudança entra no ar. Só tarefas com data a partir dele contam como "ficou para trás"
 * (as mais antigas ficam como estão, sem aviso) e as fixas migradas das missões valem a partir dele.
 * Igual ao corte da migração 0007: se a migração remota rodar depois deste dia, mude os dois antes.
 */
export const BEHIND_FROM = "2026-12-10";

/** Período pela hora: antes de 12h manhã, de 12h às 18h tarde, depois noite. */
export function periodOfTime(time: string): Period {
  return time < "12:00" ? "morning" : time < "18:00" ? "afternoon" : "night";
}

/** Período em que o item aparece: o escolhido, senão o da hora, senão null ("Sem período"). */
export function periodOf(item: { period: Period | null; time: string | null }): Period | null {
  return item.period ?? (item.time ? periodOfTime(item.time) : null);
}

/**
 * Ficou para trás: tarefa de dia passado (a partir de BEHIND_FROM), não feita, sem "Entendi",
 * e que não veio de uma fixa (fixa não cobra o passado).
 */
export function isBehind(task: Pick<Task, "date" | "doneAt" | "dismissedAt" | "routineId">, today: string): boolean {
  return (
    task.date !== null &&
    task.date >= BEHIND_FROM &&
    task.date < today &&
    task.doneAt === null &&
    task.dismissedAt === null &&
    task.routineId === null
  );
}

/** A fixa vale neste dia? (começou, não foi arquivada e o dia da semana está na lista). */
export function routineAppliesOn(r: { days: number[]; startDate: string; archivedAt: string | null }, date: string): boolean {
  return r.archivedAt === null && r.startDate <= date && r.days.includes(weekdayIndex(date));
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** "todo dia", "seg · qua · sex". */
export function daysLabel(days: number[]): string {
  const set = new Set(days);
  if (set.size === 7) return "todo dia";
  return WEEK_ORDER.filter((d) => set.has(d))
    .map((d) => weekdayShort(`2026-12-${String(6 + d).padStart(2, "0")}`)) // 2026-12-06 é domingo
    .join(" · ");
}

/** "0,1,2" -> [0, 1, 2] (ordem da semana, sem repetir, só 0 a 6). */
export function parseDays(text: string): number[] {
  return [...new Set(text.split(",").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
}

export const formatDays = (days: number[]): string => [...new Set(days)].sort((a, b) => a - b).join(",");
