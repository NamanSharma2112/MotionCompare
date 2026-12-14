"use client";

import { useState } from "react";
import {
  PRESETS,
  TRANSITION_LIMITS,
  convertTransition,
  matchPreset,
  presetTransition,
  springFromFeel,
  springToFeel,
  SPRING_FEEL_LIMITS,
  toBezier,
  type BezierDefinition,
  type EasingTransition,
  type MotionKeyframes,
  type MotionValues,
  type SpringTransition,
  type TransitionConfig,
} from "@motionlab/core";
import { ChipGroup, DialSlider, Folder, NumberField, SegmentedControl } from "@motionlab/ui";
import { EASING_CHOICES, VALUE_FIELDS, isNamed } from "./format";

export interface TransitionEditorProps {
  transition: TransitionConfig;
  onChange(next: TransitionConfig): void;
  /** Replays the motion: called when a gesture ends or a preset is picked. */
  onCommit(): void;
}

type SpringMode = "time" | "physics";
// Remembered for the session: switching components keeps the way you think.
let lastSpringMode: SpringMode = "time";

/**
 * DialKit-style controls: one bar per parameter, only the ones this kind of
 * transition has. A spring is tuned by feel (duration and bounce) or by
 * physics (stiffness, damping, mass) — the same spring either way.
 */
export function TransitionEditor({ transition, onChange, onCommit }: TransitionEditorProps) {
  const preset = matchPreset(transition);
  const [mode, setModeState] = useState<SpringMode>(lastSpringMode);
  const setMode = (next: SpringMode) => {
    lastSpringMode = next;
    setModeState(next);
  };

  return (
    <div className="mlui-stack">
      <div className="mlui-hstack" style={{ justifyContent: "space-between", gap: 8 }}>
        <SegmentedControl
          label="Transition type"
          value={transition.type}
          options={[
            { value: "spring", label: "Spring" },
            { value: "easing", label: "Easing" },
          ]}
          onChange={(type) => {
            onChange(convertTransition(transition, type));
            onCommit();
          }}
        />
        {transition.type === "spring" ? (
          <SegmentedControl
            label="Tune the spring by"
            value={mode}
            options={[
              { value: "time", label: "Time" },
              { value: "physics", label: "Physics" },
            ]}
            onChange={setMode}
          />
        ) : null}
      </div>

      <div style={{ margin: "8px 0 8px" }}>
        <ChipGroup
          label="Presets"
          value={preset?.id}
          options={PRESETS.map((entry) => ({ value: entry.id, label: entry.name, title: entry.description }))}
          onSelect={(id) => {
            const next = presetTransition(id, transition.type);
            if (next) {
              onChange(next);
              // Picking a preset is the cheapest comparison there is: replay at
              // once so the difference is felt, not imagined.
              onCommit();
            }
          }}
        />
      </div>

      {transition.type === "spring" ? (
        <SpringDials transition={transition} mode={mode} onChange={onChange} onCommit={onCommit} />
      ) : (
        <EasingDials transition={transition} onChange={onChange} onCommit={onCommit} />
      )}
    </div>
  );
}

function SpringDials({
  transition,
  mode,
  onChange,
  onCommit,
}: {
  transition: SpringTransition;
  mode: SpringMode;
  onChange(next: TransitionConfig): void;
  onCommit(): void;
}) {
  const set = (patch: Partial<SpringTransition>) => onChange({ ...transition, ...patch });
  const limits = TRANSITION_LIMITS;
  const feel = springToFeel(transition);

  return (
    <div className="mlui-dials">
      {mode === "time" ? (
        <>
          <DialSlider
            label="Duration"
            value={Number(feel.duration.toFixed(2))}
            min={SPRING_FEEL_LIMITS.duration.min}
            max={SPRING_FEEL_LIMITS.duration.max}
            step={0.01}
            unit="s"
            onChange={(duration) => onChange(springFromFeel(transition, { ...feel, duration }))}
            onCommit={onCommit}
          />
          <DialSlider
            label="Bounce"
            value={Number(feel.bounce.toFixed(2))}
            min={SPRING_FEEL_LIMITS.bounce.min}
            max={SPRING_FEEL_LIMITS.bounce.max}
            step={0.01}
            onChange={(bounce) => onChange(springFromFeel(transition, { ...feel, bounce }))}
            onCommit={onCommit}
          />
        </>
      ) : (
        <>
          <DialSlider
            label="Stiffness"
            value={transition.stiffness}
            min={limits.stiffness.min}
            max={limits.stiffness.max}
            step={1}
            onChange={(stiffness) => set({ stiffness })}
            onCommit={onCommit}
          />
          <DialSlider
            label="Damping"
            value={transition.damping}
            min={limits.damping.min}
            max={limits.damping.max}
            step={0.1}
            precision={1}
            onChange={(damping) => set({ damping })}
            onCommit={onCommit}
          />
          <DialSlider
            label="Mass"
            value={transition.mass}
            min={limits.mass.min}
            max={limits.mass.max}
            step={0.05}
            precision={2}
            onChange={(mass) => set({ mass })}
            onCommit={onCommit}
          />
        </>
      )}
      <Folder label="Advanced">
        <DialSlider
          label="Velocity"
          value={transition.velocity ?? 0}
          min={limits.velocity.min}
          max={limits.velocity.max}
          step={0.5}
          precision={1}
          onChange={(velocity) => set({ velocity })}
          onCommit={onCommit}
        />
        <DialSlider
          label="Delay"
          value={transition.delay ?? 0}
          min={limits.delay.min}
          max={limits.delay.max}
          step={10}
          unit="ms"
          onChange={(delay) => set({ delay })}
          onCommit={onCommit}
        />
      </Folder>
    </div>
  );
}

