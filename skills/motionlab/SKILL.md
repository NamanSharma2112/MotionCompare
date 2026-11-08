---
name: motionlab
description: Set up MotionLab in a React/Next.js app so the developer can compare two motion configurations (A/B) on the real component, tune springs and easing visually, and choose one — then apply the chosen values to the code. Use when the user wants to tune, compare, A/B test or "feel out" an animation or transition, mentions MotionLab, or says "apply my MotionLab decisions".
---

# MotionLab

MotionLab lets a developer compare two motion configurations on their **real** component, tune them with sliders, choose one, and hand the result back to you. You do two jobs:

1. **Set up** a component for comparison.
2. **Apply** the decisions the developer saved.

Never guess motion values yourself when the developer is using MotionLab — their saved decision is the source of truth.

## Job 1 — Set up MotionLab

Two steps, once per project (skip any already present).

**1. Install and add the devtools** to the root layout:

```bash
npm install motionlab
```

```tsx
// app/layout.tsx
import { MotionLabDevtools } from "motionlab";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <MotionLabDevtools />
      </body>
    </html>
  );
}
```

It renders a small **MotionLab** button in development and nothing in a production build.

**2. Add the decisions route** so "Send to AI" can save into the project:

```ts
// app/api/motionlab/route.ts
import { createMotionLabHandlers } from "motionlab/server";

const handlers = createMotionLabHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
```

It only works in development and writes `motionlab/decisions.json` next to the app's `package.json` (in a monorepo, inside that app's folder).

**Tell the developer**: run the dev server, tap **MotionLab** in the corner, tap any component. A and B replay right where it is; tune B, choose, click **Send to AI**, then close the panel.

### Optional — register a component

Picking works on anything, using a stand-in copy of the element. Register a component when the developer wants the comparison to re-render the **real** component (live state, exact props) or wants a specific motion as A:

```tsx
"use client"; // app/motionlab-targets.tsx, rendered inside <MotionLabProvider>
<MotionLabTarget
  id="checkout-card"                       // stable kebab-case id
  label="Checkout Card"                    // human name
  file="components/checkout-card.tsx"      // where the motion code lives, relative to the app folder
  render={() => <CheckoutCard />}           // the real component; called once per variant
  from={{ opacity: 0, y: 20, scale: 0.96 }} // start state of the motion
  to={{ opacity: 1, y: 0, scale: 1 }}       // end state
  transition={{ type: "spring", stiffness: 280, damping: 24, mass: 1 }}
  anchor="#checkout-card"                   // where it appears on the page
/>
```

This needs `<MotionLabProvider>` around the app (with `<MotionLabDevtools />` inside it), through a `"use client"` wrapper. Copy the component's **current** animation into `from`, `to` and `transition`, so variant A is what ships today. Transition format: `{ type: "spring", stiffness, damping, mass }` or `{ type: "easing", duration /* ms */, ease: "easeOut" | [x1, y1, x2, y2] }`. `render` must return JSX (`() => <Card />`). Picking an element inside a registered component's `anchor` opens the registered one.

## Job 2 — Apply decisions

When the developer says "apply my MotionLab decisions" (or similar):

1. Read `motionlab/decisions.json` (search for it in a monorepo: `**/motionlab/decisions.json`). Handle every entry with `"status": "pending"`.
2. Find the code:
   - `component.file` set (registered component): open it, relative to the folder that contains `motionlab/`.
   - Otherwise the developer picked it on the page: `component.label` is the React component's name (e.g. `Toast`) — search for its definition. `component.selector` matches the exact element on the page at `component.url`; use it to tell which element of that component the motion belongs to.
3. Find the motion named by `interaction` (e.g. "Enter" = the mount/entrance animation).
4. Replace its transition with the decision:
   - **Motion / Framer Motion**: use `code.motion` as the `transition` prop verbatim.
   - **CSS**: use `code.css`. For springs it is a `linear()` approximation — say so in your reply.
   - **Other libraries**: translate `transition` (spring: stiffness/damping/mass; easing: duration in ms, cubic-bezier).
   - If `keyframes.from` / `keyframes.to` differ from the code's start/end values, update those too.
5. Keep the `<MotionLabTarget>`'s `transition` prop in sync with the new values, so the next comparison starts from what now ships.
6. Set each applied entry's `"status"` to `"applied"` in `motionlab/decisions.json`.
7. Reply with one line per change: component, motion, old → new values.

Do not touch motion the decision does not name, and do not "improve" the chosen values.
