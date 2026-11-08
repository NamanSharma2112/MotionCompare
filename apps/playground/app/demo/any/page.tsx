import { MotionLabDevtools } from "@motionlab/devtools";
import { CheckoutCard, Sidebar, Toast } from "@/components/demo-components";

/**
 * MotionLab with nothing set up but the devtools.
 *
 * No provider, no registered targets: tap the launcher, tap any component on
 * the page, and A and B replay where it is. In a production build the
 * devtools render nothing.
 */
export default function AnyComponentDemoPage() {
  return (
    <div className="flex min-h-screen flex-col items-center bg-zinc-100 px-6 py-16 dark:bg-zinc-950">
      <div className="w-full max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Settings</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          This page only adds{" "}
          <code className="rounded bg-zinc-200 px-1 py-0.5 text-xs dark:bg-zinc-800">&lt;MotionLabDevtools /&gt;</code>.
          Tap <strong className="font-semibold text-zinc-900 dark:text-zinc-200">MotionLab</strong> in the corner,
          then tap any component.
        </p>

        <div className="mt-8 flex flex-wrap items-start gap-6">
          <Sidebar />
          <div className="flex flex-col gap-6">
            <Toast />
            <CheckoutCard />
          </div>
        </div>

        <a
          href="/demo"
          className="mt-10 inline-block text-xs text-zinc-500 underline hover:text-zinc-700 dark:hover:text-zinc-300"
        >
          ← Registered-component demo
        </a>
      </div>

      <MotionLabDevtools />
    </div>
  );
}
