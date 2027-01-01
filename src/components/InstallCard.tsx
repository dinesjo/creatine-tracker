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

        {pwa.installError && (
          <p className="form-error" role="alert">
            {pwa.installError}
          </p>
        )}
        {pwa.pending ? (
          <div role="status">
            <p>
              {pwa.canReload
                ? "A new version is ready."
                : "Finish editing and save temporary entries before updating."}
            </p>
            <button
              type="button"
              className="button secondary"
              disabled={!pwa.canReload || pwa.updating}
              onClick={() => void pwa.update()}
            >
              {pwa.updating
                ? "Updating…"
                : pwa.reloadRequired
                  ? "Reload app"
                  : "Update app"}
            </button>
            {pwa.updateError && (
              <p className="form-error" role="alert">
                {pwa.updateError}
              </p>
            )}
          </div>
        ) : (
          pwa.canCheck && (
            <>
              <button
                type="button"
                className="text-button check-update"
                disabled={pwa.checkStatus === "checking" || pwa.offline}
                onClick={() => void pwa.check()}
              >
                {pwa.checkStatus === "checking"
                  ? "Checking…"
                  : "Check for updates"}
                <Icon name="rotate" size={15} />
              </button>
              {pwa.checkStatus === "checked" && (
                <p className="install-help" role="status">
                  Update check complete. New versions appear here when ready.
                </p>
              )}
              {pwa.checkStatus === "failed" && (
                <p className="install-help" role="status">
                  Couldn’t check for updates. Try again when connected.
                </p>
              )}
            </>
          )
        )}
      </div>
    </section>
  );
}
