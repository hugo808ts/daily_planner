import type { TaskStatus } from "../../shared/status";
import type { Task } from "../../shared/types";
import { AreaTag } from "./ui/AreaTag";
import { XP_BY_DIFFICULTY } from "../../shared/xp";
import { DifficultyTag } from "./ui/DifficultyTag";
import { CheckIcon } from "./ui/Icon";

interface Props {
  task: Task;
  status: TaskStatus;
  /** "veio de ter" quando a tarefa é cópia de uma não feita. */
  origin: string | null;
  onToggle: (task: Task) => void;
  onOpen: (task: Task) => void;
  /** Compromisso do dia na lista A fazer: destaque laranja com "hoje · hora". */
  appointment?: boolean;
  /** Nota extra no fim da linha (ex.: "na lista há 3 dias"). */
  note?: string | null;
  /** Vem de uma fixa: "todo dia", "seg · qua · sex". */
  fixed?: string | null;
}

const STATUS_NOTE: Partial<Record<TaskStatus, string>> = {
  overdue: "atrasada",
  not_done: "não feita",
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function TaskRow({ task, status, origin, onToggle, onOpen, appointment = false, note = null, fixed = null }: Props) {
  const done = status === "done";
  const bad = status === "overdue" || status === "not_done";
  const warn = appointment && !done && !bad;
  const timeText = [appointment ? "hoje" : null, task.time, STATUS_NOTE[status]].filter(Boolean).join(" · ");

  return (
    <li
      data-status={status}
      data-appointment={appointment || undefined}
      className="relative -mx-4 flex items-start gap-1 border-b border-line px-4 transition-colors duration-200 last:border-b-0 hover:bg-ink/[0.025]"
    >
      {bad && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-danger/15 to-transparent" />}
      {bad && <span aria-hidden className="pointer-events-none absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-[3px] bg-danger shadow-[0_0_10px_var(--danger)]" />}
      {warn && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-2/3 bg-linear-to-r from-warn-soft to-transparent" />}
      {warn && <span aria-hidden className="pointer-events-none absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-r-[3px] bg-warn" />}
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Desfazer conclusão: ${task.title}` : `Marcar como feita: ${task.title}`}
        onClick={() => onToggle(task)}
        className={`group -ml-3 grid size-11 shrink-0 place-items-center rounded-xl ${FOCUS}`}
      >
        <span
          className={`grid size-5 place-items-center rounded-md border-[1.75px] transition-[background-color,border-color,transform] duration-150 group-hover:border-accent group-active:scale-90 motion-reduce:transition-none ${
            done ? "fill-neon border-transparent" : bad ? "border-danger" : warn ? "border-warn" : "border-muted"
          }`}
        >
          {done && <CheckIcon size={14} strokeWidth={3.2} className="text-on-accent" />}
        </span>
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => onOpen(task)}
        className={`min-w-0 flex-1 rounded-lg py-2.5 text-left ${FOCUS}`}
      >
        <span
          className={`block text-[15px] leading-snug font-medium break-words ${
            done ? "text-muted line-through decoration-lime decoration-2" : "text-ink"
          }`}
        >
          {task.title}
        </span>
        {(
          <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-meta text-muted">
            {task.area && <AreaTag area={task.area} muted={done} />}
            <DifficultyTag difficulty={task.difficulty} />
            <span data-testid="task-xp" className={`font-mono ${done ? "font-semibold text-neon" : ""}`}>
              {done ? "+" : ""}
              {XP_BY_DIFFICULTY[task.difficulty]} XP
            </span>
            {timeText && (
              <span
                className={
                  bad
                    ? "font-mono text-[11px] font-semibold tracking-[0.1em] text-neon-danger uppercase"
                    : warn
                      ? "font-mono text-[11px] font-semibold tracking-[0.1em] text-warn uppercase"
                      : ""
                }
              >
                {timeText}
              </span>
            )}
            {fixed && (
              <span data-testid="task-fixed" className="rounded-md border border-dashed border-line px-1.5 py-px text-[11px]">
                {fixed}
              </span>
            )}
            {origin && <span>{origin}</span>}
            {note && <span data-testid="task-age">{note}</span>}
          </span>
        )}
      </button>
    </li>
  );
}