function EasingDials({
  transition,
  onChange,
  onCommit,
}: {
  transition: EasingTransition;
  onChange(next: TransitionConfig): void;
  onCommit(): void;
}) {
  const set = (patch: Partial<EasingTransition>) => onChange({ ...transition, ...patch });
  const custom = !isNamed(transition.ease);
  const bezier = toBezier(transition.ease);

  return (
    <div className="mlui-dials">
      <ChipGroup
        label="Curve"
        value={custom ? "custom" : String(transition.ease)}
        options={EASING_CHOICES}
        onSelect={(value) => {
          set({ ease: value === "custom" ? bezier : (value as EasingTransition["ease"]) });
          onCommit();
        }}
      />
      {custom ? (
        <div
          style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 2, margin: "2px 0 4px" }}
          aria-label="Cubic bezier handles"
          role="group"
        >
          {(["x1", "y1", "x2", "y2"] as const).map((name, index) => (
            <div key={name} className="mlui-hstack" style={{ gap: 0, justifyContent: "space-between" }}>
              <span className="mlui-meta mlui-faint" style={{ paddingLeft: 2 }}>
                {name}
              </span>
              <NumberField
                label={`Bezier ${name}`}
                value={bezier[index] ?? 0}
                min={name.startsWith("x") ? 0 : -1}
                max={name.startsWith("x") ? 1 : 2}
                step={0.01}
                precision={2}
                onChange={(value) => {
                  const next = [...bezier] as BezierDefinition;
                  next[index] = value;
                  set({ ease: next });
                }}
                onCommit={onCommit}
              />
            </div>
          ))}
        </div>
      ) : null}
      <DialSlider
        label="Duration"
        value={transition.duration}
        min={TRANSITION_LIMITS.duration.min}
        max={2000}
        step={10}
        unit="ms"
        onChange={(duration) => set({ duration })}
        onCommit={onCommit}
      />
      <DialSlider
        label="Delay"
        value={transition.delay ?? 0}
        min={TRANSITION_LIMITS.delay.min}
        max={1000}
        step={10}
        unit="ms"
        onChange={(delay) => set({ delay })}
        onCommit={onCommit}
      />
    </div>
  );
}

export interface ValuesEditorProps {
  keyframes: MotionKeyframes;
  onChange(next: MotionKeyframes): void;
  onCommit(): void;
}

/**
 * The two ends of the motion, for only the properties that move. Opacity
 * shows From → To; a slide shows the offset; nothing else appears.
 */
const VALUE_ORDER = ["opacity", "x", "y", "scale", "rotate", "blur"] as const;

export function ValuesEditor({ keyframes, onChange, onCommit }: ValuesEditorProps) {
  // Keys present on either end, not only the ones currently differing: a
  // row must not vanish while someone drags "from" past "to".
  const keys = VALUE_ORDER.filter((key) => key in keyframes.from || key in keyframes.to);
  if (keys.length === 0) return null;

  const set = (edge: "from" | "to", key: (typeof VALUE_ORDER)[number], value: number) => {
    const next: MotionKeyframes = { from: { ...keyframes.from }, to: { ...keyframes.to } };
    (next[edge] as MotionValues)[key] = value;
    onChange(next);
  };

  return (
    <div className="mlui-dials">
      {keys.map((key) => {
        const field = VALUE_FIELDS[key];
        const neutral = key === "opacity" || key === "scale" ? 1 : 0;
        const shared = {
          min: field.min,
          max: field.max,
          step: field.step,
          precision: field.precision,
          ...(field.unit ? { unit: field.unit } : {}),
          onCommit,
        };
        return (
          <div key={key} className="mlui-dial-pair">
            <DialSlider
              {...shared}
              label={field.label}
              ariaLabel={`${field.label} start`}
              value={keyframes.from[key] ?? neutral}
              onChange={(value) => set("from", key, value)}
            />
            <DialSlider
              {...shared}
              label="→"
              ariaLabel={`${field.label} end`}
              value={keyframes.to[key] ?? neutral}
              onChange={(value) => set("to", key, value)}
            />
          </div>
        );
      })}
    </div>
  );
}
