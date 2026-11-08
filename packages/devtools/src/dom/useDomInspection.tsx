"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createInteraction, type Experiment, type MotionInteraction } from "@motionlab/core";
import type { InspectedComponent, InspectorHost } from "../inspector/types";
import { StageLayer } from "../stage/StageLayer";
import { defaultInteractionFor } from "./defaultInteraction";
import { breadcrumbFor, elementPath, nameElement, selectorFor, uniqueSelectorFor } from "./naming";
import { reactComponentName, rootComponentName } from "./reactComponent";
import { startPicker, type PickerHandle } from "./picker";
import { recordInteraction } from "./recorder";

/** Where tuned comparisons are remembered between visits. */
export interface ElementExperimentStore {
  load(elementSignature: string, label: string): Promise<Experiment | undefined>;
  save(elementSignature: string, label: string, experiment: Experiment): void;
}

export interface DomInspectionOptions {
  /** True for MotionLab's own UI, which can never be picked or recorded. */
  isOwn(node: Node | EventTarget | null): boolean;
  /** Inside MotionLab's shadow root: where the picker draws its highlight. */
  overlay: HTMLElement | null;
  /** Where the stand-ins are mounted while A and B replay. */
  stageMount: HTMLElement | null;
  theme: "light" | "dark";
  store?: ElementExperimentStore;
  /**
   * A picked element can be claimed by the host instead — the in-app devtools
   * open a registered React target when the element belongs to one.
   */
  onPicked?(element: Element): boolean;
}

/** The part of the inspector host that DOM mode provides. */
export type DomHost = Pick<
  InspectorHost,
  | "component"
  | "picking"
  | "onStartPicking"
  | "onCancelPicking"
  | "onSelectPath"
  | "onCapture"
  | "interactions"
  | "onInteractionsChange"
  | "notes"
  | "renderStage"
>;

export interface DomInspection {
  host: DomHost;
  element: Element | null;
  /** Matches the selected element and nothing else: what an agent is handed. */
  selector: string | null;
  startPicking(): void;
  /** Forget the selection; the page is back to how it was. */
  clear(): void;
}

interface StageSource {
  subject: Element;
  snapshot: HTMLElement | null;
}

let selectionCounter = 0;

/**
 * Inspect any element on the page: pick it, compare a default entrance or a
 * recorded interaction as A and B, replayed by stand-ins where the element
 * is. The only change ever made to the page is hiding the element while its
 * stand-ins play, undone the moment playback stops.
 *
 * Shared by the browser extension and the in-app devtools.
 */
