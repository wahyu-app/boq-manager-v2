globalThis.window = globalThis;
await import("../js/utils.js");
await import("../js/calculations.js");

const sources = {};
for (const name of ["boq", "records", "store", "pdf-export", "word-export", "excel-export"]) {
  sources[name] = await Deno.readTextFile(new URL(`../js/${name}.js`, import.meta.url));
}
const { normalizeUnit, collectUnitOptions, escapeHtml } = window.BOQUtils;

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

Deno.test("excludes retired unit suggestions while retaining the current legacy value", () => {
  const suggestions = ["Each", "METER", "Hour", "Day", "Month", "LOT", "Pack", "pack"];
  equal(collectUnitOptions(["unit", "lot"], suggestions), ["unit", "lot", "pack"], "new record options");
  for (const value of suggestions.slice(0, 5)) {
    equal(
      collectUnitOptions(["unit", "lot"], suggestions, ` ${value} `),
      ["unit", "lot", "pack", value.toLowerCase()],
      "legacy unit is available only when selected",
    );
  }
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
    store: { list: () => [{ unit: "Each" }, { unit: "METER" }, { unit: "Pack" }] },
    items: [{ unit: "Hour" }, { unit: "PACK" }],
    normalizeUnit, collectUnitOptions, escapeHtml,
  });
  equal(unitOptions("UNIT"), '<option selected>unit</option><option>lot</option><option>set</option><option>m2</option><option>m3</option><option>kg</option><option>pack</option>', "default and suggestions");
  equal(unitOptions("Each").endsWith("<option selected>each</option>"), true, "legacy selection survives");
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
  const update = loadFunction(sources.records, "updateProductFormOptions", {
    collection: "products", HTMLSelectElement: Select,
    list: () => [{ unit: "Each" }, { unit: "MONTH" }, { unit: "Box" }, { unit: "BOX" }],
    normalizeUnit, collectUnitOptions, escapeHtml,
    productOptionValues: (_, defaults) => defaults,
  });
  update(form, { unit: " MONTH " });
  equal(unit.options.map((option) => option.value), ["unit", "lot", "box", "month"], "legacy product choices");
  equal(unit.value, "month", "legacy selection");
  update(form, null);
  equal(unit.value, "unit", "new product ignores previous edit selection");
  equal(unit.options.map((option) => option.value), ["unit", "lot", "box"], "new product excludes retired units");
  const populate = sources.records.slice(sources.records.indexOf("function populateForm("), sources.records.indexOf("function formatProductNumberFields("));
  const normalizeIndex = populate.indexOf('value = normalizeUnit(value) || "unit";');
  if (normalizeIndex < 0 || normalizeIndex > populate.indexOf("control.add(new Option(")) {
    throw new Error("Product population must normalize the unit before adding missing select options");
  }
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
    items: [{ item: "Cable", qty: 2, unit: "Meter", unitCogs: 100, margin: 20, category: "Cabling" }],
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
  equal(exported.items[0].unit, "meter", "revision output unit");
  equal(exported.items[0].unitCogs, 100, "pricing preserved");
  equal(store.get("boqs", currentRecord.id).revisions[0].document.items[0].unit, "Meter", "issued snapshot casing preserved");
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
