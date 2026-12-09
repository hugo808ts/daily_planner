import { weekdayShort } from "../../shared/dates";
import { PERIOD_LABEL, PERIODS, NO_PERIOD_LABEL } from "../../shared/periods";
import { taskStatus } from "../../shared/status";
import type { DayTask, DayView, Period, Task } from "../../shared/types";
import { TaskRow } from "./TaskRow";
import { ClockIcon, MoonIcon, PlusIcon, SunIcon, SunsetIcon, type IconComponent } from "./ui/Icon";

interface Props {
  view: DayView;
  /** Tarefas da semana carregadas, para achar a original de uma cópia ("veio de ter"). */
  allTasks: Task[];
  now: Date;
  /** Marca ou desmarca (a fixa que ainda é virtual cria a tarefa). */
  onToggle: (task: DayTask) => void;
  onOpen: (task: DayTask) => void;
  /** Adicionar uma tarefa neste período (null não existe: só os três períodos aceitam). */
  onAdd: (period: Period) => void;
}

function originLabel(task: Task, allTasks: Task[]): string | null {
  if (!task.movedFromId) return null;
  const original = allTasks.find((t) => t.id === task.movedFromId);
  return original?.date ? `veio de ${weekdayShort(original.date)}` : "veio de outro dia";
}

const ICON: Record<Period, IconComponent> = { morning: SunIcon, afternoon: SunsetIcon, night: MoonIcon };
const ADD_LABEL: Record<Period, string> = { morning: "à manhã", afternoon: "à tarde", night: "à noite" };

function Section({
  id,
  title,
  icon: Icon,
  tasks,
  allTasks,
  now,
  onToggle,
  onOpen,
  onAdd,
  addLabel,
}: {
  id: string;
  title: string;
  icon: IconComponent;
  tasks: DayTask[];
  allTasks: Task[];
  now: Date;
  onToggle: (t: DayTask) => void;
  onOpen: (t: DayTask) => void;
  onAdd?: () => void;
  addLabel?: string;
}) {
  const done = tasks.filter((t) => t.doneAt).length;
  return (
    <section aria-labelledby={id} data-testid={`period-${id}`} className="mt-4 first:mt-0">
      <div className="mb-1.5 flex min-h-6 items-center gap-2 px-1">
        <Icon size={16} className="text-lime" />
        <h2 id={id} className="eyebrow">
          {title}
        </h2>
        <span className="ml-auto font-mono text-[12px] text-muted">
          {done}/{tasks.length}
        </span>
      </div>
      <div className="glass-quiet overflow-hidden rounded-[18px] px-4">
        {tasks.length > 0 && (
          <ul>
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                status={taskStatus(task, now)}
                origin={originLabel(task, allTasks)}
                fixed={task.fixed ?? null}
                onToggle={onToggle}
                onOpen={onOpen}
              />
            ))}
          </ul>
        )}
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="-mx-4 flex min-h-11 w-[calc(100%+2rem)] items-center gap-2 px-4 py-2 text-left text-[13px] text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          >
            <PlusIcon size={16} />
            {addLabel}
          </button>
        )}
      </div>
    </section>
  );
}

/** O dia em manhã, tarde e noite (e "Sem período" no fim, só quando há itens). */
export function PeriodSections({ view, allTasks, now, onToggle, onOpen, onAdd }: Props) {
  return (
    <div data-testid="periods">
      {PERIODS.map((p) => (
        <Section
          key={p}
          id={p}
          title={PERIOD_LABEL[p]}
          icon={ICON[p]}
          tasks={view[p]}
          allTasks={allTasks}
          now={now}
          onToggle={onToggle}
          onOpen={onOpen}
          onAdd={() => onAdd(p)}
          addLabel={`Adicionar ${ADD_LABEL[p]}`}
        />
      ))}
      {view.none.length > 0 && (
        <Section id="none" title={NO_PERIOD_LABEL} icon={ClockIcon} tasks={view.none} allTasks={allTasks} now={now} onToggle={onToggle} onOpen={onOpen} />
      )}
    </div>
  );
}
