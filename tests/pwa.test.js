const pages = [
  "index.html",
  "boqs.html",
  "boq-editor.html",
  "products.html",
  "customers.html",
  "settings.html",
];
const manifest = JSON.parse(await Deno.readTextFile(
  new URL("../manifest.webmanifest", import.meta.url),
));
const serviceWorker = await Deno.readTextFile(
  new URL("../sw.js", import.meta.url),
);

function assertIncludes(source, value, message) {
  if (!source.includes(value)) throw new Error(message);
}

Deno.test("defines an installable online-only PWA manifest", () => {
  if (manifest.name !== "BOQ Manager") throw new Error("manifest name mismatch");
  if (manifest.start_url !== "./index.html") {
    throw new Error("manifest must start at the dashboard");
  }
  if (manifest.scope !== "./") throw new Error("manifest scope mismatch");
  if (manifest.display !== "standalone") {
    throw new Error("manifest must use standalone display mode");
  }
  const iconPaths = manifest.icons.map((icon) => icon.src);
  for (const path of ["assets/icon-192.png", "assets/icon.png"]) {
    if (!iconPaths.includes(path)) throw new Error(`missing manifest icon ${path}`);
  }
});

Deno.test("connects every application page to the PWA shell", async () => {
  for (const page of pages) {
    const source = await Deno.readTextFile(
      new URL(`../${page}`, import.meta.url),
    );
    assertIncludes(
      source,
      '<link rel="manifest" href="manifest.webmanifest">',
      `${page} must load the PWA manifest`,
    );
    assertIncludes(
      source,
      '<script src="js/pwa.js"></script>',
      `${page} must register the PWA service worker`,
    );
  }
});

Deno.test("keeps the PWA service worker network-only", () => {
  assertIncludes(
    serviceWorker,
    'event.respondWith(fetch(event.request));',
    "GET requests must always use the network",
  );
  assertIncludes(
    serviceWorker,
    'if (event.request.method !== "GET") return;',
    "non-GET requests must not be intercepted",
  );
  for (const forbidden of ["caches.open", "cache.add", "cache.put", "offline"]) {
    if (serviceWorker.toLowerCase().includes(forbidden)) {
      throw new Error(`network-only service worker must not use ${forbidden}`);
    }
  }
});
