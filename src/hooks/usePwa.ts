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
export function usePwa() {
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
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: () => setFailed(true),
    onNeedReload: () => {
      // Updating in one tab must never discard another tab's unfinished draft.
      if (requestedReload.current) window.location.reload();
      else setReloadRequired(true);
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
    const connection = () => setOffline(!navigator.onLine);
    const control = () =>
      setControlled(Boolean(serviceWorkerContainer()?.controller));
    const serviceWorker = serviceWorkerContainer();
    window.addEventListener("beforeinstallprompt", prompt);
    window.addEventListener("appinstalled", installed);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    serviceWorker?.addEventListener("controllerchange", control);
    return () => {
      window.removeEventListener("beforeinstallprompt", prompt);
      window.removeEventListener("appinstalled", installed);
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
    canInstall: Boolean(installPrompt),
    install,
    standalone,
    offline,
    offlineAvailable: !failed && (offlineReady || controlled),
    needRefresh: needRefresh || (reloadRequired && !postponed),
    reloadRequired,
    postpone: () => {
      setNeedRefresh(false);
      setPostponed(true);
    },
    update: () => {
      requestedReload.current = true;
      if (reloadRequired) {
        window.location.reload();
        return Promise.resolve();
      }
      return updateServiceWorker(true);
    },
    failed,
  };
}
export type PwaState = ReturnType<typeof usePwa>;
