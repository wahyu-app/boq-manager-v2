const source = await Deno.readTextFile(
  new URL("../js/boq.js", import.meta.url),
);

function equal(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${expected}, received ${actual}`);
  }
}

function supportingDragFixture(mobile) {
  const listeners = new Map();
  const frames = new Map();
  const drops = [];
  const rowHeight = mobile ? 160 : 36;
  const headerHeight = mobile ? 0 : 34;
  const listHeight = 8 * rowHeight + headerHeight;
  const tableHeight = headerHeight + 2 * rowHeight;
  const scroll = (max) => ({
    top: max,
    get scrollTop() {
      return this.top;
    },
    set scrollTop(value) {
      this.top = Math.min(max, Math.max(0, value));
    },
  });
  const page = scroll(mobile ? listHeight - 232 : 0);
  const list = Object.assign(scroll(mobile ? 0 : listHeight - tableHeight), {
    clientWidth: 300,
    clientHeight: mobile ? listHeight : tableHeight,
    getBoundingClientRect: () => ({ left: 10, top: 200 - page.scrollTop }),
    contains: (target) => rows.includes(target),
    closest: () => null,
    querySelector: () => ({ getBoundingClientRect: () => ({ bottom: 234 }) }),
  });
  const rows = Array.from({ length: 8 }, (_, index) => {
    const classes = new Set();
    return {
      isConnected: true,
      dataset: { supportingId: String(index + 1) },
      classes,
      classList: {
        add: (name) => classes.add(name),
        remove: (...names) => {
          names.forEach((name) => classes.delete(name));
        },
      },
      getBoundingClientRect() {
        const top = list.getBoundingClientRect().top + headerHeight +
          index * rowHeight - list.scrollTop;
        return { top, bottom: top + rowHeight, height: rowHeight };
      },
      closest: () => mobile ? null : list,
    };
  });
  const last = rows.at(-1);
  const handle = {
    dataset: last.dataset,
    captured: false,
    setPointerCapture() {
      this.captured = true;
    },
    hasPointerCapture() {
      return this.captured;
    },
    releasePointerCapture() {
      this.captured = false;
    },
    closest: () => last,
  };

  const document = {
    scrollingElement: page,
    elementFromPoint(_x, y) {
      if (y < 140 || (mobile && y >= 432)) return null;
      // The desktop scroll surface can intercept hit-testing during a drag.
      if (!mobile) return list;
      const target = rows.find((row) => {
        const { top, bottom } = row.getBoundingClientRect();
        return y >= top && y < bottom;
      });
      return target && { closest: () => target };
    },
  };
  let frameId = 0;
  const bindings = {
    document,
    window: { innerWidth: 400, innerHeight: 500 },
    editor: {
      addEventListener: (type, listener) => listeners.set(type, listener),
    },
    pageHeader: { getBoundingClientRect: () => ({ bottom: 140 }) },
    mobileSaveBar: {
      getBoundingClientRect: () => ({ height: mobile ? 68 : 0, top: 432 }),
    },
    supportingBody: { rows },
    supportingMobile: mobile ? list : null,
    supportingReorderMode: true,
    canEditSupportingMaterials: () => true,
    requestAnimationFrame: (callback) =>
      frames.set(++frameId, callback) && frameId,
    cancelAnimationFrame: (id) => frames.delete(id),
    reorderSupportingMaterial: (...args) => drops.push(args.join(" ")),
  };
  const helpersStart = source.indexOf("  function clearSupportingDrag()");
  const helpersEnd = source.indexOf("  function applySupportingReorderState()");
  const scrollConstants = source.match(
    /^  const dragScroll(?:Edge|Step) = .*;$/gm,
  );
  const eventsStart = source.lastIndexOf(
    '  editor.addEventListener("pointerdown"',
    source.indexOf(
      'const handle = event.target.closest("[data-supporting-drag-handle]");',
    ),
  );
  const eventsEnd = source.indexOf(
    '  editor.addEventListener("keydown"',
    eventsStart,
  );
  new Function(
    ...Object.keys(bindings),
    `let supportingDrag = null;
    ${scrollConstants.join("\n")}
    ${source.slice(helpersStart, helpersEnd)}
    ${source.slice(eventsStart, eventsEnd)}`,
  )(...Object.values(bindings));

  return {
    frames,
    rows,
    drops,
    list,
    page,
    handle,
    send(type, y) {
      listeners.get(type)({
        pointerId: 1,
        clientX: 20,
        clientY: y,
        button: 0,
        target: { closest: () => handle },
        preventDefault() {},
      });
    },
    frame() {
      const next = frames.entries().next().value;
      if (!next) return;
      const [id, callback] = next;
      frames.delete(id);
      callback();
    },
  };
}

for (const mobile of [false, true]) {
  Deno.test(`Supporting Materials scroll to the first row on ${mobile ? "mobile" : "desktop"}`, () => {
    const edge = mobile ? 135 : 225;
    const fixture = supportingDragFixture(mobile);
    const { frames, rows, drops, list, page, handle } = fixture;
    const scroll = mobile ? page : list;
    fixture.send("pointerdown", rows.at(-1).getBoundingClientRect().top + 12);
    const initial = scroll.scrollTop;
    fixture.send("pointermove", edge);
    equal(scroll.scrollTop, initial - 12, "one scroll step per pointer move");
    fixture.send("pointermove", edge);
    equal(scroll.scrollTop, initial - 24, "another pointer move scrolls again");
    equal(frames.size, 1, "only the indicator refresh is batched");
    fixture.frame();
    equal(
      scroll.scrollTop,
      initial - 24,
      "a stationary pointer does not scroll",
    );
    equal(frames.size, 0, "no continuous scroll is scheduled");
    fixture.send("pointermove", edge);
    fixture.send(mobile ? "pointercancel" : "lostpointercapture", edge);
    equal(frames.size, 0, "cancels the pending indicator refresh");
    equal(
      rows.some((row) => row.classes.size > 0),
      false,
      "clears the indicators",
    );
    equal(handle.captured, false, "releases the pointer");
    equal(drops.length, 0, "does not reorder a cancelled drag");

    fixture.send("pointerdown", rows.at(-1).getBoundingClientRect().top + 12);
    for (let i = 0; scroll.scrollTop && i < 200; i++) {
      fixture.send("pointermove", edge);
    }
    equal(
      scroll.scrollTop,
      mobile ? 60 : 0,
      "repeated moves reveal the top of the list",
    );
    fixture.frame();
    equal(
      rows[0].classes.has("drop-before"),
      true,
      "indicator follows the first row",
    );
    fixture.send("pointerup", edge);
    equal(drops.join(), "8 1 before", "reorders the last row before the first");
    equal(
      rows.some((row) => row.classes.size > 0),
      false,
      "clears indicators after dropping",
    );
  });
}
