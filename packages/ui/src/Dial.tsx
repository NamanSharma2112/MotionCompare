"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { clampNumber, decimalsOf, formatNumber, keyStep, snapToStep } from "./number";

export interface DialSliderProps {
  label: string;
  /** For assistive tech when the visible label is terse ("→"). */
  ariaLabel?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  precision?: number;
  unit?: string;
  onChange(value: number): void;
  onCommit?(value: number): void;
}

const DRAG_THRESHOLD = 3;

/**
 * A DialKit-style parameter: one bar, the name on the left, the value on the
 * right, the fill showing where the value sits in its range.
 *
 * Drag anywhere on the bar to set it. A click without a drag jumps there, a
 * click on the number types it, and the arrow keys step it (Shift ×10,
 * Alt ÷10). The fill moves with `transform`, so dragging never lays out.
 */
export function DialSlider({
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  precision = decimalsOf(step),
  unit,
  onChange,
  onCommit,
}: DialSliderProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const gesture = useRef<{ x: number; moved: boolean; onValue: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement | null>(null);

  const ratio = max === min ? 0 : clampNumber((value - min) / (max - min), 0, 1);
  const text = formatNumber(value, precision);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  function set(next: number) {
    const resolved = snapToStep(clampNumber(next, min, max), step, min);
    if (resolved !== valueRef.current) onChange(resolved);
    return resolved;
  }

  function valueAt(clientX: number) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return valueRef.current;
    return min + clampNumber((clientX - rect.left) / rect.width, 0, 1) * (max - min);
  }

  function startEditing() {
    setDraft(text);
    setEditing(true);
  }

  function finishEditing(apply: boolean) {
    setEditing(false);
    if (!apply) return;
    const parsed = Number.parseFloat(draft.replace(/^\./, "0.").replace(/^-\./, "-0."));
    if (Number.isFinite(parsed)) onCommit?.(set(parsed));
    ref.current?.focus();
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (editing || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    const onValue = Boolean((event.target as HTMLElement).closest(".mlui-dial-value"));
    gesture.current = { x: event.clientX, moved: false, onValue };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    if (!current) return;
    if (!current.moved && Math.abs(event.clientX - current.x) < DRAG_THRESHOLD) return;
    if (!current.moved) {
      current.moved = true;
      setDragging(true);
    }
    set(valueAt(event.clientX));
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const current = gesture.current;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!current) return;
    setDragging(false);
    if (current.moved) {
      onCommit?.(valueRef.current);
    } else if (current.onValue) {
      startEditing();
    } else if (event.type === "pointerup") {
      onCommit?.(set(valueAt(event.clientX)));
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (editing) return;
    const delta = keyStep(step, event);
    let next: number | null = null;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = valueRef.current + delta;
        break;
      case "ArrowLeft":
      case "ArrowDown":
        next = valueRef.current - delta;
        break;
      case "Home":
        next = min;
        break;
      case "End":
        next = max;
        break;
      case "Enter":
        event.preventDefault();
        startEditing();
        return;
      default:
        return;
    }
    event.preventDefault();
    set(next);
  }

  function onKeyUp(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!editing && /^(Arrow|Home|End)/.test(event.key)) onCommit?.(valueRef.current);
  }

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel ?? label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${text}${unit ?? ""}`}
      className="mlui-dial"
      data-dragging={dragging ? "" : undefined}
      data-editing={editing ? "" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
    >
      <div className="mlui-dial-fill" style={{ transform: `scaleX(${ratio})` }} />
      <div className="mlui-dial-handle" style={{ left: `${ratio * 100}%` }} />
      <span className="mlui-dial-label">{label}</span>
      {editing ? (
        <input
          ref={input}
          className="mlui-dial-input"
          aria-label={`${ariaLabel ?? label} value`}
          inputMode="decimal"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => finishEditing(true)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") finishEditing(true);
            else if (event.key === "Escape") {
              event.preventDefault();
              finishEditing(false);
            }
          }}
        />
      ) : (
        <span className="mlui-dial-value" title="Click to type a value">
          {text}
          {unit ? <span className="mlui-dial-unit">{unit}</span> : null}
        </span>
      )}
    </div>
  );
}

export interface FolderProps {
  label: string;
  /** Shown at the right of a closed folder, e.g. "2 values". */
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

/** A DialKit folder: a quiet row that opens to more dials. */
export function Folder({ label, summary, defaultOpen = false, children }: FolderProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="mlui-folder" data-open={open ? "" : undefined}>
      <button type="button" className="mlui-folder-head" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>{label}</span>
        <span className="mlui-folder-meta">
          {!open && summary ? <span className="mlui-folder-summary">{summary}</span> : null}
          <svg className="mlui-folder-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M4.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      {open ? <div className="mlui-folder-body">{children}</div> : null}
    </div>
  );
}
