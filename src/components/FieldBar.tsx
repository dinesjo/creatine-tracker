import { useState, type KeyboardEvent } from "react";
import { Icon } from "./Icon";
import { isPhoneLayout } from "../browser/phone";

function fields(form: HTMLFormElement) {
  return Array.from(
    form.querySelectorAll<HTMLInputElement>("input:not(:disabled)"),
  );
}

function reveal(input?: HTMLInputElement) {
  if (!input) return;
  input.focus({ preventScroll: true });
  input.select();
}

// Return on a mobile "Next" key advances within this form. Keep normal
// desktop submit, Tab, composition, and the time zone datalist native.
export function nextField(event: KeyboardEvent<HTMLFormElement>) {
  const input = event.target;
  if (
    event.key !== "Enter" ||
    event.nativeEvent.isComposing ||
    !(input instanceof HTMLInputElement) ||
    input.getAttribute("enterkeyhint") !== "next" ||
    !isPhoneLayout()
  )
    return;
  event.preventDefault();
  const inputs = fields(event.currentTarget);
  reveal(inputs[inputs.indexOf(input) + 1]);
}

export function FieldBar({ single = false }: { single?: boolean }) {
  const [index, setIndex] = useState(0);
  return (
    <div
      className="field-bar"
      role="group"
      aria-label="Keyboard controls"
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLButtonElement) {
          const input = event.relatedTarget;
          if (input instanceof HTMLInputElement && input.form)
            setIndex(fields(input.form).indexOf(input));
        }
      }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {!single &&
        ([-1, 1] as const).map((direction) => (
          <button
            key={direction}
            type="button"
            className="icon-button"
            aria-label={direction < 0 ? "Previous field" : "Next field"}
            onClick={(event) => {
              const inputs = fields(event.currentTarget.form!);
              const active = inputs.findIndex(
                (field) => field === document.activeElement,
              );
              const next =
                (Math.max(0, active < 0 ? index : active) +
                  direction +
                  inputs.length) %
                inputs.length;
              setIndex(next);
              reveal(inputs[next]);
            }}
          >
            <Icon name="chevron" />
          </button>
        ))}
      <button
        type="button"
        className="text-button"
        onClick={(event) => {
          const active = document.activeElement;
          if (active instanceof HTMLElement) active.blur();
          event.currentTarget.blur();
        }}
      >
        Done
      </button>
      <button type="submit" className="button primary">
        Save
      </button>
    </div>
  );
}
