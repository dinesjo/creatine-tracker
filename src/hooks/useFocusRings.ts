import { useEffect } from "react";

const navigationKeys = new Set([
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Escape",
]);

// WebKit can match :focus-visible after a tap opens a dialog and miss it
// when arrowing between radios. Track input before the browser or React
// moves focus. Default to visible focus for keyboard and assistive input.
export function useFocusRings() {
  useEffect(() => {
    const root = document.documentElement;
    function pointer() {
      root.setAttribute("data-pointer", "");
    }
    function keyboard(event: KeyboardEvent) {
      // Typing, including Next/Done on a software keyboard, isn't a
      // request for a ring. Tab works even when focus starts on the body.
      if (event.isComposing) return;
      const activating =
        (event.key === "Enter" || event.key === " ") &&
        event.target instanceof Element &&
        event.target.closest(
          "button, a, summary, input:is([type=checkbox], [type=radio])",
        );
      if (navigationKeys.has(event.key) || activating)
        root.removeAttribute("data-pointer");
    }
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", keyboard, true);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", keyboard, true);
      root.removeAttribute("data-pointer");
    };
  }, []);
}
