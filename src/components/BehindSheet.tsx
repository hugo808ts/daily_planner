import { useEffect, useRef, useState } from "react";
import type { Task } from "../../shared/types";
import { api, ApiError } from "../lib/api";
import { shortDay } from "../lib/format";
import { Sheet } from "./Sheet";
import { Button } from "./ui/Button";
import { XP_BY_DIFFICULTY } from "../../shared/xp";

interface Props {
  items: Task[];
  onClose: () => void;
  /** Depois de qualquer ação: a tela recarrega o aviso, o dia e o XP. `celebrate` = marcou como feita. */
  onChanged: (celebrate?: boolean) => void | Promise<void>;
}

/** Folha do aviso "ficou para trás": cada item tem "Entendi" (some do aviso) e "Já fiz" (feita hoje). */
export function BehindSheet({ items, onClose, onChanged }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const had = useRef(items.length > 0);

  // Resolveu o último: a folha se fecha sozinha.
  useEffect(() => {
    if (had.current && items.length === 0) onClose();
  }, [items.length, onClose]);

  const run = async (key: string, action: () => Promise<unknown>, celebrate = false) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      await onChanged(celebrate);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Algo deu errado. Tente de novo.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet title="Ficou para trás" onClose={onClose}>
      {error && (
        <p role="alert" className="mb-3 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-ink">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">Nada ficou para trás.</p>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-muted">
            “Entendi” tira do aviso e a tarefa continua como não feita no dia dela. “Já fiz” marca como feita hoje.
          </p>
          <ul data-testid="behind-list" className="max-h-[50dvh] overflow-y-auto">
            {items.map((t) => (
              <li key={t.id} className="border-b border-line py-2.5 last:border-b-0">
                <p className="text-[15px] leading-snug font-medium break-words text-ink">{t.title}</p>
                <p className="mt-0.5 text-meta text-muted">
                  de {shortDay(t.date!)}
                  {t.time ? ` · ${t.time}` : ""} · {XP_BY_DIFFICULTY[t.difficulty]} XP
                </p>
                <div className="mt-2 flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    disabled={busy !== null}
                    aria-label={`Entendi: ${t.title}`}
                    onClick={() => void run(t.id, () => api.updateTask(t.id, { dismissed: true }))}
                  >
                    Entendi
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    disabled={busy !== null}
                    aria-label={`Já fiz: ${t.title}`}
                    onClick={() => void run(t.id, () => api.updateTask(t.id, { done: true }), true)}
                  >
                    Já fiz
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Button
            variant="ghost"
            className="mt-3 w-full"
            disabled={busy !== null}
            onClick={() => void run("all", () => api.dismissBehind())}
          >
            Entendi tudo
          </Button>
        </>
      )}
    </Sheet>
  );
}
