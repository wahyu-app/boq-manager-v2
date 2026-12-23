globalThis.window = globalThis;
globalThis.document = new EventTarget();

class MemoryStorage {
  #values = new Map();

  getItem(key) {
    return this.#values.has(String(key)) ? this.#values.get(String(key)) : null;
  }

  setItem(key, value) {
    this.#values.set(String(key), String(value));
  }

  removeItem(key) {
    this.#values.delete(String(key));
  }

  clear() {
    this.#values.clear();
  }
}

Object.defineProperty(globalThis, "localStorage", {
  value: new MemoryStorage(),
  configurable: true,
});

localStorage.clear();
localStorage.setItem("boq-manager-session-user", "test-user");
localStorage.setItem("boq_show_table_prices", "false");
localStorage.setItem("boq_show_category_subtotals", "true");
localStorage.setItem("boq:user:test-user:projects", JSON.stringify({
  "Office Upgrade": {
    data: [{
      name: "Router",
      qty: 2,
      unit: "Each",
      price: 100,
      margin: 20,
      sellingPrice: 125,
      category: "Network",
    }],
    commission: 10,
    categoryOrder: ["Network"],
    lastSaved: 1735689600000,
  },
}));
localStorage.setItem("boq:user:test-user:items", JSON.stringify([{
  name: "Router",
  unit: "Each",
  price: 100,
  sellingPrice: 125,
  category: "Network",
  updatedAt: 1735689600000,
}]));
localStorage.setItem("boq:user:test-user:working", "[]");
localStorage.setItem("boq:user:test-user:current_name", "Office Upgrade");
localStorage.setItem(
  "boq:user:test-user:category_order",
  JSON.stringify(["Network"]),
);

await import("../js/store.js");
await import("../js/calculations.js");
await import("../js/utils.js");
await import("../js/document-export.js");
await import("../js/excel-export.js");

