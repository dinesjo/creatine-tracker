import { useEffect, useLayoutEffect, useState } from "react";
export type Appearance = "light" | "dark" | "system";
export const APPEARANCE_KEY = "creatine-core:appearance";
function loadAppearance(): Appearance {
  try {
    const value = localStorage.getItem(APPEARANCE_KEY);
    return value === "dark" || value === "system" ? value : "light";
  } catch {
    return "light";
  }
}
export function useAppearance() {
  const [appearance, setAppearance] = useState(loadAppearance);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const dark = appearance === "dark" || (appearance === "system" && systemDark);
  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = dark ? "dark" : "light";
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#14221a" : "#f6f5f0");
    document
      .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
      ?.setAttribute("content", dark ? "black-translucent" : "default");
  }, [dark]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const change = () => setSystemDark(media.matches);
    const sync = (event: StorageEvent) => {
      if (event.key === APPEARANCE_KEY || event.key === null)
        setAppearance(loadAppearance());
    };
    media.addEventListener("change", change);
    window.addEventListener("storage", sync);
    return () => {
      media.removeEventListener("change", change);
      window.removeEventListener("storage", sync);
    };
  }, []);
  function select(next: Appearance) {
    setAppearance(next);
    try {
      localStorage.setItem(APPEARANCE_KEY, next);
    } catch {
      /* The selected appearance remains usable for this tab. */
    }
  }
  return { appearance, select };
}
