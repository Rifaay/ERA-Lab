import { useLayoutEffect } from "react";
import { animate, cubicBezier } from "animejs";

// Blocks of the screen just opened rise in one after another. Keyed on the screen, so a sync redraw never replays it.
// From the fifth block on they arrive together, so a lower block never appears before one above it. Timing matches motion.css: --t-s, --ease-out, 35 ms steps.
export function useEntrance(key, skip = false) {
  useLayoutEffect(() => {
    if (skip) return;
    const blocks = [...document.querySelectorAll(".main-area .screen:not(.legal) > *")]
      .flatMap((el) => (el.matches(".hero, .list") ? [...el.children] : [el]));
    if (!blocks.length) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches; // fade kept, movement dropped
    const run = animate(blocks, {
      opacity: { from: 0 }, ...(still ? {} : { translateY: { from: 8 } }),
      duration: 280, delay: still ? 0 : (_, i) => Math.min(i, 4) * 35, ease: cubicBezier(0.16, 1, 0.3, 1),
      onComplete: (a) => a.revert(), // a leftover transform would trap the fixed sheets and pop-ups inside a card
    });
    // Dashboard pictures play along: columns spring up, arrows drop onto the face one by one.
    const play = ([sel, from, step]) => animate(document.querySelectorAll(sel), {
      ...from, duration: 420, delay: (_, i) => 120 + Math.min(i, 16) * step, ease: cubicBezier(0.34, 1.56, 0.64, 1),
      onComplete: (a) => a.revert(),
    });
    const extra = still ? [] : [
      [".main-area .viz-col", { scaleY: { from: 0 } }, 30],
      [".main-area .viz .tf-arrow", { translateY: { from: -16 }, opacity: { from: 0 } }, 40],
    ].filter(([sel]) => document.querySelector(sel)).map(play);
    return () => { run.revert(); extra.forEach((a) => a.revert()); };
  }, [key, skip]);
}

// Tapping the tab you are on goes back to the top of its screen.
export function toTop() {
  const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  document.querySelectorAll(".main-area .screen, .split-list, .split-main").forEach((el) => el.scrollTo({ top: 0, behavior }));
}
