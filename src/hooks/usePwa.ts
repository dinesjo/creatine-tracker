import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { withDeadline } from "../browser/requestDeadline";
import { resumeAfter, updateWindow } from "../browser/updatePolicy";
interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>;
}
function serviceWorkerContainer() {
  try {
    return navigator.serviceWorker;
  } catch {
    return undefined;
  }
}
export function usePwa({
  canReload,
  canAutoUpdate,
}: {
  canReload: boolean;
  canAutoUpdate: boolean;
}) {
  const opening = useRef(Date.now());
  const hiddenAt = useRef<number | null>(null);
  const interrupted = useRef(false);
  const automatic = useRef(false);
  const autoAllowed = useRef(canAutoUpdate);
  autoAllowed.current = canAutoUpdate;
  const [visit, setVisit] = useState(0);
  function idle() {
    return (
      autoAllowed.current &&
      reloadAllowed.current &&
      document.visibilityState === "visible" &&
      window.scrollY < 2 &&
      !document.querySelector(
        "dialog[open], input:focus, select:focus, textarea:focus, [contenteditable]:focus",
      ) &&
      updateWindow(opening.current, Date.now(), interrupted.current)
    );
  }

  const reloadAllowed = useRef(canReload);
  reloadAllowed.current = canReload;
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(
    null,
  );
  const [standalone, setStandalone] = useState(
    () => window.matchMedia("(display-mode: standalone)").matches,
  );
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [failed, setFailed] = useState(false);
  const [reloadRequired, setReloadRequired] = useState(false);
  const [readingNotice, setReadingNotice] = useState(false);
  const [postponed, setPostponed] = useState(false);
  const requestedReload = useRef(false);
  const reloading = useRef(false);
  const previousController = useRef(
    serviceWorkerContainer()?.controller ?? null,
  );
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState("");
  const [installError, setInstallError] = useState("");
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheck = useRef(0),
    checking = useRef(false);
  const [registrationReady, setRegistrationReady] = useState(false);
  const [checkStatus, setCheckStatus] = useState<
    "idle" | "checking" | "checked" | "failed"
  >("idle");
  async function checkForUpdates(manual = false, force = false) {
    if (checking.current || !registration.current) return;
    if (!navigator.onLine) {
      if (manual) setCheckStatus("failed");
      return;
    }
    if (
      !manual &&
      (document.visibilityState !== "visible" ||
        (!force && Date.now() - lastCheck.current < 30 * 60_000))
    )
      return;
    checking.current = true;
    lastCheck.current = Date.now();
    if (manual) setCheckStatus("checking");
    try {
      await withDeadline(
        registration.current.update(),
        15_000,
        "Update check timed out.",
      );
      if (manual) setCheckStatus("checked");
    } catch {
      if (manual) setCheckStatus("failed");
    } finally {
      checking.current = false;
    }
  }
  function readyToReload() {
    if (reloading.current) return;
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    setUpdating(false);
    const requested = requestedReload.current;
    requestedReload.current = false;
    if (requested && reloadAllowed.current && (!automatic.current || idle())) {
      reloading.current = true;
      window.location.reload();
    } else setReloadRequired(true);
  }

  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, currentRegistration) => {
      registration.current = currentRegistration ?? null;
      lastCheck.current = Date.now();
      setRegistrationReady(Boolean(currentRegistration));
    },
    onRegisterError: () => setFailed(true),
    onNeedReload: readyToReload,
  });
  const [controlled, setControlled] = useState(() =>
    Boolean(serviceWorkerContainer()?.controller),
  );
  useEffect(() => {
    const prompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const installed = () => {
      setStandalone(true);
      setInstallPrompt(null);
    };
    const connection = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) void checkForUpdates(false, true);
    };
    const resume = () => {
      if (document.visibilityState !== "visible") {
        hiddenAt.current ??= Date.now();
        interrupted.current = true;
        return;
      }
      const away = hiddenAt.current;
      hiddenAt.current = null;
      if (away !== null && Date.now() - away >= resumeAfter) {
        opening.current = Date.now();
        interrupted.current = false;
        setVisit((v) => v + 1);
        if (!registration.current?.waiting) void checkForUpdates(false, true);
      } else if (!registration.current?.waiting) void checkForUpdates();
    };
    const activity = () => {
      interrupted.current = true;
    };
    const listeners = new AbortController();
    for (const event of [
      "pointerdown",
      "keydown",
      "wheel",
      "touchstart",
      "input",
      "popstate",
    ]) {
      window.addEventListener(event, activity, {
        capture: true,
        passive: true,
        signal: listeners.signal,
      });
    }
    const control = () => {
      const next = serviceWorkerContainer()?.controller ?? null;
      const previous = previousController.current;
      previousController.current = next;
      setControlled(Boolean(next));
      // Workbox's initial isUpdate flag stays false on a first-ever visit.
      // Native controller changes also cover updates later in that same page.
      if (next && (requestedReload.current || (previous && previous !== next)))
        readyToReload();
    };
    const serviceWorker = serviceWorkerContainer();
    window.addEventListener("beforeinstallprompt", prompt);
    window.addEventListener("appinstalled", installed);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    serviceWorker?.addEventListener("controllerchange", control);
    return () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
      listeners.abort();
      window.removeEventListener("beforeinstallprompt", prompt);
      window.removeEventListener("appinstalled", installed);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      serviceWorker?.removeEventListener("controllerchange", control);
    };
  }, []);
  async function apply(automatically = false) {
    if (updating || requestedReload.current || reloading.current) return;
    automatic.current = automatically;
    if (!reloadAllowed.current) {
      setUpdateError("Save or close your unfinished edits before updating.");
      return;
    }
    setUpdateError("");
    requestedReload.current = true;
    if (reloadRequired) {
      window.location.reload();
      return;
    }
    setUpdating(true);
    reloadTimer.current = setTimeout(() => {
      requestedReload.current = false;
      setUpdating(false);
      setUpdateError("The update did not finish. Try again when connected.");
    }, 15_000);
    try {
      await updateServiceWorker(true);
    } catch {
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
      requestedReload.current = false;
      setUpdating(false);
      setUpdateError("Could not apply the update. Try again when connected.");
    }
  }
  const pending = needRefresh || reloadRequired;
  const tryOpeningUpdate = useEffectEvent(() => {
    if (idle()) void apply(true);
  });
  useEffect(() => {
    if (pending) tryOpeningUpdate();
  }, [pending, visit]);
  // One brief notice per waiting version. A manual check can bring it back.
  useEffect(() => {
    if (
      !pending ||
      postponed ||
      updating ||
      updateError ||
      !canReload ||
      readingNotice
    )
      return;
    const timer = setTimeout(() => setPostponed(true), 10_000);
    return () => clearTimeout(timer);
  }, [pending, postponed, updating, updateError, canReload, readingNotice]);

  async function install() {
    if (!installPrompt) return;
    setInstallError("");
    try {
      await installPrompt.prompt();
    } catch {
      setInstallError(
        "Couldn’t open installation. Use your browser’s Install app or Add to Home Screen action.",
      );
    } finally {
      setInstallPrompt(null);
    }
  }
  return {
    canCheck: registrationReady,
    checkStatus,
    check: () => checkForUpdates(true),
    keepNotice: () => setReadingNotice(true),
    pending,
    canReload,
    canInstall: Boolean(installPrompt),
    installError,
    install,
    standalone,
    offline,
    offlineAvailable: !failed && (offlineReady || controlled),
    needRefresh: pending && !postponed && canReload,
    reloadRequired,
    updating,
    updateError,
    postpone: () => {
      interrupted.current = true;
      setPostponed(true);
    },
    update: () => apply(),
    failed,
  };
}
export type PwaState = ReturnType<typeof usePwa>;
