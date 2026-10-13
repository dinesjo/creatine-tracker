import { useEffect, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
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
export function usePwa({ canReload }: { canReload: boolean }) {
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
  const [postponed, setPostponed] = useState(false);
  const requestedReload = useRef(false);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState("");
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
      await registration.current.update();
      if (manual) setCheckStatus("checked");
    } catch {
      if (manual) setCheckStatus("failed");
    } finally {
      checking.current = false;
    }
  }

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, currentRegistration) => {
      registration.current = currentRegistration ?? null;
      lastCheck.current = Date.now();
      setRegistrationReady(Boolean(currentRegistration));
    },
    onRegisterError: () => setFailed(true),
    onNeedReload: () => {
      // Updating in one tab must never discard another tab's unfinished draft.
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
      setUpdating(false);
      if (requestedReload.current && reloadAllowed.current)
        window.location.reload();
      else {
        requestedReload.current = false;
        setReloadRequired(true);
      }
    },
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
      void checkForUpdates();
    };
    const control = () =>
      setControlled(Boolean(serviceWorkerContainer()?.controller));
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
      window.removeEventListener("beforeinstallprompt", prompt);
      window.removeEventListener("appinstalled", installed);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      serviceWorker?.removeEventListener("controllerchange", control);
    };
  }, []);
  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  }
  return {
    canCheck: registrationReady,
    checkStatus,
    check: () => checkForUpdates(true),
    canInstall: Boolean(installPrompt),
    install,
    standalone,
    offline,
    offlineAvailable: !failed && (offlineReady || controlled),
    needRefresh: needRefresh || (reloadRequired && !postponed),
    reloadRequired,
    updating,
    updateError,
    postpone: () => {
      setNeedRefresh(false);
      setPostponed(true);
    },
    update: async () => {
      if (updating) return;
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
    },
    failed,
  };
}
export type PwaState = ReturnType<typeof usePwa>;
