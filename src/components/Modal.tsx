import { isPhoneLayout } from "../browser/phone";
import { attachSheet } from "../browser/sheetHistory";
import {
  type ReactNode,
  useLayoutEffect,
  useRef,
  useState,
  useEffectEvent,
} from "react";
import { Icon } from "./Icon";
export function DismissKeyboard() {
  return (
    <button
      type="button"
      className="keyboard-done"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
      }}
    >
      Done
    </button>
  );
}
export function Modal({
  title,
  onClose,
  children,
  sheet = false,
  dirty = false,
  busy = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  sheet?: boolean;
  dirty?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ id: number; start: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  function dismiss() {
    if (busy) return false;
    if (dirty || confirming) {
      setConfirming(!confirming);
      return false;
    }
    onClose();
    return true;
  }
  function finishPull(distance: number) {
    reset();
    if (document.documentElement.hasAttribute("data-keyboard")) {
      const field = document.activeElement;
      if (distance >= 44 && field instanceof HTMLElement) field.blur();
      return;
    }
    if (distance >= Math.min(90, ref.current!.offsetHeight * 0.25)) dismiss();
  }
  const release = useEffectEvent(finishPull);
  // Only take over a deliberate downward pull that *started* at the top.
  // Leave native momentum, overscroll from the middle, selection and edge
  // navigation alone. Never translate the sheet while the keyboard is up.
  useLayoutEffect(() => {
    const body = ref.current?.querySelector<HTMLElement>(".sheet-body");
    if (!body || !sheet || !isPhoneLayout()) return;
    let start: Touch | undefined;
    let distance = 0;
    function cancel() {
      start = undefined;
      if (distance) reset();
      distance = 0;
    }
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true };
    body.addEventListener(
      "touchstart",
      (event) => {
        cancel();
        const finger = event.touches[0];
        if (
          event.touches.length === 1 &&
          body.scrollTop <= 0 &&
          finger.clientX > 24 &&
          finger.clientX < innerWidth - 24 &&
          event.target instanceof Element &&
          !event.target.closest("input,textarea,select,[contenteditable]")
        )
          start = finger;
      },
      options,
    );
    body.addEventListener(
      "touchmove",
      (event) => {
        if (!start) return;
        const finger = event.touches[0];
        const dy = finger.clientY - start.clientY;
        if (
          event.touches.length !== 1 ||
          !event.cancelable ||
          body.scrollTop > 0 ||
          dy < 0 ||
          Math.abs(finger.clientX - start.clientX) > dy
        )
          return cancel();
        if (dy < 6 && !distance) return;
        event.preventDefault();
        distance = dy;
        if (!document.documentElement.hasAttribute("data-keyboard")) {
          ref.current?.setAttribute("data-dragging", "");
          ref.current?.style.setProperty("--drag", dy + "px");
        }
      },
      { ...options, passive: false },
    );
    body.addEventListener("touchcancel", cancel, options);
    body.addEventListener(
      "touchend",
      () => {
        if (distance) release(distance);
        cancel();
      },
      options,
    );
    return () => controller.abort();
  }, [sheet]);
  const back = useEffectEvent(dismiss);
  useLayoutEffect(() => attachSheet(back), []);
  useLayoutEffect(() => {
    if (confirming) keep.current?.focus({ preventScroll: true });
    else if (ref.current?.open) close.current?.focus({ preventScroll: true });
  }, [confirming]);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const focusBefore = document.activeElement as HTMLElement | null;
    dialog.showModal();
    if (!isPhoneLayout())
      dialog
        .querySelector<HTMLElement>("[data-autofocus]")
        ?.focus({ preventScroll: true });
    document.documentElement.setAttribute("data-modal", "");
    return () => {
      dialog.close();
      document.documentElement.removeAttribute("data-modal");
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
      data-confirming={confirming || undefined}
      className={sheet ? "modal log-sheet" : "modal"}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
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
            dismiss();
        }
      }}
      aria-labelledby="modal-title"
    >
      <div
        className={sheet ? "sheet-header" : undefined}
        onPointerDown={(event) => {
          if (
            !sheet ||
            !isPhoneLayout() ||
            !event.isPrimary ||
            event.button !== 0 ||
            (event.target instanceof Element && event.target.closest("button"))
          )
            return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, start: event.clientY };
          ref.current
            ?.getAnimations()
            .forEach((animation) => animation.finish());
          ref.current?.setAttribute("data-dragging", "");
        }}
        onPointerMove={(event) => {
          if (drag.current?.id !== event.pointerId) return;
          if (!document.documentElement.hasAttribute("data-keyboard"))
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
          finishPull(distance);
        }}
      >
        {sheet && <div className="sheet-grip" aria-hidden="true" />}
        <div className="modal-heading">
          <h2 id="modal-title">{confirming ? "Discard changes?" : title}</h2>
          <button
            className="icon-button"
            type="button"
            ref={close}
            disabled={busy}
            onClick={dismiss}
            aria-label={confirming ? "Return to entry" : "Close dialog"}
          >
            <Icon name="close" />
          </button>
        </div>
      </div>
      {confirming && (
        <div className="discard-options">
          <p>Your changes to this entry haven’t been saved.</p>
          <button
            ref={keep}
            type="button"
            className="button primary"
            onClick={() => setConfirming(false)}
          >
            Keep editing
          </button>
          <button type="button" className="text-button" onClick={onClose}>
            Discard changes
          </button>
        </div>
      )}
      {children}
    </dialog>
  );
}
