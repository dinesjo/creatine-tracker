import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { isPhoneLayout } from "../browser/phone";
import { handleHistoryChange, replaceTab } from "../browser/sheetHistory";

export type View = "today" | "history" | "guide" | "settings";
function currentView(): View {
  const fragment = location.hash.slice(1);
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
    if (next === selected.current) return;
    positions.current.set(selected.current, Math.max(0, scrollY));
    selected.current = next;
    setView(next);
  }, []);
  useLayoutEffect(() => {
    const previous = history.scrollRestoration;
    history.scrollRestoration = "manual";
    const sync = () => {
      if (!history.state?.coreSheet) select(currentView());
    };
    const pop = () => {
      if (!handleHistoryChange()) sync();
    };
    // A reload cannot restore the contents of a transient dialog.
    if (history.state?.coreSheet) handleHistoryChange();
    window.addEventListener("popstate", pop);
    window.addEventListener("hashchange", sync);
    return () => {
      history.scrollRestoration = previous;
      window.removeEventListener("popstate", pop);
      window.removeEventListener("hashchange", sync);
    };
  }, [select]);
  useLayoutEffect(() => {
    window.scrollTo({
      top: positions.current.get(view) ?? 0,
      behavior: "instant",
    });
    const heading = document.querySelector(".page-heading");
    if (!heading) return;
    const compact = (bottom: number) =>
      document.documentElement.toggleAttribute("data-compact", bottom <= 0);
    compact(heading.getBoundingClientRect().bottom);
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) =>
      compact(entry.boundingClientRect.bottom),
    );
    observer.observe(heading);
    return () => observer.disconnect();
  }, [view]);
  const navigate = useCallback(
    (next: View) => {
      if (selected.current === next) {
        window.scrollTo({
          top: 0,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
        return;
      }
      if (isPhoneLayout()) replaceTab("#" + next);
      else history.pushState(null, "", "#" + next);
      select(next);
    },
    [select],
  );
  return { view, navigate };
}
