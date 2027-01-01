// Best effort only. WebKit's native switch can provide system selection
// feedback on phones that do not implement the Vibration API.
export function tapFeedback() {
  if (
    !matchMedia("(pointer: coarse) and (prefers-reduced-motion: no-preference)")
      .matches
  )
    return;
  try {
    if (navigator.vibrate) {
      navigator.vibrate(8);
      return;
    }
    const control = document.createElement("input");
    if (!("switch" in control)) return;
    control.type = "checkbox";
    control.setAttribute("switch", "");
    const label = document.createElement("label");
    label.hidden = true;
    label.append(control);
    document.body.append(label);
    try {
      label.click();
    } finally {
      label.remove();
    }
  } catch {
    // Unsupported feedback must never turn a completed save into an error.
  }
}
