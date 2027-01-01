import { isPhoneLayout } from "./phone";

// The tab is the root. Give the open sheet a same-URL entry, with no draft
// data in browser history. The gesture and the Close button share one guard.
const marker = "coreSheet";
let active: (() => boolean) | null = null;
let returning = false;
let pendingHash: string | null = null;

export function replaceTab(hash: string) {
  // Closing a sheet uses asynchronous history traversal. Apply a rapid tab
  // switch to the underlying entry, never to the outgoing sheet marker.
  if (returning || history.state?.[marker]) pendingHash = hash;
  else history.replaceState(null, "", hash);
}

export function attachSheet(dismiss: () => boolean) {
  if (!isPhoneLayout()) return () => {};
  active = dismiss;
  if (!history.state?.[marker] && !returning)
    history.pushState({ [marker]: true }, "");
  return () => {
    active = null;
    // React can immediately reattach an effect. Only pop a finished sheet.
    queueMicrotask(() => {
      if (!active && history.state?.[marker] && !returning) {
        returning = true;
        history.back();
      }
    });
  };
}

export function handleHistoryChange() {
  if (history.state?.[marker]) {
    // Forward or restoring a page with a retired marker must not reopen an
    // old editor or change the current tab.
    if (!active && !returning) {
      returning = true;
      history.back();
    }
    return true;
  }
  if (returning) {
    returning = false;
    if (pendingHash) {
      history.replaceState(null, "", pendingHash);
      pendingHash = null;
    }
    // A rapid second tap can open another editor before Back completes.
    if (active) history.pushState({ [marker]: true }, "");
    return true;
  }
  if (!active) return false;
  if (!active()) history.pushState({ [marker]: true }, "");
  return true;
}
