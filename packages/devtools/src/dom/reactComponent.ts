/**
 * The React component that rendered an element, read from React's own
 * development bookkeeping, so a decision can say "CheckoutCard" and a coding
 * agent can find the file.
 *
 * In development every host fiber records its owner: the component whose JSX
 * created it. For a Client Component the owner is another fiber; for a
 * Server Component it is a plain `{ name, owner }` record. Production builds
 * keep neither, and this returns null — MotionLab is a development tool.
 */

interface FiberLike {
  tag?: number;
  type?: unknown;
  return?: FiberLike | null;
  _debugOwner?: OwnerLike | null;
}

interface ServerComponentInfo {
  name?: string;
  owner?: OwnerLike | null;
}

type OwnerLike = FiberLike | ServerComponentInfo;

// Framework plumbing that owns markup but is never what a developer means.
const FRAMEWORK =
  /^(InnerLayoutRouter|OuterLayoutRouter|RenderFromTemplateContext|ScrollAndFocusHandler|InnerScrollAndFocusHandler|LayoutRouter|AppRouter|Router|HotReload|ReactDevOverlay|ErrorBoundary|ErrorBoundaryHandler|LoadingBoundary|RedirectBoundary|RedirectErrorBoundary|HTTPAccessFallbackBoundary|HTTPAccessFallbackErrorBoundary|NotFoundBoundary|DevRootHTTPAccessFallbackBoundary|ServerRoot|Root|Head|Html|Body|Suspense|Fragment|StrictMode|Provider|Consumer|ClientPageRoot|ClientSegmentRoot|MetadataBoundary|ViewportBoundary|OutletBoundary|Link|LinkComponent|Image|Script)$/;

function typeName(type: unknown): string | null {
  if (!type) return null;
  if (typeof type === "function") {
    const fn = type as { displayName?: string; name?: string };
    return fn.displayName || fn.name || null;
  }
  if (typeof type === "object") {
    // forwardRef / memo wrappers.
    const wrapper = type as { displayName?: string; render?: unknown; type?: unknown };
    return wrapper.displayName || typeName(wrapper.render) || typeName(wrapper.type);
  }
  return null;
}

function meaningful(name: string | null): name is string {
  return Boolean(name) && /^[A-Z]/.test(name!) && !FRAMEWORK.test(name!) && !name!.startsWith("MotionLab");
}

function fiberOf(element: Element): FiberLike | null {
  for (const key of Object.keys(element)) {
    if (key.startsWith("__reactFiber$")) return (element as unknown as Record<string, FiberLike>)[key] ?? null;
  }
  return null;
}

export function reactComponentName(element: Element): string | null {
  const fiber = fiberOf(element);
  if (!fiber) return null;

  // Owners first: the component that wrote this markup.
  let owner: OwnerLike | null | undefined = fiber._debugOwner;
  for (let depth = 0; owner && depth < 50; depth += 1) {
    const isFiber = "tag" in owner && owner.tag !== undefined;
    const name = isFiber ? typeName((owner as FiberLike).type) : ((owner as ServerComponentInfo).name ?? null);
    if (meaningful(name)) return name;
    owner = isFiber ? (owner as FiberLike)._debugOwner : (owner as ServerComponentInfo).owner;
  }

  // Then the nearest component above it in the tree.
  let parent: FiberLike | null | undefined = fiber.return;
  for (let depth = 0; parent && depth < 200; depth += 1) {
    const name = typeName(parent.type);
    if (meaningful(name)) return name;
    parent = parent.return;
  }
  return null;
}

/**
 * The component an element is the root of — the outermost element its JSX
 * returns. A paragraph inside `<Toast>` is owned by Toast but is not "the
 * Toast"; its wrapper is.
 */
export function rootComponentName(element: Element): string | null {
  const name = reactComponentName(element);
  if (!name) return null;
  const parent = element.parentElement;
  return parent && reactComponentName(parent) === name ? null : name;
}
