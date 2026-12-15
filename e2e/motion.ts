import { expect, type Page } from '@playwright/test';

/** Animations that are still moving: running and longer than the 0.01 ms the reduced-motion tokens leave. Shared by the styleguide's motion checks and the flows' sign-in check, so both judge "nothing moves" alike. */
export const moving = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === 'running' && Number(animation.effect?.getTiming().duration) > 1,
      )
      .map((animation) => {
        const name = (animation as CSSAnimation).animationName;
        if (name) return name;
        // Anything else says what moves and on which element, so a failure names its cause: a CSS transition its property, a script's animate() (a live read's row slide, a glide) as such.
        const target = (animation.effect as KeyframeEffect | null)?.target;
        const where = target
          ? `${target.tagName.toLowerCase()}${[...target.classList].map((each) => `.${each}`).join('')}`
          : '?';
        const property = (animation as Partial<CSSTransition>).transitionProperty;
        return property ? `transition ${property} on ${where}` : `animate() on ${where}`;
      }),
  );

/** Turns reduced motion on once nothing moves: a motion that began before (a live read's row slide, 280 ms) keeps its length after the switch, and a check right after would catch it (issue-comments:844, 2026-12-13). */
export async function reduceMotion(page: Page): Promise<void> {
  // Loops (the live beacon) never end and have their own reduced pose: only a motion with an end is waited for.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (animation) =>
                animation.playState === 'running' &&
                animation.effect?.getTiming().iterations !== Infinity,
            ).length,
      ),
    )
    .toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

/** What a caught motion's element shows at one moment of the motion's own clock: its translation, its opacity, and the top of `probe` (the element itself by default) from the top of `from` (the window by default). */
export type MotionPoint = { x: number; y: number; opacity: number; top: number };

/** A caught motion: its name, its length, and what it shows at its start, its middle and its end. */
export type CaughtMotion = {
  name: string;
  duration: number;
  at: [MotionPoint, MotionPoint, MotionPoint];
};

export type MotionSpec = {
  /** The element that moves. */
  target: string;
  /** A transition's property, or a CSS animation's name. */
  name: string;
  probe?: string;
  from?: string;
  /** Every motion that starts on or inside this is listed with its length in `window.motions`. */
  within?: string;
};

/**
 * Catches the next transition or CSS animation `spec.name` on an element matching `spec.target` the moment it starts (`transitionrun`, `animationstart`: a pending motion has not begun its clock yet; the one limit is a frame gap longer than the whole motion, when a CSS transition can end before its start is told and the catch stays null, which fails the test rather than passing it), pauses it, sets its own clock to its start, its middle and its end and reads the element there, then finishes it so the product's own end handlers run. The result is `window.caught`.. Self-contained, for `page.evaluate` before a press or `page.addInitScript` before a `goto`.
 */
export function catchMotion(spec: MotionSpec): void {
  const state = window as unknown as {
    caught: CaughtMotion | null;
    caughtTarget: Element | null;
    motions: { name: string; duration: number }[];
  };
  const motions: { name: string; duration: number }[] = [];
  let done = false;
  state.caught = null;
  state.caughtTarget = null;
  state.motions = motions;
  const point = (el: Element): MotionPoint => {
    const style = getComputedStyle(el);
    const matrix = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
    const probe = spec.probe ? document.querySelector(spec.probe) : el;
    const from = spec.from ? document.querySelector(spec.from) : null;
    return {
      x: matrix.m41,
      y: matrix.m42,
      opacity: Number(style.opacity),
      top: (probe?.getBoundingClientRect().top ?? NaN) - (from?.getBoundingClientRect().top ?? 0),
    };
  };
  const started = (event: Event) => {
    const el = event.target;
    if (!(el instanceof Element)) return;
    const transition = event instanceof TransitionEvent;
    const name = transition ? event.propertyName : (event as AnimationEvent).animationName;
    const animation = el
      .getAnimations()
      .find((each) =>
        transition
          ? (each as CSSTransition).transitionProperty === name
          : (each as CSSAnimation).animationName === name,
      );
    // Gone already: it lasted less than the frame that started it.
    const timing = animation?.effect?.getComputedTiming();
    if (spec.within && el.closest(spec.within))
      motions.push({ name, duration: Number(timing?.activeDuration ?? 0) });
    if (done || !animation || !timing || name !== spec.name || !el.matches(spec.target)) return;
    done = true;
    animation.pause();
    const delay = Number(timing.delay);
    const length = Number(timing.activeDuration);
    const at = (time: number) => {
      animation.currentTime = time;
      return point(el);
    };
    state.caught = {
      name,
      duration: length,
      at: [at(delay), at(delay + length / 2), at(delay + length)],
    };
    state.caughtTarget = el;
    animation.finish();
  };
  window.addEventListener('transitionrun', started, { capture: true });
  window.addEventListener('animationstart', started, { capture: true });
}

/** The caught motion, once it has started (null until then). */
export const caught = (page: Page) =>
  page.evaluate(() => (window as unknown as { caught: CaughtMotion | null }).caught);
