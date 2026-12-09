import { useEffect, useState } from "react";
import { daysLabel, PERIOD_LABEL, PERIODS } from "../../shared/periods";
import { TASK_TITLE_MAX } from "../../shared/limits";
import type { Period, Routine } from "../../shared/types";
import { XP_BY_DIFFICULTY } from "../../shared/xp";
import { api, ApiError, type RoutineInput } from "../lib/api";
import { Sheet } from "./Sheet";
import { showToast } from "./Toast";
import { Button } from "./ui/Button";
import { DIFFICULTY_ORDER, difficultyMeta, type Difficulty } from "./ui/DifficultyTag";
import { PencilIcon, PlusIcon, TrashIcon } from "./ui/Icon";

interface Props {
  /** Abre direto na edição desta fixa (toque numa tarefa que veio dela); `canSkip` habilita "Pular neste dia". */
  focus?: { routineId: string; date: string; canSkip: boolean } | null;
  onClose: () => void;
  /** Depois de criar, editar, arquivar ou pular: a tela recarrega o dia. */
  onChanged: () => void | Promise<void>;
}

const FIELD =
  "block w-full rounded-xl border border-line bg-white/[0.035] px-3 py-2.5 text-ink focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-lime aria-invalid:border-danger";
const LABEL = "eyebrow mb-1.5 block";
const CHIP =
  "inline-flex min-h-11 items-center justify-center rounded-xl border px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const ON = "border-accent bg-accent-soft text-ink";
const OFF = "border-line bg-white/[0.035] text-ink hover:border-dot";

/** Dias da semana na ordem segunda a domingo (valores 0 = domingo). */
const WEEK: { value: number; label: string }[] = [
  { value: 1, label: "seg" },
  { value: 2, label: "ter" },
  { value: 3, label: "qua" },
  { value: 4, label: "qui" },
  { value: 5, label: "sex" },
  { value: 6, label: "sáb" },
  { value: 0, label: "dom" },
];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

type Draft = { id: string | null; title: string; period: Period | null; time: string; difficulty: Difficulty; days: number[] };

const blank = (): Draft => ({ id: null, title: "", period: null, time: "", difficulty: "medium", days: ALL_DAYS });
const draftOf = (r: Routine): Draft => ({
  id: r.id,
  title: r.title,
  period: r.period,
  time: r.time ?? "",
  difficulty: r.difficulty,
  days: r.days,
});

