const editorHtml = await Deno.readTextFile(
  new URL("../boq-editor.html", import.meta.url),
);
const boqSource = await Deno.readTextFile(
  new URL("../js/boq.js", import.meta.url),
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

const setFullscreenSource = boqSource.match(
  /function setItemsFullscreen\(enabled, options = \{\}\) \{[\s\S]*?\n  \}/,
)?.[0];
if (!setFullscreenSource) {
  throw new Error("setItemsFullscreen function missing in js/boq.js");
}

function createFullscreenHarness({ width = 1440 } = {}) {
  let itemsFullscreen = false;
  let stickyCalls = 0;
  let closedMenus = 0;
  let focusedToggle = false;
  const dispatchedEvents = [];
  const panelClasses = new Set();
  const bodyClasses = new Set();
  const toggleAttrs = new Map();
  const fullscreenExitButton = { hidden: true };
  const fullscreenCloseDivider = { hidden: true };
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
  const window = { innerWidth: width };
  const document = {
    body: {
      classList: {
        toggle: (name, enabled) =>
          enabled ? bodyClasses.add(name) : bodyClasses.delete(name),
      },
    },
    dispatchEvent: (event) => dispatchedEvents.push(event),
  };
  const runner = new Function(
    "window",
    "document",
    "itemsPanel",
    "fullscreenToggle",
    "fullscreenExitButton",
    "fullscreenCloseDivider",
    "closeEditorMenus",
    "updateStickyColumnsState",
    "requestAnimationFrame",
    `let itemsFullscreen = false;
     ${setFullscreenSource}
     return {
       setItemsFullscreen,
       isFullscreen: () => itemsFullscreen,
     };`,
  )(
    window,
    document,
    itemsPanel,
    fullscreenToggle,
    fullscreenExitButton,
    fullscreenCloseDivider,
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
    fullscreenExitButton,
    fullscreenCloseDivider,
    dispatchedEvents,
    getStickyCalls: () => stickyCalls,
    getClosedMenus: () => closedMenus,
    wasToggleFocused: () => focusedToggle,
  };
}

Deno.test("toggles BOQ Items fullscreen state, header close control, layout event, and focus cleanly", () => {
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
  equal(harness.fullscreenExitButton.hidden, false, "reveals header close button");
  equal(harness.fullscreenCloseDivider.hidden, false, "reveals header close divider");
  equal(harness.dispatchedEvents.at(-1)?.type, "boq:fullscreen-changed", "notifies editor layout");
  equal(harness.dispatchedEvents.at(-1)?.detail?.active, true, "reports active state");
  equal(harness.getClosedMenus(), 1, "closes open menus on enter");
  equal(harness.getStickyCalls(), 1, "refreshes sticky column boundary");

  harness.setItemsFullscreen(false, { restoreFocus: true });
  equal(harness.isFullscreen(), false, "exits fullscreen");
  equal(harness.panelClasses.has("is-fullscreen"), false, "clears panel class");
  equal(
    harness.bodyClasses.has("boq-items-fullscreen"),
    false,
    "unlocks background page scroll",
  );
  equal(harness.toggleAttrs.get("aria-pressed"), "false", "button reports inactive");
  equal(harness.fullscreenExitButton.hidden, true, "hides header close button");
  equal(harness.fullscreenCloseDivider.hidden, true, "hides header close divider");
  equal(harness.dispatchedEvents.at(-1)?.detail?.active, false, "reports exited state");
  equal(harness.wasToggleFocused(), true, "restores focus to toggle button");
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

Deno.test("renders fullscreen header close control, panel enter toggle, and divided summary strip", () => {
  assertIncludes(
    editorHtml,
    "data-editor-back",
    "BOQ Editor header must mark the back link so fullscreen can hide it",
  );
  assertIncludes(
    editorHtml,
    "data-editor-back-separator",
    "BOQ Editor header must mark the back separator so fullscreen can hide it",
  );
  assertIncludes(
    editorHtml,
    "data-fullscreen-close-divider",
    "BOQ Editor header actions must include a divider before the close button",
  );
  assertIncludes(
    editorHtml,
    'class="icon-button editor-fullscreen-close"\n                type="button"\n                data-exit-fullscreen',
    "BOQ Editor header actions must expose a borderless close button for exiting fullscreen",
  );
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
      "panel toggle must be icon-only and exit via header close button",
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
  assertIncludes(
    editorHtml,
    'class="boq-items-fullscreen-footer"',
    "fullscreen mode must render a divided summary strip footer",
  );
  assertIncludes(
    editorHtml,
    '</div>\n                  <div class="fullscreen-summary-total" aria-live="polite">',
    "Grand total / Total selling block must sit beside .fullscreen-summary-metrics",
  );
  const commissionCount = editorHtml.split("data-commission\n").length - 1;
  equal(
    commissionCount,
    2,
    "Commission input must exist in both Financial Summary and fullscreen footer",
  );
  const saveStateCount = editorHtml.split("data-save-state").length - 1;
  equal(
    saveStateCount,
    1,
    "Save state must live solely in the shared BOQ Editor header",
  );
  assertIncludes(
    utilitiesCss,
    ".icon-button.desktop-only {\n  display: inline-grid;\n}",
    "desktop-only icon button must preserve inline-grid layout above mobile breakpoint",
  );
});

Deno.test("layers editor header, fullscreen panel, toasts, and adaptive column widths cleanly", () => {
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen::before {\n  position: fixed;\n  z-index: 64;\n  inset: 0;\n  background: var(--color-bg);\n  content: \"\";\n}",
    "fullscreen must paint a solid canvas backdrop above the shell and below the panel",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen [data-boq-editor] {\n  --editor-fullscreen-inset: var(--space-6);\n}",
    "fullscreen must define a uniform 24px viewport inset on the editor",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen [data-editor-back],\nbody.boq-items-fullscreen [data-editor-back-separator],\nbody.boq-items-fullscreen [data-toggle-fullscreen] {\n  display: none !important;\n}",
    "fullscreen must hide the back link, its separator, and the panel enter button",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .editor-page-header {\n  position: fixed;\n  z-index: 66;\n  top: var(--editor-fullscreen-inset);",
    "editor header must remain fixed above the fullscreen items panel inside the 24px inset",
  );
  assertIncludes(
    componentsCss,
    ".boq-items-panel.is-fullscreen {\n  position: fixed;\n  z-index: 65;\n  top: calc(\n    var(--editor-fullscreen-inset) + var(--editor-header-height) +\n      var(--space-4)\n  );",
    "fullscreen panel must sit 16px below the measured editor header height",
  );
  assertIncludes(
    componentsCss,
    ".boq-items-fullscreen-footer {\n  display: none;\n  flex: 0 0 auto;\n  align-items: stretch;\n  justify-content: space-between;\n  border-top: 1px solid var(--color-border);\n  background: var(--color-surface);\n}",
    "fullscreen summary footer must use a clean surface background matching summary cards",
  );
  assertIncludes(
    componentsCss,
    ".fullscreen-summary-item + .fullscreen-summary-item {\n  border-left: 1px solid var(--color-border);\n}",
    "summary metrics must be separated by subtle vertical dividers",
  );
  assertIncludes(
    componentsCss,
    ".fullscreen-summary-total {\n  display: grid;\n  flex: 0 0 auto;\n  min-width: 210px;\n  align-content: center;\n  gap: 3px;\n  padding: 10px 20px;\n  border-left: 1px solid var(--color-border);\n  background: var(--color-primary-soft);\n}",
    "Total selling / Grand total must form a full-height primary-soft block on the right",
  );
  assertIncludes(
    componentsCss,
    "body.boq-items-fullscreen .toast-region {\n  right: 40px;\n  bottom: 98px;\n}",
    "toasts must remain clear of the inset fullscreen summary footer",
  );
  assertIncludes(
    componentsCss,
    ".summary-input-wrap.fullscreen-commission-wrap {",
    "fullscreen commission input must override base summary-input-wrap sizing",
  );
  assertIncludes(
    responsiveCss,
    ".boq-items-panel.is-fullscreen > .boq-items-fullscreen-footer {\n    flex-direction: column;\n  }",
    "tablet fullscreen summary footer must stack cleanly below 992px",
  );
  assertIncludes(
    responsiveCss,
    "body.boq-items-fullscreen .toast-region {\n    right: 40px;\n    bottom: 148px;\n  }",
    "tablet fullscreen toasts must clear the wrapped footer and 24px inset",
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
    "editor layout must re-measure header height immediately on fullscreen transitions",
  );
});

Deno.test("keeps fullscreen ephemeral and coordinates Escape, resize, commission, and invalid saves", () => {
  const prefsSource = boqSource.match(
    /function saveEditorPreferences\(\) \{[\s\S]*?\n  \}/,
  )?.[0] || "";
  if (prefsSource.includes("Fullscreen") || prefsSource.includes("fullscreen")) {
    throw new Error("fullscreen state must remain ephemeral and not persist across loads");
  }
  assertIncludes(
    boqSource,
    'if (document.querySelector(".modal-backdrop:not([hidden])")) return;',
    "Escape must let open modals close before exiting fullscreen",
  );
  assertIncludes(
    boqSource,
    'const openMenu = editor.querySelector(".dropdown-menu:not([hidden])");',
    "Escape must close open header or row menus before exiting fullscreen",
  );
  assertIncludes(
    boqSource,
    "}, { capture: true });",
    "Escape listener must inspect open modals during capture phase before modal.js hides them",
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
