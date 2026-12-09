import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./ui/Button";
import { CloseIcon } from "./ui/Icon";

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Texto do botão no canto (padrão: Fechar). */
  closeLabel?: string;
  /** Troca o botão do canto (ex.: Voltar). */
  onBack?: () => void;
}

/** Folha de baixo sobre <dialog> nativo (mesmo visual do TaskSheet): fecha com Esc, fundo ou Fechar. */
export function Sheet({ title, onClose, children, closeLabel = "Fechar", onBack }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="sheet-dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="px-5 pt-2" style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))" }}>
        <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink/15" />
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 id={id} className="font-display text-xl font-semibold">
            {title}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            icon={onBack ? undefined : <CloseIcon size={16} />}
            className="-mr-2 text-muted"
            onClick={onBack ?? onClose}
          >
            {onBack ? "Voltar" : closeLabel}
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
