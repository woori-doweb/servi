// UI/UX 팁 — endless animations (CSS `infinite`) inside a shadow root are marked with `data-uim-loop`, so a stylesheet
// rule keyed to the owner's state can hold them (`animation-play-state: paused`) while the owner is paused, off screen,
// in a hidden tab or under reduced motion. The rule keeps the component's own play-state rules (pause on hover)
// working, which calling Animation.pause()/play() would not. Finite animations (entrances, one-shot feedback) are not
// marked and always finish.
export function markLoops(root) {
  for (const a of root.getAnimations()) {
    const t = a.effect?.target;
    if (t && !t.hasAttribute('data-uim-loop') && a.effect.getComputedTiming().iterations === Infinity) t.setAttribute('data-uim-loop', '');
  }
}

// mark what runs now and whatever starts later (a class added, a slide shown)
export function watchLoops(root) {
  root.addEventListener('animationstart', () => markLoops(root), true);
  markLoops(root);
}
