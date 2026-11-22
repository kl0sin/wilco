/** Whether an `animationstart` says a delayed placeholder came into sight: its `wl-fade-in` (motion.css, after `--delay-busy`) began, not the shimmer that runs from the start. Content that follows such a wait fades in; content that came quicker arrives with the page enter alone (4.2). */
export const waitSeen = (event: AnimationEvent): boolean => event.animationName === 'wl-fade-in';
