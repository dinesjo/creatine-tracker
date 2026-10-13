import { useCallback, useEffect, useState } from "react";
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
  useEffect(() => {
    const sync = () => setView(currentView());
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);
  const navigate = useCallback((next: View) => {
    if (currentView() !== next) window.history.pushState(null, "", `#${next}`);
    setView(next);
  }, []);
  return { view, navigate };
}
