import { defineConfig } from "@playwright/test";

// End-to-end tests against the Vite dev server, using the installed Chrome (no browser download).
// Tests tagged @relay need Evolu's free relay; skip them with `npm test -- --grep-invert @relay`.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL: "http://localhost:5173",
    channel: "chrome",
    viewport: { width: 1500, height: 1000 },
  },
  webServer: [
    { command: "npx vite --port 5173 --strictPort", url: "http://localhost:5173", reuseExistingServer: true },
    // Production build (service worker, /weddingplanner/ base), for pwa.spec.ts.
    {
      command: "npx vite build && npx vite preview --port 4173 --strictPort",
      url: "http://localhost:4173/weddingplanner/",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
