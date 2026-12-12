"use client";

import { useId, type ReactNode } from "react";

export function Segmented<T extends string | number>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  const group = useId();
  return (
    <fieldset className="learning-segment">
      <legend>{label}</legend>
      <div>
        {choices.map(([key, text]) => (
          <label key={key}>
            <input
              type="radio"
              checked={value === key}
              onChange={() => onChange(key)}
              name={group}
            />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LearningSwitch({
  children,
  checked,
  onChange,
  disabled = false,
}: {
  children: ReactNode;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="learning-switch">
      <span>{children}</span>
      <input
        role="switch"
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
      />
      <i aria-hidden="true" />
    </label>
  );
}
