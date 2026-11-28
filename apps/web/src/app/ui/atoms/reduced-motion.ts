/** Whether the person asked for reduced motion; false where the browser cannot say (tests). The `reduced` argument of `withReorderMotion`, for the lists that run it, and of the page transition's skip (`app.config.ts`). In its own file, so the eager config does not bring the reorder motion into the initial bundle. */
export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
