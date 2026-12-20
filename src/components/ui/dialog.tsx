import { useEffect, useRef, useId, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./button";
export function Dialog({
  title,
  children,
  onClose,
  wide = false,
  inline = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  inline?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, [inline]);
  if (inline)
    return (
      <section className="inline-panel" aria-labelledby={titleId}>
        <div className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <Button
            variant="ghost"
            onClick={onClose}
            aria-label={`Fermer ${title}`}
          >
            <X size={18} />
          </Button>
        </div>
        {children}
      </section>
    );
  return (
    <dialog
      ref={ref}
      className={wide ? "dialog dialog-wide" : "dialog"}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby={titleId}
    >
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <Button variant="ghost" onClick={onClose} aria-label="Fermer">
          <X size={18} />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
