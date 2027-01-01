import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Icon } from "./Icon";
export function Modal({
  title,
  onClose,
  children,
  sheet = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  sheet?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; start: number } | null>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const focusBefore = document.activeElement as HTMLElement | null;
    dialog.showModal();
    dialog
      .querySelector<HTMLElement>("[data-autofocus]")
      ?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (focusBefore?.isConnected && focusBefore.getClientRects().length)
        focusBefore.focus({ preventScroll: true });
      else document.getElementById("main")?.focus({ preventScroll: true });
    };
  }, []);
  function reset() {
    drag.current = null;
    ref.current?.style.removeProperty("--drag");
    ref.current?.removeAttribute("data-dragging");
  }
  return (
    <dialog
      ref={ref}
      className={sheet ? "modal log-sheet" : "modal"}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) {
          const box = ref.current.getBoundingClientRect();
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            onClose();
        }
      }}
      aria-labelledby="modal-title"
    >
      {sheet && (
        <div
          className="sheet-grip"
          aria-hidden="true"
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, start: event.clientY };
            ref.current?.setAttribute("data-dragging", "");
          }}
          onPointerMove={(event) => {
            if (drag.current?.id !== event.pointerId) return;
            ref.current?.style.setProperty(
              "--drag",
              Math.max(0, event.clientY - drag.current.start) + "px",
            );
          }}
          onLostPointerCapture={reset}
          onPointerCancel={reset}
          onPointerUp={(event) => {
            if (drag.current?.id !== event.pointerId) return;
            const distance = event.clientY - drag.current.start;
            reset();
            if (distance >= Math.min(90, ref.current!.offsetHeight * 0.25))
              onClose();
          }}
        />
      )}
      <div className="modal-heading">
        <h2 id="modal-title">{title}</h2>
        <button
          className="icon-button"
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
