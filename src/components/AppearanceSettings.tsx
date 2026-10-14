import type { Appearance } from "../hooks/useAppearance";
export function AppearanceSettings({
  value,
  onChange,
}: {
  value: Appearance;
  onChange: (value: Appearance) => void;
}) {
  return (
    <section className="paper appearance-card">
      <h2>Appearance</h2>
      <div
        className="appearance-options"
        role="group"
        aria-label="App appearance"
      >
        {(["light", "dark", "system"] as const).map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={value === mode}
            onClick={() => onChange(mode)}
          >
            {mode === "system"
              ? "Use system"
              : mode === "light"
                ? "Light"
                : "Dark"}
          </button>
        ))}
      </div>
      {value === "system" && (
        <p>Follows your device’s light or dark setting.</p>
      )}
    </section>
  );
}
