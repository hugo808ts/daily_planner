import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { addDays, formatDayTitle, isSunday, todayISO, weekDays, weekStart } from "../../shared/dates";
import { PERIOD_LABEL } from "../../shared/periods";
import type { DayTask, Period, Task } from "../../shared/types";
import { SundayCard } from "../components/SundayCard";
import { DayNote } from "../components/DayNote";
import { AddToPeriodSheet } from "../components/AddToPeriodSheet";
import { BehindSheet } from "../components/BehindSheet";
import { PeriodSections } from "../components/PeriodSections";
import { RoutinesSheet } from "../components/RoutinesSheet";
import { Sheet } from "../components/Sheet";
import { SoltoPanel } from "../components/SoltoPanel";
import { CountDial, ScoreBar, ScoreDial, ScoreText } from "../components/ScoreBar";
import { TaskSheet } from "../components/TaskSheet";
import { showToast } from "../components/Toast";
import { taskXpDay, XP_BY_DIFFICULTY } from "../../shared/xp";
import { ProgressPill } from "../components/game/ProgressPill";
import { XpPop } from "../components/game/XpPop";
import { Button } from "../components/ui/Button";
import { AlertIcon, ChevronRightIcon, InboxIcon, RepeatIcon } from "../components/ui/Icon";
import { WeekStrip } from "../components/WeekStrip";
import { WorkoutCommitment } from "../components/WorkoutCommitment";
import { api, ApiError, type MoveResult } from "../lib/api";
import { dayPhrase, longDate } from "../lib/format";
import { useNow } from "../lib/useNow";
import { useSoltoColumn } from "../lib/useWide";
import { notifyProgressChanged, useProgress } from "../lib/useProgress";
import { dayItems, useBehind, useDay } from "../lib/useDay";
import { useWeek } from "../lib/useWeek";

const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Algo deu errado. Tente de novo.");

interface Props {
  /** Abre o resumo da semana que começou em `start`. */
  onOpenReport?: (start: string) => void;
  /** Tarefa criada pela captura rápida, para entrar na semana sem recarregar. */
  captured?: Task | null;
  /** Computador: coluna fixa à esquerda (com a captura embaixo) e a gaveta Solto numa coluna ao lado. */
  wide?: boolean;
  /** Computador: a barra de captura, no pé da coluna do dia. */
  capture?: ReactNode;
  /** Botão ☰ do menu lateral (celular), no começo da linha do mês. */
  menu?: ReactNode;
  /** Vai para a aba Treino (INICIAR/CONTINUAR do treino do dia). */
  onOpenWorkout?: () => void;
}

const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });
const monthName = (date: string) => monthFmt.format(new Date(`${date}T12:00:00Z`));

const MOBILE_PAD = {
  paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.75rem)",
  paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + var(--tabbar-h) + 5.5rem)",
};