export function useDomInspection({ isOwn, overlay, stageMount, theme, store, onPicked }: DomInspectionOptions): DomInspection {
  const [element, setElement] = useState<Element | null>(null);
  const [selectionKey, setSelectionKey] = useState("");
  const [picking, setPicking] = useState(false);
  const [interactions, setInteractions] = useState<MotionInteraction[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const picker = useRef<PickerHandle | null>(null);
  const sources = useRef(new Map<string, StageSource>());
  const latest = useRef({ isOwn, onPicked, store });
  latest.current = { isOwn, onPicked, store };

  const select = useCallback((next: Element) => {
    selectionCounter += 1;
    sources.current.clear();
    // Something to compare from the first moment: no recording required.
    const initial = defaultInteractionFor(next);
    sources.current.set(initial.interaction.experiment.id, {
      subject: initial.subject,
      snapshot: initial.snapshot,
    });
    setElement(next);
    setSelectionKey(`selection-${selectionCounter}`);
    setInteractions([initial.interaction]);
    setNotes({});
    // Restore a comparison tuned on this element before.
    void latest.current.store?.load(selectorFor(next), initial.interaction.label).then((saved) => {
      if (!saved) return;
      setInteractions((previous) =>
        previous.map((interaction) =>
          interaction.id === initial.interaction.id
            ? { ...interaction, experiment: { ...saved, id: interaction.experiment.id, keyframes: saved.keyframes } }
            : interaction,
        ),
      );
    });
  }, []);

  const clear = useCallback(() => {
    picker.current?.cancel();
    picker.current = null;
    sources.current.clear();
    setPicking(false);
    setElement(null);
    setInteractions([]);
    setNotes({});
  }, []);

  const startPicking = useCallback(() => {
    if (!overlay) return;
    picker.current?.cancel();
    setPicking(true);
    picker.current = startPicker({
      container: overlay,
      isOwn: (node) => latest.current.isOwn(node),
      onSelect(next) {
        picker.current = null;
        setPicking(false);
        if (latest.current.onPicked?.(next)) {
          clear();
          return;
        }
        select(next);
      },
      onCancel() {
        picker.current = null;
        setPicking(false);
      },
    });
  }, [clear, overlay, select]);

  const cancelPicking = useCallback(() => {
    picker.current?.cancel();
    picker.current = null;
    setPicking(false);
  }, []);

  useEffect(() => () => picker.current?.cancel(), []);

  const component = useMemo<InspectedComponent | null>(() => {
    if (!element) return null;
    const path = elementPath(element);
    // In a React development build, name it the way the code does.
    const root = rootComponentName(element);
    const owner = root ?? reactComponentName(element);
    const domName = nameElement(element).name;
    const breadcrumb = breadcrumbFor(element);
    return {
      key: selectionKey,
      name: root ?? domName,
      breadcrumb: root ? [...breadcrumb.slice(0, -1), root] : owner ? [owner, domName] : breadcrumb,
      detail: selectorFor(element),
      mode: "dom",
      path: path.map((entry) => ({ name: entry.name, detail: entry.selector })),
    };
  }, [element, selectionKey]);

  // Persist each experiment as it is tuned, debounced so a slider drag is one write.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persist = useCallback(
    (next: MotionInteraction[]) => {
      const target = latest.current.store;
      if (!component || !target) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        for (const interaction of next) target.save(component.detail, interaction.label, interaction.experiment);
      }, 300);
    },
    [component],
  );

  const host: DomHost = {
    component,
    picking,
    onStartPicking: startPicking,
    onCancelPicking: cancelPicking,
    onSelectPath(index) {
      if (!element) return;
      const entry = elementPath(element)[index];
      if (entry) select(entry.element);
    },
    onCapture(handlers) {
      if (!element) return () => {};
      return recordInteraction(
        element,
        {
          onSignal: handlers.onSignal,
          onCaptured(motion) {
            const loaded = latest.current.store?.load(selectorFor(element), motion.label) ?? Promise.resolve(undefined);
            void loaded.then((saved) => {
              const interaction = createInteraction({
                label: motion.label,
                trigger: motion.trigger,
                properties: motion.properties,
                keyframes: motion.keyframes,
                current: motion.transition,
                source: "dom",
                ...(saved ? { saved: { ...saved, keyframes: motion.keyframes } } : {}),
              });
              sources.current.set(interaction.experiment.id, {
                subject: motion.subject,
                snapshot: motion.snapshot,
              });
              // The real motion replaces the default entrance it stood in for.
              setInteractions((previous) => [
                ...previous.filter((entry) => entry.trigger !== "declared"),
                interaction,
              ]);
              if (motion.note) setNotes((previous) => ({ ...previous, [interaction.id]: motion.note! }));
              handlers.onCaptured(interaction, motion.note);
            });
          },
        },
        { ignore: (node) => latest.current.isOwn(node) },
      );
    },
    interactions,
    onInteractionsChange(next) {
      setInteractions(next);
      persist(next);
    },
    notes,
    renderStage(stage) {
      const source = sources.current.get(stage.experiment.id);
      if (!source || !stageMount) return null;
      return createPortal(
        <StageLayer
          {...stage}
          theme={theme}
          anchor={source.subject}
          mountContent={(_variant, into) => {
            // A fresh clone per slot: A and B never share a node.
            const clone = source.snapshot?.cloneNode(true) as HTMLElement | undefined;
            if (clone) {
              into.appendChild(clone);
            } else {
              into.textContent = "Unable to create preview";
              into.style.cssText = `font: 12px system-ui, sans-serif; color: ${theme === "dark" ? "#a3a3ac" : "#5c5c66"}; padding: 8px;`;
            }
            return () => {
              into.replaceChildren();
              into.removeAttribute("style");
            };
          }}
        />,
        stageMount,
      );
    },
  };

  const selector = useMemo(() => (element ? uniqueSelectorFor(element) : null), [element]);

  return { host, element, selector, startPicking, clear };
}
