import { useCallback, useLayoutEffect, useRef, useState } from "react";
export type View = "today" | "history" | "guide" | "settings";
function currentView(): View {
  const fragment = window.location.hash.slice(1);
  return fragment === "history" ||
    fragment === "guide" ||
    fragment === "settings"
    ? fragment
    : "today";
}
export function useNavigation() {
  const [view, setView] = useState(currentView);
  const selected = useRef(view);
  const positions = useRef(new Map<View, number>());
  const select = useCallback((next: View) => {
    if (selected.current === next) return;
    positions.current.set(selected.current, window.scrollY);
    selected.current = next;
    setView(next);
  }, []);
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    const sync = () => select(currentView());
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, [select]);
  useLayoutEffect(() => {
    window.scrollTo({
      top: positions.current.get(view) ?? 0,
      behavior: "instant",
    });
    const heading = document.querySelector(".page-heading");
    if (!heading || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => {
      document.documentElement.toggleAttribute(
        "data-compact",
        entry.boundingClientRect.bottom <= 0,
      );
    });
    observer.observe(heading);
    return () => {
      observer.disconnect();
      document.documentElement.removeAttribute("data-compact");
    };
  }, [view]);
  const navigate = useCallback(
    (next: View) => {
      if (selected.current === next) {
        window.scrollTo({ top: 0, behavior: "instant" });
        return;
      }
      history.pushState(null, "", "#" + next);
      select(next);
    },
    [select],
  );
  return { view, navigate };
}
