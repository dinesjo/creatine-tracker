import type { PwaState } from "../hooks/usePwa";
import { CoreMark, Icon } from "./Icon";
export function InstallCard({
  pwa,
  persistent,
}: {
  pwa: PwaState;
  persistent: boolean;
}) {
  return (
    <section className="paper install-card">
      <div className="install-mark">
        <CoreMark />
      </div>
      <div>
        <h2>
          {pwa.standalone
            ? "Core on your home screen"
            : "Your routine, one tap away."}
        </h2>
        <p>
          {pwa.offlineAvailable
            ? persistent
              ? "This app is available offline. Logs continue to save on this device."
              : "Offline access is ready. Export a backup to keep temporary entries."
            : pwa.failed
              ? "This browser could not enable offline access. Your journal still works while the app is open."
              : "Open Core online once to prepare the app for offline use."}
        </p>
        {!pwa.standalone &&
          (pwa.canInstall ? (
            <button
              className="button secondary"
              type="button"
              onClick={() => void pwa.install()}
            >
              Add Core to your device
              <Icon name="arrow" size={18} />
            </button>
          ) : (
            <p className="install-help">
              To install, use your browser’s “Install app” or “Add to Home
              Screen” action.
            </p>
          ))}
      </div>
    </section>
  );
}
