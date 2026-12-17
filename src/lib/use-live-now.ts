/**
 * The moment every server render freezes at: the build clock.
 *
 * `__BUILD_NOW__` is one ISO timestamp injected by Vite's `define` (see
 * vite.config.ts), so the server and client bundles read the same instant —
 * `new Date()` at module scope would evaluate separately in each, and the
 * difference is a hydration mismatch. The value is as old as the deploy, which
 * the nightly rebuild in .github/workflows/deploy.yml keeps under a day.
 * Module scope so its identity is stable across renders — it is read, never
 * mutated.
 */
export const SERVER_NOW = new Date(__BUILD_NOW__)
