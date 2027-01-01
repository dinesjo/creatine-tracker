import { decimalInput } from "./decimalInput";
import { isIanaTimeZone, isValidProfile, type Profile } from "./creatine";
export type ProfileField = "weight" | "target" | "muscle" | "timezone";
export type ProfileInputs = Record<ProfileField, string>;
export function validateProfileInputs(
  profile: Profile,
  inputs: ProfileInputs,
):
  | { ok: true; profile: Profile }
  | { ok: false; field: ProfileField; message: string } {
  const weightKg = decimalInput(inputs.weight),
    dailyTargetG = decimalInput(inputs.target);
  const skeletalMuscleMassKg =
    inputs.muscle.trim() === "" ? undefined : decimalInput(inputs.muscle);
  const timezone = inputs.timezone.trim();
  if (!Number.isFinite(dailyTargetG) || dailyTargetG < 3 || dailyTargetG > 5)
    return {
      ok: false,
      field: "target",
      message: "Choose a daily goal between 3 and 5 grams.",
    };
  if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 400)
    return {
      ok: false,
      field: "weight",
      message: "Enter a body weight between 20 and 400 kg.",
    };
  if (
    skeletalMuscleMassKg !== undefined &&
    (!Number.isFinite(skeletalMuscleMassKg) ||
      skeletalMuscleMassKg < 5 ||
      skeletalMuscleMassKg > 100 ||
      skeletalMuscleMassKg > weightKg)
  )
    return {
      ok: false,
      field: "muscle",
      message:
        "Use 5–100 kg of skeletal muscle, no more than your body weight, or leave this blank.",
    };
  if (!isIanaTimeZone(timezone))
    return {
      ok: false,
      field: "timezone",
      message: "Choose a valid time zone, such as Europe/Stockholm or UTC.",
    };
  const next = {
    ...profile,
    weightKg,
    dailyTargetG,
    skeletalMuscleMassKg,
    timezone,
  };
  if (!isValidProfile(next))
    return {
      ok: false,
      field: "weight",
      message: "These profile details could not be saved. Review your values.",
    };
  return { ok: true, profile: next };
}
