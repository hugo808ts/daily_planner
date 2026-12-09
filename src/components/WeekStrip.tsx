import { weekdayShort } from "../../shared/dates";
import { taskStatus, type TaskStatus } from "../../shared/status";
import type { Task } from "../../shared/types";
import { dayNumber, plural, STATUS_ORDER } from "../lib/format";

const MAX_DOTS = 4;

interface Props {
  days: string[];
  today: string;
  selected: string;
  tasks: Task[];
  now: Date;
  onSelect: (date: string) => void;
  /** Dia -> coisas ainda no aviso "ficou para trás": ponto vermelho no canto do dia. */
  behindByDay?: Record<string, number>;
}

function dotClass(status: TaskStatus, on: boolean): string {
  if (status === "done") return on ? "bg-on-accent" : "bg-lime shadow-[0_0_6px_var(--lime)]";
  if (status === "pending") return on ? "bg-on-accent/55" : "bg-dot";
  return on ? "bg-danger-soft" : "bg-danger";
}

/** "3 feitas, 1 atrasada" para leitores de tela (os pontinhos são só cor). */
function summary(statuses: TaskStatus[]): string {
  if (statuses.length === 0) return "sem tarefas";
  const n = (s: TaskStatus) => statuses.filter((x) => x === s).length;
  const parts: string[] = [];
  if (n("done")) parts.push(plural(n("done"), "feita", "feitas"));
  if (n("overdue")) parts.push(plural(n("overdue"), "atrasada", "atrasadas"));
  if (n("not_done")) parts.push(plural(n("not_done"), "não feita", "não feitas"));
  if (n("pending")) parts.push(plural(n("pending"), "pendente", "pendentes"));
  return parts.join(", ");
}

export function WeekStrip({ days, today, selected, tasks, now, onSelect, behindByDay = {} }: Props) {
  return (
    <nav aria-label="Dias da semana" className="-mx-1 flex justify-between">
      {days.map((date) => {
        const on = date === selected;
        const statuses = tasks
          .filter((t) => t.date === date)
          .map((t) => taskStatus(t, now))
          .sort((a, b) => STATUS_ORDER[a] - STATUS_ORDER[b]);
        const isToday = date === today;
        const behind = behindByDay[date] ?? 0;
        return (
          <button
            key={date}
            type="button"
            onClick={() => onSelect(date)}
            aria-current={isToday ? "date" : undefined}
            aria-pressed={on}
            className={[
              "relative flex max-w-12 min-w-0 flex-1 flex-col items-center rounded-2xl pt-1.5 pb-2 text-[12px] leading-tight transition-colors duration-150",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              on ? "fill-neon" : "text-muted hover:bg-ink/[0.06] active:bg-ink/[0.08]",
              isToday && !on ? "ring-1 ring-accent/60 ring-inset" : "",
            ].join(" ")}
          >
            <span className="font-mono text-[10.5px] tracking-[0.1em] uppercase">{weekdayShort(date)}</span>
            <span className={`font-display text-[19px] font-bold ${on ? "text-on-accent" : "text-ink"}`}>{dayNumber(date)}</span>
            <span aria-hidden className="mt-1 flex h-[3px] gap-0.5">
              {statuses.slice(0, MAX_DOTS).map((s, i) => (
                <i key={i} className={`h-[3px] w-2 rounded-full ${dotClass(s, on)}`} />
              ))}
            </span>
            {behind > 0 && (
              <i data-testid="behind-dot" aria-hidden className="absolute top-1 right-1.5 size-1.5 rounded-full bg-danger shadow-[0_0_6px_var(--danger)]" />
            )}
            <span className="sr-only">
              {summary(statuses)}
              {behind > 0 ? `, ${plural(behind, "ficou para trás", "ficaram para trás")}` : ""}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
