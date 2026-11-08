"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  createInteraction,
  deserializeExperiment,
  serializeExperiment,
  type MotionDecision,
  type MotionInteraction,
} from "@motionlab/core";
import { isProductionBuild, resolveEnabled, useMotionLabContext } from "@motionlab/react";
import { BrandMark, UiRoot, useResolvedTheme } from "@motionlab/ui";
import { VariantErrorBoundary } from "../comparison/VariantErrorBoundary";
import { reactComponentName } from "../dom/reactComponent";
import { useDomInspection, type ElementExperimentStore } from "../dom/useDomInspection";
import { cssPropertiesFor } from "../inspector/format";
import { Inspector } from "../inspector/Inspector";
import { useShadowContainer } from "../inspector/shadow";
import { DEFAULT_SETTINGS, type InspectorHost, type InspectorSettings } from "../inspector/types";
import { StageLayer } from "../stage/StageLayer";

export interface MotionLabDevtoolsProps {
  /** Open the panel on load. Handy while iterating on one component. */
  defaultOpen?: boolean;
  /**
   * Force MotionLab on or off. Without a `<MotionLabProvider>` it is on in
   * development and off in production builds; inside one, the provider decides.
   */
  enabled?: boolean;
  /**
   * Where "Send to AI" saves decisions when there is no provider. Defaults to
   * `/api/motionlab`; `false` always copies a prompt instead.
   */
  decisionsEndpoint?: string | false;
}

const SETTINGS_KEY = "motionlab:settings";
const DEFAULT_ENDPOINT = "/api/motionlab";

