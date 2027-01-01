export function isPhoneLayout() {
  return matchMedia(
    "(max-width: 700px), (pointer: coarse) and (max-height: 600px)",
  ).matches;
}
