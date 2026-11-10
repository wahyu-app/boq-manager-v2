globalThis.window = globalThis;
await import("../js/utils.js");
await import("../js/calculations.js");

const sources = {};
for (const name of ["boq", "records", "store", "pdf-export", "word-export", "excel-export"]) {
  sources[name] = await Deno.readTextFile(new URL(`../js/${name}.js`, import.meta.url));
}
const { normalizeUnit, collectUnitOptions, escapeHtml } = window.BOQUtils;
const standardUnits = [
  "btg", "core", "kg", "lot", "mtr", "node",
  "pack", "pcs", "roll", "set", "unit",
];
const legacyUnits = ["btg", "core", "each", ...standardUnits.slice(2)];

function equal(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}: expected ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`);
  }
}

function loadFunction(source, name, dependencies = {}) {
  const code = source.match(new RegExp(`function ${name}\\([^]*?\\n  \\}`))?.[0];
  if (!code) throw new Error(`Missing function ${name}`);
  return new Function(...Object.keys(dependencies), `return (${code});`)(
    ...Object.values(dependencies),
  );
}

Deno.test("normalizes unit values without replacing legacy or custom units", () => {
  for (const [value, expected] of [
    ["Each", "each"], ["EACH", "each"], ["each", "each"],
    [" Kg ", "kg"], ["M2", "m2"], ["Cable Roll", "cable roll"],
    [null, ""], [undefined, ""], ["   ", ""],
  ]) {
    equal(normalizeUnit(value), expected, `normalizing ${value}`);
  }
});

Deno.test("uses one alphabetical unit list with each only for its active record", () => {
  equal(collectUnitOptions(), standardUnits, "standard units");
  equal(collectUnitOptions(), [...collectUnitOptions()].sort(), "alphabetical order");
  for (const value of ["unit", "Pack", "m2", "M3", "meter", "hour", "day", "month", "custom"]) {
    equal(collectUnitOptions(value), standardUnits, "current value does not add arbitrary options");
  }
  for (const value of ["each", "Each", " EACH "]) {
    equal(collectUnitOptions(value), legacyUnits, "each appears alphabetically for its active record");
  }
  collectUnitOptions("each").push("extra");
  equal(collectUnitOptions(), standardUnits, "options cannot leak across records");
});

Deno.test("editor and Supporting Materials use unit defaults and lowercase dropdowns", () => {
  for (const name of ["normalizeItem", "normalizeSupportingMaterial"]) {
    const normalize = loadFunction(sources.boq, name, { normalizeUnit, itemId: () => "new-item" });
    equal(normalize({}).unit, "unit", `${name} default`);
    const stored = { id: "old-item", unit: " Month " };
    equal(normalize(stored).unit, "month", `${name} legacy value`);
    equal(stored.unit, " Month ", "stored item remains unchanged");
  }
  const unitOptions = loadFunction(sources.boq, "unitOptions", {
    normalizeUnit, collectUnitOptions, escapeHtml,
  });
  equal(
    unitOptions("UNIT"),
    standardUnits.map((unit) => `<option${unit === "unit" ? " selected" : ""}>${unit}</option>`).join(""),
    "editor uses the shared alphabetical list",
  );
  equal(unitOptions("Each").includes("<option>core</option><option selected>each</option><option>kg</option>"), true, "legacy selection survives in alphabetical order");
  equal(unitOptions("unit").includes("<option>each</option>"), false, "legacy unit does not leak into other rows");
});

Deno.test("product forms preserve legacy selections and reset new products to unit", () => {
  class Select {
    options = [];
    value = "";
    set innerHTML(html) {
      this.options = [...html.matchAll(/<option value="([^"]*)">/g)].map((match) => ({ value: match[1] }));
    }
  }
  const unit = new Select();
  const category = new Select();
  const form = { elements: { namedItem: (key) => ({ unit, category })[key] } };
  const updateUnit = loadFunction(sources.records, "updateProductUnitOptions", {
    HTMLSelectElement: Select, normalizeUnit, collectUnitOptions, escapeHtml,
  });
  const update = loadFunction(sources.records, "updateProductFormOptions", {
    collection: "products", HTMLSelectElement: Select,
    updateProductUnitOptions: updateUnit, escapeHtml,
    productOptionValues: (_, defaults) => defaults,
  });
  update(form, { unit: " EACH " });
  equal(unit.options.map((option) => option.value), legacyUnits, "legacy product choices");
  equal(unit.value, "each", "legacy selection");
  updateUnit(form, "pcs");
  equal(unit.options.map((option) => option.value), standardUnits, "choosing another unit removes each immediately");
  equal(unit.value, "pcs", "replacement remains selected");
  update(form, null);
  equal(unit.value, "unit", "new product ignores previous edit selection");
  equal(unit.options.map((option) => option.value), standardUnits, "new product has all shared units");
  const populate = sources.records.slice(sources.records.indexOf("function populateForm("), sources.records.indexOf("function formatProductNumberFields("));
  const normalizeIndex = populate.indexOf('value = normalizeUnit(value) || "unit";');
  if (normalizeIndex < 0 || normalizeIndex > populate.indexOf("control.add(new Option(")) {
    throw new Error("Product population must normalize the unit before adding missing select options");
  }
});

Deno.test("keeps desktop and mobile unit controls aligned after replacing each", () => {
  const unitOptions = loadFunction(sources.boq, "unitOptions", {
    normalizeUnit, collectUnitOptions, escapeHtml,
  });
  for (const attribute of ["data-item-id", "data-supporting-id"]) {
    const controls = [{}, {}];
    const sync = loadFunction(sources.boq, "syncUnitOptions", {
      editor: {
        querySelectorAll: (selector) => {
          equal(selector, `[${attribute}="row-1"][data-field="unit"]`, "only the selected row is updated");
          return controls;
        },
      },
      CSS: { escape: (value) => value }, unitOptions, normalizeUnit,
    });
    sync(attribute, "row-1", "each");
    equal(controls[0].innerHTML.includes("<option selected>each</option>"), true, "active each is selected");
    sync(attribute, "row-1", "pcs");
    equal(controls[0], controls[1], "desktop and mobile controls match");
    equal(controls[0].innerHTML.includes("each"), false, "replaced each is removed from both controls");
    equal(controls[0].value, "pcs", "replacement stays selected");
  }
  for (const hook of [
    'syncUnitOptions("data-item-id", item.id, item.unit);',
    'syncUnitOptions("data-supporting-id", material.id, material.unit);',
  ]) {
    if (!sources.boq.includes(hook)) throw new Error("Unit changes must update both editor controls");
  }
  if (!sources.records.includes("updateProductUnitOptions(event.currentTarget, event.target.value);")) {
    throw new Error("Product unit changes must update available options");
  }
});

Deno.test("initial product HTML and all editor dropdowns use the same unit list", async () => {
  const html = await Deno.readTextFile(new URL("../products.html", import.meta.url));
  const select = html.match(/<select[^>]*name="unit">([^]*?)<\/select>/)?.[1];
  if (!select) throw new Error("Product unit select missing");
  equal([...select.matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map((match) => match[1]), standardUnits, "initial product options");
  equal(select.includes("<option selected>unit</option>"), true, "initial default is unit rather than the first option");
  equal((sources.boq.match(/\$\{unitOptions\(item.unit\)\}/g) || []).length, 2, "desktop/mobile BOQ Items use shared choices");
  equal((sources.boq.match(/\$\{unitOptions\(material.unit\)\}/g) || []).length, 2, "desktop/mobile Supporting Materials use shared choices");
});

Deno.test("PDF and Word render lowercase units without modifying issued items", () => {
  const item = Object.freeze({ item: "Cable", category: "Cabling", qty: 2, unit: "METER", unitCogs: 100, margin: 20 });
  const data = { items: [item], categories: ["Cabling"], settings: { rounding: "2" }, document: { currency: "IDR" } };
  const columns = [{ key: "unit" }];
  const pdfRows = loadFunction(sources["pdf-export"], "pdfRows", {
    window, COLORS: {},
    bodyCell: (content) => ({ content }),
    currencyBodyCell: () => ({}),
  });
  equal(pdfRows(data, columns)[1][0].content, "meter", "PDF unit");
  const itemCells = loadFunction(sources["word-export"], "itemCells", {
    window, textCell: (value) => value, bodyAlignment: () => "center", bottomBorder: () => ({}),
  });
  equal(itemCells(item, 1, data, columns, [100]), ["meter"], "Word unit");
  equal(item.unit, "METER", "issued item remains unchanged");
});

Deno.test("revision export normalizes a copy and leaves the stored workspace unchanged", () => {
  const isolatedWindow = {};
  new Function("window", "localStorage", "document", sources.store)(
    isolatedWindow, { getItem: () => null }, new EventTarget(),
  );
  const store = isolatedWindow.BOQStore;
  const draft = store.saveBoqDraft({
    number: "BOQ-261101", projectName: "Legacy units", status: "Draft",
    date: "2026-11-10", currency: "IDR",
    items: [{ item: "Cable", qty: 2, unit: "Each", unitCogs: 100, margin: 20, category: "Cabling" }],
  });
  const currentRecord = store.issueBoq(draft);
  const before = store.exportState();
  const normalizeItem = loadFunction(sources.boq, "normalizeItem", {
    normalizeUnit, itemId: () => "export-item",
  });
  const revisionExportData = loadFunction(sources.boq, "revisionExportData", {
    store, currentRecord, currentRecordId: currentRecord.id, normalizeItem,
    settings: { rounding: "2", numberFormat: "comma" },
    visibleRevisionLabel: window.BOQUtils.visibleRevisionLabel,
    currentDocumentVisibilitySettings: () => ({ showPricing: true }),
    calculateSummary: window.BOQCalculations.calculateSummary,
    taxOptions: () => ({}),
  });
  const exported = revisionExportData(0);
  equal(exported.items[0].unit, "each", "revision output unit");
  equal(exported.items[0].unitCogs, 100, "pricing preserved");
  equal(store.get("boqs", currentRecord.id).revisions[0].document.items[0].unit, "Each", "issued snapshot casing preserved");
  const after = store.exportState();
  for (const key of ["collections", "settings", "currentBoqId", "meta"]) {
    equal(after[key], before[key], `export preserves workspace ${key}`);
  }
});

Deno.test("all Excel data sheets normalize unit cells and measure their rendered text", () => {
  const source = sources["excel-export"];
  for (const [name, next] of [
    ["addQuotationSheet", "roundingFormula"],
    ["addCostingSheet", "addPurchasingSheet"],
    ["addPurchasingSheet", "addOverviewSheet"],
  ]) {
    const section = source.slice(source.indexOf(`function ${name}(`), source.indexOf(`function ${next}(`));
    if (!section.includes("window.BOQUtils.normalizeUnit(item.unit)")) {
      throw new Error(`${name} must normalize its unit cells`);
    }
    if (name !== "addQuotationSheet" &&
        !section.includes("{ value: window.BOQUtils.normalizeUnit(item.unit), width:")) {
      throw new Error(`${name} must measure normalized unit text for wrapped row heights`);
    }
  }
});
