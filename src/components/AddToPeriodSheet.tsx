import { useState } from "react";
import { PERIOD_LABEL } from "../../shared/periods";
import { TASK_TITLE_MAX } from "../../shared/limits";
import type { Period, Task } from "../../shared/types";
import { api, ApiError } from "../lib/api";
import { dayPhrase } from "../lib/format";
import { Sheet } from "./Sheet";
import { Button } from "./ui/Button";

interface Props {
  date: string;
  today: string;
  period: Period;
  onClose: () => void;
  onSaved: (task: Task) => void;
}

const FIELD =
  "block w-full rounded-xl border border-line bg-white/[0.035] px-3 py-2.5 text-ink focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-lime aria-invalid:border-danger";

const IN: Record<Period, string> = { morning: "na manhã", afternoon: "na tarde", night: "na noite" };

/** Planejar o dia: escreve a tarefa e ela entra no período escolhido daquele dia. */
export function AddToPeriodSheet({ date, today, period, onClose, onSaved }: Props) {
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!title.trim()) return setError("Informe um título.");
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.createTask({ title, date, period, time: time || null }));
    } catch (e) {
      setError(e instanceof ApiError ? (e.fields?.title ?? e.fields?.time ?? e.message) : "Algo deu errado. Tente de novo.");
      setBusy(false);
    }
  };

  return (
    <Sheet title={`Adicionar ${IN[period]}`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted first-letter:uppercase">
        {PERIOD_LABEL[period]} de {dayPhrase(date, today)}
      </p>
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
          <label htmlFor="add-title" className="eyebrow mb-1.5 block">
            Título
          </label>
          <input
            id="add-title"
            name="title"
            autoComplete="off"
            autoFocus
            value={title}
            maxLength={TASK_TITLE_MAX}
            enterKeyHint="done"
            onChange={(e) => setTitle(e.target.value)}
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="add-time" className="eyebrow mb-1.5 block">
            Horário <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input id="add-time" name="time" autoComplete="off" type="time" value={time} onChange={(e) => setTime(e.target.value)} className={FIELD} />
        </div>
        <Button type="submit" variant="primary" busy={busy} busyLabel="Salvando…" className="w-full">
          Adicionar
        </Button>
      </form>
    </Sheet>
  );
}
