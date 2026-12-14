import assert from "node:assert/strict";
import { test } from "node:test";
import { springFromFeel, springToFeel } from "../src/index";

const base = { type: "spring" as const, stiffness: 300, damping: 24, mass: 1 };

test("feel round-trips through physics", () => {
  const feel = springToFeel(base);
  const back = springFromFeel(base, feel);
  assert.ok(Math.abs(back.stiffness - 300) < 0.5);
  assert.ok(Math.abs(back.damping - 24) < 0.05);
});

test("no bounce is critically damped; more bounce means less damping", () => {
  const still = springFromFeel(base, { duration: 0.4, bounce: 0 });
  assert.ok(Math.abs(springToFeel(still).bounce) < 0.01);
  const bouncy = springFromFeel(base, { duration: 0.4, bounce: 0.5 });
  assert.ok(bouncy.damping < still.damping);
  assert.ok(Math.abs(springToFeel(bouncy).bounce - 0.5) < 0.01);
});

test("shorter duration means a stiffer spring; mass is kept", () => {
  const heavy = { ...base, mass: 2 };
  const fast = springFromFeel(heavy, { duration: 0.2, bounce: 0.2 });
  const slow = springFromFeel(heavy, { duration: 0.8, bounce: 0.2 });
  assert.ok(fast.stiffness > slow.stiffness);
  assert.equal(fast.mass, 2);
  assert.ok(Math.abs(springToFeel(fast).duration - 0.2) < 0.01);
});