/** Folha de Fixas: lista, criar, editar, arquivar (e pular o dia, quando aberta a partir de uma tarefa). */
export function RoutinesSheet({ focus = null, onClose, onChanged }: Props) {
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [confirmArchive, setConfirmArchive] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .routines()
      .then((list) => {
        if (!alive) return;
        setRoutines(list);
        const r = focus ? list.find((x) => x.id === focus.routineId) : null;
        if (r) setDraft(draftOf(r));
      })
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : "Não foi possível carregar as fixas."));
    return () => {
      alive = false;
    };
  }, [focus]);

  const fail = (e: unknown) => {
    setError(e instanceof ApiError ? e.message : "Algo deu errado. Tente de novo.");
    setFields(e instanceof ApiError ? (e.fields ?? {}) : {});
  };

  const reloadList = async () => setRoutines(await api.routines());

  const save = async () => {
    if (!draft) return;
    const input: RoutineInput = {
      title: draft.title,
      period: draft.period,
      time: draft.time || null,
      difficulty: draft.difficulty,
      days: draft.days,
    };
    setBusy(true);
    setError(null);
    setFields({});
    try {
      if (draft.id) await api.updateRoutine(draft.id, input);
      else await api.createRoutine(input);
      await reloadList();
      await onChanged();
      if (focus) return onClose();
      setDraft(null);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    if (!draft?.id) return;
    if (!confirmArchive) return setConfirmArchive(true);
    setBusy(true);
    try {
      await api.archiveRoutine(draft.id);
      await onChanged();
      showToast("Fixa arquivada");
      if (focus) return onClose();
      await reloadList();
      setDraft(null);
      setConfirmArchive(false);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const skip = async () => {
    if (!draft?.id || !focus) return;
    const { routineId, date } = focus;
    setBusy(true);
    try {
      await api.setRoutineDay(routineId, date, "skipped");
      await onChanged();
      onClose();
      showToast("Fixa pulada neste dia", {
        label: "Desfazer",
        onClick: () => void api.setRoutineDay(routineId, date, "open").then(() => onChanged()),
      });
    } catch (e) {
      fail(e);
      setBusy(false);
    }
  };

  const toggleDay = (d: number) =>
    setDraft((x) => (x ? { ...x, days: x.days.includes(d) ? x.days.filter((n) => n !== d) : [...x.days, d].sort() } : x));
  const allDays = draft?.days.length === 7;

  if (draft) {
    return (
      <Sheet title={draft.id ? "Editar fixa" : "Nova fixa"} onClose={onClose} onBack={focus ? undefined : () => { setDraft(null); setError(null); setFields({}); setConfirmArchive(false); }}>
        {error && (
          <p role="alert" className="mb-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-ink">
            {error}
          </p>
        )}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="fixa-title" className={LABEL}>
              Título
            </label>
            <input
              id="fixa-title"
              name="title"
              autoComplete="off"
              value={draft.title}
              maxLength={TASK_TITLE_MAX}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              aria-invalid={fields.title ? true : undefined}
              className={FIELD}
            />
            {fields.title && <p className="mt-1 text-sm text-danger-ink">{fields.title}</p>}
          </div>

          <fieldset>
            <legend className={LABEL}>Período</legend>
            <div role="radiogroup" aria-label="Período" className="grid grid-cols-4 gap-2">
              {([null, ...PERIODS] as (Period | null)[]).map((p) => (
                <button
                  key={p ?? "none"}
                  type="button"
                  role="radio"
                  aria-checked={draft.period === p}
                  onClick={() => setDraft({ ...draft, period: p })}
                  className={`${CHIP} px-1 ${draft.period === p ? ON : OFF}`}
                >
                  {p ? PERIOD_LABEL[p] : "Nenhum"}
                </button>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="fixa-time" className={LABEL}>
              Horário <span className="font-normal text-muted">(opcional)</span>
            </label>
            <input
              id="fixa-time"
              name="time"
              autoComplete="off"
              type="time"
              value={draft.time}
              onChange={(e) => setDraft({ ...draft, time: e.target.value })}
              className={FIELD}
            />
            {fields.time && <p className="mt-1 text-sm text-danger-ink">{fields.time}</p>}
          </div>

          <fieldset>
            <legend className={LABEL}>Dias</legend>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={allDays}
                onClick={() => setDraft({ ...draft, days: allDays ? [] : ALL_DAYS })}
                className={`${CHIP} ${allDays ? ON : OFF}`}
              >
                Todo dia
              </button>
              {WEEK.map((d) => {
                const on = draft.days.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    aria-pressed={on}
                    aria-label={WEEK_LONG[d.value]}
                    onClick={() => toggleDay(d.value)}
                    className={`${CHIP} min-w-11 ${on ? ON : OFF}`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
            {fields.days && <p className="mt-1 text-sm text-danger-ink">{fields.days}</p>}
          </fieldset>

          <fieldset>
            <legend className={LABEL}>Dificuldade</legend>
            <div role="radiogroup" aria-label="Dificuldade" className="grid grid-cols-3 gap-2">
              {DIFFICULTY_ORDER.map((value) => {
                const m = difficultyMeta(value);
                const on = draft.difficulty === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${m.label}, ${XP_BY_DIFFICULTY[value]} XP`}
                    onClick={() => setDraft({ ...draft, difficulty: value })}
                    className={`${CHIP} min-h-14 flex-col gap-0.5 px-2 py-1.5 ${on ? ON : OFF}`}
                  >
                    <span aria-hidden className={`inline-flex items-center gap-1 rounded-md px-1.5 py-px font-semibold ${m.className}`}>
                      <m.Icon size={14} strokeWidth={2.5} />
                      {m.label}
                    </span>
                    <span aria-hidden className="text-meta text-muted">
                      {XP_BY_DIFFICULTY[value]} XP
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <Button type="submit" variant="primary" busy={busy} busyLabel="Salvando…" className="w-full">
            Salvar
          </Button>
          {draft.id && (
            <div className="flex gap-2">
              {focus?.canSkip && (
                <Button variant="secondary" disabled={busy} onClick={() => void skip()} className="flex-1 px-2">
                  Pular neste dia
                </Button>
              )}
              <Button
                variant={confirmArchive ? "primary" : "danger"}
                disabled={busy}
                icon={confirmArchive ? undefined : <TrashIcon size={16} />}
                onClick={() => void archive()}
                className={`flex-1 px-2 ${confirmArchive ? "bg-danger-fill! enabled:hover:bg-danger-fill!" : ""}`}
              >
                {confirmArchive ? "Confirmar arquivar" : "Arquivar"}
              </Button>
            </div>
          )}
        </form>
      </Sheet>
    );
  }

  return (
    <Sheet title="Fixas" onClose={onClose}>
      {error && (
        <p role="alert" className="mb-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <p className="mb-3 text-[13px] text-muted">Aparecem sozinhas no dia e no período combinados. Dá para pular um dia sem apagar a regra.</p>
      {routines === null ? (
        !error && <p className="py-4 text-center text-sm text-muted">Carregando…</p>
      ) : routines.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">Nenhuma fixa ainda.</p>
      ) : (
        <ul aria-label="Fixas" className="max-h-[46dvh] overflow-y-auto">
          {routines.map((r) => (
            <li key={r.id} className="flex items-center gap-2 border-b border-line py-2 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] leading-snug font-medium break-words text-ink">{r.title}</p>
                <p className="mt-0.5 text-meta text-muted">
                  {[r.period ? PERIOD_LABEL[r.period] : null, r.time, daysLabel(r.days)].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button variant="ghost" size="sm" icon={<PencilIcon size={16} />} aria-label={`Editar fixa: ${r.title}`} onClick={() => setDraft(draftOf(r))} />
            </li>
          ))}
        </ul>
      )}
      <Button variant="primary" className="mt-3 w-full" icon={<PlusIcon size={18} />} onClick={() => setDraft(blank())}>
        Nova fixa
      </Button>
    </Sheet>
  );
}

const WEEK_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
