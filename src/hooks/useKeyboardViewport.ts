import { useEffect } from "react";

// A floating keyboard can pan the visual viewport without resizing the page.
// Keep the layout steady through blur until the keyboard actually retracts.
export function useKeyboardViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;
    let open = false;
    let width = innerWidth,
      height = innerHeight;
    function reset() {
      root.removeAttribute("data-keyboard");
      root.style.removeProperty("--visible-height");
      root.style.removeProperty("--keyboard-inset");
    }
    function measure() {
      frame = 0;
      const field = document.activeElement;
      const editing =
        field instanceof HTMLElement &&
        field.matches(
          "input[type=number], input[type=date], input[type=text], input:not([type]), textarea, select",
        );
      if (width !== innerWidth || (!editing && !open)) {
        width = innerWidth;
        height = innerHeight;
      }
      open =
        (editing || open) &&
        viewport!.scale === 1 &&
        Math.max(height, innerHeight) - viewport!.height > 120;
      if (!open) return reset();
      root.setAttribute("data-keyboard", "");
      root.style.setProperty("--visible-height", viewport!.height + "px");
      root.style.setProperty(
        "--keyboard-inset",
        Math.max(0, innerHeight - viewport!.height - viewport!.offsetTop) +
          "px",
      );
      if (!editing) return;
      const scroller = field.closest(".sheet-body, dialog");
      const bounds = scroller?.getBoundingClientRect();
      const top = Math.max(bounds?.top ?? 0, viewport!.offsetTop) + 6;
      const bottom =
        Math.min(
          bounds?.bottom ?? Infinity,
          viewport!.offsetTop + viewport!.height,
        ) - 6;
      const rect = field.getBoundingClientRect();
      const delta =
        rect.top < top ? rect.top - top : Math.max(0, rect.bottom - bottom);
      if (delta)
        (scroller ?? window).scrollBy({ top: delta, behavior: "instant" });
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const controller = new AbortController();
    const options = { signal: controller.signal };
    for (const event of ["resize", "scroll"])
      viewport.addEventListener(event, queue, options);
    for (const event of ["resize", "focusin", "focusout"])
      window.addEventListener(event, queue, options);
    queue();
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      reset();
    };
  }, []);
}