export function Today({ captured, onOpenReport, wide = false, capture, menu, onOpenWorkout }: Props) {
  const now = useNow(60_000); // estados (atrasada, não feita) recalculados a cada minuto
  /** Computador largo: o Solto é uma coluna ao lado; senão, o chip abre a gaveta de baixo. */
  const soltoColumn = useSoltoColumn() && wide;
  const today = todayISO(now);
  const days = weekDays(weekStart(today));
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked && days.includes(picked) ? picked : today;
  const week = useWeek(days[0]);
  const { data, reload: reloadWeek, setNote } = week;
  const day = useDay(selected);
  const behind = useBehind();
  const { reload: reloadDay } = day;
  const { reload: reloadBehind } = behind;
  /** Atualiza a semana (pontinhos), o dia em períodos e o aviso "ficou para trás". */
  const setTask = useCallback(
    (t: Task) => {
      week.setTask(t);
      void reloadDay();
      void reloadBehind();
    },
    [week.setTask, reloadDay, reloadBehind],
  );
  const removeTask = (id: string) => {
    week.removeTask(id);
    void reloadDay();
    void reloadBehind();
  };
  const { progress, refresh: refreshProgress } = useProgress(days[0]);
  const [pop, setPop] = useState<{ key: number; amount: number } | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [adding, setAdding] = useState<Period | null>(null);
  const [behindOpen, setBehindOpen] = useState(false);
  const [soltoOpen, setSoltoOpen] = useState(false);
  /** Folha de Fixas: aberta pelo botão (lista) ou por uma tarefa que veio de uma fixa (edita aquela). */
  const [routines, setRoutines] = useState<{ routineId: string; date: string; canSkip: boolean } | "list" | null>(null);
  /** Tarefas com PATCH de feita/não feita em andamento: toques repetidos são ignorados. */
  const toggling = useRef(new Set<string>());

  useEffect(() => {
    if (captured) setTask(captured);
  }, [captured, setTask]);

  // Virou o dia: o aviso muda.
  useEffect(() => {
    void reloadBehind();
  }, [today, reloadBehind]);

  const tasks = data?.tasks ?? [];
  const note = data?.notes.find((n) => n.date === selected) ?? null;
  const isToday = selected === today;
  const view = day.data;
  const items = view ? dayItems(view) : [];
  /** Feitas que contam XP neste dia (inclui o "Já fiz" de um dia antigo) e o XP delas. */
  const counted = view ? [...items, ...view.doneOther].filter((t) => taskXpDay(t) === selected) : [];
  const doneCount = counted.length;
  const dayXp = counted.reduce((sum, t) => sum + XP_BY_DIFFICULTY[t.difficulty], 0);
  const soltoCount = view?.solto.length ?? 0;
  const behindItems = behind.data?.items ?? [];
  const title = formatDayTitle(selected, today);
  const relative = title === "Hoje" || title === "Amanhã" || title === "Ontem";

  /** Recarrega nível e medalha; avisa se o nível subiu por causa de uma tarefa feita. */
  const afterChange = async (celebrate = false) => {
    const before = progress?.level;
    const p = await refreshProgress();
    notifyProgressChanged();
    if (celebrate && p && before !== undefined && p.level > before) showToast(`Subiu para o nível ${p.level}!`);
  };

  const toggle = async (task: DayTask) => {
    if (toggling.current.has(task.id)) return;
    toggling.current.add(task.id);
    const done = !task.doneAt;
    day.patch(task.id, { doneAt: done ? new Date().toISOString() : null });
    try {
      const saved = task.virtual
        ? await api.setRoutineDay(task.routineId!, task.date!, done ? "done" : "open")
        : await api.updateTask(task.id, { done });
      week.setTask(saved);
      void reloadDay(); // a ocorrência virtual vira a tarefa de verdade
      void reloadBehind();
      if (done) setPop({ key: Date.now(), amount: XP_BY_DIFFICULTY[task.difficulty] });
      void afterChange(done);
    } catch (e) {
      day.patch(task.id, { doneAt: task.doneAt }); // volta ao estado de antes do toque
      showToast(errorMessage(e));
    } finally {
      toggling.current.delete(task.id);
    }
  };

  /** Solto -> um período de um dia (hoje com um toque). */
  const place = async (task: Task, date: string, period: Period) => {
    try {
      const saved = await api.updateTask(task.id, { date, period });
      setTask(saved);
      showToast(`${PERIOD_LABEL[period]} de ${dayPhrase(date, today)}`, {
        label: "Desfazer",
        onClick: () =>
          void api
            .updateTask(task.id, { date: null, period: null })
            .then(setTask)
            .catch((e) => showToast(errorMessage(e))),
      });
    } catch (e) {
      showToast(errorMessage(e));
    }
  };

  const undoMove = async (result: MoveResult, from: Task) => {
    try {
      if (result.copied) {
        await api.deleteTask(result.task.id);
        removeTask(result.task.id);
      } else {
        setTask(from.date ? (await api.moveTask(result.task.id, from.date)).task : await api.updateTask(result.task.id, { date: null }));
      }
      void afterChange();
    } catch (e) {
      showToast(errorMessage(e));
    }
  };

  const onMoved = (result: MoveResult, from: Task) => {
    setTask(result.task);
    setEditing(null);
    void afterChange();
    const where = result.task.date ? dayPhrase(result.task.date, today) : "a lista";
    showToast(result.copied ? `Cópia criada para ${where}` : `Levada para ${where}`, {
      label: "Desfazer",
      onClick: () => void undoMove(result, from),
    });
  };

  const onSaved = (task: Task) => {
    const moved = editing && editing.date !== task.date;
    setTask(task);
    setEditing(null);
    if (moved) showToast(task.date ? `Levada para ${dayPhrase(task.date, today)}` : "Levada para a lista");
    void afterChange();
  };

  const onDeleted = (task: Task) => {
    removeTask(task.id);
    setEditing(null);
    showToast("Tarefa excluída");
    void afterChange();
  };

  const open = (t: DayTask) => (t.routineId ? setRoutines({ routineId: t.routineId, date: t.date!, canSkip: !t.doneAt }) : setEditing(t));

  const scoreTasks = items;
  const onBehindChanged = async (celebrate = false) => {
    await Promise.all([reloadBehind(), reloadDay(), reloadWeek()]);
    void afterChange(celebrate);
  };

  const dayContent = (
    <div className={wide ? "px-[18px] pt-4 pb-2" : "mx-auto w-full max-w-md px-4"} style={wide ? undefined : MOBILE_PAD}>
      <div className="mb-1 flex min-h-11 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {menu}
          <span className="eyebrow">{monthName(selected)}</span>
        </div>
        {onOpenReport && !wide && !isSunday(today) && (
          <ProgressPill progress={progress} onClick={() => onOpenReport(addDays(days[0], -7))} />
        )}
      </div>
      {onOpenReport && isSunday(today) && <SundayCard onOpen={() => onOpenReport(days[0])} />}
      <WeekStrip
        days={days}
        today={today}
        selected={selected}
        tasks={tasks}
        now={now}
        onSelect={setPicked}
        behindByDay={behind.data?.byDay}
      />

      <header className="glass relative mt-5 mb-3 rounded-[24px] p-4">
        {pop && <XpPop key={pop.key} amount={pop.amount} onDone={() => setPop(null)} />}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.04em]">{title}</h1>
            {relative && <p className="mt-1.5 text-[13px] text-muted first-letter:uppercase">{longDate(selected)}</p>}
            <p data-testid="day-xp" className="mt-2 font-mono text-[12px] font-medium tracking-[0.06em] whitespace-nowrap text-neon">
              {doneCount === 1 ? "1 feita" : `${doneCount} feitas`} · +{dayXp} XP
            </p>
          </div>
          {isToday ? (
            <CountDial done={doneCount} />
          ) : (
            <>
              <ScoreDial tasks={scoreTasks} now={now} />
              <ScoreText tasks={scoreTasks} now={now} />
            </>
          )}
        </div>
        {!isToday && (
          <div className="mt-4">
            <ScoreBar tasks={scoreTasks} now={now} />
          </div>
        )}
      </header>

      {behindItems.length > 0 && (
        <button
          type="button"
          data-testid="behind-notice"
          aria-haspopup="dialog"
          onClick={() => setBehindOpen(true)}
          className="mb-3 flex min-h-11 w-full items-center gap-2 rounded-[14px] border border-danger/40 bg-danger-soft px-3 py-2 text-left text-[13px] font-medium text-danger-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <AlertIcon size={16} />
          {behindItems.length === 1 ? "1 coisa ficou para trás" : `${behindItems.length} coisas ficaram para trás`}
          <span className="ml-auto inline-flex items-center gap-0.5 text-[12px]">
            ver <ChevronRightIcon size={14} />
          </span>
        </button>
      )}

      <div className="mb-3 flex gap-2">
        {!soltoColumn && (
          <button
            type="button"
            data-testid="solto-chip"
            aria-haspopup="dialog"
            onClick={() => setSoltoOpen(true)}
            className="glass-quiet flex min-h-11 flex-1 items-center gap-2 rounded-[14px] px-3 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <InboxIcon size={16} className="text-lime" />
            <b className="font-semibold text-ink">Solto · {soltoCount}</b>
            <span className="ml-auto inline-flex items-center gap-0.5 text-[12px] text-muted">
              coisas sem dia <ChevronRightIcon size={14} />
            </span>
          </button>
        )}
        <Button variant="secondary" icon={<RepeatIcon size={16} />} className={soltoColumn ? "w-full" : ""} onClick={() => setRoutines("list")}>
          Fixas
        </Button>
      </div>

      {isToday && onOpenWorkout && <WorkoutCommitment onOpenWorkout={onOpenWorkout} />}

      {day.error && !view ? (
        <div role="alert" className="glass-quiet rounded-[18px] px-4 py-5 text-center text-sm">
          <p className="mb-2 text-danger-ink">{day.error}</p>
          <Button variant="secondary" size="sm" onClick={() => void reloadDay()}>
            Tentar de novo
          </Button>
        </div>
      ) : !view ? (
        <div role="status" aria-busy="true" className="glass-quiet space-y-px overflow-hidden rounded-[18px] px-4 py-3">
          <span className="sr-only">Carregando…</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-11 rounded-lg bg-ink/[0.04] motion-safe:animate-pulse" />
          ))}
        </div>
      ) : (
        <PeriodSections view={view} allTasks={tasks} now={now} onToggle={(t) => void toggle(t)} onOpen={open} onAdd={setAdding} />
      )}

      {data && (
        <div className="mt-3">
          <DayNote key={selected} date={selected} note={note} onSaved={setNote} />
        </div>
      )}

      {editing && (
        <TaskSheet
          key={editing.id}
          task={editing}
          today={today}
          now={now}
          onClose={() => setEditing(null)}
          onSaved={onSaved}
          onMoved={onMoved}
          onDeleted={onDeleted}
        />
      )}
      {adding && (
        <AddToPeriodSheet
          date={selected}
          today={today}
          period={adding}
          onClose={() => setAdding(null)}
          onSaved={(t) => {
            setAdding(null);
            setTask(t);
            void afterChange();
          }}
        />
      )}
      {behindOpen && (
        <BehindSheet
          items={behindItems}
          onClose={() => setBehindOpen(false)}
          onChanged={async (celebrate) => {
            await onBehindChanged(celebrate);
          }}
        />
      )}
      {soltoOpen && !soltoColumn && (
        <Sheet title={`Solto · ${soltoCount}`} onClose={() => setSoltoOpen(false)}>
          <p className="mb-3 text-[13px] text-muted">Toque no período para jogar para hoje. Para outro dia, use o botão do calendário ou segure o item.</p>
          <div className="max-h-[55dvh] overflow-y-auto">
            <SoltoPanel tasks={view?.solto ?? []} today={today} onPlace={(t, d, p) => void place(t, d, p)} onOpen={(t) => { setSoltoOpen(false); setEditing(t); }} />
          </div>
        </Sheet>
      )}
      {routines && (
        <RoutinesSheet
          focus={routines === "list" ? null : routines}
          onClose={() => setRoutines(null)}
          onChanged={async () => {
            await Promise.all([reloadDay(), reloadWeek()]);
          }}
        />
      )}
    </div>
  );

  if (!wide) return dayContent;
  return (
    <>
      <aside data-testid="today-pane" aria-label="Dia" className="pane glass-quiet flex h-full flex-col rounded-none border-y-0 border-l-0">
        <div className="flex-1">{dayContent}</div>
        {capture}
      </aside>
      {soltoColumn && (
      <aside data-testid="solto-pane" aria-label="Solto" className="pane glass-quiet h-full rounded-none border-y-0 border-l-0 px-[18px] pt-4 pb-4">
        <div className="mb-2 flex min-h-11 items-center gap-2 px-1">
          <InboxIcon size={16} className="text-lime" />
          <h2 className="eyebrow">Solto</h2>
          <span className="ml-auto font-mono text-[12px] text-muted">{soltoCount === 1 ? "1 coisa" : `${soltoCount} coisas`}</span>
        </div>
        <p className="mb-3 px-1 text-[13px] text-muted">Toque no período para jogar para hoje.</p>
        <SoltoPanel tasks={view?.solto ?? []} today={today} onPlace={(t, d, p) => void place(t, d, p)} onOpen={setEditing} />
      </aside>
      )}
    </>
  );
}
