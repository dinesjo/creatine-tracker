export const resumeAfter = 5 * 60_000;
const gracePeriod = 10_000;

// Each foreground visit gives a waiting worker one short chance to take over.
// Once the user starts doing something, a late network response must not reload.
export function updateWindow(start: number, now: number, interrupted: boolean) {
  return !interrupted && now >= start && now - start < gracePeriod;
}
