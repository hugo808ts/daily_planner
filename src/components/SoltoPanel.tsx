import { useRef, useState } from "react";
import { addDays } from "../../shared/dates";
import { PERIOD_LABEL, PERIODS } from "../../shared/periods";
import type { Period, Task } from "../../shared/types";
import { shortDay } from "../lib/format";
import { daysOnList } from "../lib/solto";
import { Sheet } from "./Sheet";
import { Button } from "./ui/Button";
import { CalendarPlusIcon } from "./ui/Icon";

interface Props {
  tasks: Task[];
  today: string;
  /** Joga o item num período de um dia (hoje com um toque; outro dia pela escolha de dia). */
  onPlace: (task: Task, date: string, period: Period) => void;
  /** Abre a edição do item. */
  onOpen: (task: Task) => void;
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const HOLD_MS = 500;

/** Escolher outro dia e o período para um item solto. */
function DayPick({ task, today, onPlace, onClose }: { task: Task; today: string; onPlace: Props["onPlace"]; onClose: () => void }) {
  const days = Array.from({ length: 8 }, (_, i) => addDays(today, i));
  const [date, setDate] = useState(addDays(today, 1));
  return (
    <Sheet title="Colocar em outro dia" onClose={onClose}>
      <p className="mb-3 text-sm break-words text-muted">“{task.title}”</p>
      <div role="radiogroup" aria-label="Dia" className="mb-4 grid grid-cols-4 gap-2">
        {days.map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={d === date}
            onClick={() => setDate(d)}
            className={`min-h-11 rounded-xl border px-1 text-sm font-medium ${FOCUS} ${
              d === date ? "border-accent bg-accent-soft text-ink" : "border-line bg-white/[0.035] text-ink"
            }`}
          >
            {d === today ? "Hoje" : shortDay(d)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {PERIODS.map((p) => (
          <Button
            key={p}
            variant="primary"
            onClick={() => {
              onPlace(task, date, p);
              onClose();
            }}
          >
            {PERIOD_LABEL[p]}
          </Button>
        ))}
      </div>
    </Sheet>
  );
}

/** A gaveta Solto: o que não tem dia. Um toque em Manhã, Tarde ou Noite joga para hoje; segurar o item escolhe outro dia. */
export function SoltoPanel({ tasks, today, onPlace, onOpen }: Props) {
  const [picking, setPicking] = useState<Task | null>(null);
  const hold = useRef<number | null>(null);
  const from = useRef({ x: 0, y: 0 });
  /** Segurou o suficiente: o toque que vem ao soltar não pode abrir o item nem jogar no período. */
  const held = useRef(false);

  const startHold = (task: Task, e: React.PointerEvent) => {
    stopHold();
    held.current = false;
    from.current = { x: e.clientX, y: e.clientY };
    hold.current = window.setTimeout(() => {
      hold.current = null;
      held.current = true;
      setPicking(task);
    }, HOLD_MS);
  };
  const stopHold = () => {
    if (hold.current !== null) window.clearTimeout(hold.current);
    hold.current = null;
  };

  if (tasks.length === 0) {
    return <p className="glass-quiet rounded-[18px] px-4 py-6 text-center text-sm text-muted">Nada solto. O que você anotar sem dia aparece aqui.</p>;
  }
  return (
    <>
      <ul data-testid="solto-list" className="glass-quiet overflow-hidden rounded-[18px] px-4">
        {tasks.map((task) => {
          const age = daysOnList(task, today);
          return (
            <li
              key={task.id}
              data-testid="solto-item"
              onPointerDown={(e) => startHold(task, e)}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
              onPointerMove={(e) => {
                if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 8) stopHold();
              }}
              onClickCapture={(e) => {
                if (!held.current) return;
                held.current = false;
                e.preventDefault();
                e.stopPropagation();
              }}
              onContextMenu={(e) => {
                e.preventDefault(); // segurar no celular abre o menu do sistema: aqui abre a escolha do dia
              }}
              className="border-b border-line py-2 last:border-b-0"
            >
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => onOpen(task)}
                className={`block min-h-11 w-full rounded-lg text-left ${FOCUS}`}
              >
                <span className="block text-[15px] leading-snug font-medium break-words text-ink">{task.title}</span>
                {age > 1 && (
                  <span data-testid="task-age" className="mt-0.5 block text-meta text-muted">
                    na lista há {age} dias
                  </span>
                )}
              </button>
              <div className="mt-1 flex items-center gap-1.5">
                {PERIODS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-label={`${PERIOD_LABEL[p]} de hoje: ${task.title}`}
                    onClick={() => onPlace(task, today, p)}
                    className={`min-h-11 flex-1 rounded-xl border border-line bg-white/[0.035] px-2 text-[13px] font-semibold text-ink transition-colors hover:border-lime/40 hover:bg-accent-soft ${FOCUS}`}
                  >
                    {PERIOD_LABEL[p]}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label={`Outro dia: ${task.title}`}
                  title="Outro dia (ou segure o item)"
                  onClick={() => setPicking(task)}
                  className={`grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-white/[0.035] text-muted hover:text-ink ${FOCUS}`}
                >
                  <CalendarPlusIcon size={18} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {picking && <DayPick key={picking.id} task={picking} today={today} onPlace={onPlace} onClose={() => setPicking(null)} />}
    </>
  );
}
