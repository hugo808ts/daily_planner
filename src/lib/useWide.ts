import { useSyncExternalStore } from "react";

/** A partir daqui o app vira o layout de computador (Hoje à esquerda, Ideias em três colunas). */
export const WIDE_QUERY = "(min-width: 1024px)";

const media = () => window.matchMedia(WIDE_QUERY);

function subscribe(onChange: () => void) {
  const m = media();
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
}

/** true na tela de computador; acompanha o redimensionamento da janela. */
export function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => media().matches,
    () => false,
  );
}

/** A partir daqui o Solto vira uma coluna ao lado do dia; abaixo, é a gaveta de baixo (a área da direita não encolhe demais). */
export const SOLTO_COLUMN_QUERY = "(min-width: 1280px)";

function subscribeSolto(onChange: () => void) {
  const m = window.matchMedia(SOLTO_COLUMN_QUERY);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
}

/** true quando cabe a coluna Solto ao lado do dia (computador largo). */
export function useSoltoColumn(): boolean {
  return useSyncExternalStore(
    subscribeSolto,
    () => window.matchMedia(SOLTO_COLUMN_QUERY).matches,
    () => false,
  );
}
