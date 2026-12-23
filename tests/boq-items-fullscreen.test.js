const editorHtml = await Deno.readTextFile(
  new URL("../boq-editor.html", import.meta.url),
);
const boqSource = await Deno.readTextFile(
  new URL("../js/boq.js", import.meta.url),
);
const appSource = await Deno.readTextFile(
  new URL("../js/app.js", import.meta.url),
);
const universalSearchSource = await Deno.readTextFile(
  new URL("../js/universal-search.js", import.meta.url),
);
const editorLayoutSource = await Deno.readTextFile(
  new URL("../js/editor-layout.js", import.meta.url),
);
const componentsCss = await Deno.readTextFile(
  new URL("../css/components.css", import.meta.url),
);
const responsiveCss = await Deno.readTextFile(
  new URL("../css/responsive.css", import.meta.url),
);
const utilitiesCss = await Deno.readTextFile(
  new URL("../css/utilities.css", import.meta.url),
);

function assertIncludes(source, value, message) {
  if (!source.includes(value)) throw new Error(message);
}

function equal(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, received ${actual}`);
  }
}

const fullscreenHelpersSource = boqSource.match(
  /function hasFullscreenQueryParam\(\) \{[\s\S]*?function setItemsFullscreen\(enabled, options = \{\}\) \{[\s\S]*?\n  \}/,
)?.[0];
if (!fullscreenHelpersSource) {
  throw new Error("fullscreen helpers missing in js/boq.js");
}

function createFullscreenHarness({
  width = 1440,
  href = "https://example.test/boq-editor.html?id=boq-1",
} = {}) {
  let stickyCalls = 0;
  let closedMenus = 0;
  let focusedToggle = false;
  let replaceCalls = 0;
  const dispatchedEvents = [];
  const panelClasses = new Set();
  const bodyClasses = new Set();
  const toggleAttrs = new Map();
  const fullscreenBackButton = { hidden: true };
  const fullscreenToggle = {
    setAttribute: (name, value) => toggleAttrs.set(name, value),
    focus: () => {
      focusedToggle = true;
    },
  };
  const itemsPanel = {
    classList: {
      toggle: (name, enabled) =>
        enabled ? panelClasses.add(name) : panelClasses.delete(name),
    },
  };
  let currentUrl = new URL(href);
  const window = {
    innerWidth: width,
    location: {
      get href() {
        return currentUrl.href;
      },
      get search() {
        return currentUrl.search;
      },
    },
    history: {
      state: { preserved: true },
      replaceState: (_state, _title, nextUrl) => {
        replaceCalls += 1;
        currentUrl = new URL(String(nextUrl), currentUrl.href);
      },
    },
  };
  const navTriggerAttrs = new Map();
  const navTrigger = {
    setAttribute: (name, value) => navTriggerAttrs.set(name, value),
  };
  const document = {
    body: {
      classList: {
        contains: (name) => bodyClasses.has(name),
        remove: (name) => bodyClasses.delete(name),
        toggle: (name, enabled) =>
          enabled ? bodyClasses.add(name) : bodyClasses.delete(name),
      },
    },
    querySelector: (selector) =>
      selector === "[data-nav-open]" ? navTrigger : null,
    dispatchEvent: (event) => dispatchedEvents.push(event),
  };
  const runner = new Function(
    "window",
    "document",
    "itemsPanel",
    "fullscreenToggle",
    "fullscreenBackButton",
    "closeEditorMenus",
    "updateStickyColumnsState",
    "requestAnimationFrame",
    `let itemsFullscreen = false;
     ${fullscreenHelpersSource}
     return {
       hasFullscreenQueryParam,
       editorRecordUrl,
       syncFullscreenUrl,
       setItemsFullscreen,
       isFullscreen: () => itemsFullscreen,
     };`,
  )(
    window,
    document,
    itemsPanel,
    fullscreenToggle,
    fullscreenBackButton,
    () => {
      closedMenus += 1;
    },
    () => {
      stickyCalls += 1;
    },
    (fn) => fn(),
  );
  return {
    ...runner,
    window,
    panelClasses,
    bodyClasses,
    toggleAttrs,
    navTriggerAttrs,
    fullscreenBackButton,
    dispatchedEvents,
    getHref: () => currentUrl.href,
    getReplaceCalls: () => replaceCalls,
    getStickyCalls: () => stickyCalls,
    getClosedMenus: () => closedMenus,
    wasToggleFocused: () => focusedToggle,
  };
}

Deno.test("toggles BOQ Items fullscreen state, header Back kicker, layout event, and focus cleanly", () => {
  const harness = createFullscreenHarness({ width: 1440 });
  harness.setItemsFullscreen(true);
  equal(harness.isFullscreen(), true, "enters fullscreen on desktop");
  equal(harness.panelClasses.has("is-fullscreen"), true, "marks panel fullscreen");
  equal(
    harness.bodyClasses.has("boq-items-fullscreen"),
    true,
    "locks background page scroll",
  );
  equal(harness.toggleAttrs.get("aria-pressed"), "true", "button reports active");
  equal(harness.fullscreenBackButton.hidden, false, "reveals header Back kicker");
  equal(harness.dispatchedEvents.at(-1)?.type, "boq:fullscreen-changed", "notifies editor layout");
  equal(harness.dispatchedEvents.at(-1)?.detail?.active, true, "reports active state");
  equal(
    harness.getHref(),
    "https://example.test/boq-editor.html?id=boq-1&fullscreen=1",
    "persists fullscreen state in the editor URL for reloads",
  );
  equal(harness.getClosedMenus(), 1, "closes open menus on enter");
  equal(harness.getStickyCalls(), 1, "refreshes sticky column boundary");

  harness.bodyClasses.add("nav-open");
  harness.setItemsFullscreen(false, { restoreFocus: true });
  equal(harness.isFullscreen(), false, "exits fullscreen");
  equal(harness.panelClasses.has("is-fullscreen"), false, "clears panel class");
  equal(
    harness.bodyClasses.has("boq-items-fullscreen"),
    false,
    "unlocks background page scroll",
  );
  equal(
    harness.bodyClasses.has("nav-open"),
    false,
    "closes fullscreen navigation drawer when exiting fullscreen",
  );
  equal(
    harness.navTriggerAttrs.get("aria-expanded"),
    "false",
    "resets hamburger aria-expanded when exiting fullscreen",
  );
  equal(harness.toggleAttrs.get("aria-pressed"), "false", "button reports inactive");
  equal(harness.fullscreenBackButton.hidden, true, "hides header Back kicker");
  equal(harness.dispatchedEvents.at(-1)?.detail?.active, false, "reports exited state");
  equal(
    harness.getHref(),
    "https://example.test/boq-editor.html?id=boq-1",
    "clears fullscreen query param when exiting",
  );
  equal(harness.wasToggleFocused(), true, "restores focus to toggle button");
});

Deno.test("restores fullscreen on reload from URL and preserves it across saves", () => {
  const reloaded = createFullscreenHarness({
    width: 1440,
    href: "https://example.test/boq-editor.html?id=boq-1&fullscreen=1",
  });
  equal(reloaded.hasFullscreenQueryParam(), true, "detects fullscreen URL param");
  reloaded.setItemsFullscreen(true);
  equal(reloaded.isFullscreen(), true, "re-enters fullscreen after reload");
  equal(reloaded.getReplaceCalls(), 0, "avoids redundant history updates on reload");
  equal(
    reloaded.editorRecordUrl("boq-2", true),
    "boq-editor.html?id=boq-2&fullscreen=1",
    "keeps fullscreen param when saving a BOQ in fullscreen",
  );
  equal(
    reloaded.editorRecordUrl("boq-2", false),
    "boq-editor.html?id=boq-2",
    "omits fullscreen param when saving in normal editor mode",
  );

  const mobileReload = createFullscreenHarness({
    width: 767,
    href: "https://example.test/boq-editor.html?id=boq-1&fullscreen=1",
  });
  mobileReload.setItemsFullscreen(true);
  equal(mobileReload.isFullscreen(), false, "keeps mobile out of fullscreen on reload");
  equal(
    mobileReload.getHref(),
    "https://example.test/boq-editor.html?id=boq-1",
    "strips fullscreen param when reloading below mobile breakpoint",
  );
});

Deno.test("blocks fullscreen below the mobile breakpoint", () => {
  const harness = createFullscreenHarness({ width: 767 });
  harness.setItemsFullscreen(true);
  equal(harness.isFullscreen(), false, "mobile stays out of fullscreen");
  equal(harness.panelClasses.has("is-fullscreen"), false, "no mobile overlay class");

  harness.window.innerWidth = 1280;
  harness.setItemsFullscreen(true);
  equal(harness.isFullscreen(), true, "enters fullscreen above mobile breakpoint");
  harness.window.innerWidth = 767;
  harness.setItemsFullscreen(true);
  equal(harness.isFullscreen(), false, "auto-exits when width drops below 768px");
});

Deno.test("renders fullscreen Back kicker, panel enter toggle, and divided summary strip", () => {
  assertIncludes(
    editorHtml,
    "data-editor-back",
    "BOQ Editor header must mark the back link so fullscreen can hide it",
  );
  assertIncludes(
    editorHtml,
    'class="link text-sm editor-fullscreen-back"\n                  type="button"\n                  data-exit-fullscreen',
    "BOQ Editor kicker must expose a Back button for exiting fullscreen",
  );
  if (
    editorHtml.indexOf('class="link text-sm editor-fullscreen-back"') >
      editorHtml.indexOf('class="link text-sm" href="boqs.html" data-editor-back')
  ) {
    throw new Error("fullscreen Back kicker must be first in the editor kicker");
  }
  assertIncludes(
    editorHtml,
    '>← BOQs</a><span\n                  class="subtle"\n                >/</span>',
    "BOQ Editor kicker must keep the slash separator visible between Back and BOQ number",
  );
  if (
    editorHtml.includes("data-fullscreen-close-divider") ||
    editorHtml.includes("editor-fullscreen-close")
  ) {
    throw new Error("fullscreen must not render a close button or divider");
  }
  assertIncludes(
    editorHtml,
    'class="icon-button desktop-only"\n                      type="button"\n                      data-toggle-fullscreen',
    "BOQ Items panel header must expose a borderless icon-only fullscreen toggle",
  );
  if (
    editorHtml.includes("data-fullscreen-label") ||
    editorHtml.includes("data-fullscreen-exit-icon")
  ) {
    throw new Error(
      "panel toggle must be icon-only and exit via the Back kicker",
    );
  }
  if (
    editorHtml.includes("data-fullscreen-context") ||
    editorHtml.includes("fullscreen-footer-actions")
  ) {
    throw new Error(
      "fullscreen must rely on .editor-page-header rather than duplicating BOQ context or Save BOQ",
    );
  }
  assertIncludes(
    editorHtml,
    "M15 4h5v5M20 4l-6 6M9 20H4v-5M4 20l6-6",
    "enter fullscreen icon must use the two outward diagonal arrows",
  );
  if (
    editorHtml.includes("boq-items-fullscreen-footer") ||
    editorHtml.includes("fullscreen-summary-")
  ) {
    throw new Error(
      "fullscreen must reuse the standalone .editor-summary .summary-card instead of duplicating footer markup",
    );
  }
  assertIncludes(
    editorHtml,
    '<aside class="editor-summary" aria-label="BOQ financial summary">',
    "standalone Financial Summary card must remain available for fullscreen positioning",
  );
  const commissionCount = editorHtml.split("data-commission\n").length - 1;
  equal(
    commissionCount,
    1,
    "Commission input must exist once inside the shared Financial Summary card",
  );
  const saveStateCount = editorHtml.split("data-save-state").length - 1;
  equal(
    saveStateCount,
    1,
    "Detailed BOQ save state must remain solely in the shared BOQ Editor header",
  );
  assertIncludes(
    editorHtml,
    'class="badge"\n                      data-boq-items-save-state\n                    >Not saved yet</span>',
    "BOQ Items panel header must show a concise save status badge beside the fullscreen toggle",
  );
  if (editorHtml.includes("Enter adds a custom item")) {
    throw new Error("BOQ Items panel header must replace the Enter keyboard hint with save status");
  }
  assertIncludes(
    responsiveCss,
    ".boq-items-panel .panel-header,\n  .supporting-materials-panel .panel-header {\n    align-items: flex-start;\n    flex-wrap: wrap;\n  }",
    "mobile BOQ Items header must wrap its save status badge cleanly like Supporting Materials",
  );
  assertIncludes(
    utilitiesCss,
    ".icon-button.desktop-only {\n  display: inline-grid;\n}",
    "desktop-only icon button must preserve inline-grid layout above mobile breakpoint",
  );
});

Deno.test("updates BOQ Items concise save status badge across editor states", () => {
  const updateItemsSaveStateSource = boqSource.match(
    /function updateItemsSaveState\(\) \{[\s\S]*?\n  \}/,
  )?.[0];
  if (!updateItemsSaveStateSource) {
    throw new Error("updateItemsSaveState function missing in js/boq.js");
  }
  const badge = { textContent: "Not saved yet" };
  let dirty = false;
  let currentRecord = null;
  let locked = false;
  const runUpdate = new Function(
    "document",
    "getDirty",
    "getRecord",
    "isIssuedLocked",
    `return () => {
      const dirty = getDirty();
      const currentRecord = getRecord();
      ${updateItemsSaveStateSource}
      updateItemsSaveState();
    };`,
  )(
    {
      querySelector: (selector) =>
        selector === "[data-boq-items-save-state]" ? badge : null,
    },
    () => dirty,
    () => currentRecord,
    () => locked,
  );

  runUpdate();
  equal(badge.textContent, "Not saved yet", "new unsaved BOQ shows Not saved yet");

  dirty = true;
  runUpdate();
  equal(badge.textContent, "Unsaved changes", "edited new BOQ shows Unsaved changes");

  currentRecord = { id: "boq-1", status: "Draft", workingRevision: null };
  dirty = false;
  runUpdate();
  equal(badge.textContent, "All changes saved", "saved Draft shows All changes saved");

  dirty = true;
  runUpdate();
  equal(badge.textContent, "Unsaved changes", "edited Draft shows Unsaved changes");

  currentRecord = { id: "boq-1", status: "Issued", workingRevision: 1 };
  dirty = false;
  runUpdate();
  equal(badge.textContent, "All changes saved", "saved revision draft shows All changes saved");

  locked = true;
  dirty = true;
  runUpdate();
  equal(badge.textContent, "Locked", "issued or won locked BOQ shows Locked");
});

Deno.test("layers editor header, fullscreen panel, toasts, and adaptive column widths cleanly", () => {
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen {\n  --editor-fullscreen-inset: var(--space-6);",
    "fullscreen must define a uniform 24px viewport inset on the body",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen::before {\n  position: fixed;\n  z-index: 64;\n  inset: 0;\n  background: var(--color-bg);\n  content: \"\";\n}",
    "fullscreen must paint a solid canvas backdrop above the shell and below the panel",
  );
  assertIncludes(
    componentsCss,
    ".editor-fullscreen-back {\n  padding: 0;\n  text-align: left;\n}",
    "fullscreen Back button must reset default button padding to align with editor header",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen [data-editor-back],\nbody.boq-items-fullscreen [data-toggle-fullscreen] {\n  display: none !important;\n}",
    "fullscreen must hide the BOQs link and the panel enter button while keeping the kicker separator",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .topbar {\n  position: fixed;\n  z-index: 68;\n  top: 0;\n  right: 0;\n  left: 0;\n  padding: 0 var(--editor-fullscreen-inset);\n}",
    "application topbar must stay fixed across the viewport above the fullscreen header and panels",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .mobile-nav-trigger {\n  display: inline-grid;\n}",
    "fullscreen topbar must always display the hamburger menu button across desktop and tablet",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .sidebar-overlay {\n  position: fixed;\n  z-index: 74;\n  inset: 0;\n  display: block;",
    "fullscreen navigation overlay must cover the topbar and panels when opened",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .sidebar {\n  z-index: 75;\n  visibility: hidden;\n  pointer-events: none;\n  overscroll-behavior: contain;\n  box-shadow: var(--shadow-modal);\n  transform: translateX(-105%);",
    "fullscreen sidebar must remain off-screen and non-interactive until opened via the hamburger button",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen.nav-open .sidebar {\n  visibility: visible;\n  pointer-events: auto;\n  transform: translateX(0);",
    "opening the fullscreen hamburger menu must slide the sidebar cleanly above fullscreen",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .editor-page-header {\n  position: fixed;\n  z-index: 66;\n  top: calc(var(--editor-topbar-height) + var(--space-4));",
    "editor header must remain fixed 16px below the topbar inside the 24px inset",
  );
  assertIncludes(
    componentsCss,
    ".boq-items-panel.is-fullscreen {\n  position: fixed;\n  z-index: 65;\n  top: calc(\n    var(--editor-topbar-height) + var(--space-4) +\n      var(--editor-header-height) + var(--space-4)\n  );\n  right: var(--editor-fullscreen-inset);\n  bottom: calc(\n    var(--editor-fullscreen-inset) +\n      var(--editor-fullscreen-footer-height, 78px) + var(--space-4)\n  );",
    "fullscreen panel must sit 16px below the topbar-offset header and 16px above the separate Financial Summary footer card",
  );
  assertIncludes(
    componentsCss,
    ".boq-items-panel.is-fullscreen .editor-table tbody tr:last-child td {\n  border-bottom: 1px solid var(--color-border);\n}",
    "fullscreen BOQ Items table must retain a bottom divider line on its last row",
  );
  assertIncludes(
    componentsCss,
    ".data-table tbody tr:last-child td {\n  border-bottom: 0;\n}",
    "normal register and non-fullscreen tables must keep their borderless last row",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .editor-summary {\n  position: fixed;\n  z-index: 65;\n  top: auto;\n  right: var(--editor-fullscreen-inset);\n  bottom: var(--editor-fullscreen-inset);\n  left: var(--editor-fullscreen-inset);",
    "Financial Summary must render as a separate fixed card at the bottom of fullscreen",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .summary-card-header,\nbody.boq-items-fullscreen .summary-meta,\nbody.boq-items-fullscreen .summary-actions {\n  display: none;\n}",
    "fullscreen Financial Summary card must omit header, footnote, and export buttons",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .summary-card {\n  display: flex;\n  align-items: stretch;\n  justify-content: space-between;\n}",
    "fullscreen Financial Summary card must place metrics on the left and total block on the right",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .summary-row + .summary-row {\n  border-left: 1px solid var(--color-border);\n}",
    "summary metrics must be separated by subtle vertical dividers",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .summary-total {\n  display: grid;\n  flex: 0 0 auto;\n  min-width: 240px;\n  align-content: center;\n  margin: 0;\n  padding: 12px 20px;\n  border-top: 0;\n  border-left: 1px solid var(--color-border);\n}",
    "Total selling / Grand total must preserve Financial Summary primary-soft styling on the right",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .toast-region {\n  right: 40px;\n  bottom: calc(\n    var(--editor-fullscreen-inset) +\n      var(--editor-fullscreen-footer-height, 78px) + var(--space-4) + 12px\n  );\n}",
    "toasts must dynamically clear the separate Financial Summary footer card",
  );
  if (responsiveCss.includes("body.boq-items-fullscreen .mobile-nav-trigger")) {
    throw new Error(
      "desktop responsive rules must not hide the fullscreen hamburger menu trigger",
    );
  }
  assertIncludes(
    appSource,
    'window.innerWidth > 991 &&\n      !document.body.classList.contains("boq-items-fullscreen")',
    "resizing desktop windows must not force-close an open fullscreen navigation drawer",
  );
  assertIncludes(
    appSource,
    'menu.closest(\n        ".boq-items-panel.is-fullscreen",\n      )',
    "fullscreen row menus must detect the BOQ Items panel boundary",
  );
  assertIncludes(
    appSource,
    "if (Number.isFinite(panelBottom)) placementOptions.bottom = panelBottom;",
    "fullscreen row menus must stay within the BOQ Items panel",
  );
  assertIncludes(
    universalSearchSource,
    "function closeNavigationDrawer() {",
    "opening universal search via Cmd/Ctrl+K must close an open fullscreen navigation drawer",
  );
  assertIncludes(
    responsiveCss,
    "body.boq-items-fullscreen .universal-search {\n    padding-inline: var(--editor-fullscreen-inset);\n  }\n\n  body.boq-items-fullscreen .universal-search-results {\n    right: var(--editor-fullscreen-inset);\n    left: var(--editor-fullscreen-inset);\n  }",
    "tablet fullscreen universal search panel and results must align with the 24px fullscreen inset",
  );
  assertIncludes(
    responsiveCss,
    "body.boq-items-fullscreen .summary-card {\n    flex-direction: column;\n  }",
    "tablet fullscreen Financial Summary card must stack cleanly below 992px",
  );
  assertIncludes(
    responsiveCss,
    "body.boq-items-fullscreen .summary-list {\n    display: grid;\n    grid-template-columns: repeat(4, minmax(0, 1fr));\n  }",
    "tablet fullscreen Financial Summary metrics must use a 4-column grid",
  );
  assertIncludes(
    responsiveCss,
    ".boq-items-panel.is-fullscreen .editor-table {\n    --editor-table-min-width: 0px;\n    width: 100%;\n    min-width: 0;\n    table-layout: fixed;",
    "fullscreen desktop view must eliminate horizontal overflow from 1200px upward",
  );
  assertIncludes(
    responsiveCss,
    ".boq-items-panel.is-fullscreen .item-col-name {\n    width: auto;\n  }",
    "extra horizontal space in fullscreen must flow to the Item column",
  );
  assertIncludes(
    responsiveCss,
    "@media (min-width: 1360px) {",
    "wider desktop screens must restore full column widths while keeping Item flexible",
  );
  assertIncludes(
    editorLayoutSource,
    'document.addEventListener("boq:fullscreen-changed", scheduleEditorLayout);',
    "editor layout must re-measure header and footer heights immediately on fullscreen transitions",
  );
});

Deno.test("measures separate fullscreen Financial Summary footer height dynamically", () => {
  const editorProps = new Map();
  const bodyProps = new Map();
  const bodyClasses = new Set();
  const frames = [];
  const docEvents = new Map();
  const observed = [];
  let resizeCb = null;
  const topbar = { height: 56, top: 0 };
  const header = {
    height: 90,
    top: 24,
    classList: { toggle: () => {} },
  };
  const itemsHeader = { height: 52 };
  const toolbar = { height: 56 };
  const summary = { height: 78 };
  for (const el of [topbar, header, itemsHeader, toolbar, summary]) {
    el.getBoundingClientRect = () => ({
      height: el.height,
      top: el.top || 0,
      bottom: (el.top || 0) + el.height,
    });
  }
  const itemsPanel = {
    querySelector: (selector) =>
      selector === ".panel-header" ? itemsHeader : toolbar,
  };
  const editorNodes = new Map([
    [".editor-page-header", header],
    [".boq-items-panel", itemsPanel],
    [".editor-summary", summary],
  ]);
  const editor = {
    querySelector: (selector) => editorNodes.get(selector),
    style: {
      getPropertyValue: (name) => editorProps.get(name) || "",
      setProperty: (name, value) => editorProps.set(name, value),
      removeProperty: (name) => editorProps.delete(name),
    },
  };
  const doc = {
    body: {
      classList: {
        contains: (name) => bodyClasses.has(name),
      },
      style: {
        setProperty: (name, value) => bodyProps.set(name, value),
        removeProperty: (name) => bodyProps.delete(name),
      },
    },
    querySelector: (selector) => selector === ".topbar" ? topbar : editor,
    addEventListener: (name, cb) => docEvents.set(name, cb),
  };
  const win = {
    innerWidth: 1440,
    innerHeight: 900,
    scrollY: 0,
    requestAnimationFrame: (cb) => {
      frames.push(cb);
      return frames.length;
    },
    addEventListener: () => {},
    visualViewport: { height: 900, addEventListener: () => {} },
    getComputedStyle: () => ({
      paddingBottom: "48px",
      borderTopWidth: "1px",
      borderBottomWidth: "1px",
      getPropertyValue: () => "18px",
    }),
    ResizeObserver: class {
      constructor(cb) {
        resizeCb = cb;
      }
      observe(el) {
        observed.push(el);
      }
    },
  };
  new Function("window", "document", editorLayoutSource)(win, doc);
  const flush = () => {
    while (frames.length) frames.shift()();
  };

  flush();
  equal(observed.includes(summary), true, "observes .editor-summary for height changes");
  equal(
    editorProps.has("--editor-fullscreen-footer-height"),
    false,
    "omits fullscreen footer height outside fullscreen",
  );

  bodyClasses.add("boq-items-fullscreen");
  docEvents.get("boq:fullscreen-changed")();
  flush();
  equal(
    editorProps.get("--editor-fullscreen-footer-height"),
    "78px",
    "measures fullscreen Financial Summary height on editor",
  );
  equal(
    bodyProps.get("--editor-fullscreen-footer-height"),
    "78px",
    "exposes fullscreen Financial Summary height on body for toast clearance",
  );

  summary.height = 136;
  resizeCb();
  flush();
  equal(
    editorProps.get("--editor-fullscreen-footer-height"),
    "136px",
    "updates footer height when tablet or tax rows expand the card",
  );

  bodyClasses.delete("boq-items-fullscreen");
  docEvents.get("boq:fullscreen-changed")();
  flush();
  equal(
    editorProps.has("--editor-fullscreen-footer-height"),
    false,
    "clears fullscreen footer height when exiting fullscreen",
  );
  equal(
    bodyProps.has("--editor-fullscreen-footer-height"),
    false,
    "clears body footer height token when exiting fullscreen",
  );
});

Deno.test("keeps fullscreen ephemeral and coordinates Escape, resize, commission, and invalid saves", () => {
  const prefsSource = boqSource.match(
    /function saveEditorPreferences\(\) \{[\s\S]*?\n  \}/,
  )?.[0] || "";
  if (prefsSource.includes("Fullscreen") || prefsSource.includes("fullscreen")) {
    throw new Error("fullscreen state must stay in URL query rather than global editor preferences");
  }
  assertIncludes(
    boqSource,
    "if (hasFullscreenQueryParam()) setItemsFullscreen(true);",
    "editor initialization must restore fullscreen when reloaded with fullscreen=1",
  );
  assertIncludes(
    boqSource,
    "editorRecordUrl(record.id, itemsFullscreen)",
    "saving a BOQ must preserve fullscreen URL state",
  );
  assertIncludes(
    universalSearchSource,
    'boqEditorFullscreen: document.body.classList.contains(\n        "boq-items-fullscreen",\n      ),',
    "universal search must build BOQ links with the current fullscreen state",
  );
  assertIncludes(
    universalSearchSource,
    '"boq:fullscreen-changed",',
    "universal search must refresh BOQ links when fullscreen changes",
  );
  assertIncludes(
    boqSource,
    'if (document.querySelector(".modal-backdrop:not([hidden])")) return;',
    "Escape must let open modals close before exiting fullscreen",
  );
  assertIncludes(
    boqSource,
    'const openMenu = document.querySelector(".dropdown-menu:not([hidden])");',
    "Escape must close open topbar, header, or row menus before exiting fullscreen",
  );
  assertIncludes(
    boqSource,
    "handleFullscreenEscape(event);\n  }, { capture: true });",
    "Escape listener must run fullscreen Escape priority during capture phase before modal.js hides modals",
  );
  assertIncludes(
    boqSource,
    "if (itemsFullscreen && window.innerWidth < 768) {\n      setItemsFullscreen(false);\n    }",
    "resizing to mobile must exit fullscreen automatically",
  );
  assertIncludes(
    boqSource,
    'editor.addEventListener("click", (event) => {\n    if (!itemsFullscreen || !event.target.closest("[data-save]")) return;',
    "invalid saves from the editor header must exit fullscreen so validation is visible",
  );
  assertIncludes(
    boqSource,
    'const commissionInputs = [...document.querySelectorAll("[data-commission]")];',
    "both Commission inputs must synchronize and respect locked BOQ state",
  );
  assertIncludes(
    boqSource,
    "commissionInputs.forEach((input) => input.disabled = locked);",
    "locked BOQs must disable both Commission inputs",
  );
});

Deno.test("prioritizes modals, tablet drawer, universal search, and menus over exiting fullscreen on Escape", () => {
  const escapeHelperSource = boqSource.match(
    /function handleFullscreenEscape\(event\) \{[\s\S]*?\n  \}/,
  )?.[0];
  if (!escapeHelperSource) {
    throw new Error("handleFullscreenEscape helper missing in js/boq.js");
  }

  let modalOpen = false;
  let openMenu = null;
  let openSearchResults = null;
  let closeSearchClicks = 0;
  let closedMenus = 0;
  let exitCalls = 0;
  let navTriggerFocused = false;
  let menuTriggerFocused = false;
  let activeBlurred = false;
  const bodyClasses = new Set();
  const navAttrs = new Map();
  const searchInputAttrs = new Map([
    ["aria-expanded", "true"],
    ["aria-activedescendant", "universal-search-result-0"],
  ]);
  const navTrigger = {
    setAttribute: (name, value) => navAttrs.set(name, value),
    focus: () => {
      navTriggerFocused = true;
    },
  };
  const searchInput = {
    setAttribute: (name, value) => searchInputAttrs.set(name, value),
    removeAttribute: (name) => searchInputAttrs.delete(name),
  };
  const searchClose = {
    click: () => {
      closeSearchClicks += 1;
      bodyClasses.delete("universal-search-open");
    },
  };
  const menuTrigger = {
    focus: () => {
      menuTriggerFocused = true;
    },
  };
  const activeResultLink = {
    blur: () => {
      activeBlurred = true;
    },
  };
  const doc = {
    activeElement: null,
    body: {
      classList: {
        contains: (name) => bodyClasses.has(name),
        remove: (name) => bodyClasses.delete(name),
      },
    },
    querySelector: (selector) => {
      if (selector === ".modal-backdrop:not([hidden])") {
        return modalOpen ? {} : null;
      }
      if (selector === "[data-nav-open]") return navTrigger;
      if (selector === "[data-universal-search-input]") return searchInput;
      if (selector === "[data-universal-search-close]") return searchClose;
      if (selector === "[data-universal-search-results]:not([hidden])") {
        return openSearchResults;
      }
      if (selector === ".dropdown-menu:not([hidden])") return openMenu;
      return null;
    },
  };
  const handleEscape = new Function(
    "document",
    "itemsFullscreen",
    "closeEditorMenus",
    "setItemsFullscreen",
    `${escapeHelperSource}
     return handleFullscreenEscape;`,
  )(
    doc,
    true,
    () => {
      closedMenus += 1;
      openMenu = null;
    },
    (enabled, options) => {
      if (!enabled && options?.restoreFocus) exitCalls += 1;
    },
  );
  const dispatchEscape = () => {
    let prevented = false;
    handleEscape({
      key: "Escape",
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented;
  };

  modalOpen = true;
  equal(dispatchEscape(), false, "open modal handles Escape itself");
  equal(exitCalls, 0, "open modal keeps fullscreen active");
  modalOpen = false;

  bodyClasses.add("nav-open");
  equal(dispatchEscape(), true, "open tablet nav drawer consumes Escape");
  equal(bodyClasses.has("nav-open"), false, "closes tablet nav drawer");
  equal(navAttrs.get("aria-expanded"), "false", "resets nav trigger aria-expanded");
  equal(navTriggerFocused, true, "restores focus to tablet nav trigger");
  equal(exitCalls, 0, "closing drawer keeps fullscreen active");

  doc.activeElement = searchInput;
  equal(dispatchEscape(), false, "focused search input lets universal-search.js handle Escape");
  equal(exitCalls, 0, "focused search input keeps fullscreen active");
  doc.activeElement = null;

  bodyClasses.add("universal-search-open");
  equal(dispatchEscape(), true, "open tablet search panel consumes Escape");
  equal(closeSearchClicks, 1, "triggers tablet search close control");
  equal(bodyClasses.has("universal-search-open"), false, "closes tablet search panel");
  equal(exitCalls, 0, "closing tablet search keeps fullscreen active");

  openSearchResults = { hidden: false };
  doc.activeElement = activeResultLink;
  equal(dispatchEscape(), true, "open desktop search results consume Escape");
  equal(openSearchResults.hidden, true, "hides desktop search results");
  equal(searchInputAttrs.get("aria-expanded"), "false", "resets search aria-expanded");
  equal(searchInputAttrs.has("aria-activedescendant"), false, "clears search aria-activedescendant");
  equal(activeBlurred, true, "blurs active result without reopening results on input focus");
  equal(exitCalls, 0, "closing search results keeps fullscreen active");
  openSearchResults = null;
  doc.activeElement = null;

  openMenu = { previousElementSibling: menuTrigger };
  equal(dispatchEscape(), true, "open topbar or editor dropdown consumes Escape");
  equal(closedMenus, 1, "closes open dropdown menu");
  equal(menuTriggerFocused, true, "restores focus to dropdown trigger");
  equal(exitCalls, 0, "closing menu keeps fullscreen active");

  equal(dispatchEscape(), true, "plain Escape exits fullscreen");
  equal(exitCalls, 1, "exits fullscreen with restoreFocus once transient UI is closed");
});
