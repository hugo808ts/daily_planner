import { useCallback, useEffect, useRef, useState } from "react";
import type { BehindView, DayTask, DayView } from "../../shared/types";
import { api, ApiError } from "./api";

const KEYS = ["morning", "afternoon", "night", "none"] as const;

/** Todos os itens do dia (períodos + sem período), sem a gaveta Solto. */
export function dayItems(v: DayView): DayTask[] {
  return KEYS.flatMap((k) => v[k]);
}

/** O dia em períodos (GET /api/day). Recarrega quando o app volta a ficar visível. */
export function useDay(date: string) {
  const [data, setData] = useState<DayView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const current = useRef(date);
  current.current = date;

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const res = await api.day(date);
      if (seq.current !== mine || current.current !== date) return;
      setData(res);
      setError(null);
    } catch (e) {
      if (seq.current !== mine) return;
      setError(e instanceof ApiError ? e.message : "Não foi possível carregar o dia.");
    }
  }, [date]);

  useEffect(() => {
    setData((d) => (d && d.date === date ? d : null));
    void reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [date, reload]);

  /** Troca na hora um item do dia (marcar/desmarcar), sem esperar o servidor. */
  const patch = useCallback((id: string, changes: Partial<DayTask>) => {
    seq.current++;
    setData((d) => {
      if (!d) return d;
      const next = { ...d };
      for (const k of [...KEYS, "solto", "doneOther"] as const) {
        next[k] = (d[k] as DayTask[]).map((t) => (t.id === id ? { ...t, ...changes } : t)) as never;
      }
      return next;
    });
  }, []);

  return { data, error, reload, patch };
}

/** O que ficou para trás (GET /api/behind). */
export function useBehind() {
  const [data, setData] = useState<BehindView | null>(null);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const res = await api.behind();
      if (seq.current === mine) setData(res);
    } catch {
      // O aviso é um extra: falha em silêncio e tenta de novo na próxima atualização.
    }
  }, []);

  useEffect(() => {
    void reload();
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);

  return { data, reload };
}