function loadSettings(): InspectorSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<InspectorSettings>;
    return {
      theme: parsed.theme === "light" || parsed.theme === "dark" ? parsed.theme : "system",
      dock: parsed.dock === "right" ? "right" : "float",
      position: {
        top: Number(parsed.position?.top) || DEFAULT_SETTINGS.position.top,
        right: Number(parsed.position?.right) || DEFAULT_SETTINGS.position.right,
      },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Comparisons tuned on picked elements, remembered in the app's own origin. */
const localExperiments: ElementExperimentStore = {
  async load(signature, label) {
    try {
      return deserializeExperiment(window.localStorage.getItem(`motionlab:element:${signature}:${label}`) ?? undefined);
    } catch {
      return undefined;
    }
  },
  save(signature, label, experiment) {
    try {
      window.localStorage.setItem(`motionlab:element:${signature}:${label}`, serializeExperiment(experiment));
    } catch {
      /* storage blocked: the comparison lasts for the session */
    }
  },
};

const PORTAL_CSS_ID = "motionlab-stage-portal-css";

/** Portalled content inside a stage slot must stay clickable. */
function injectStagePortalCss() {
  if (document.getElementById(PORTAL_CSS_ID)) return;
  const style = document.createElement("style");
  style.id = PORTAL_CSS_ID;
  style.textContent = "[data-motionlab-portal] > * { pointer-events: auto; }";
  document.head.appendChild(style);
}

function useStandaloneEnabled(enabledProp: boolean | undefined): boolean {
  // Server-safe first answer, re-resolved on the client (no hydration mismatch).
  const [enabled, setEnabled] = useState(() =>
    resolveEnabled({ ...(enabledProp !== undefined ? { enabled: enabledProp } : {}), isProduction: isProductionBuild() }),
  );
  useEffect(() => {
    setEnabled(
      resolveEnabled({ ...(enabledProp !== undefined ? { enabled: enabledProp } : {}), isProduction: isProductionBuild() }),
    );
  }, [enabledProp]);
  return enabled;
}

/**
 * The in-app devtools: a small launcher and the MotionLab inspector.
 *
 * Tap the launcher, then any element on the page: A and B replay in place
 * and the panel tunes them. Components registered with `<MotionLabTarget>`
 * open as the real React component instead of a stand-in. Close it and the
 * page is exactly as it was.
 *
 * Renders nothing unless MotionLab is enabled — in development by default,
 * never in a production build unless the app opted in. The panel lives in a
 * shadow root so the app's CSS cannot restyle it.
 */
export function MotionLabDevtools({
  defaultOpen = false,
  enabled: enabledProp,
  decisionsEndpoint: endpointProp,
}: MotionLabDevtoolsProps) {
  const context = useMotionLabContext();
  const standaloneEnabled = useStandaloneEnabled(enabledProp);
  const enabled = context ? context.enabled : standaloneEnabled;
  const decisionsEndpoint = context ? context.decisionsEndpoint : (endpointProp ?? DEFAULT_ENDPOINT);

  const [open, setOpen] = useState(defaultOpen);
  const [settings, setSettings] = useState<InspectorSettings>(DEFAULT_SETTINGS);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const container = useShadowContainer("data-motionlab-devtools", enabled);
  const theme = useResolvedTheme(settings.theme);

  useEffect(() => {
    if (!enabled) return;
    setSettings(loadSettings());
    injectStagePortalCss();
  }, [enabled]);

  // Opening a target from anywhere — including the browser extension's
  // native mode — brings the panel up.
  const openTargetId = context?.openTargetId ?? null;
  useEffect(() => {
    if (openTargetId) setOpen(true);
  }, [openTargetId]);

  const onSettingsChange = useCallback((next: InspectorSettings) => {
    setSettings(next);
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      /* storage blocked: settings last for the session */
    }
  }, []);

  const isOwn = useCallback(
    (node: Node | EventTarget | null) => {
      if (!(node instanceof Node) || !container) return false;
      const shadowHost = (container.getRootNode() as ShadowRoot).host;
      return node === shadowHost || shadowHost?.contains(node) || node.getRootNode() === container.getRootNode();
    },
    [container],
  );

  // A picked element inside a registered target opens the real component.
  const targetsRef = useRef(context?.targets ?? []);
  targetsRef.current = context?.targets ?? [];
  const onPicked = useCallback(
    (element: Element) => {
      if (!context) return false;
      for (const target of targetsRef.current) {
        if (!target.anchor) continue;
        let anchor: Element | null = null;
        try {
          anchor = document.querySelector(target.anchor);
        } catch {
          continue;
        }
        if (anchor && (anchor === element || anchor.contains(element))) {
          context.openTarget(target.id);
          return true;
        }
      }
      return false;
    },
    [context],
  );

  const dom = useDomInspection({
    isOwn,
    overlay,
    stageMount: container,
    theme,
    store: localExperiments,
    onPicked,
  });

  // Tapping the launcher goes straight to picking; the overlay it draws in
  // only exists once the panel has rendered.
  const pickWhenReady = useRef(false);
  useEffect(() => {
    if (open && overlay && pickWhenReady.current) {
      pickWhenReady.current = false;
      dom.startPicking();
    }
  }, [open, overlay, dom]);

  const target = openTargetId ? context?.getTarget(openTargetId) : undefined;
  const experiment = context?.experiment ?? null;

  const interactions = useMemo<MotionInteraction[]>(() => {
    if (!target || !experiment) return [];
    const base = createInteraction({
      id: target.id,
      label: target.interaction ?? "Enter",
      trigger: "declared",
      properties: cssPropertiesFor(experiment.keyframes),
      keyframes: experiment.keyframes,
      current: experiment.variantA.transition,
      source: "react",
      saved: experiment,
    });
    return [base];
  }, [target, experiment]);

  const anchorElement = useMemo(() => {
    if (!target?.anchor || typeof document === "undefined") return null;
    try {
      return document.querySelector(target.anchor);
    } catch {
      return null;
    }
  }, [target]);

  if (!enabled || !container) return null;

  const saveDecision = async (decision: MotionDecision) => {
    if (!decisionsEndpoint) return null;
    const response = await fetch(decisionsEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(decision),
    });
    // No route in this app (404) or any failure: the panel copies a prompt.
    if (!response.ok) return null;
    const body = (await response.json()) as { file?: string };
    return { file: body.file ?? "motionlab/decisions.json" };
  };

  const shared = {
    saveDecision,
    settings,
    onSettingsChange,
    onClose() {
      dom.clear();
      context?.closeTarget();
      setOpen(false);
    },
  };

  const targetList = context?.targets.length
    ? {
        components: context.targets.map((entry) => ({ id: entry.id, label: entry.label, detail: entry.anchor ?? entry.id })),
        onSelectComponent: (id: string) => {
          dom.clear();
          context.openTarget(id);
        },
      }
    : {};

  const host: InspectorHost =
    target && context
      ? {
          mode: "react",
          component: {
            key: target.id,
            name: target.label,
            breadcrumb: [target.label],
            detail: target.anchor ?? target.id,
            mode: "react",
          },
          ...targetList,
          // Picking from a React target leaves it for the element picked.
          onStartPicking() {
            context.closeTarget();
            dom.startPicking();
          },
          interactions,
          onInteractionsChange(next) {
            const updated = next[0]?.experiment;
            if (updated) context.updateExperiment(updated);
          },
          renderStage(stage) {
            return createPortal(
              <StageLayer
                {...stage}
                theme={theme}
                anchor={anchorElement}
                interactive
                renderContent={(variant, portalContainer) => (
                  // Called once per slot: A and B are separate instances with
                  // their own state, refs and effects, each isolated by its own
                  // boundary.
                  <VariantErrorBoundary variant={variant}>
                    {target.render({ variant, portalContainer, playing: stage.visible })}
                  </VariantErrorBoundary>
                )}
              />,
              document.body,
            );
          },
          decisionComponent: () => ({
            id: target.id,
            label: target.label,
            ...(target.file ? { file: target.file } : {}),
          }),
          ...shared,
        }
      : {
          mode: "dom",
          ...dom.host,
          ...targetList,
          decisionComponent() {
            const selector = dom.selector ?? "element";
            const owner = dom.element ? reactComponentName(dom.element) : null;
            return {
              id: owner ? `${owner} ${selector}` : selector,
              // The React component's name is what an agent can search for.
              label: owner ?? dom.host.component?.name ?? "Element",
              selector,
              url: window.location.pathname,
            };
          },
          ...shared,
        };

  return createPortal(
    open ? (
      <>
        <Inspector host={host} />
        {/* The picker draws here, inside the shadow root, in the panel's theme. */}
        <div ref={setOverlay} className="mlui" data-theme={theme} style={{ display: "contents" }} />
      </>
    ) : (
      <UiRoot theme={settings.theme}>
        <button
          type="button"
          className="mlui-launcher"
          onClick={() => {
            pickWhenReady.current = true;
            setOpen(true);
          }}
          aria-label="Open MotionLab and select a component"
        >
          <BrandMark />
          MotionLab
        </button>
      </UiRoot>
    ),
    container,
  );
}
