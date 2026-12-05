import { existsSync, readdirSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// Writes dist/sw.js listing every built file, so the installed app (PWA) opens offline.
// Hashed assets are served cache-first; the page itself is network-first with a cached fallback.
function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      const publicFiles = existsSync("public") ? readdirSync("public") : []; // copied as-is, not in the bundle
      const files = ["./", ...Object.keys(bundle), ...publicFiles].map((f) => (f === "./" ? f : `./${f}`)).sort();
      const version = files.join("|").length.toString(36) + "-" + Date.now().toString(36);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: SW_SOURCE.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(files)),
      });
    },
  };
}

const SW_SOURCE = `// Generated at build time (vite.config.ts).
const CACHE = "weddingplanner-__VERSION__";
const FILES = __FILES__;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("weddingplanner-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    // Fresh page when online (picks up new builds); cached page after 3s or when offline.
    const cached = () => caches.match("./", { ignoreSearch: true, ignoreVary: true });
    event.respondWith(
      Promise.race([
        fetch(req).catch(cached),
        new Promise((resolve) => setTimeout(resolve, 3000)).then(cached),
      ]).then((res) => res || fetch(req)),
    );
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req)));
});
`;

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages serves the site at https://bbawj.github.io/weddingplanner/.
  base: command === "build" || isPreview ? "/weddingplanner/" : "/",
  plugins: [serviceWorker()],
  // Evolu uses top-level await and other ES2022 features (Safari 16+).
  build: { target: "es2022" },
  worker: { format: "es" },
  // Evolu's SQLite WASM and its workers (new URL(..., import.meta.url)) are only served
  // correctly when Vite doesn't prebundle them (see @evolu/web README).
  optimizeDeps: { exclude: ["@evolu/sqlite-wasm", "@evolu/web"] },
}));