function equal(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, received ${actual}`);
  }
}

Deno.test("positions row dropdowns outside short table containers", () => {
  const calculate = window.BOQUtils.calculateFloatingMenuPlacement;
  const oneRowTable = calculate(
    { top: 120, right: 760, bottom: 154 },
    { width: 184, height: 238 },
    { width: 800, height: 700 },
  );
  equal(oneRowTable.opensUp, false, "one-row table menu opens into viewport");
  equal(oneRowTable.top, 160, "one-row table menu is anchored below trigger");
  equal(oneRowTable.left, 576, "menu remains aligned to trigger right edge");
  equal(oneRowTable.maxHeight, 532, "menu can use space beyond table height");

  const lastRow = calculate(
    { top: 650, right: 792, bottom: 684 },
    { width: 184, height: 238 },
    { width: 800, height: 700 },
  );
  equal(lastRow.opensUp, true, "last-row menu opens above its trigger");
  equal(lastRow.top, 406, "last-row menu remains fully visible");
  equal(lastRow.left, 608, "last-row menu stays inside right viewport edge");

  const shortViewport = calculate(
    { top: 80, right: 100, bottom: 114 },
    { width: 184, height: 238 },
    { width: 320, height: 180 },
  );
  equal(shortViewport.opensUp, true, "short viewport uses its larger side");
  equal(shortViewport.top, 8, "short viewport menu respects top inset");
  equal(shortViewport.left, 8, "menu stays inside left viewport edge");
  equal(shortViewport.maxHeight, 66, "short viewport menu receives a scroll limit");

  const fullscreenLastRow = calculate(
    { top: 650, right: 792, bottom: 684 },
    { width: 184, height: 238 },
    { width: 800, height: 900 },
    { bottom: 720 },
  );
  equal(
    fullscreenLastRow.opensUp,
    true,
    "fullscreen last-row menu opens above the BOQ Items panel boundary",
  );
  equal(
    fullscreenLastRow.top,
    406,
    "fullscreen last-row menu remains inside the BOQ Items panel boundary",
  );
  equal(
    fullscreenLastRow.maxHeight,
    636,
    "fullscreen last-row menu uses the available space inside the panel",
  );
});

Deno.test("keeps mobile editor header menus inside the viewport", () => {
  const calculate = window.BOQUtils.calculateFloatingMenuPlacement;
  [320, 390].forEach((viewportWidth) => {
    const placement = calculate(
      { top: 174, right: 158, bottom: 208 },
      { width: 184, height: 238 },
      { width: viewportWidth, height: 667 },
      { inset: 14 },
    );
    equal(
      placement.left,
      14,
      `${viewportWidth}px menu respects the left viewport inset`,
    );
    equal(
      placement.left + 184 <= viewportWidth - 14,
      true,
      `${viewportWidth}px menu remains inside the right viewport inset`,
    );
  });

  const shortViewport = calculate(
    { top: 150, right: 158, bottom: 184 },
    { width: 184, height: 286 },
    { width: 390, height: 320 },
    { inset: 14 },
  );
  equal(shortViewport.opensUp, true, "long mobile action menu opens upward");
  equal(shortViewport.top, 14, "long mobile action menu stays below the top inset");
  equal(
    shortViewport.maxHeight,
    130,
    "long mobile action menu receives an internal scroll limit",
  );
});

Deno.test("migrates previous data and preserves pricing behavior", () => {
  const store = window.BOQStore;
  const calculations = window.BOQCalculations;
  const boqs = store.list("boqs");
  const products = store.list("products");

  equal(
    window.BOQUtils.visibleRevisionLabel("R00"),
    "",
    "R00 is hidden from document output",
  );
  equal(
    window.BOQUtils.visibleRevisionLabel("R01"),
    "R01",
    "later revision labels remain visible in document output",
  );
  equal(
    window.BOQUtils.greetingForHour(5),
    "Good morning",
    "morning greeting starts at 05:00",
  );
  equal(
    window.BOQUtils.greetingForHour(12),
    "Good afternoon",
    "afternoon greeting starts at 12:00",
  );
  equal(
    window.BOQUtils.greetingForHour(17),
    "Good evening",
    "evening greeting starts at 17:00",
  );
  equal(
    window.BOQUtils.greetingForHour(21),
    "Good night",
    "night greeting starts at 21:00",
  );
  const attentionReference = new Date(2026, 7, 29, 12, 0, 0);
  equal(
    window.BOQUtils.boqAttentionType({
      status: "Issued",
      validUntil: "2026-08-28",
    }, attentionReference),
    "expired",
    "issued BOQs past their validity date need expired attention",
  );
  equal(
    window.BOQUtils.boqAttentionType({
      status: "Issued",
      validUntil: "2026-09-05",
    }, attentionReference),
    "expiring-soon",
    "issued BOQs expiring in seven days need upcoming expiry attention",
  );
  equal(
    window.BOQUtils.boqAttentionType({
      status: "Issued",
      validUntil: "2026-09-06",
    }, attentionReference),
    "",
    "issued BOQs outside the seven-day window need no expiry attention",
  );
  equal(
    window.BOQUtils.boqAttentionType({
      status: "Draft",
      updatedAt: new Date(2026, 7, 14, 0, 0, 0).toISOString(),
    }, attentionReference),
    "stale-draft",
    "draft BOQs older than fourteen days need review attention",
  );
  equal(
    window.BOQUtils.boqAttentionType({
      status: "Won",
      validUntil: "2026-08-28",
    }, attentionReference),
    "",
    "won BOQs do not appear in issued expiry attention",
  );
  equal(
    window.BOQCustomerDocument.documentReference({
      number: "BOQ-260801",
      revisionLabel: "R00",
    }),
    "BOQ-260801",
    "customer document reference hides R00",
  );
  equal(
    window.BOQCustomerDocument.documentReference({
      number: "BOQ-260801",
      revisionLabel: "R01",
    }),
    "BOQ-260801 · R01",
    "customer document reference includes later revisions",
  );
  equal(
    window.BOQCustomerDocument.columns({
      showSku: true,
      showPricing: true,
      showUnitPricing: true,
    }).reduce((total, column) => total + column.widthMm, 0),
    192,
    "customer document columns use the PDF table width",
  );
  equal(
    window.BOQCustomerDocument.columns({
      showSku: true,
      showPricing: false,
      showUnitPricing: true,
    }).map((column) => column.key).join(","),
    "index,sku,item,qty,unit",
    "customer documents can hide every pricing column",
  );
  equal(
    window.BOQCustomerDocument.columns({
      showSku: false,
      showPricing: true,
      showUnitPricing: false,
    }).map((column) => column.key).join(","),
    "index,item,qty,unit,totalSelling",
    "line totals remain visible when only unit pricing is hidden",
  );
  equal(
    window.BOQCustomerDocument.columns({
      showSku: true,
      showPricing: false,
    }).reduce((total, column) => total + column.widthMm, 0),
    192,
    "non-pricing customer columns expand to the full document width",
  );
  const excelLayouts = [
    [true, true, true, "index,sku,item,qty,unit,unitSelling,totalSelling", "7,18,42,10,12,18,20"],
    [true, true, false, "index,item,qty,unit,unitSelling,totalSelling", "7,50,15,17,18,20"],
    [true, false, true, "index,sku,item,qty,unit,totalSelling", "7,18,60,10,12,20"],
    [true, false, false, "index,item,qty,unit,totalSelling", "7,50,30,15,25"],
    [false, true, true, "index,sku,item,qty,unit", "7,20,50,20,30"],
    [false, true, false, "index,item,qty,unit", "7,55,30,35"],
    [false, false, true, "index,sku,item,qty,unit", "7,20,50,20,30"],
    [false, false, false, "index,item,qty,unit", "7,55,30,35"],
  ];
  excelLayouts.forEach(([
    showPricing,
    showUnitPricing,
    showSku,
    expectedColumns,
    expectedWidths,
  ]) => {
    const columns = window.BOQExcelExport.quotationColumns({
      showPricing,
      showUnitPricing,
      showSku,
    });
    equal(
      columns.map((column) => column.key).join(","),
      expectedColumns,
      `Excel customer columns for ${showPricing}/${showUnitPricing}/${showSku}`,
    );
    equal(
      columns.map((column) => column.width).join(","),
      expectedWidths,
      `Excel customer widths for ${showPricing}/${showUnitPricing}/${showSku}`,
    );
    equal(
      columns.reduce((total, column) => total + column.width, 0),
      127,
      `Excel customer width for ${showPricing}/${showUnitPricing}/${showSku}`,
    );
  });
  equal(
    window.BOQCustomerDocument.filename({
      document: {
        number: "BOQ-260801",
        revisionLabel: "R01",
        projectName: "Office Upgrade",
      },
    }, (value) => value, "docx"),
    "BOQ-260801 - Office Upgrade - R01.docx",
    "customer document filename places revision last",
  );
  equal(
    window.BOQCustomerDocument.filename({
      document: {
        number: "BOQ-260801",
        revisionLabel: "R01",
        projectName: "Office Upgrade",
      },
    }, (value) => value, "xlsx", ["Quotation"]),
    "BOQ-260801 - Office Upgrade - R01 - Quotation.xlsx",
    "customer Excel filename places quotation after the revision",
  );
  equal(
    window.BOQCustomerDocument.filename({
      document: {
        number: "BOQ-260801",
        revisionLabel: "R00",
        projectName: "Office Upgrade",
      },
    }, (value) => value, "pdf"),
    "BOQ-260801 - Office Upgrade.pdf",
    "hidden R00 does not leave a trailing filename separator",
  );
  equal(
    window.BOQCustomerDocument.filename({
      document: {
        number: "BOQ-260801",
        revisionLabel: "R00",
        projectName: "Office Upgrade",
      },
    }, (value) => value, "xlsx", ["Quotation"]),
    "BOQ-260801 - Office Upgrade - Quotation.xlsx",
    "hidden R00 keeps Quotation as the final customer Excel descriptor",
  );

  equal(store.list("projects").length, 0, "project collection removed");
  equal(boqs.length, 1, "BOQ count");
  equal(products.length, 1, "product count");
  equal(products[0].sku, "", "legacy product part number is blank");
  equal(boqs[0].items[0].sku, "", "legacy BOQ item part number is blank");
  equal(boqs[0].projectName, "Office Upgrade", "BOQ project name");
  equal(boqs[0].projectId, undefined, "BOQ project id removed");
  equal(boqs[0].title, undefined, "BOQ title removed");
  equal(boqs[0].items[0].sellingOverride, 125, "stored selling price");
  equal(boqs[0].commission, 10, "commission");
  equal(boqs[0].status, "Issued", "migrated BOQ status");
  equal(
    store.migrateIssuedStatuses({ silent: true }),
    true,
    "issued terminology migration applied",
  );
  equal(
    store.getMeta().issuedStatusMigrationVersion,
    1,
    "issued terminology migration version stored",
  );
  equal(
    store.migrateIssuedStatuses({ silent: true }),
    false,
    "issued terminology migration is idempotent",
  );
  equal(
    boqs[0].createdAt,
    "2025-01-01T00:00:00.000Z",
    "legacy BOQ created timestamp",
  );
  equal(
    boqs[0].updatedAt,
    "2025-01-01T00:00:00.000Z",
    "legacy BOQ updated timestamp",
  );
  equal(store.getSettings().showTablePrices, false, "price visibility preference");
  equal(store.getSettings().showCategorySubtotals, true, "subtotal preference");
  const preferenceMetaTimestamp = store.getMeta().clientUpdatedAt;
  store.saveLocalPreference("boq-editor", {
    showCategorySubtotals: false,
    editItems: false,
  });
  equal(
    JSON.stringify(store.getLocalPreference("boq-editor")),
    JSON.stringify({ showCategorySubtotals: false, editItems: false }),
    "BOQ editor preferences saved locally",
  );
  equal(
    store.getMeta().clientUpdatedAt,
    preferenceMetaTimestamp,
    "local preferences do not trigger cloud sync",
  );

  store.saveSettings({ ...store.getSettings(), rounding: "2" });
  const exact = calculations.calculateItem({
    qty: 1,
    unitCogs: 100,
    margin: 20,
  });
  equal(exact.unitSelling, 125, "gross-margin selling price");

  const preciseMargin = calculations.deriveGrossMargin(430000, 595000);
  if (preciseMargin === null ||
      Math.abs(preciseMargin - 27.73109243697479) > 1e-10) {
    throw new Error("manual selling must derive a precise gross margin");
  }
  const derivedSelling = calculations.calculateItem({
    qty: 1,
    unitCogs: 430000,
    margin: preciseMargin,
    sellingOverride: null,
  });
  equal(
    derivedSelling.unitSelling,
    595000,
    "precise derived margin must reproduce selling without an override",
  );
  equal(
    calculations.deriveGrossMargin(430000, 420000),
    null,
    "selling below COGS cannot derive the supported gross margin",
  );

  store.saveSettings({ ...store.getSettings(), rounding: "up1000" });
  const rounded = calculations.calculateItem({
    qty: 1,
    unitCogs: 101000,
    margin: 20,
  });
  equal(rounded.unitSelling, 127000, "round up to nearest thousand");

  const manual = calculations.calculateItem({
    qty: 1,
    unitCogs: 100000,
    margin: 20,
    sellingOverride: 130000,
  });
  equal(manual.unitSelling, 130000, "manual selling override");

  const automaticProduct = calculations.calculateProductPricing({
    defaultCogs: 100000,
    defaultMargin: 20,
    defaultSellingPrice: 130000,
  });
  equal(
    automaticProduct.unitSelling,
    125000,
    "product with COGS ignores manual default selling",
  );
  equal(
    automaticProduct.isManualSelling,
    false,
    "product with COGS uses automatic selling",
  );

  const manualProduct = calculations.calculateProductPricing({
    defaultCogs: 0,
    defaultMargin: 20,
    defaultSellingPrice: 130000,
  });
  equal(
    manualProduct.unitSelling,
    130000,
    "product without COGS keeps manual default selling",
  );
  equal(
    manualProduct.isManualSelling,
    true,
    "product without COGS uses manual selling",
  );
  equal(
    manualProduct.unitSellingRaw,
    130000,
    "manual product selling remains available to BOQ items",
  );

  const summary = calculations.calculateSummary([{
    qty: 1,
    unitCogs: 100000,
    margin: 20,
  }], { commission: 5000 });
  equal(summary.totalSelling, 125000, "summary selling total");
  equal(summary.marginValue, 20000, "profit after commission");
  equal(summary.marginPercent, 16, "margin percentage after commission");

  const taxedSummary = calculations.calculateSummary([{
    qty: 1,
    unitCogs: 100000,
    margin: 20,
  }], {
    commission: 5000,
    taxEnabled: true,
    taxRate: 11,
  });
  equal(taxedSummary.totalSelling, 125000, "tax base uses total selling");
  equal(taxedSummary.taxValue, 13750, "tax value");
  equal(taxedSummary.grandTotal, 138750, "tax-inclusive grand total");
  equal(taxedSummary.marginValue, 20000, "tax does not change gross profit");
  equal(taxedSummary.marginPercent, 16, "tax does not change gross margin");

  equal(
    window.BOQUtils.formatDate("2026-08-05", "mdy"),
    "08/05/2026",
    "month-first date format",
  );
  equal(
    window.BOQUtils.formatDate("2026-08-05", "dmy"),
    "05 Aug 2026",
    "day-first date format",
  );
  equal(
    window.BOQUtils.formatDate("2026-08-05", "iso"),
    "2026-08-05",
    "ISO date format",
  );

  const backup = store.exportState();
  equal(backup.application, "BOQ Manager", "backup application metadata");
  equal(backup.meta.schemaVersion, 5, "backup schema version");
  equal(
    backup.collections.projects,
    undefined,
    "project collection excluded from backup",
  );

  equal(
    store.formatDocumentNumber(
      "Q-{YY}-{MM}-{NNNN}",
      7,
      new Date(2031, 2, 1),
    ),
    "Q-31-03-0007",
    "document number tokens",
  );
  equal(store.isValidNumberingFormat("BOQ-{NNN}"), true, "valid numbering format");
  equal(store.isValidNumberingFormat("BOQ-{YYYY}"), false, "missing sequence token");
  const year = new Date().getFullYear();
  store.saveSettings({
    ...store.getSettings(),
    numberingFormat: "EST-{YYYY}-{NN}",
    numberFormat: "comma",
  });
  store.save("boqs", {
    number: `EST-${year}-09`,
    projectName: "Numbering Test",
    status: "Draft",
    items: [],
  });
  equal(store.nextNumber("boqs", "BOQ"), `EST-${year}-10`, "next BOQ number");
  store.saveSettings({
    ...store.getSettings(),
    numberingFormat: "BOQ-{YY}{MM}{NN}",
  });
  const firstMonthlyNumber = store.formatDocumentNumber(
    "BOQ-{YY}{MM}{NN}",
    1,
  );
  store.save("boqs", {
    number: firstMonthlyNumber,
    projectName: "Monthly Numbering Test",
    status: "Draft",
    items: [],
  });
  equal(
    store.nextNumber("boqs", "BOQ"),
    store.formatDocumentNumber("BOQ-{YY}{MM}{NN}", 2),
    "monthly BOQ sequence increments",
  );
  const normalizedLegacyBoq = store.save("boqs", {
    number: "LEGACY-001",
    title: "Legacy Project Name",
    status: "Draft",
    items: [],
  });
  equal(
    normalizedLegacyBoq.projectName,
    "Legacy Project Name",
    "legacy title becomes project name",
  );
  equal(normalizedLegacyBoq.title, undefined, "legacy title discarded");
  equal(window.BOQUtils.formatCurrency(1234.5, "USD", 2), "$1,234.50", "comma number format");
  equal(
    JSON.stringify(window.BOQUtils.formatCurrencyParts(-1234567, "IDR")),
    JSON.stringify({ symbol: "Rp", value: "-1,234,567" }),
    "accounting currency parts",
  );
  equal(
    window.BOQUtils.formatCurrencyMarkup(1234567, "IDR").includes(
      '<span class="currency-accounting-symbol" aria-hidden="true">Rp</span>',
    ),
    true,
    "accounting currency markup",
  );
  equal(
    window.BOQUtils.formatNumberInput(1234567.5),
    "1,234,567.5",
    "comma financial input format",
  );
  equal(
    window.BOQUtils.formatNumberInputLive("1234567.5"),
    "1,234,567.5",
    "comma financial input formats while typing",
  );
  equal(
    window.BOQUtils.formatNumberInputLive("1234."),
    "1,234.",
    "live financial input preserves a trailing decimal",
  );
  const liveInput = {
    value: "1234",
    selectionStart: 4,
    setSelectionRange(start, end) {
      this.selectionStart = start;
      this.selectionEnd = end;
    },
  };
  window.BOQUtils.formatNumberInputElementLive(liveInput);
  equal(liveInput.value, "1,234", "live input element receives separators");
  equal(liveInput.selectionStart, 5, "live input caret follows separators");
  equal(
    window.BOQUtils.parseNumberInput("1,234,567.5"),
    1234567.5,
    "comma financial input parsing",
  );

  const reorderedItems = window.BOQUtils.reorderItemsWithinCategory(
    [
      { id: "first", category: "Network" },
      { id: "second", category: "Network" },
      { id: "third", category: "Services" },
    ],
    "second",
    "first",
    "before",
  );
  equal(reorderedItems.changed, true, "same-category reorder applied");
  equal(
    reorderedItems.items.map((item) => item.id).join(","),
    "second,first,third",
    "items reordered around drop target",
  );
  const crossCategoryReorder = window.BOQUtils.reorderItemsWithinCategory(
    reorderedItems.items,
    "third",
    "first",
    "before",
  );
  equal(
    crossCategoryReorder.changed,
    false,
    "cross-category drop does not change item category",
  );
  const reorderedCategories = window.BOQUtils.reorderValues(
    ["Network", "Services", "Other"],
    "Other",
    "Network",
    "before",
  );
  equal(reorderedCategories.changed, true, "category reorder applied");
  equal(
    reorderedCategories.values.join(","),
    "Other,Network,Services",
    "category placed around drop target",
  );

  store.saveSettings({ ...store.getSettings(), numberFormat: "dot" });
  equal(window.BOQUtils.formatCurrency(1234.5, "USD", 2), "$1.234,50", "dot number format");
  equal(window.BOQUtils.formatPercent(12.5), "12,5%", "dot percentage format");
  equal(
    window.BOQUtils.formatCurrencyParts(1234567, "IDR", undefined, "comma")
      .value,
    "1,234,567",
    "explicit snapshot number format",
  );
  equal(
    window.BOQUtils.formatNumberInput(1234567.5),
    "1.234.567,5",
    "dot financial input format",
  );
  equal(
    window.BOQUtils.formatNumberInputLive("1234567,5"),
    "1.234.567,5",
    "dot financial input formats while typing",
  );
  equal(
    window.BOQUtils.parseNumberInput("1.234.567,5"),
    1234567.5,
    "dot financial input parsing",
  );
  equal(
    window.BOQUtils.numberInputEditingValue(1234567.5),
    "1234567,5",
    "localized financial editing value",
  );
  equal(
    JSON.stringify(window.BOQUtils.collectUniqueTextValues(
      ["Each", "Lot"],
      ["Box", "each", "Pack"],
      "Crate",
    )),
    JSON.stringify(["Each", "Lot", "Box", "Pack", "Crate"]),
    "dynamic option values remain complete and unique",
  );
  equal(
    window.BOQUtils.matchesSearchQuery(
      "BOQ-260836 Additional Floor Socket Ayana Resort Bali",
      "2608 floor ayana",
    ),
    true,
    "search combines partial tokens from different fields",
  );
  equal(
    window.BOQUtils.matchesSearchQuery(
      "PT Perkom Indah Murni",
      "mur perk ind",
    ),
    true,
    "search tokens can match in any order and position",
  );
  equal(
    window.BOQUtils.matchesSearchQuery(
      "UPS Vertiv Liebert",
      "vert router",
    ),
    false,
    "every search token must match",
  );

  store.saveSettings({ ...store.getSettings(), numberFormat: "space" });
  equal(window.BOQUtils.formatCurrency(1234.5, "USD", 2), "$1 234,50", "space number format");
  equal(
    window.BOQUtils.formatNumberInput(1234567.5),
    "1 234 567,5",
    "space financial input format",
  );
  equal(
    window.BOQUtils.formatNumberInputLive("1234567,5"),
    "1 234 567,5",
    "space financial input formats while typing",
  );
  equal(
    window.BOQUtils.parseNumberInput("1 234 567,5"),
    1234567.5,
    "space financial input parsing",
  );

  store.applyState({
    collections: {
      boqs: [{
        id: "linked-boq",
        number: "OLD-001",
        projectId: "legacy-project",
        projectName: "",
        status: "Draft",
        items: [],
      }],
      projects: [{ id: "legacy-project", name: "Linked Project" }],
      products: [],
      customers: [],
    },
    meta: { clientUpdatedAt: 1735689600000 },
  }, { silent: true });
  equal(
    store.list("boqs")[0].projectName,
    "Linked Project",
    "linked project name migrated into BOQ",
  );
  equal(
    store.list("boqs")[0].projectId,
    undefined,
    "linked project id removed",
  );
  equal(store.list("projects").length, 0, "linked project collection removed");

  store.applyState({
    project: "Single Project Backup",
    data: [{
      name: "Installation",
      qty: 1,
      unit: "Lot",
      price: 50000,
      margin: 20,
      category: "Services",
    }],
    commission: 2000,
    categoryOrder: ["Services"],
  }, { silent: true });
  equal(store.list("projects").length, 0, "single-project has no project record");
  equal(
    store.list("boqs")[0].projectName,
    "Single Project Backup",
    "single-project restore project",
  );
  equal(store.list("boqs")[0].commission, 2000, "single-project restore commission");

  store.setUser("migration-user");
  store.applyState({
    collections: {
      boqs: [{
      id: "existing-boq",
      number: "OLD-002",
      projectName: "Cloud Project",
      status: "Draft",
      items: [],
      source: "imported",
      updatedAt: "2025-02-15T00:00:00.000Z",
      createdAt: "2025-02-15T00:00:00.000Z",
      }],
      products: [],
      customers: [],
    },
    settings: store.getSettings(),
    meta: { existingBoqMigrationVersion: 0 },
  }, { silent: true });
  const migrated = store.migrateExistingBoqs({
    silent: true,
    cloudCreatedAt: "2024-12-01T08:30:00.000Z",
    cloudUpdatedAt: "2025-03-01T10:00:00.000Z",
  });
  const migratedBoq = store.list("boqs")[0];
  equal(migrated, true, "existing BOQ migration applied");
  equal(migratedBoq.status, "Issued", "existing BOQ marked issued");
  equal(
    migratedBoq.createdAt,
    "2024-12-01T08:30:00.000Z",
    "imported BOQ uses cloud creation timestamp",
  );
  equal(
    migratedBoq.updatedAt,
    "2025-02-15T00:00:00.000Z",
    "BOQ update timestamp preserved",
  );
  equal(
    store.getMeta().existingBoqMigrationVersion,
    1,
    "existing BOQ migration version stored",
  );
  equal(
    store.migrateExistingBoqs({ silent: true }),
    false,
    "existing BOQ migration only runs once",
  );
  store.saveSettings({
    ...store.getSettings(),
    numberingFormat: "BOQ-{YYYY}-{NNN}",
  });
  store.applyState({
    collections: {
      boqs: [{
        id: "february-second",
        number: "OLD-003",
        projectName: "February Second",
        status: "Issued",
        items: [],
        createdAt: "2025-02-20T08:00:00.000Z",
        updatedAt: "2025-03-02T08:00:00.000Z",
      }, migratedBoq, {
        id: "february-first",
        number: "OLD-001",
        projectName: "February First",
        status: "Issued",
        items: [],
        createdAt: "2025-02-01T08:00:00.000Z",
        updatedAt: "2025-02-03T08:00:00.000Z",
      }],
      products: [],
      customers: [],
    },
    settings: store.getSettings(),
    meta: { ...store.getMeta(), boqNumberingMigrationVersion: 0 },
  }, { silent: true });
  equal(
    store.migrateBoqNumbers({ silent: true }),
    true,
    "existing BOQ numbers migrated",
  );
  const renumberedBoqs = store.list("boqs");
  equal(
    renumberedBoqs.find((record) => record.id === "existing-boq").number,
    "BOQ-241201",
    "December BOQ sequence starts at one",
  );
  equal(
    renumberedBoqs.find((record) => record.id === "february-first").number,
    "BOQ-250201",
    "first February BOQ numbered from creation date",
  );
  equal(
    renumberedBoqs.find((record) => record.id === "february-second").number,
    "BOQ-250202",
    "second February BOQ increments monthly sequence",
  );
  equal(
    renumberedBoqs.find((record) => record.id === "february-second").updatedAt,
    "2025-03-02T08:00:00.000Z",
    "renumbering preserves update timestamp",
  );
  equal(
    store.getSettings().numberingFormat,
    "BOQ-{YY}{MM}{NN}",
    "new BOQ numbering format saved",
  );
  equal(
    store.getMeta().boqNumberingMigrationVersion,
    1,
    "BOQ numbering migration version stored",
  );
  equal(
    store.migrateBoqNumbers({ silent: true }),
    false,
    "BOQ numbering migration only runs once",
  );
  store.applyState({
    collections: {
      products: [{
        id: "imported-product",
        sku: "SKU-001",
        name: "Imported Product",
        defaultMargin: 30.004093327875562,
        description: "Legacy description",
        source: "imported",
      }, {
        id: "manual-product",
        sku: "PN-002",
        name: "Manual Product",
      }],
      boqs: [{
        ...migratedBoq,
        items: [{
          id: "legacy-item",
          sku: "SKU-001",
          item: "Imported Product",
        }],
      }],
      customers: [],
    },
    settings: store.getSettings(),
    meta: {
      ...store.getMeta(),
      partNumberMigrationVersion: 0,
      productMarginMigrationVersion: 0,
    },
  }, { silent: true });
  equal(
    store.migrateLegacyPartNumbers({ silent: true }),
    true,
    "legacy part number migration applied",
  );
  equal(
    store.migrateProductMargins({ silent: true }),
    true,
    "product margin precision migration applied",
  );
  const migratedProducts = store.list("products");
  equal(migratedProducts[0].defaultMargin, 30, "product margin rounded");
  equal(
    store.exportState().collections.products[0].defaultMargin,
    30,
    "rounded product margin retained in memory state",
  );
  equal(
    store.getMeta().productMarginMigrationVersion,
    1,
    "product margin migration version stored",
  );
  equal(
    store.migrateProductMargins({ silent: true }),
    false,
    "product margin migration is idempotent",
  );
  equal(migratedProducts[0].sku, "", "imported part number cleared");
  equal(
    migratedProducts[0].description,
    undefined,
    "product description removed",
  );
  equal(migratedProducts[1].sku, "", "manual part number cleared");
  equal(store.list("boqs")[0].items[0].sku, "", "BOQ part number cleared");
  equal(
    store.getMeta().partNumberMigrationVersion,
    1,
    "part number migration version stored",
  );
  equal(
    store.migrateLegacyPartNumbers({ silent: true }),
    false,
    "part number migration only runs once",
  );
  const boqBeforeBackfill = store.list("boqs")[0];
  store.save("boqs", {
    ...boqBeforeBackfill,
    items: [
      ...boqBeforeBackfill.items,
      {
        id: "custom-part-number-item",
        sku: "CUSTOM-001",
        item: "Imported Product",
      },
    ],
  });
  const beforeBackfillUpdatedAt = store.list("boqs")[0].updatedAt;
  store.save("products", { ...migratedProducts[0], sku: "PN-100" });
  equal(
    store.backfillBoqPartNumbers({ silent: true }),
    true,
    "product part number backfilled to existing BOQ",
  );
  equal(
    store.list("boqs")[0].items[0].sku,
    "PN-100",
    "existing BOQ receives product part number",
  );
  equal(
    store.list("boqs")[0].items[1].sku,
    "CUSTOM-001",
    "existing BOQ part number is not overwritten",
  );
  equal(
    store.list("boqs")[0].updatedAt,
    beforeBackfillUpdatedAt,
    "part number backfill preserves BOQ update timestamp",
  );
  equal(
    store.backfillBoqPartNumbers({ silent: true }),
    false,
    "part number backfill is idempotent",
  );
  const updatedBoq = store.save("boqs", {
    ...migratedBoq,
    projectName: "Cloud Project Updated",
  });
  equal(
    updatedBoq.createdAt,
    "2024-12-01T08:30:00.000Z",
    "BOQ creation timestamp preserved on update",
  );

  store.setUser("revision-user");
  store.applyState({
    collections: {
      boqs: [{
      id: "alpha-rev-2",
      number: "BOQ-250203",
      projectName: "Project Alpha - Revision 2",
      customerId: "customer-alpha",
      customerName: "Alpha Ltd",
      status: "Issued",
      items: [{ item: "Revision 2 item", qty: 1, unitCogs: 300 }],
      createdAt: "2025-02-03T08:00:00.000Z",
      updatedAt: "2025-02-04T08:00:00.000Z",
    }, {
      id: "alpha-base",
      number: "BOQ-250201",
      projectName: "Project Alpha",
      customerId: "customer-alpha",
      customerName: "Alpha Ltd",
      status: "Issued",
      items: [{ item: "Original item", qty: 1, unitCogs: 100 }],
      createdAt: "2025-02-01T08:00:00.000Z",
      updatedAt: "2025-02-01T09:00:00.000Z",
    }, {
      id: "alpha-rev-1",
      number: "BOQ-250202",
      projectName: "Project Alpha Rev1",
      status: "Issued",
      items: [{ item: "Revision 1 item", qty: 1, unitCogs: 200 }],
      createdAt: "2025-02-02T08:00:00.000Z",
      updatedAt: "2025-02-02T09:00:00.000Z",
    }, {
      id: "standalone",
      number: "BOQ-250204",
      projectName: "Standalone Project",
      status: "Issued",
      items: [],
      createdAt: "2025-02-05T08:00:00.000Z",
      updatedAt: "2025-02-05T09:00:00.000Z",
      }],
      products: [],
      customers: [],
    },
    settings: store.getSettings(),
    meta: { boqRevisionMigrationVersion: 0 },
  }, { silent: true });
  store.setCurrentBoqId("alpha-rev-2");
  equal(
    store.migrateBoqRevisions({ silent: true }),
    true,
    "BOQ revision migration applied",
  );
  const revisionBoqs = store.list("boqs");
  equal(revisionBoqs.length, 2, "legacy revision BOQs grouped");
  const migratedRevisions = revisionBoqs.find((boq) =>
    boq.id === "alpha-base"
  );
  equal(migratedRevisions.projectName, "Project Alpha", "revision suffix removed");
  equal(migratedRevisions.number, "BOQ-250201", "base BOQ number retained");
  equal(
    store.get("boqs", "alpha-rev-2").id,
    "alpha-base",
    "legacy revision link resolves to grouped BOQ",
  );
  equal(
    store.getCurrentBoqId(),
    "alpha-base",
    "current BOQ link updated after revision grouping",
  );
  equal(migratedRevisions.revisions.length, 3, "revision snapshots retained");
  equal(
    migratedRevisions.revisions.map((revision) => revision.label).join(","),
    "R00,R01,R02",
    "legacy revision labels mapped",
  );
  equal(
    migratedRevisions.revisions[1].document.items[0].item,
    "Revision 1 item",
    "historical revision data retained",
  );
  equal(
    revisionBoqs.find((boq) => boq.id === "standalone").revisions[0].label,
    "R00",
    "existing issued BOQ receives baseline revision",
  );
  equal(
    store.migrateBoqRevisions({ silent: true }),
    false,
    "BOQ revision migration only runs once",
  );

  let lockedSaveFailed = false;
  try {
    store.saveBoqDraft({ ...migratedRevisions, projectName: "Not allowed" });
  } catch (_error) {
    lockedSaveFailed = true;
  }
  equal(lockedSaveFailed, true, "issued revision cannot be edited directly");
  const prepareTimestamp = store.getMeta().clientUpdatedAt;
  const revisionDraft = store.prepareRevisionDraft(
    "alpha-base",
    undefined,
    new Date(2026, 7, 21, 10, 30),
  );
  equal(revisionDraft.workingRevision, 3, "next revision draft created");
  equal(
    revisionDraft.date,
    "2026-08-21",
    "creating a revision refreshes the document date",
  );
  equal(
    revisionDraft.validUntil,
    "2026-09-20",
    "creating a revision refreshes validity from commercial defaults",
  );
  const sourcedRevisionDraft = store.prepareRevisionDraft(
    "alpha-base",
    1,
    new Date(2026, 7, 21, 10, 30),
  );
  equal(
    sourcedRevisionDraft.date,
    "2026-08-21",
    "using an issued revision as draft refreshes the document date",
  );
  equal(
    sourcedRevisionDraft.validUntil,
    "2026-09-20",
    "using an issued revision as draft refreshes validity",
  );
  equal(
    store.get("boqs", "alpha-base").workingRevision,
    null,
    "prepared revision is not stored before Save BOQ",
  );
  equal(
    store.getMeta().clientUpdatedAt,
    prepareTimestamp,
    "preparing a revision does not trigger synchronization",
  );
  equal(
    store.revisionHistory("alpha-base").length,
    3,
    "an unsaved revision draft is excluded from revision history",
  );
  const draftRegisterView = store.registerBoqView(revisionDraft);
  equal(draftRegisterView.status, "Draft", "register shows revision draft status");
  equal(
    draftRegisterView.displayRevisionNumber,
    3,
    "register shows working revision number",
  );
  const savedRevisionDraft = store.saveBoqDraft({
    ...revisionDraft,
    projectName: "Project Alpha Updated",
    date: revisionDraft.date || "2025-02-06",
    items: revisionDraft.items.map((item) => ({
      ...item,
      unit: item.unit || "Each",
      margin: Number(item.margin || 0),
    })),
  });
  equal(savedRevisionDraft.status, "Issued", "parent remains issued during draft");
  equal(
    store.get("boqs", "alpha-base").workingRevision,
    3,
    "Save BOQ persists the prepared revision",
  );
  equal(savedRevisionDraft.hasDraftChanges, true, "draft changes tracked");
  equal(savedRevisionDraft.revisions.length, 3, "draft save creates no snapshot");
  const savedDraftHistory = store.revisionHistory("alpha-base");
  equal(
    savedDraftHistory.length,
    4,
    "a saved revision draft is included in revision history",
  );
  equal(
    savedDraftHistory.at(-1).state,
    "Draft",
    "saved revision history entry is marked as draft",
  );
  equal(
    savedDraftHistory.at(-1).document.projectName,
    "Project Alpha Updated",
    "saved revision history entry uses the saved draft document",
  );
  equal(
    store.issuedBoqView(savedRevisionDraft).projectName,
    "Project Alpha",
    "register view remains on latest issued revision",
  );
  const issuedRevision = store.issueBoq(savedRevisionDraft, {
    note: "Updated scope",
    companySettings: { companyName: "Example Company" },
  });
  equal(issuedRevision.revisions.length, 4, "new issued revision added");
  equal(issuedRevision.revisions[3].label, "R03", "new revision label");
  equal(issuedRevision.workingRevision, null, "issued revision locked");
  const issuedRegisterView = store.registerBoqView(issuedRevision);
  equal(issuedRegisterView.status, "Issued", "register restores issued status");
  equal(
    issuedRegisterView.displayRevisionNumber,
    3,
    "register shows issued revision number",
  );
  const voidedRevision = store.voidLatestRevision(
    "alpha-base",
    "Issued with incorrect scope",
  );
  equal(voidedRevision.activeRevisionNumber, 2, "previous revision reactivated");
  equal(voidedRevision.revisions[3].state, "Voided", "latest revision voided");
  equal(
    store.voidLatestRevision("alpha-base", "Cannot void an older revision"),
    null,
    "older revision cannot be voided after a later revision",
  );
  const nextDraft = store.createRevisionDraft("alpha-base", 0);
  equal(nextDraft.workingRevision, 4, "voided revision number is not reused");
  equal(
    nextDraft.items[0].item,
    "Original item",
    "draft can be based on an earlier issued revision",
  );
  const discardedDraft = store.discardBoqDraft("alpha-base");
  equal(discardedDraft.workingRevision, null, "draft revision discarded");
  equal(discardedDraft.activeRevisionNumber, 2, "active revision restored");

  const firstDraft = store.saveBoqDraft({
    id: "first-issue",
    number: "BOQ-250205",
    projectName: "First Issue",
    status: "Draft",
    date: "2025-02-05",
    items: [{
      id: "first-issue-item",
      item: "First issue item",
      qty: 1,
      unit: "Each",
      unitCogs: 100,
      margin: 20,
    }],
  });
  const firstIssue = store.issueBoq(firstDraft);
  equal(firstIssue.revisions[0].label, "R00", "first issue starts at R00");
  equal(store.remove("boqs", "first-issue"), false, "issued BOQ cannot be deleted");
  const voidedFirstIssue = store.voidLatestRevision(
    "first-issue",
    "First issue withdrawn",
  );
  equal(voidedFirstIssue.status, "Draft", "voided R00 returns BOQ to draft");
  equal(voidedFirstIssue.workingRevision, 1, "next draft advances to R01");
  const discardedAfterVoid = store.discardBoqDraft("first-issue");
  equal(
    discardedAfterVoid.revisions[0].state,
    "Voided",
    "discarding draft preserves voided audit record",
  );
  equal(discardedAfterVoid.workingRevision, null, "numbered draft removed");
});

Deno.test("marks valid drafts as issued exactly once", () => {
  const store = window.BOQStore;
  store.setUser("mark-issued-user");

  const draft = store.saveBoqDraft({
    id: "mark-issued-boq",
    number: "BOQ-260801",
    projectName: "Mark Issued Project",
    status: "Draft",
    date: "2026-08-14",
    items: [{
      id: "mark-issued-item",
      item: "Managed service",
      qty: 2,
      unit: "Month",
      unitCogs: 100,
      margin: 20,
    }],
  });
  equal(
    store.registerBoqView(draft).displayRevisionNumber,
    0,
    "draft without a revision number displays R00 in the register",
  );
  equal(
    store.registerBoqView({
      ...draft,
      status: "Issued",
      revisions: [],
      activeRevisionNumber: null,
      workingRevision: null,
    }).displayRevisionNumber,
    0,
    "issued BOQ without a revision number displays R00 in the register",
  );
  equal(
    store.validateBoqForIssue(draft).valid,
    true,
    "valid draft passes issue validation",
  );

  const issued = store.issueBoq(draft, { note: "Initial issue" });
  equal(issued.status, "Issued", "draft status becomes issued");
  equal(issued.revisions.length, 1, "initial issue creates one snapshot");
  equal(issued.revisions[0].label, "R00", "initial issue uses R00");
  equal(issued.workingRevision, null, "issued BOQ is locked");

  let duplicateFailed = false;
  try {
    store.issueBoq(issued);
  } catch (_error) {
    duplicateFailed = true;
  }
  equal(duplicateFailed, true, "duplicate issue action is rejected");
  equal(
    store.get("boqs", issued.id).revisions.length,
    1,
    "duplicate action creates no extra snapshot",
  );

  const revisionDraft = store.prepareRevisionDraft(issued.id);
  equal(
    store.get("boqs", issued.id).workingRevision,
    null,
    "unsaved revision remains local before direct issue",
  );
  const revised = store.issueBoq({
    ...revisionDraft,
    items: revisionDraft.items.map((item) => ({ ...item, qty: 3 })),
  });
  equal(revised.revisions.length, 2, "revision draft creates one new snapshot");
  equal(revised.revisions[1].label, "R01", "revision draft issues as R01");
  equal(
    store.get("boqs", issued.id).workingRevision,
    null,
    "direct issue stores no intermediate draft",
  );

  const invalidDraft = store.saveBoqDraft({
    id: "invalid-issued-boq",
    number: "BOQ-260802",
    projectName: "Invalid Issue",
    status: "Draft",
    date: "2026-08-14",
    items: [{
      id: "invalid-issued-item",
      item: "",
      qty: 0,
      unit: "Each",
      unitCogs: 100,
      margin: 20,
    }],
  });
  const validation = store.validateBoqForIssue(invalidDraft);
  equal(validation.valid, false, "invalid item blocks issue validation");
  equal(validation.errors[0].field, "item", "invalid item is identified");

  let validationFailed = false;
  try {
    store.issueBoq(invalidDraft);
  } catch (_error) {
    validationFailed = true;
  }
  equal(validationFailed, true, "invalid draft cannot be issued");
  equal(
    store.get("boqs", invalidDraft.id).status,
    "Draft",
    "validation failure preserves draft status",
  );
  equal(
    store.get("boqs", invalidDraft.id).revisions.length,
    0,
    "validation failure creates no snapshot",
  );
});

Deno.test("keeps supporting materials separate and revision-specific", () => {
  const store = window.BOQStore;
  store.setUser("supporting-material-user");
  const initialMaterials = [{
    id: "support-cable-tie",
    sku: "CT-200",
    item: "Cable tie 200 mm",
    qty: 20,
    unit: "pcs",
    notes: "Black",
  }];
  const draft = store.saveBoqDraft({
    id: "supporting-boq",
    number: "BOQ-260901",
    projectName: "Supporting Materials Project",
    status: "Draft",
    date: "2026-09-24",
    items: [{
      id: "main-item",
      item: "Network outlet",
      qty: 1,
      unit: "Each",
      unitCogs: 100,
      margin: 20,
    }],
    purchasing: store.purchasingWithDraft(null, initialMaterials, 0),
  });
  equal(
    store.purchasingItemsFor(draft)[0].item,
    "Cable tie 200 mm",
    "the initial BOQ draft must retain supporting materials",
  );

  const issuedR00 = store.issueBoq(draft);
  equal(issuedR00.purchasing.draft, null, "issuing must clear purchasing draft");
  equal(
    store.purchasingItemsFor(issuedR00, 0)[0].qty,
    20,
    "R00 must receive the draft purchasing list",
  );
  equal(
    "purchasing" in issuedR00.revisions[0].document,
    false,
    "customer revision document must exclude internal purchasing data",
  );

  const originalUpdatedAt = issuedR00.updatedAt;
  const adjustedR00 = store.savePurchasingMaterials("supporting-boq", [{
    ...initialMaterials[0],
    qty: 25,
  }]);
  equal(
    adjustedR00.updatedAt,
    originalUpdatedAt,
    "internal purchasing edits must preserve BOQ Updated date",
  );
  equal(
    store.purchasingItemsFor(adjustedR00, 0)[0].qty,
    25,
    "issued purchasing list must remain independently editable",
  );

  const preparedR01 = store.prepareRevisionDraft("supporting-boq", 0);
  equal(preparedR01.workingRevision, 1, "next revision draft must be R01");
  equal(
    store.purchasingItemsFor(preparedR01)[0].qty,
    25,
    "new revision must copy the selected revision purchasing list",
  );
  const savedR01 = store.saveBoqDraft({
    ...preparedR01,
    purchasing: store.purchasingWithDraft(preparedR01, [
      { ...initialMaterials[0], qty: 30 },
      {
        id: "support-label",
        sku: "",
        item: "Cable label",
        qty: 10,
        unit: "pcs",
        notes: "Numbered",
      },
    ], 1),
  });
  const issuedR01 = store.issueBoq(savedR01);
  equal(
    store.purchasingItemsFor(issuedR01, 1).length,
    2,
    "R01 must retain its own purchasing list",
  );
  equal(
    store.purchasingItemsFor(issuedR01, 0)[0].qty,
    25,
    "R00 purchasing history must remain unchanged",
  );

  const voidedR01 = store.voidLatestRevision(
    "supporting-boq",
    "Customer withdrew the revision",
  );
  equal(voidedR01.activeRevisionNumber, 0, "void must reactivate R00");
  equal(
    store.purchasingItemsFor(voidedR01)[0].qty,
    25,
    "active purchasing data must follow the reactivated revision",
  );
  equal(
    store.purchasingItemsFor(voidedR01, 1).length,
    2,
    "voided revision purchasing history must be retained",
  );
  equal(
    store.savePurchasingMaterials("supporting-boq", [{
      item: "Invalid material",
      qty: 0,
      unit: "",
    }]),
    null,
    "invalid supporting materials must not be persisted",
  );

  const invalidDraft = store.saveBoqDraft({
    id: "invalid-supporting-issue",
    number: "BOQ-260902",
    projectName: "Invalid Supporting Material",
    status: "Draft",
    date: "2026-09-24",
    items: [{
      id: "valid-main-item",
      item: "Main item",
      qty: 1,
      unit: "Each",
      unitCogs: 100,
      margin: 20,
    }],
    purchasing: store.purchasingWithDraft(null, [{
      id: "invalid-support-item",
      item: "",
      qty: 0,
      unit: "",
    }], 0),
  });
  let invalidIssueRejected = false;
  try {
    store.issueBoq(invalidDraft);
  } catch (error) {
    invalidIssueRejected = error.message.includes("supporting material");
  }
  equal(
    invalidIssueRejected,
    true,
    "issuing must reject an invalid internal purchasing list",
  );
});

Deno.test("marks an issued BOQ as won without changing its revision", () => {
  const store = window.BOQStore;
  store.setUser("mark-won-user");
  const draft = store.saveBoqDraft({
    id: "mark-won-boq",
    number: "BOQ-260803",
    projectName: "Customer PO Project",
    status: "Draft",
    date: "2026-08-26",
    items: [{
      id: "mark-won-item",
      item: "Managed service",
      qty: 1,
      unit: "Lot",
      unitCogs: 100,
      margin: 20,
    }],
  });
  equal(
    store.markBoqWon(draft.id, { customerPoNumber: "PO-DRAFT" }),
    null,
    "draft BOQ cannot be marked won",
  );
  const issued = store.issueBoq(draft, { note: "Initial issue" });
  const issuedRevision = JSON.stringify(issued.revisions[0]);
  equal(
    store.markBoqWon(issued.id, { customerPoNumber: "" }),
    null,
    "customer PO number is required",
  );
  const won = store.markBoqWon(
    issued.id,
    {
      customerPoNumber: "  PO-CUSTOMER-001  ",
      currentDate: new Date("2026-08-26T08:30:00.000Z"),
    },
  );
  equal(won.status, "Won", "issued BOQ becomes won");
  equal(won.wonAt, "2026-08-26T08:30:00.000Z", "won timestamp is stored");
  equal(
    won.customerPoNumber,
    "PO-CUSTOMER-001",
    "customer PO number is trimmed and stored",
  );
  equal(won.revisions.length, 1, "won transition creates no revision");
  equal(
    JSON.stringify(won.revisions[0]),
    issuedRevision,
    "issued revision snapshot remains unchanged",
  );
  equal(
    won.revisions[0].document.status,
    "Issued",
    "customer revision remains an issued document",
  );
  equal(
    store.registerBoqView(won).status,
    "Won",
    "register exposes the won status",
  );
  equal(
    store.prepareRevisionDraft(won.id),
    null,
    "won BOQ cannot create a revision",
  );
  equal(
    store.markBoqWon(won.id, { customerPoNumber: "PO-CUSTOMER-001" }),
    null,
    "won transition is idempotent",
  );
  equal(
    store.voidLatestRevision(won.id, "Not allowed while won"),
    null,
    "won BOQ revision cannot be voided",
  );

  equal(
    store.updateBoqCustomerPoNumber(won.id, ""),
    null,
    "empty customer PO update is rejected",
  );
  const updatedWon = store.updateBoqCustomerPoNumber(
    won.id,
    "PO-CUSTOMER-002",
  );
  equal(
    updatedWon.customerPoNumber,
    "PO-CUSTOMER-002",
    "customer PO can be corrected while won",
  );
  equal(
    JSON.stringify(updatedWon.revisions[0]),
    issuedRevision,
    "editing customer PO does not change the issued revision",
  );

  const reverted = store.revertBoqToIssued(updatedWon.id);
  equal(reverted.status, "Issued", "won BOQ can return to issued");
  equal(reverted.wonAt, undefined, "reverting clears the won timestamp");
  equal(
    reverted.customerPoNumber,
    undefined,
    "reverting clears the customer PO number",
  );
  equal(
    JSON.stringify(reverted.revisions[0]),
    issuedRevision,
    "reverting does not change the issued revision",
  );
  equal(
    store.revertBoqToIssued(reverted.id),
    null,
    "issued BOQ cannot be reverted twice",
  );
  equal(
    Boolean(store.prepareRevisionDraft(reverted.id)),
    true,
    "reverted BOQ can create a revision again",
  );

  const legacyIssued = store.save("boqs", {
    id: "legacy-mark-won-boq",
    number: "BOQ-260804",
    projectName: "Legacy Customer PO",
    status: "Issued",
    date: "2026-08-26",
    items: [],
    revisions: [],
    workingRevision: null,
  });
  const legacyWon = store.markBoqWon(
    legacyIssued.id,
    {
      customerPoNumber: "PO-LEGACY-001",
      currentDate: new Date("2026-08-26T09:00:00.000Z"),
    },
  );
  equal(legacyWon.status, "Won", "legacy issued BOQ can become won");
  equal(
    legacyWon.revisions.length,
    1,
    "legacy issued BOQ receives an R00 baseline before becoming won",
  );
});

Deno.test("creates a revision draft for a legacy sent BOQ", () => {
  const store = window.BOQStore;
  const userId = "legacy-revision-draft-user";
  const createdAt = "2026-08-01T08:00:00.000Z";
  const updatedAt = "2026-08-02T09:00:00.000Z";
  store.setUser(userId);
  store.applyState({
    collections: {
      boqs: [{
        id: "legacy-sent-boq",
        number: "BOQ-260801",
        projectName: "Legacy Sent Project",
        customerId: "",
        customerName: "",
        status: "Sent",
        items: [{
          id: "legacy-item",
          item: "Legacy item",
          qty: 1,
          unitCogs: 100,
        }],
        createdAt,
        updatedAt,
        revisions: [],
      }],
      products: [],
      customers: [],
    },
    settings: store.getSettings(),
    meta: {
      schemaVersion: 5,
      boqRevisionMigrationVersion: 3,
      clientUpdatedAt: Date.parse(updatedAt),
    },
  }, { silent: true });

  const draft = store.createRevisionDraft("legacy-sent-boq");
  equal(Boolean(draft), true, "legacy revision draft created");
  equal(draft.status, "Issued", "legacy Sent status normalized to Issued");
  equal(draft.revisions.length, 1, "legacy R00 baseline created once");
  equal(draft.revisions[0].label, "R00", "legacy baseline labeled R00");
  equal(draft.revisions[0].state, "Issued", "legacy revision state normalized");
  equal(draft.activeRevisionNumber, 0, "legacy R00 remains active");
  equal(draft.workingRevision, 1, "new revision draft starts at R01");
  equal(draft.items[0].item, "Legacy item", "legacy BOQ content preserved");
  equal(
    store.createRevisionDraft("legacy-sent-boq"),
    null,
    "existing revision draft is not duplicated",
  );
  equal(store.list("boqs").length, 1, "legacy BOQ remains a single record");
});

Deno.test("keeps workspace edits in memory when localStorage rejects state writes", () => {
  const originalStorage = globalThis.localStorage;
  class QuotaStorage extends MemoryStorage {
    setItem(key, value) {
      if (/boq-manager-v2:quota-user:(boqs|products|customers|settings|meta)/.test(
        String(key),
      )) {
        const error = new Error("Storage quota exceeded");
        error.name = "QuotaExceededError";
        throw error;
      }
      super.setItem(key, value);
    }
  }
  const quotaStorage = new QuotaStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: quotaStorage,
    configurable: true,
  });
  try {
    const store = window.BOQStore;
    store.setUser("quota-user");
    store.save("products", {
      id: "quota-product",
      name: "Cached product",
      unit: "Each",
      defaultCogs: 125000,
      defaultMargin: 20,
      status: "Active",
    });
    equal(store.list("products").length, 1, "memory state remains writable");
    equal(
      quotaStorage.getItem("boq-manager-v2:quota-user:products"),
      null,
      "workspace collection is not written to localStorage",
    );
  } finally {
    Object.defineProperty(globalThis, "localStorage", {
      value: originalStorage,
      configurable: true,
    });
  }
});
