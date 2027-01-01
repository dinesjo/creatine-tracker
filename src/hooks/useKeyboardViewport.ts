import { useEffect } from "react";

const editable =
  "input:not([type=checkbox],[type=radio],[type=file],[type=hidden]), textarea, select";

// Compare with the area the user can see. Safari can both resize and pan it,
// while a hardware keyboard or zoom alone must never hide navigation.
export function useKeyboardViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;
    let open = false;
    let width = innerWidth,
      height = innerHeight;

    const reset = () => {
      root.removeAttribute("data-keyboard");
      root.removeAttribute("data-short-keyboard");
      root.style.removeProperty("--visible-height");
      root.style.removeProperty("--keyboard-inset");
    };
    const measure = () => {
      frame = 0;
      const field = document.activeElement;
      const editing = field instanceof HTMLElement && field.matches(editable);
      if (width !== innerWidth || (!editing && !open)) {
        width = innerWidth;
        height = innerHeight;
      }
      open =
        (editing || open) &&
        Math.abs(viewport.scale - 1) < 0.01 &&
        Math.max(height, innerHeight) - viewport.height > 120;
      if (!open) return reset();
      root.setAttribute("data-keyboard", "");
      const compact = viewport.height <= 340;
      root.toggleAttribute("data-short-keyboard", compact);
      root.style.setProperty("--visible-height", viewport.height + "px");
      root.style.setProperty(
        "--keyboard-inset",
        Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px",
      );
      if (!editing) return;
      const scroller = field.closest(".sheet-body, dialog");
      const bounds = scroller?.getBoundingClientRect();
      const bar = field
        .closest("form")
        ?.querySelector(".field-bar")
        ?.getClientRects()[0];
      const top =
        Math.max(bounds?.top ?? 0, viewport.offsetTop) + (compact ? 1 : 8);
      const bottom =
        Math.min(
          bounds?.bottom ?? Infinity,
          viewport.offsetTop + viewport.height,
          bar?.top ?? Infinity,
        ) - (compact ? 1 : 8);
      const rect = field.getBoundingClientRect();
      const error =
        field.getAttribute("aria-invalid") === "true" &&
        field.closest("form")?.querySelector('[role="alert"]');
      const end = error
        ? Math.max(rect.bottom, error.getBoundingClientRect().bottom)
        : rect.bottom;
      const delta =
        rect.top < top
          ? rect.top - top
          : Math.min(rect.top - top, Math.max(0, end - bottom));
      if (Math.abs(delta) > 0.5)
        (scroller ?? window).scrollBy({ top: delta, behavior: "instant" });
    };
    function queue() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const controller = new AbortController();
    const options = { signal: controller.signal };
    for (const event of ["resize", "scroll"])
      viewport.addEventListener(event, queue, options);
    for (const event of [
      "resize",
      "focusin",
      "focusout",
      "orientationchange",
      "submit",
    ])
      window.addEventListener(event, queue, options);
    // Only dismiss on a page drag. Sheet bodies keep their native scroll
    // position and handle a downward pull at the top. Never move a button
    // under a finger before its click, or interrupt text selection.
    let start: number | null = null;
    document.addEventListener(
      "touchstart",
      (event) => {
        start =
          open &&
          event.touches.length === 1 &&
          event.target instanceof Element &&
          !event.target.closest("input,textarea,select,button,dialog")
            ? event.touches[0].clientY
            : null;
      },
      { ...options, passive: true },
    );
    document.addEventListener(
      "touchmove",
      (event) => {
        if (
          start === null ||
          event.touches.length !== 1 ||
          Math.abs(event.touches[0].clientY - start) < 18
        )
          return;
        start = null;
        const field = document.activeElement;
        if (field instanceof HTMLElement && field.matches(editable))
          field.blur();
      },
      { ...options, passive: true },
    );
    queue();
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      reset();
    };
  }, []);
}
