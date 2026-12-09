import { addDays, todayISO } from "../../shared/dates";
import type { Task } from "../../shared/types";

/** Dias inteiros desde o dia (local) em que a tarefa entrou na lista. */
export function daysOnList(task: Pick<Task, "createdAt">, today: string): number {
  const created = todayISO(new Date(task.createdAt));
  let n = 0;
  for (let d = created; d < today && n < 3650; d = addDays(d, 1)) n++;
  return n;
}
