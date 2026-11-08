import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { TargetDescriptor } from "@motionlab/core";
import {
  DEFAULT_SETTINGS,
  Inspector,
  reactComponentName,
  useDomInspection,
  type ElementExperimentStore,
  type InspectorHost,
  type InspectorSettings,
} from "@motionlab/devtools";
import { useResolvedTheme } from "@motionlab/ui";
import type { ExtensionStatus } from "../shared/messages";
import { detectSdk, getNativeTargets, openNativeTarget } from "./nativeBridge";
import { experimentKey, loadExperiment, loadSettings, saveExperiment, saveSettings } from "./storage";

export interface AppHandle {
  startInspect(): void;
  status(): ExtensionStatus;
}

export interface AppProps {
  handleRef: Ref<AppHandle>;
  shadowHost: HTMLElement;
  stageMount: HTMLElement;
  onClose(): void;
}

const extensionStore: ElementExperimentStore = {
  load: (signature, label) => loadExperiment(experimentKey(signature, label)),
  save: (signature, label, experiment) => saveExperiment(experimentKey(signature, label), experiment),
};

/**
 * The extension in DOM mode: the shared inspector over any element on any
 * page. Everything it shows of the page is read from it; the only thing it
 * ever changes is hiding the selected element while a stand-in replays in
 * its place, which is undone the moment playback stops.
 */
export function App({ handleRef, shadowHost, stageMount, onClose }: AppProps) {
  const [settings, setSettings] = useState<InspectorSettings>(DEFAULT_SETTINGS);
  const [sdk, setSdk] = useState(false);
  const [nativeTargets, setNativeTargets] = useState<TargetDescriptor[]>([]);
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const theme = useResolvedTheme(settings.theme);

  useEffect(() => {
    void loadSettings().then(setSettings);
    void detectSdk().then(async (found) => {
      setSdk(found);
      if (found) setNativeTargets(await getNativeTargets());
    });
  }, []);

  const isOwn = useCallback(
    (node: Node | EventTarget | null) =>
      node instanceof Node && (node === shadowHost || shadowHost.contains(node) || node.getRootNode() === shadowHost.shadowRoot),
    [shadowHost],
  );

  const dom = useDomInspection({ isOwn, overlay, stageMount, theme, store: extensionStore });
  const { component } = dom.host;

  // A request to inspect can arrive before the overlay exists; honour it once it does.
  const pendingInspect = useRef(false);
  useEffect(() => {
    if (overlay && pendingInspect.current) {
      pendingInspect.current = false;
      dom.startPicking();
    }
  }, [overlay, dom]);

  useImperativeHandle(
    handleRef,
    () => ({
      startInspect() {
        if (overlay) dom.startPicking();
        else pendingInspect.current = true;
      },
      status: () => ({
        sdk,
        nativeTargets,
        panelOpen: true,
        picking: Boolean(dom.host.picking),
        ...(component ? { inspecting: component.name } : {}),
      }),
    }),
    [component, dom, nativeTargets, overlay, sdk],
  );

  const host: InspectorHost = {
    mode: "dom",
    ...dom.host,
    ...(sdk && nativeTargets.length > 0
      ? {
          components: nativeTargets.map((target) => ({ id: target.id, label: target.label, detail: "React · MotionLab SDK" })),
          onSelectComponent(id: string) {
            // Native mode: the page's own devtools open the real component.
            openNativeTarget(id);
            onClose();
          },
        }
      : {}),
    // On someone else's site there is no project to write into: "Send to AI"
    // copies a ready-made instruction naming the element and the page.
    decisionComponent: () => ({
      id: dom.selector ?? "element",
      label: (dom.element ? reactComponentName(dom.element) : null) ?? component?.name ?? "Element",
      ...(dom.selector ? { selector: dom.selector } : {}),
      url: window.location.href.split("#")[0]!,
    }),
    settings,
    onSettingsChange(next) {
      setSettings(next);
      saveSettings(next);
    },
    onClose() {
      dom.clear();
      onClose();
    },
  };

  return (
    <>
      <Inspector host={host} />
      {/* The picker overlay lives here so it shares the panel's theme. */}
      <div ref={setOverlay} className="mlui" data-theme={theme} style={{ display: "contents" }} />
    </>
  );
}
