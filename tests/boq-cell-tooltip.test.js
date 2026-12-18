const utilsSource = await Deno.readTextFile(
  new URL("../js/utils.js", import.meta.url),
);
const boqSource = await Deno.readTextFile(
  new URL("../js/boq.js", import.meta.url),
);
const componentsCss = await Deno.readTextFile(
  new URL("../css/components.css", import.meta.url),
);

function equal(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, received ${actual}`);
  }
}

function assertIncludes(source, value, message) {
  if (!source.includes(value)) throw new Error(message);
}

function loadUtils() {
  const win = {};
  new Function("window", "document", utilsSource)(win, {});
  return win.BOQUtils;
}

Deno.test("calculates floating cell tooltip placement above, flipped below, and clamped inside viewport", () => {
  const { calculateTooltipPlacement } = loadUtils();

  const above = calculateTooltipPlacement(
    { left: 240, right: 540, top: 320, bottom: 346 },
    { width: 320, height: 44 },
    { width: 1440, height: 900 },
  );
  equal(above.opensBelow, false, "opens above the cell when space allows");
  equal(above.left, 240, "left-aligns with the cell");
  equal(above.top, 270, "places tooltip 6px above cell top");
  equal(above.maxWidth, 1420, "respects 10px viewport inset on both sides");

  const flippedBelow = calculateTooltipPlacement(
    { left: 180, right: 480, top: 32, bottom: 58 },
    { width: 280, height: 44 },
    { width: 1440, height: 900 },
  );
  equal(flippedBelow.opensBelow, true, "flips below near the top viewport edge");
  equal(flippedBelow.top, 64, "places tooltip 6px below cell bottom");

  const clampedRight = calculateTooltipPlacement(
    { left: 1200, right: 1380, top: 300, bottom: 326 },
    { width: 360, height: 32 },
    { width: 1440, height: 900 },
  );
  equal(clampedRight.left, 1070, "clamps right edge 10px inside viewport");

  const clampedLeft = calculateTooltipPlacement(
    { left: -40, right: 200, top: 300, bottom: 326 },
    { width: 260, height: 32 },
    { width: 768, height: 900 },
  );
  equal(clampedLeft.left, 10, "clamps left edge 10px inside viewport");
});

Deno.test("detects truncated BOQ text inputs accurately across enabled, disabled, focused, and short states", () => {
  const fnSource = boqSource.match(
    /function isTextInputTruncated\(input\) \{[\s\S]*?\n  \}/,
  )?.[0];
  if (!fnSource) {
    throw new Error("isTextInputTruncated helper missing in js/boq.js");
  }

  let activeElement = null;
  let activeDrag = null;
  const check = new Function(
    "getActiveElement",
    "getActiveDrag",
    `return (input) => {
      const document = { activeElement: getActiveElement() };
      const activeDrag = getActiveDrag();
      ${fnSource}
      return isTextInputTruncated(input);
    };`,
  )(
    () => activeElement,
    () => activeDrag,
  );

  const truncated = { value: "Very Long Cisco Catalyst Switch Name", clientWidth: 260, scrollWidth: 340 };
  equal(check(truncated), true, "detects truncated input text");

  const disabledTruncated = { value: "Locked Long Item Name", disabled: true, clientWidth: 260, scrollWidth: 310 };
  equal(check(disabledTruncated), true, "detects truncated disabled input text");

  const fitting = { value: "Short Item", clientWidth: 260, scrollWidth: 260 };
  equal(check(fitting), false, "ignores short fitting text");

  const subpixel = { value: "Barely Fits", clientWidth: 260, scrollWidth: 261 };
  equal(check(subpixel), false, "ignores 1px subpixel rounding jitter");

  const empty = { value: "   ", clientWidth: 260, scrollWidth: 280 };
  equal(check(empty), false, "ignores blank values");

  activeElement = truncated;
  equal(check(truncated), false, "suppresses tooltip while input is focused");
  activeElement = null;

  activeDrag = { id: "i1" };
  equal(check(truncated), false, "suppresses tooltip during drag reorder");
});

Deno.test("wires themed ellipsis and floating cell tooltip safely for Item, Part Number, and Category", () => {
  assertIncludes(
    componentsCss,
    '.editor-table [data-item-input][data-field="sku"]:not(:focus),\n.editor-table [data-item-input][data-field="item"]:not(:focus),\n.editor-table [data-item-input][data-field="category"]:not(:focus) {\n  text-overflow: ellipsis;\n}',
    "Part Number, Item, and Category inputs must show ellipsis when truncated and unfocused",
  );
  assertIncludes(
    componentsCss,
    ".editor-cell-tooltip {\n  position: fixed;\n  z-index: 90;\n  max-width: min(420px, calc(100vw - 20px));",
    "floating tooltip must layer cleanly above editor header and below modals/toasts",
  );
  assertIncludes(
    componentsCss,
    "background: var(--color-surface-raised);\n  box-shadow: var(--shadow-popover);",
    "floating tooltip must reuse application raised surface and popover shadow tokens",
  );
  assertIncludes(
    componentsCss,
    "pointer-events: none;",
    "floating tooltip must never intercept pointer events",
  );
  assertIncludes(
    boqSource,
    'const tooltipInputSelector =\n    \'[data-item-input][data-field="item"], \' +\n    \'[data-item-input][data-field="sku"], \' +\n    \'[data-item-input][data-field="category"]\';',
    "BOQ cell tooltip must cover Item, Part Number, and Category fields",
  );
  assertIncludes(
    boqSource,
    'const cell = target?.closest?.("td");',
    "tooltip target resolution must inspect the enclosing table cell so disabled inputs work on hover",
  );
  assertIncludes(
    boqSource,
    "tooltip.textContent = text;",
    "tooltip must populate text safely via textContent",
  );
  assertIncludes(
    boqSource,
    'if (event.pointerType === "touch") return;',
    "tooltip must ignore touch pointers",
  );
  for (
    const hook of [
      'desktopTableWrap?.addEventListener("pointerover", handleCellTooltipPointerOver);',
      'desktopTableWrap?.addEventListener("pointerleave", hideCellTooltip);',
      'desktopTableWrap?.addEventListener("pointerdown", hideCellTooltip);',
      'desktopTableWrap?.addEventListener("focusin", hideCellTooltip);',
      'desktopTableWrap?.addEventListener("input", hideCellTooltip);',
      'window.addEventListener("scroll", hideCellTooltip, { passive: true });',
      'document.addEventListener("boq:fullscreen-changed", hideCellTooltip);',
    ]
  ) {
    assertIncludes(boqSource, hook, `missing tooltip lifecycle hook: ${hook}`);
  }
});
