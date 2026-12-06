import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const disabled = process.env.CAREER_ATLAS_DISABLE_SW === "1";

if (disabled) {
  await writeFile(
    path.join(dist, "sw.js"),
    `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names
          .filter((name) => name.startsWith("career-atlas-static-"))
          .map((name) => caches.delete(name))
      ))
      .then(() => self.registration.unregister())
      .then(() => self.clients.claim())
  );
});
`
  );
  console.log(
    "Generated the service-worker kill-switch worker; static caches will be removed."
  );
  process.exit(0);
}

const staticExtensions = new Set([
  ".css",
  ".html",
  ".ico",
  ".js",
  ".mjs",
  ".png",
  ".svg",
  ".txt",
  ".webmanifest",
  ".xml"
]);

async function filesBelow(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...(await filesBelow(target)));
    else output.push(target);
  }
  return output;
}

const files = (await filesBelow(dist))
  .filter(
    (filename) =>
      staticExtensions.has(path.extname(filename)) &&
      !filename.endsWith("sw.js") &&
      !filename.endsWith(".map")
  )
  .sort();
const manifest = files.map(
  (filename) => `./${path.relative(dist, filename).replaceAll(path.sep, "/")}`
);
const precacheUrls = [...new Set(["./index.html", ...manifest])];
const hash = createHash("sha256");
for (const filename of files) {
  hash.update(path.relative(dist, filename));
  hash.update(await readFile(filename));
}
const revision = hash.digest("hex").slice(0, 16);

const serviceWorker = `const CACHE_NAME = "career-atlas-static-${revision}";
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names
          .filter((name) => name.startsWith("career-atlas-static-") && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) return response;
        return caches.match("./index.html", { ignoreVary: true });
      }).catch(() => caches.match("./index.html", { ignoreVary: true }))
    );
    return;
  }

  if (PRECACHE_URLS.some((candidate) => new URL(candidate, self.location).href === url.href)) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then((cached) => cached || fetch(request))
    );
    return;
  }

  if (
    url.pathname.includes("/pdfjs/") &&
    /\\.(?:bcmap|js|pfb|ttf|wasm)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(request, { ignoreVary: true }).then((cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
        )
      )
    );
  }
});
`;

await writeFile(path.join(dist, "sw.js"), serviceWorker);
console.log(
  `Generated static-only service worker revision ${revision} with ${precacheUrls.length} static assets.`
);
