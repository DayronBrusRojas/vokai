"use client";

import { Check, ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import "./select-menu.css";

export interface SelectMenuOption<T extends string> {
  value: T;
  label: string;
  style?: CSSProperties;
}

interface SelectMenuProps<T extends string> {
  value: T;
  options: readonly SelectMenuOption<T>[];
  onChange: (value: T) => void;
  /** Visible label. Omit it when `labelledBy` points to an existing label. */
  label?: ReactNode;
  labelledBy?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

interface Placement {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const GAP = 4;
const MAX_HEIGHT = 320;

function placeBelowOrAbove(trigger: HTMLElement): Placement {
  const rect = trigger.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - GAP * 3;
  const above = rect.top - GAP * 3;
  const width = Math.max(rect.width, 176);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
  if (below >= Math.min(MAX_HEIGHT, 200) || below >= above) {
    return {
      left,
      width,
      top: rect.bottom + GAP,
      maxHeight: Math.min(MAX_HEIGHT, below),
    };
  }
  return {
    left,
    width,
    bottom: window.innerHeight - rect.top + GAP,
    maxHeight: Math.min(MAX_HEIGHT, above),
  };
}

function nextMatch<T extends string>(
  options: readonly SelectMenuOption<T>[],
  from: number,
  key: string,
) {
  const letter = key.toLocaleLowerCase("es");
  for (let step = 1; step <= options.length; step++) {
    const index = (from + step) % options.length;
    if (options[index].label.toLocaleLowerCase("es").startsWith(letter)) {
      return index;
    }
  }
  return from;
}

/**
 * Listbox that replaces the native `<select>`. The menu lives in the top
 * layer (Popover API), so scrolling panels and dialogs never clip it, and it
 * still inherits the theme variables of the surrounding reader or workspace.
 */
export function SelectMenu<T extends string>({
  value,
  options,
  onChange,
  label,
  labelledBy,
  name,
  required,
  disabled,
  className,
}: SelectMenuProps<T>) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [active, setActive] = useState(0);
  const open = placement !== null;
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = options[selectedIndex];
  const labelId = labelledBy ?? `${id}-label`;

  const close = (refocus = true) => {
    setPlacement(null);
    if (refocus) triggerRef.current?.focus();
  };

  const openMenu = () => {
    if (!triggerRef.current || disabled) return;
    setActive(Math.max(selectedIndex, 0));
    setPlacement(placeBelowOrAbove(triggerRef.current));
  };

  const choose = (index: number) => {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    close();
  };

  useLayoutEffect(() => {
    if (!open) return;
    const layer = layerRef.current;
    if (layer && !layer.matches(":popover-open")) layer.showPopover();
    listRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!listRef.current?.contains(event.target as Node)) setPlacement(null);
    };
    const resize = () => setPlacement(null);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", resize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      openMenu();
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    // Keys stay inside the menu so host shortcuts (play, close) do not fire.
    if (event.key !== "Tab") event.stopPropagation();
    const last = options.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(last, active + 1),
      ArrowUp: Math.max(0, active - 1),
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      close(false);
    } else if (event.key.length === 1) {
      setActive(nextMatch(options, active, event.key));
    }
  };

  return (
    <div className={["select-menu", className].filter(Boolean).join(" ")}>
      {label !== undefined && !labelledBy && (
        <span id={labelId} className="select-menu-label">
          {label}
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        id={`${id}-trigger`}
        className="select-menu-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-labelledby={`${labelId} ${id}-trigger`}
        disabled={disabled}
        style={selected?.style}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="select-menu-value">{selected?.label ?? ""}</span>
        <ChevronDown aria-hidden size={18} className="select-menu-chevron" />
      </button>
      {name && (
        <input
          className="select-menu-proxy"
          tabIndex={-1}
          aria-hidden="true"
          name={name}
          value={value}
          required={required}
          onChange={() => undefined}
          onFocus={() => triggerRef.current?.focus()}
        />
      )}
      {placement && (
        <div
          ref={layerRef}
          popover="manual"
          className="select-menu-layer"
          onClick={(event) => {
            if (event.target === event.currentTarget) close(false);
          }}
        >
          <ul
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={labelId}
            aria-activedescendant={`${id}-option-${active}`}
            className="select-menu-list"
            style={placement}
            onKeyDown={onListKeyDown}
          >
            {options.map((option, index) => (
              <li
                key={option.value}
                id={`${id}-option-${index}`}
                role="option"
                data-index={index}
                aria-selected={option.value === value}
                className={index === active ? "is-active" : undefined}
                style={option.style}
                onPointerEnter={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                {option.value === value && <Check aria-hidden size={16} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
