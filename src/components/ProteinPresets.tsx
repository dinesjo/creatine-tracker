import { useState } from "react";
import { formatQuantity } from "../domain/format";
import { MAX_DAILY_PROTEIN_G } from "../domain/protein";

const key = "creatine-core:protein-presets";
const valid = (value: number) =>
  value > 0 && value <= MAX_DAILY_PROTEIN_G && Number.isInteger(value);
function load(): number[] {
  try {
    const values = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(values) && values.length === 2 && values.every(valid))
      return values;
  } catch {
    /* Storage can be unavailable. */
  }
  return [20, 30];
}
export function useProteinPresets() {
  const [presets, setPresets] = useState(load);
  const [temporary, setTemporary] = useState(false);
  function pin(value: number) {
    setPresets([value, presets[0]]);
    try {
      localStorage.setItem(key, JSON.stringify([value, presets[0]]));
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }
  return { presets, pin, temporary };
}

export function ProteinPresets({
  amount,
  preferences,
}: {
  amount: number;
  preferences: ReturnType<typeof useProteinPresets>;
}) {
  const { presets, pin, temporary } = preferences;
  return (
    <div className="pin-amount">
      {valid(amount) && !presets.includes(amount) && (
        <button
          className="text-button"
          type="button"
          onClick={() => pin(amount)}
        >
          Replace {formatQuantity(presets[1])} g preset with{" "}
          {formatQuantity(amount)} g
        </button>
      )}
      {temporary && <p role="status">Presets are temporary on this device.</p>}
    </div>
  );
}
