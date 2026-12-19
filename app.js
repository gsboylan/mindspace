// @ts-check

(function () {
  "use strict";

  /**
   * @typedef {{kind: "tag", value: string} | {kind: "text", key: string, value: string}} Attribute
   */

  /**
   * @typedef {Object} Item
   * @property {string} id
   * @property {string} name
   * @property {string} description
   * @property {"live" | "archived"} state
   * @property {string} createdAt ISO 8601 timestamp
   * @property {string} [archivedAt] ISO 8601 timestamp, set when the item is archived
   * @property {Attribute[]} attributes
   */

  /** @type {Item[]} */
  const items = [];

  /** @type {string | null} */
  let pinnedItemId = null;

  /** @type {string | null} */
  let editingItemId = null;

  /** @type {Map<string, SVGCircleElement>} */
  const dotsById = new Map();

  /** @type {SVGCircleElement[]} */
  let pinnedRing = [];

  /** @type {SVGCircleElement[]} */
  let hoverRing = [];

  /** @type {HTMLElement | null} */
  let hoveredRow = null;

  /** @type {boolean} */
  let viewFitted = false;

  /** @type {Set<string>} */
  const selectedFilters = new Set();

  /** @type {Map<string, Set<string>>} */
  const selectedValues = new Map();

  /** @type {string | null} */
  let openValueFilter = null;

  /** @type {boolean} */
  let matchAll = false;

  /** @type {boolean} */
  let invertFilters = false;

  /** @type {Map<string, {hue: string, saturation: string, lightness: string}>} */
  const dotStyles = new Map();

  const STORAGE_KEY = "mindspace.items";
  const STORAGE_VERSION = 1;
  const DOT_RADIUS = 8;
  const DOT_MIN_DISTANCE = 8;
  /// Gap kept above and below a list row when it is scrolled into view
  const ROW_SCROLL_PADDING_PX = 8;
  /// Radius of the inner black band. Overlaps 0.5px over the dot edge so no seam shows.
  const DOT_RING_INNER_RADIUS = DOT_RADIUS + 0.5;
  const DOT_RING_INNER_WIDTH = 2;
  /// Radius of the middle band.
  const DOT_RING_MIDDLE_RADIUS = DOT_RADIUS + 2;
  const DOT_RING_MIDDLE_WIDTH = 2;
  /// Radius of the outer black band. Overlaps 0.5px under the middle band so no seam shows.
  const DOT_RING_OUTER_RADIUS = DOT_RADIUS + 3.25;
  const DOT_RING_OUTER_WIDTH = 1;
  /// How far each attribute initially pushes a point from the origin
  const ATTRIBUTE_DISTANCE = 300;
  /// How much of the distance from a dot's initial position should be closed each cycle
  const ANCHOR_PULL_PCT = 1.5;
  /// Target distance for two dots with nothing in common
  const DISSIMILARITY_SPREAD = 500;
  /// How strongly similarity draws dots together
  const SIMILARITY_SLOPE = 1.5;
  /// Number of spring force cycles to evaluate
  const LAYOUT_STEPS = 10;
  /// Number of separation passes to run each round.
  /// 1 is not enough to prevent dots from landing too close. Returns diminish after 2.
  const SEPARATION_PASS_LIMIT = 3;
  /// How much of the distance from the spring force destination should be closed each cycle
  const LAYOUT_PULL_PCT = 25;
  const HUE_START = 0;
  const HUE_WIDTH = 360;
  const SATURATION_MIN_PCT = 10;
  const SATURATION_MAX_PCT = 100;
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
  /// Public CounterAPI counter, does not require a token. Please be kind.
  const VIEW_COUNTER_URL =
    "https://api.counterapi.dev/v2/gsboylan/mindspace-page-views/up";

  const elements = {
    appViews: /** @type {HTMLElement} */ (document.getElementById("app-views")),
    form: /** @type {HTMLFormElement} */ (document.getElementById("item-form")),
    nameInput:
      /** @type {HTMLInputElement} */ (document.getElementById("item-name")),
    descriptionInput:
      /** @type {HTMLTextAreaElement} */ (document.getElementById(
        "item-description",
      )),
    tagsInput:
      /** @type {HTMLInputElement} */ (document.getElementById("item-tags")),
    tagsChips: /** @type {HTMLUListElement} */ (document.getElementById(
      "item-tags-chips",
    )),
    tagsGhost:
      /** @type {HTMLElement} */ (document.getElementById("item-tags-ghost")),
    tagsSuggestions:
      /** @type {HTMLDataListElement} */ (document.getElementById(
        "item-tags-suggestions",
      )),
    attributesInput: /** @type {HTMLInputElement} */ (document.getElementById(
      "item-attributes",
    )),
    attributesChips: /** @type {HTMLUListElement} */ (document.getElementById(
      "item-attributes-chips",
    )),
    attributesGhost: /** @type {HTMLElement} */ (document.getElementById(
      "item-attributes-ghost",
    )),
    formError:
      /** @type {HTMLElement} */ (document.getElementById("form-error")),
    attributeError:
      /** @type {HTMLElement} */ (document.getElementById("attribute-error")),
    itemList:
      /** @type {HTMLOListElement} */ (document.getElementById("item-list")),
    archiveSection: /** @type {HTMLDetailsElement} */ (document.getElementById(
      "archive-section",
    )),
    archiveSummary:
      /** @type {HTMLElement} */ (document.getElementById("archive-summary")),
    archiveList:
      /** @type {HTMLOListElement} */ (document.getElementById("archive-list")),
    sidebarScroll:
      /** @type {HTMLElement} */ (document.getElementById("sidebar-scroll")),
    listEmptyNote:
      /** @type {HTMLElement} */ (document.getElementById("list-empty")),
    clearItems:
      /** @type {HTMLButtonElement} */ (document.getElementById("clear-items")),
    importButton: /** @type {HTMLButtonElement} */ (document.getElementById(
      "import-items",
    )),
    importFile:
      /** @type {HTMLInputElement} */ (document.getElementById("import-file")),
    importError:
      /** @type {HTMLElement} */ (document.getElementById("import-error")),
    exportButton: /** @type {HTMLButtonElement} */ (document.getElementById(
      "export-items",
    )),
    spaceEmptyNote:
      /** @type {HTMLElement} */ (document.getElementById("space-empty")),
    space: /** @type {HTMLElement} */ (document.getElementById("space")),
    world: /** @type {SVGGElement} */ (/** @type {unknown} */ (document
      .getElementById("space-world"))),
    storageNotice:
      /** @type {HTMLElement} */ (document.getElementById("storage-notice")),
    storageNoticeDismiss:
      /** @type {HTMLButtonElement} */ (document.getElementById(
        "storage-notice-dismiss",
      )),
    viewChips:
      /** @type {HTMLElement} */ (document.getElementById("view-chips")),
    matchToggle: /** @type {HTMLElement} */ (document.getElementById(
      "match-toggle",
    )),
    filterInvert: /** @type {HTMLButtonElement} */ (document.getElementById(
      "filter-invert",
    )),
    valueMenu: /** @type {HTMLElement} */ (document.getElementById(
      "value-menu",
    )),
    valueMenuTitle: /** @type {HTMLElement} */ (document.getElementById(
      "value-menu-title",
    )),
    valueMenuValues: /** @type {HTMLElement} */ (document.getElementById(
      "value-menu-values",
    )),
    popup: /** @type {HTMLElement} */ (document.getElementById("item-popup")),
    popupClose: /** @type {HTMLButtonElement} */ (document.getElementById(
      "item-popup-close",
    )),
    popupName:
      /** @type {HTMLElement} */ (document.getElementById("item-popup-name")),
    popupDescription: /** @type {HTMLElement} */ (document.getElementById(
      "item-popup-description",
    )),
    popupAttributes: /** @type {HTMLUListElement} */ (document.getElementById(
      "item-popup-attributes",
    )),
    popupDetails: /** @type {HTMLElement} */ (document.getElementById(
      "item-popup-details",
    )),
    popupForm: /** @type {HTMLFormElement} */ (document.getElementById(
      "item-popup-form",
    )),
    popupNameInput: /** @type {HTMLInputElement} */ (document.getElementById(
      "item-popup-name-input",
    )),
    popupDescriptionInput:
      /** @type {HTMLTextAreaElement} */ (document.getElementById(
        "item-popup-description-input",
      )),
    popupTagsInput: /** @type {HTMLInputElement} */ (document.getElementById(
      "item-popup-tags-input",
    )),
    popupTagsChips: /** @type {HTMLUListElement} */ (document.getElementById(
      "item-popup-tags-chips",
    )),
    popupTagsGhost: /** @type {HTMLElement} */ (document.getElementById(
      "item-popup-tags-ghost",
    )),
    popupTagsSuggestions:
      /** @type {HTMLDataListElement} */ (document.getElementById(
        "item-popup-tags-suggestions",
      )),
    popupAttributesInput:
      /** @type {HTMLInputElement} */ (document.getElementById(
        "item-popup-attributes-input",
      )),
    popupAttributesChips:
      /** @type {HTMLUListElement} */ (document.getElementById(
        "item-popup-attributes-chips",
      )),
    popupAttributesGhost: /** @type {HTMLElement} */ (document.getElementById(
      "item-popup-attributes-ghost",
    )),
    popupError:
      /** @type {HTMLElement} */ (document.getElementById("item-popup-error")),
    popupAttributeError: /** @type {HTMLElement} */ (document.getElementById(
      "item-popup-attribute-error",
    )),
  };

  /**
   * @typedef {object} TagField
   * @property {HTMLUListElement} list
   * @property {HTMLInputElement} input
   * @property {HTMLElement} ghost
   * @property {string[]} tags
   */

  /** @type {TagField} */
  const createTags = {
    list: elements.tagsChips,
    input: elements.tagsInput,
    ghost: elements.tagsGhost,
    tags: [],
  };

  /** @type {TagField} */
  const editTags = {
    list: elements.popupTagsChips,
    input: elements.popupTagsInput,
    ghost: elements.popupTagsGhost,
    tags: [],
  };

  /**
   * @typedef {object} AttributeField
   * @property {HTMLUListElement} list
   * @property {HTMLInputElement} input
   * @property {HTMLElement} ghost
   * @property {HTMLElement} error
   * @property {{key: string, value: string}[]} entries
   */

  /** @type {AttributeField} */
  const createAttributes = {
    list: elements.attributesChips,
    input: elements.attributesInput,
    ghost: elements.attributesGhost,
    error: elements.attributeError,
    entries: [],
  };

  /** @type {AttributeField} */
  const editAttributes = {
    list: elements.popupAttributesChips,
    input: elements.popupAttributesInput,
    ghost: elements.popupAttributesGhost,
    error: elements.popupAttributeError,
    entries: [],
  };

  /**
   * @returns {string} Identifier unique within one page session.
   */
  function createId() {
    return Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 8);
  }

  /**
   * @param {unknown} value
   * @returns {boolean} Whether the value is a tag or a text attribute.
   */
  function isAttribute(value) {
    if (typeof value !== "object" || value === null) {
      return false;
    }
    const attribute = /** @type {Record<string, unknown>} */ (value);
    if (attribute.kind === "tag") {
      return typeof attribute.value === "string";
    }
    return attribute.kind === "text" &&
      typeof attribute.key === "string" &&
      typeof attribute.value === "string";
  }

  /**
   * @param {unknown} value
   * @returns {boolean} Whether the value has every property of an item.
   */
  function isItem(value) {
    if (typeof value !== "object" || value === null) {
      return false;
    }
    const item = /** @type {Record<string, unknown>} */ (value);
    return typeof item.id === "string" &&
      typeof item.name === "string" &&
      typeof item.description === "string" &&
      (item.state === "live" || item.state === "archived") &&
      typeof item.createdAt === "string" &&
      (item.archivedAt === undefined || typeof item.archivedAt === "string") &&
      Array.isArray(item.attributes) &&
      item.attributes.every(isAttribute);
  }

  /**
   * @param {unknown} value
   * @returns {value is {version: number, items: Item[]}} Whether the value is a stored
   * document of the current version.
   */
  function isStoredDocument(value) {
    if (typeof value !== "object" || value === null) {
      return false;
    }
    const storedDocument = /** @type {Record<string, unknown>} */ (value);
    return storedDocument.version === STORAGE_VERSION &&
      Array.isArray(storedDocument.items) &&
      storedDocument.items.every(isItem);
  }

  /**
   * Copies an unreadable document to the backup key, then removes the main key. Keeps the
   * original value in place when storage refuses the write.
   *
   * @param {string} raw The unreadable document.
   */
  function preserveCorrupt(raw) {
    try {
      localStorage.setItem(STORAGE_KEY + "-corrupt", raw);
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      return;
    }
  }

  /**
   * Reads the stored dataset. A missing document yields an empty list. A document that
   * fails to parse or validate is backed up and removed.
   *
   * @returns {{items: Item[], corrupt: boolean}}
   */
  function loadStoredItems() {
    /** @type {string | null} */
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch {
      return { items: [], corrupt: false };
    }
    if (raw === null) {
      return { items: [], corrupt: false };
    }

    /** @type {unknown} */
    let storedDocument = null;
    try {
      storedDocument = JSON.parse(raw);
    } catch {
      storedDocument = null;
    }

    if (!isStoredDocument(storedDocument)) {
      preserveCorrupt(raw);
      return { items: [], corrupt: true };
    }

    return { items: storedDocument.items, corrupt: false };
  }

  /**
   * Writes the whole dataset. A failed write leaves the dataset in memory.
   */
  function saveItems() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: STORAGE_VERSION, items: items }),
      );
    } catch {
      return;
    }
  }

  /**
   * @param {Attribute} attribute
   * @returns {string} The attribute as one line of text.
   */
  function formatAttribute(attribute) {
    if (attribute.kind === "tag") {
      return attribute.value;
    }
    return attribute.key + ": " + String(attribute.value);
  }

  /**
   * Rebuilds every list row from `items`. Live items come first. Archived items
   * sit in a collapsed section, most recently archived first.
   */
  function renderList() {
    elements.itemList.replaceChildren();
    elements.archiveList.replaceChildren();

    /** @type {Item[]} */
    const archived = [];
    items.forEach(function (item) {
      if (item.state === "archived") {
        archived.push(item);
        return;
      }
      elements.itemList.append(createItemRow(item, true));
    });

    archived.sort(function (first, second) {
      return (second.archivedAt ?? "").localeCompare(first.archivedAt ?? "");
    });
    archived.forEach(function (item) {
      elements.archiveList.append(createItemRow(item, false));
    });

    elements.archiveSection.hidden = archived.length === 0;
    elements.archiveSummary.textContent = "Archived (" + archived.length + ")";

    elements.listEmptyNote.hidden = items.length > 0;
    elements.clearItems.disabled = items.length === 0;
    elements.exportButton.disabled = items.length === 0;
    renderTagSuggestions();
  }

  /**
   * Builds one list row for an item.
   * A live row opens the panel and carries the edit and archive buttons.
   * An archived row carries restore and delete buttons.
   *
   * @param {Item} item
   * @param {boolean} live
   * @returns {HTMLLIElement}
   */
  function createItemRow(item, live) {
    const row = document.createElement("li");
    row.className = "item-list__row";
    row.dataset.itemId = item.id;

    const content = document.createElement("div");
    content.className = "item-list__content";

    const name = document.createElement("span");
    name.className = "item-list__name";
    name.textContent = item.name;
    content.append(name);

    if (item.description) {
      const description = document.createElement("span");
      description.className = "item-list__description";
      description.textContent = item.description;
      content.append(description);
    }

    if (item.attributes.length > 0) {
      const attributes = document.createElement("span");
      attributes.className = "item-list__attributes";
      attributes.textContent = item.attributes.map(formatAttribute).join(", ");
      content.append(attributes);
    }

    const deleteButton = createRowButton(
      "item-list__delete",
      "Delete " + item.name,
      "M2 2 10 10M10 2 2 10",
    );
    deleteButton.addEventListener("click", function () {
      deleteItem(item.id);
    });

    row.append(content);

    if (!live) {
      const restoreButton = createRowButton(
        "item-list__restore",
        "Restore " + item.name,
        "M6 9.5V3M3.5 5.5 6 3l2.5 2.5",
      );
      restoreButton.addEventListener("click", function (event) {
        event.stopPropagation();
        restoreItem(item.id);
      });
      row.append(restoreButton, deleteButton);
      return row;
    }

    const editButton = createRowButton(
      "item-list__edit",
      "Edit " + item.name,
      "M8.5 1.5 10.5 3.5 4 10 1.5 10.5 2 8Z",
    );
    editButton.addEventListener("click", function (event) {
      event.stopPropagation();
      openItem(item.id, true);
    });

    const archiveButton = createRowButton(
      "item-list__archive",
      "Archive " + item.name,
      "M1.5 2.5h9v2h-9zM2.5 5.5h7v4.5h-7z",
    );
    archiveButton.addEventListener("click", function (event) {
      event.stopPropagation();
      archiveItem(item.id);
    });

    row.addEventListener("pointerenter", function () {
      markHovered(item.id);
    });

    row.addEventListener("pointerleave", function () {
      markHovered(null);
    });

    row.addEventListener("click", function (event) {
      if (event.target instanceof Element && event.target.closest("button")) {
        return;
      }
      event.stopPropagation();
      openItem(item.id, false);
    });

    row.append(editButton, archiveButton, deleteButton);
    return row;
  }

  /**
   * Builds one icon button for a list row.
   *
   * @param {string} className
   * @param {string} label
   * @param {string} path The icon outline.
   * @returns {HTMLButtonElement}
   */
  function createRowButton(className, label, path) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.setAttribute("aria-label", label);
    const icon = document.createElementNS(SVG_NAMESPACE, "svg");
    icon.setAttribute("class", className + "-icon");
    icon.setAttribute("viewBox", "0 0 12 12");
    icon.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(SVG_NAMESPACE, "path");
    shape.setAttribute("d", path);
    icon.append(shape);
    button.append(icon);
    return button;
  }

  /**
   * Deletes an item. Prompts for confirmation first.
   *
   * @param {string} itemId
   */
  function deleteItem(itemId) {
    const index = items.findIndex(function (item) {
      return item.id === itemId;
    });
    if (index === -1) {
      return;
    }

    if (!confirm('Delete "' + items[index].name + '"?')) {
      return;
    }

    items.splice(index, 1);
    saveItems();
    renderList();
    renderSpace();
  }

  /**
   * Archives an item. The row moves to the archived section and the dot leaves
   * the space.
   *
   * @param {string} itemId
   */
  function archiveItem(itemId) {
    const item = items.find(function (candidate) {
      return candidate.id === itemId;
    });
    if (!item || item.state === "archived") {
      return;
    }

    item.state = "archived";
    item.archivedAt = new Date().toISOString();
    if (pinnedItemId === itemId) {
      closePopup();
    }
    saveItems();
    renderList();
    renderSpace();
  }

  /**
   * Restores an archived item and focus it. It returns to the live list and its dot
   * is rendered again in the viewport, and its list entry/dot are selected as if
   * they were clicked.
   *
   * @param {string} itemId
   */
  function restoreItem(itemId) {
    const item = items.find(function (candidate) {
      return candidate.id === itemId;
    });
    if (!item || item.state === "live") {
      return;
    }

    item.state = "live";
    delete item.archivedAt;
    saveItems();
    renderList();
    renderSpace();
    openItem(itemId, false);
  }

  /**
   * Removes every item. Prompts for confirmation first.
   */
  function clearItems() {
    if (items.length === 0) {
      return;
    }

    const noun = items.length === 1 ? "item" : "items";
    if (!confirm("Delete all " + items.length + " " + noun + "?")) {
      return;
    }

    items.length = 0;
    saveItems();
    renderList();
    renderSpace();
  }

  /**
   * Downloads the item list as a JSON file.
   */
  function exportItems() {
    const payload = JSON.stringify(
      { version: STORAGE_VERSION, items: items },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "mindspace-items.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Replaces the contents of the item list with the content from the selected export file.
   * An empty list is replaced without asking.
   *
   * Raises an error if an item list can't be read from the file.
   *
   * @param {File} file
   */
  function importItems(file) {
    elements.importError.textContent = "";

    file.text().then(function (text) {
      /** @type {unknown} */
      let storedDocument = null;
      try {
        storedDocument = JSON.parse(text);
      } catch {
        elements.importError.textContent = "Failed to parse file.";
        return;
      }

      if (!isStoredDocument(storedDocument)) {
        elements.importError.textContent =
          "Failed to read saved Mindspace layout.";
        return;
      }

      if (items.length > 0) {
        const question = "Replace all " + items.length + " items with the " +
          storedDocument.items.length + " items from the selected file?";
        if (!confirm(question)) {
          return;
        }
      }

      items.length = 0;
      items.push(...storedDocument.items);
      saveItems();
      renderList();
      renderSpace();
    });
  }

  /**
   * Draws one dot per live item at the locations computed by layoutDots, then recenters the
   * dots around the origin before computing dot colors.
   *
   * A dot's hue is derived from its angle from the origin. Saturation and lightness scale with distance.
   * An item with no attributes is gray and does not get moved when labeled dots get recentered.
   *
   * Hovering a dot shows the item details and clicking it keeps the panel open.
   */
  function renderSpace() {
    const liveItems = items.filter(function (item) {
      return item.state === "live";
    });
    const bounds = elements.space.getBoundingClientRect();
    const middleX = bounds.width / 2;
    const middleY = bounds.height / 2;
    const positions = layoutDots(liveItems, {
      x: 0,
      y: bounds.height / 2 - DOT_RADIUS - DOT_MIN_DISTANCE,
    });
    recenterLabeled(liveItems, positions);
    let farthestRadius = 0;
    positions.forEach(function (position, index) {
      if (liveItems[index].attributes.length === 0) {
        return;
      }
      farthestRadius = Math.max(
        farthestRadius,
        Math.hypot(position.x, position.y),
      );
    });
    const hues = positions.map(function (position) {
      const turn = (Math.atan2(position.y, position.x) + Math.PI) /
        (Math.PI * 2);
      return (HUE_START + turn * HUE_WIDTH) % 360;
    });
    pinnedItemId = null;
    editingItemId = null;
    elements.popup.hidden = true;
    dotsById.clear();
    dotStyles.clear();
    elements.world.replaceChildren();
    elements.spaceEmptyNote.hidden = liveItems.length > 0;

    liveItems.forEach(function (item, index) {
      const position = positions[index];
      const dot = document.createElementNS(SVG_NAMESPACE, "circle");
      dot.setAttribute("class", "dot");
      dot.setAttribute("r", String(DOT_RADIUS));
      dot.setAttribute("cx", String(middleX + position.x));
      dot.setAttribute("cy", String(middleY + position.y));
      dotsById.set(item.id, dot);

      if (item.attributes.length === 0) {
        dotStyles.delete(item.id);
      } else {
        const hue = hues[index];
        const reach = farthestRadius === 0
          ? 1
          : Math.min(Math.hypot(position.x, position.y) / farthestRadius, 1);
        const saturation = SATURATION_MIN_PCT +
          reach * (SATURATION_MAX_PCT - SATURATION_MIN_PCT);
        const lightness = 1 - reach;
        dotStyles.set(item.id, {
          hue: hue.toFixed(1),
          saturation: saturation.toFixed(0) + "%",
          lightness: lightness.toFixed(3),
        });
      }

      dot.addEventListener("pointerenter", function () {
        markHovered(item.id);
        if (pinnedItemId === null) {
          showPopup(item, dot);
        }
      });

      dot.addEventListener("pointerleave", function () {
        markHovered(null);
        if (pinnedItemId === null) {
          closePopup();
        }
      });

      dot.addEventListener("click", function () {
        openItem(item.id, false);
      });

      elements.world.append(dot);
    });

    renderFilterChips();
    colorDots();
    pinnedRing = createPinnedRing();
    elements.world.append(...pinnedRing);
    hoverRing = createPinnedRing();
    elements.world.append(...hoverRing);

    if (!viewFitted && liveItems.length > 0) {
      viewFitted = true;
      fitView(positions, middleX, middleY);
    }
  }

  /**
   * Counts a page view and makes the total visible when hovering the title.
   */
  function loadViewCount() {
    fetch(VIEW_COUNTER_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) {
          throw new Error("View count failed: " + response.status);
        }
        return response.json();
      })
      .then(function (payload) {
        const count = payload?.data?.up_count;
        if (typeof count !== "number") {
          return;
        }
        elements.appViews.textContent = count.toLocaleString() + " views";
        elements.appViews.hidden = false;
      })
      .catch(function () {
        elements.appViews.hidden = true;
      });
  }

  /**
   * Applies colors to dots.
   * A dot which matches no filters gets the same color as an unlabeled dot.
   */
  function colorDots() {
    items.forEach(function (item) {
      const dot = dotsById.get(item.id);
      if (!dot) {
        return;
      }
      const style = dotStyles.get(item.id);
      if (!style || !matchesFilters(item)) {
        dot.style.setProperty("--dot-saturation", "0%");
        dot.style.removeProperty("--dot-hue");
        dot.style.removeProperty("--dot-light-fraction");
        return;
      }
      dot.style.setProperty("--dot-hue", style.hue);
      dot.style.setProperty("--dot-saturation", style.saturation);
      dot.style.setProperty("--dot-light-fraction", style.lightness);
    });
  }

  /**
   * Shows which match mode is in effect.
   */
  function setMatchMode() {
    elements.matchToggle.querySelectorAll(".match-toggle__option").forEach(
      function (option) {
        const element = /** @type {HTMLElement} */ (option);
        element.setAttribute(
          "aria-pressed",
          (element.dataset.mode === "all") === matchAll ? "true" : "false",
        );
      },
    );
  }

  /**
   * Tells whether an item passes the filter bar. With Any, one match is enough.
   * With All, the item must carry every selected tag and key. Inverting flips
   * the answer.
   *
   * @param {Item} item
   * @returns {boolean} True when the item passes the filter bar.
   */
  function matchesFilters(item) {
    /** @type {boolean} */
    let matched = true;
    if (selectedFilters.size > 0) {
      const filters = [...selectedFilters];
      const found = filters.map(function (filter) {
        return matchesFilter(item, filter);
      });
      matched = matchAll ? found.every(Boolean) : found.some(Boolean);
    }
    return invertFilters ? !matched : matched;
  }

  /**
   * Determines if an item matches a given filter.
   * If the filter is an attribute key, any value associated with that key will match.
   * If the filter also has a value, only an exact match counts.
   *
   * @param {Item} item
   * @param {string} filter
   * @returns {boolean}
   */
  function matchesFilter(item, filter) {
    if (filter.startsWith("tag:")) {
      const tag = filter.slice(4);
      return item.attributes.some(function (attribute) {
        return attribute.kind === "tag" && attribute.value === tag;
      });
    }
    const key = filter.slice(4);
    const values = selectedValues.get(filter);
    return item.attributes.some(function (attribute) {
      if (attribute.kind === "tag" || attribute.key !== key) {
        return false;
      }
      return !values || values.size === 0 || values.has(attribute.value);
    });
  }

  /**
   * Lists all the unique values in use for a given key.
   *
   * @param {string} key
   * @returns {string[]} Sorted values.
   */
  function filterValues(key) {
    const values = new Set();
    items.forEach(function (item) {
      if (item.state !== "live") {
        return;
      }
      item.attributes.forEach(function (attribute) {
        if (attribute.kind !== "tag" && attribute.key === key) {
          values.add(attribute.value);
        }
      });
    });
    return [...values].sort();
  }

  /**
   * Lists the tags and attribute keys in use.
   *
   * @returns {{tags: string[], keys: string[]}} Both sorted by name.
   */
  function filterOptions() {
    const tags = new Set();
    const keys = new Set();
    items.forEach(function (item) {
      if (item.state !== "live") {
        return;
      }
      item.attributes.forEach(function (attribute) {
        if (attribute.kind === "tag") {
          tags.add(attribute.value);
        } else {
          keys.add(attribute.key);
        }
      });
    });
    return {
      tags: [...tags].sort(),
      keys: [...keys].sort(),
    };
  }

  /**
   * Draws one chip per tag and per attribute key.
   */
  function renderFilterChips() {
    const options = filterOptions();
    const available = new Set(
      options.tags.map(function (tag) {
        return "tag:" + tag;
      }).concat(options.keys.map(function (key) {
        return "key:" + key;
      })),
    );
    selectedFilters.forEach(function (filter) {
      if (!available.has(filter)) {
        selectedFilters.delete(filter);
        selectedValues.delete(filter);
      }
    });
    selectedValues.forEach(function (values, filter) {
      if (!available.has(filter)) {
        selectedValues.delete(filter);
        return;
      }
      const present = new Set(filterValues(filter.slice(4)));
      values.forEach(function (value) {
        if (!present.has(value)) {
          values.delete(value);
        }
      });
      if (values.size === 0) {
        selectedValues.delete(filter);
      }
    });
    const chips = /** @type {HTMLElement[]} */ (options.tags.map(
      function (tag) {
        return createFilterChip("tag:" + tag);
      },
    ));
    options.keys.forEach(function (key) {
      const group = document.createElement("span");
      group.className = "filter-chip-group";
      group.append(
        createFilterChip("key:" + key),
        createFilterCaret("key:" + key, key),
      );
      chips.push(group);
    });
    elements.viewChips.replaceChildren(...chips);
    markOpenCaret();
  }

  /**
   * Generate the label for a filter chip. Includes a selection count if
   * the filter is a key with one or more explicitly selected values.
   *
   * @param {string} filter
   * @returns {string}
   */
  function filterLabel(filter) {
    const name = filter.slice(4);
    const values = selectedValues.get(filter);
    if (!selectedFilters.has(filter) || !values || values.size === 0) {
      return name;
    }
    return name + " (" + values.size + ")";
  }

  /**
   * Builds one filter chip.
   *
   * @param {string} filter
   * @returns {HTMLButtonElement}
   */
  function createFilterChip(filter) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "filter-chip";
    chip.dataset.filter = filter;
    chip.textContent = filterLabel(filter);
    chip.setAttribute(
      "aria-pressed",
      selectedFilters.has(filter) ? "true" : "false",
    );
    if (selectedFilters.has(filter)) {
      chip.classList.add("filter-chip--on");
    }
    return chip;
  }

  /**
   * Builds an attribute filter's dropdown button.
   *
   * @param {string} filter
   * @param {string} key
   * @returns {HTMLButtonElement}
   */
  function createFilterCaret(filter, key) {
    const caret = document.createElement("button");
    caret.type = "button";
    caret.className = "filter-chip__more";
    caret.dataset.filter = filter;
    caret.textContent = "\u25be";
    caret.setAttribute("aria-label", "Values for " + key);
    caret.setAttribute("aria-expanded", "false");
    return caret;
  }

  /**
   * Selects or clears a filter and redraws the dot colors.
   *
   * @param {HTMLElement} chip The chip that was clicked.
   * @param {string} filter
   */
  function toggleFilter(chip, filter) {
    const selected = !selectedFilters.has(filter);
    if (selected) {
      selectedFilters.add(filter);
    } else {
      selectedFilters.delete(filter);
    }
    chip.classList.toggle("filter-chip--on", selected);
    chip.setAttribute("aria-pressed", selected ? "true" : "false");
    chip.textContent = filterLabel(filter);
    colorDots();
  }

  /**
   * Adds or removes a value to/from  a key filter. Choosing a value selects its
   * key. Removing the last value leaves the key filter selected.
   *
   * @param {string} filter
   * @param {string} value
   * @param {HTMLElement} button The value button that was clicked.
   */
  function toggleValue(filter, value, button) {
    const values = selectedValues.get(filter) ?? new Set();
    const chosen = !values.has(value);
    if (chosen) {
      values.add(value);
    } else {
      values.delete(value);
    }
    if (values.size === 0) {
      selectedValues.delete(filter);
    } else {
      selectedValues.set(filter, values);
    }
    selectedFilters.add(filter);
    button.setAttribute("aria-pressed", chosen ? "true" : "false");
    renderFilterChips();
    colorDots();
  }

  /**
   * Render a dropdown containing all the values associated with an attribute key.
   *
   * @param {string} filter
   * @param {HTMLElement} anchor The caret that was clicked.
   */
  function openValueMenu(filter, anchor) {
    const values = filterValues(filter.slice(4));
    if (values.length === 0) {
      return;
    }
    const selected = selectedValues.get(filter) ?? new Set();
    elements.valueMenuTitle.textContent = filter.slice(4);
    const buttons = values.map(function (value) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "value-menu__value";
      button.dataset.value = value;
      button.textContent = value;
      button.setAttribute(
        "aria-pressed",
        selected.has(value) ? "true" : "false",
      );
      return button;
    });
    elements.valueMenuValues.replaceChildren(...buttons);
    elements.valueMenu.dataset.filter = filter;
    elements.valueMenu.hidden = false;
    openValueFilter = filter;
    placeValueMenu(anchor);
    markOpenCaret();
  }

  /**
   * Places the value menu under its caret and keeps it inside the window.
   *
   * @param {HTMLElement} anchor
   */
  function placeValueMenu(anchor) {
    const bounds = anchor.getBoundingClientRect();
    const menu = elements.valueMenu;
    const left = Math.min(
      bounds.left,
      document.documentElement.clientWidth - menu.offsetWidth - 8,
    );
    menu.style.left = Math.max(8, left) + "px";
    menu.style.top = bounds.bottom + 4 + "px";
  }

  /**
   * Hides the value menu.
   */
  function closeValueMenu() {
    if (elements.valueMenu.hidden) {
      return;
    }
    elements.valueMenu.hidden = true;
    openValueFilter = null;
    markOpenCaret();
  }

  /**
   * Tells which caret has its menu open.
   */
  function markOpenCaret() {
    elements.viewChips.querySelectorAll(".filter-chip__more").forEach(
      function (caret) {
        const element = /** @type {HTMLElement} */ (caret);
        element.setAttribute(
          "aria-expanded",
          element.dataset.filter === openValueFilter ? "true" : "false",
        );
      },
    );
  }

  /**
   * Sizes the space so all dots are visible
   *
   * @param {{x: number, y: number}[]} positions Dot positions from the middle.
   * @param {number} middleX
   * @param {number} middleY
   */
  function fitView(positions, middleX, middleY) {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    positions.forEach(function (position) {
      left = Math.min(left, middleX + position.x - DOT_RADIUS);
      top = Math.min(top, middleY + position.y - DOT_RADIUS);
      right = Math.max(right, middleX + position.x + DOT_RADIUS);
      bottom = Math.max(bottom, middleY + position.y + DOT_RADIUS);
    });
    elements.space.dispatchEvent(
      new CustomEvent("spacefit", {
        detail: { left: left, top: top, right: right, bottom: bottom },
      }),
    );
  }

  /**
   * Shows the details panel beside a dot and leaves edit mode.
   *
   * @param {Item} item
   * @param {SVGCircleElement} dot The dot to sit beside.
   */
  function showPopup(item, dot) {
    elements.popupName.textContent = item.name;
    elements.popupDescription.textContent = item.description;
    elements.popupDescription.hidden = !item.description;

    elements.popupAttributes.replaceChildren();
    item.attributes.forEach(function (attribute) {
      const entry = document.createElement("li");
      entry.className = "popup__attribute";
      entry.textContent = formatAttribute(attribute);
      elements.popupAttributes.append(entry);
    });
    elements.popupAttributes.hidden = item.attributes.length === 0;

    editingItemId = null;
    elements.popupDetails.hidden = false;
    elements.popupForm.hidden = true;
    elements.popup.hidden = false;
    placePopup(dot);
  }

  /**
   * Fills the panel's fields with the item and switches the panel to edit mode.
   *
   * @param {Item} item
   * @param {SVGCircleElement} dot
   */
  function startEditing(item, dot) {
    /** @type {string[]} */
    const tags = [];
    /** @type {{key: string, value: string}[]} */
    const attributes = [];
    item.attributes.forEach(function (attribute) {
      if (attribute.kind === "tag") {
        tags.push(attribute.value);
      } else {
        attributes.push({ key: attribute.key, value: attribute.value });
      }
    });

    editingItemId = item.id;
    elements.popupNameInput.value = item.name;
    elements.popupDescriptionInput.value = item.description;
    setTags(editTags, tags);
    setAttributes(editAttributes, attributes);
    elements.popupError.textContent = "";
    elements.popupAttributeError.textContent = "";

    elements.popupDetails.hidden = true;
    elements.popupForm.hidden = false;
    elements.popup.hidden = false;
    placePopup(dot);

    elements.popupNameInput.focus();
    elements.popupNameInput.setSelectionRange(
      item.name.length,
      item.name.length,
    );
  }

  /**
   * Writes the panel's fields into the item, then shows the item again and pans to it.
   *
   * @param {SubmitEvent} event
   */
  function saveEdit(event) {
    event.preventDefault();
    const item = items.find(function (candidate) {
      return candidate.id === editingItemId;
    });
    if (!item) {
      return;
    }

    const name = elements.popupNameInput.value.trim();
    if (!name) {
      elements.popupError.textContent = "Enter a name for the item.";
      elements.popupNameInput.focus();
      return;
    }

    const parsed = commitAttribute(editAttributes);
    if (parsed !== null) {
      elements.popupAttributeError.textContent = parsed;
      elements.popupAttributesInput.focus();
      return;
    }

    item.name = name;
    item.description = elements.popupDescriptionInput.value;
    item.attributes = fieldTags(editTags).concat(
      fieldAttributes(editAttributes),
    );

    saveItems();
    renderList();
    renderSpace();
    openItem(item.id, false);
  }

  /**
   * Opens the panel for an item in details mode or in edit mode.
   *
   * @param {string} itemId
   * @param {boolean} edit
   */
  function openItem(itemId, edit) {
    const item = items.find(function (candidate) {
      return candidate.id === itemId;
    });
    if (!item || (edit && editingItemId === itemId)) {
      return;
    }

    pinnedItemId = itemId;
    const dot = dotsById.get(itemId);
    if (!dot) {
      return;
    }
    if (edit) {
      startEditing(item, dot);
    } else {
      showPopup(item, dot);
    }
    centerPopup(dot);
    markPinned(itemId);
  }

  /**
   * Finds the panel's bounds beside a dot. The bounds can fall outside the space.
   *
   * @param {SVGCircleElement} dot
   * @returns {{left: number, top: number, right: number, bottom: number}} Bounds
   * relative to the space.
   */
  function panelBounds(dot) {
    const spaceBounds = elements.space.getBoundingClientRect();
    const width = elements.popup.offsetWidth;
    const height = elements.popup.offsetHeight;
    const left = dot.getBoundingClientRect().right - spaceBounds.left + 12;
    const top = dot.getBoundingClientRect().top - spaceBounds.top;
    return { left, top, right: left + width, bottom: top + height };
  }

  /**
   * Places the panel beside a dot.
   *
   * @param {SVGCircleElement} dot
   */
  function placePopup(dot) {
    const box = panelBounds(dot);
    const spaceBounds = elements.space.getBoundingClientRect();
    const maxLeft = spaceBounds.width - (box.right - box.left) - 8;
    const maxTop = spaceBounds.height - (box.bottom - box.top) - 8;

    elements.popup.style.left = Math.max(8, Math.min(box.left, maxLeft)) +
      "px";
    elements.popup.style.top = Math.max(8, Math.min(box.top, maxTop)) + "px";
  }

  /**
   * Pans the space when the panel would sit outside the zoom-to-fit area. Places
   * the panel beside the dot again.
   *
   * @param {SVGCircleElement} dot
   */
  function centerPopup(dot) {
    const box = panelBounds(dot);
    const spaceBounds = elements.space.getBoundingClientRect();
    elements.space.dispatchEvent(
      new CustomEvent("spaceensure", {
        detail: {
          left: box.left + spaceBounds.left,
          top: box.top + spaceBounds.top,
          right: box.right + spaceBounds.left,
          bottom: box.bottom + spaceBounds.top,
        },
      }),
    );
    placePopup(dot);
  }

  /**
   * Hides the details panel and lets the next hover replace it.
   */
  function closePopup() {
    pinnedItemId = null;
    editingItemId = null;
    elements.popup.hidden = true;
    markPinned(null);
  }

  /**
   * Marks the pinned item's dot with a ring and its list row. Scrolls the row
   * into view when it sits outside the sidebar.
   *
   * @param {string | null} itemId The pinned item. Null clears every mark.
   */
  function markPinned(itemId) {
    const dot = itemId === null ? null : dotsById.get(itemId) ?? null;
    placeRings(pinnedRing, dot);

    elements.itemList.querySelectorAll(".item-list__row").forEach(
      function (row) {
        const pinned = row instanceof HTMLElement &&
          row.dataset.itemId === itemId;
        row.classList.toggle("item-list__row--active", pinned);
        if (pinned) {
          scrollRowIntoView(row);
        }
      },
    );
  }

  /**
   * Highlight the hovered item's list entry and its dot. Does not change the
   * selected item.
   *
   * @param {string | null} itemId The hovered item, or null to clear
   */
  function markHovered(itemId) {
    const dot = itemId === null ? null : dotsById.get(itemId) ?? null;
    placeRings(hoverRing, dot);

    if (hoveredRow !== null) {
      hoveredRow.classList.remove("item-list__row--hover");
    }
    hoveredRow = itemId === null ? null : findRow(itemId);
    if (hoveredRow !== null) {
      hoveredRow.classList.add("item-list__row--hover");
    }
  }

  /**
   * Finds the list entry corresponding to an item id
   *
   * @param {string} itemId
   * @returns {HTMLElement | null}
   */
  function findRow(itemId) {
    const rows = elements.itemList.querySelectorAll(".item-list__row");
    for (const row of rows) {
      if (row instanceof HTMLElement && row.dataset.itemId === itemId) {
        return row;
      }
    }
    return null;
  }

  /**
   * Shows the highlight rings on the given dot. If the given dot is null,
   * hides the highlight rings.
   *
   * @param {SVGCircleElement[]} rings
   * @param {SVGCircleElement | null} dot
   */
  function placeRings(rings, dot) {
    rings.forEach(function (ring) {
      ring.classList.toggle("dot-ring--shown", dot !== null);
      if (dot !== null) {
        placeRing(ring, dot);
      }
    });
  }

  /**
   * Builds the three bands that mark a pinned dot, outermost first so the
   * white band paints over both black ones. Every band starts hidden.
   *
   * @returns {SVGCircleElement[]}
   */
  function createPinnedRing() {
    return [
      createRing(DOT_RING_OUTER_RADIUS, DOT_RING_OUTER_WIDTH, ""),
      createRing(DOT_RING_INNER_RADIUS, DOT_RING_INNER_WIDTH, ""),
      createRing(
        DOT_RING_MIDDLE_RADIUS,
        DOT_RING_MIDDLE_WIDTH,
        "dot-ring--white",
      ),
    ];
  }

  /**
   * @param {number} radius
   * @param {number} width
   * @param {string} modifier An extra class, or an empty string.
   * @returns {SVGCircleElement}
   */
  function createRing(radius, width, modifier) {
    const ring = document.createElementNS(SVG_NAMESPACE, "circle");
    ring.setAttribute(
      "class",
      modifier === "" ? "dot-ring" : "dot-ring " + modifier,
    );
    ring.setAttribute("r", String(radius));
    ring.setAttribute("stroke-width", String(width));
    return ring;
  }

  /**
   * Moves a ring onto a dot's center.
   *
   * @param {SVGCircleElement} ring
   * @param {SVGCircleElement} dot
   */
  function placeRing(ring, dot) {
    ring.setAttribute("cx", dot.getAttribute("cx") ?? "0");
    ring.setAttribute("cy", dot.getAttribute("cy") ?? "0");
  }

  /**
   * Scrolls the sidebar so a list row is fully visible. Moves no further than
   * the row needs.
   *
   * @param {Element} row
   */
  function scrollRowIntoView(row) {
    const scroller = elements.sidebarScroll;
    const rowBounds = row.getBoundingClientRect();
    const viewBounds = scroller.getBoundingClientRect();
    const top = viewBounds.top + ROW_SCROLL_PADDING_PX;
    const bottom = viewBounds.bottom - ROW_SCROLL_PADDING_PX;
    if (rowBounds.top < top) {
      scroller.scrollTop -= top - rowBounds.top;
    } else if (rowBounds.bottom > bottom) {
      scroller.scrollTop += rowBounds.bottom - bottom;
    }
  }

  /**
   * @param {string} text
   * @returns {number} A stable fraction in [0, 1).
   */
  function hashFraction(text) {
    let hash = 0;
    for (let index = 0; index < text.length; index += 1) {
      hash = (hash * 31 + text.charCodeAt(index)) % 1000003;
    }
    return hash / 1000003;
  }

  /**
   * Scores two items by their shared attributes.
   *
   * - A shared tag adds 1.
   * - A shared key with a different value adds 0.25.
   * - A shared key with the same value adds 1.
   * - Two items with no attributes share a hidden unlabeled attribute and add 1.
   *
   * A higher score means a closer pair. 0 means the items share nothing.
   *
   * @param {Item} first
   * @param {Item} second
   * @returns {number} A score from 0 to the attribute count of the smaller
   * item, counting the hidden unlabeled attribute for an item with none.
   */
  function similarity(first, second) {
    let score = 0;
    if (first.attributes.length === 0 && second.attributes.length === 0) {
      score += 1;
    }
    first.attributes.forEach(function (attribute) {
      if (attribute.kind === "tag") {
        const shared = second.attributes.some(function (other) {
          return other.kind === "tag" && other.value === attribute.value;
        });
        if (shared) {
          score += 1;
        }
        return;
      }
      const match = second.attributes.find(function (other) {
        return other.kind === "text" && other.key === attribute.key;
      });
      if (match && match.kind === "text") {
        score += match.value === attribute.value ? 2 : 0.25;
      }
    });
    return score;
  }

  /**
   * Names an attribute so that the same attribute always yields the same seed.
   *
   * @param {Attribute} attribute
   * @returns {string}
   */
  function attributeSeed(attribute) {
    return attribute.kind === "tag"
      ? "tag:" + attribute.value
      : "kv:" + attribute.key + "=" + attribute.value;
  }

  /**
   * Maps an attribute to a unit direction so that two items sharing it pull
   * toward the same side of the space.
   *
   * @param {Attribute} attribute
   * @returns {{x: number, y: number}}
   */
  function attributeDirection(attribute) {
    const angle = hashFraction(attributeSeed(attribute)) * Math.PI * 2;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  }

  /**
   * Sums the directions of an item's attributes into its home position.
   *
   * @param {Item} item
   * @returns {{x: number, y: number}}
   */
  function projectItem(item) {
    let x = 0;
    let y = 0;
    item.attributes.forEach(function (attribute) {
      const direction = attributeDirection(attribute);
      x += direction.x;
      y += direction.y;
    });
    return { x: x * ATTRIBUTE_DISTANCE, y: y * ATTRIBUTE_DISTANCE };
  }

  /**
   * Places live items by repeating a spring pass and a separation pass. Each
   * spring pass pulls every pair toward the distance set by its similarity
   * score and pulls each dot back toward the point its attributes give it. A
   * new item moves the others only as far as the springs reach. Each
   * separation pass pushes overlapping dots apart.
   *
   * @param {Item[]} liveItems
   * @param {{x: number, y: number}} unlabeledHome
   * @returns {{x: number, y: number}[]} One point per item.
   */
  function layoutDots(liveItems, unlabeledHome) {
    const homes = liveItems.map(function (item) {
      return item.attributes.length === 0 ? unlabeledHome : projectItem(item);
    });
    const points = liveItems.map(function (item, index) {
      const angle = hashFraction(item.id) * Math.PI * 2;
      return {
        x: homes[index].x + Math.cos(angle) * 6,
        y: homes[index].y + Math.sin(angle) * 6,
      };
    });
    const scores = liveItems.map(function (first, firstIndex) {
      return liveItems.map(function (second, secondIndex) {
        return firstIndex < secondIndex ? similarity(first, second) : 0;
      });
    });

    for (let step = 0; step < LAYOUT_STEPS; step += 1) {
      const cooling = 1 - step / LAYOUT_STEPS;
      for (let first = 0; first < points.length; first += 1) {
        for (let second = first + 1; second < points.length; second += 1) {
          const score = scores[first][second];
          const target = DISSIMILARITY_SPREAD / (1 + SIMILARITY_SLOPE * score);
          const dx = points[second].x - points[first].x;
          const dy = points[second].y - points[first].y;
          const distance = Math.max(Math.hypot(dx, dy), 0.001);
          const shift = (distance - target) * (LAYOUT_PULL_PCT / 100) * cooling;
          const stepX = (dx / distance) * shift;
          const stepY = (dy / distance) * shift;
          points[first].x += stepX;
          points[first].y += stepY;
          points[second].x -= stepX;
          points[second].y -= stepY;
        }
      }

      points.forEach(function (point, index) {
        point.x += (homes[index].x - point.x) * (ANCHOR_PULL_PCT / 100);
        point.y += (homes[index].y - point.y) * (ANCHOR_PULL_PCT / 100);
      });

      separateDots(points);
    }

    return points;
  }

  /**
   * Shifts the labeled dots so their center of mass sits on the origin.
   * Does not move items without attributes.
   *
   * @param {Item[]} liveItems
   * @param {{x: number, y: number}[]} positions One point per item.
   */
  function recenterLabeled(liveItems, positions) {
    let centerX = 0;
    let centerY = 0;
    let labeledCount = 0;
    positions.forEach(function (position, index) {
      if (liveItems[index].attributes.length === 0) {
        return;
      }
      centerX += position.x;
      centerY += position.y;
      labeledCount += 1;
    });
    if (labeledCount === 0) {
      return;
    }
    centerX /= labeledCount;
    centerY /= labeledCount;
    positions.forEach(function (position, index) {
      if (liveItems[index].attributes.length === 0) {
        return;
      }
      position.x -= centerX;
      position.y -= centerY;
    });
  }

  /**
   * Pushes apart every pair closer than two radii and a gap. Repeats until no pair is
   * closer.
   *
   * @param {{x: number, y: number}[]} points
   */
  function separateDots(points) {
    const minimum = DOT_RADIUS * 2 + DOT_MIN_DISTANCE;
    for (let pass = 0; pass < SEPARATION_PASS_LIMIT; pass += 1) {
      let moved = false;
      for (let first = 0; first < points.length; first += 1) {
        for (let second = first + 1; second < points.length; second += 1) {
          const dx = points[second].x - points[first].x;
          const dy = points[second].y - points[first].y;
          const distance = Math.hypot(dx, dy);
          if (distance >= minimum) {
            continue;
          }
          moved = true;
          const directionX = distance < 0.001
            ? Math.cos(first + second)
            : dx / distance;
          const directionY = distance < 0.001
            ? Math.sin(first + second)
            : dy / distance;
          const push = (minimum - distance) / 2;
          points[first].x -= directionX * push;
          points[first].y -= directionY * push;
          points[second].x += directionX * push;
          points[second].y += directionY * push;
        }
      }
      if (!moved) {
        return;
      }
    }
  }

  /**
   * @returns {string[]} Every tag in alphabetical order
   */
  function existingTags() {
    const tags = new Set();
    items.forEach(function (item) {
      item.attributes.forEach(function (attribute) {
        if (attribute.kind === "tag") {
          tags.add(attribute.value);
        }
      });
    });
    return Array.from(tags).sort();
  }

  /**
   * Offers every existing tag as a suggestion in both tag fields.
   */
  function renderTagSuggestions() {
    const tags = existingTags();
    [elements.tagsSuggestions, elements.popupTagsSuggestions].forEach(
      function (list) {
        list.replaceChildren();
        tags.forEach(function (tag) {
          const option = document.createElement("option");
          option.value = tag;
          list.append(option);
        });
      },
    );
  }

  /**
   * Draws the field's tags as chips with remove buttons.
   *
   * @param {TagField} field
   */
  function renderTagChips(field) {
    field.list.replaceChildren();
    field.tags.forEach(function (tag) {
      const chip = document.createElement("li");
      chip.className = "tag-chip";
      const text = document.createElement("span");
      text.textContent = tag;
      const remove = document.createElement("button");
      remove.className = "tag-chip__remove";
      remove.type = "button";
      remove.textContent = "\u00d7";
      remove.setAttribute("aria-label", "Remove " + tag);
      remove.addEventListener("click", function () {
        removeTag(field, tag);
      });
      chip.addEventListener("click", function (event) {
        const target = /** @type {Element} */ (event.target);
        if (!target.closest(".tag-chip__remove")) {
          yankTag(field, tag);
        }
      });
      chip.append(text, remove);
      field.list.append(chip);
    });
  }

  /**
   * Adds the tags in a typed entry to the field. A tag already in the field is skipped.
   *
   * @param {TagField} field
   * @param {string} raw
   */
  function addTags(field, raw) {
    parseTags(raw).forEach(function (attribute) {
      if (!field.tags.includes(attribute.value)) {
        field.tags.push(attribute.value);
      }
    });
    renderTagChips(field);
  }

  /**
   * Removes one tag from the field.
   *
   * @param {TagField} field
   * @param {string} tag
   */
  function removeTag(field, tag) {
    const index = field.tags.indexOf(tag);
    if (index !== -1) {
      field.tags.splice(index, 1);
    }
    renderTagChips(field);
  }

  /**
   * Moves a tag out of the chips and back into the input for editing.
   *
   * @param {TagField} field
   * @param {string} tag
   */
  function yankTag(field, tag) {
    removeTag(field, tag);
    field.input.value = tag;
    field.input.setSelectionRange(tag.length, tag.length);
    field.ghost.replaceChildren();
    field.input.focus();
  }

  /**
   * Replaces the field's tags and clears the input.
   *
   * @param {TagField} field
   * @param {string[]} tags
   */
  function setTags(field, tags) {
    field.tags = tags;
    field.input.value = "";
    renderTagChips(field);
  }

  /**
   * Offers a completion if possible
   *
   * @param {string} value
   * @returns {string | null}
   */
  function completionFor(value) {
    const typed = value.slice(value.lastIndexOf(",") + 1).trimStart();
    return completeFrom(existingTags(), typed);
  }

  /**
   * Shows the rest of the completing tag after the typed text in gray.
   *
   * @param {HTMLInputElement} input
   * @param {HTMLElement} ghost
   */
  function renderCompletion(input, ghost) {
    const tag = completionFor(input.value);
    const rest = tag === null ? "" : tag.slice(
      input.value.slice(input.value.lastIndexOf(",") + 1).trimStart().length,
    );
    drawGhost(input, ghost, rest);
  }

  /**
   * Shows the text a completion would add after the typed text in gray.
   *
   * @param {HTMLInputElement} input
   * @param {HTMLElement} ghost
   * @param {string} rest
   */
  function drawGhost(input, ghost, rest) {
    if (!rest) {
      ghost.replaceChildren();
      return;
    }
    const typed = document.createElement("span");
    typed.className = "tag-field__ghost-typed";
    typed.textContent = input.value;
    const untyped = document.createElement("span");
    untyped.textContent = rest;
    ghost.replaceChildren(typed, untyped);
  }

  /**
   * Whether a key fills in the completion on screen. Right Arrow does so only from
   * the end of the text. Elsewhere it moves the cursor inside the entry.
   *
   * @param {KeyboardEvent} event
   * @param {HTMLInputElement} input
   * @returns {boolean}
   */
  function acceptsCompletion(event, input) {
    if (event.key === "Tab" || event.key === "Enter") {
      return true;
    }
    return event.key === "ArrowRight" &&
      input.selectionStart === input.value.length;
  }

  /**
   * Moves the typed entry into the field's tags.
   *
   * @param {TagField} field
   */
  function commitTag(field) {
    addTags(field, field.input.value);
    field.input.value = "";
  }

  /**
   * Commits the current entry in the field on comma or Enter.
   * Fills in the suggestion on Tab, Enter or Right Arrow without submitting.
   * Dismisses the suggestion on Escape.
   * Moves the last chip back into the field on Backspace if the field is empty.
   * Enter in an empty field submits the form.
   *
   * @param {KeyboardEvent} event
   * @param {TagField} field
   */
  function handleTagKey(event, field) {
    const completion = field.ghost.firstChild
      ? completionFor(field.input.value)
      : null;
    if (completion !== null && acceptsCompletion(event, field.input)) {
      event.preventDefault();
      field.input.value = completion;
      field.ghost.replaceChildren();
      return;
    }
    if (event.key === "Escape" && field.ghost.firstChild) {
      event.preventDefault();
      event.stopPropagation();
      field.ghost.replaceChildren();
      return;
    }
    if (event.key === "Enter" && field.input.value.trim() === "") {
      return;
    }
    if (event.key === "," || event.key === "Enter") {
      event.preventDefault();
      commitTag(field);
      field.ghost.replaceChildren();
      return;
    }
    if (event.key === "Backspace" && field.input.value === "") {
      const last = field.tags[field.tags.length - 1];
      if (last !== undefined) {
        event.preventDefault();
        yankTag(field, last);
      }
    }
  }

  /**
   * Adds the key handling and the completion preview to the tag field. The
   * preview clears when the field loses focus.
   *
   * @param {TagField} field
   */
  function wireTagField(field) {
    field.input.addEventListener("keydown", function (event) {
      handleTagKey(event, field);
    });
    field.input.addEventListener("input", function () {
      renderCompletion(field.input, field.ghost);
    });
    field.input.addEventListener("blur", function () {
      field.ghost.replaceChildren();
    });
  }

  /**
   * Lists the field's committed tags (including a tag that has been entered but not chipped) as item attributes.
   *
   * @param {TagField} field
   * @returns {Attribute[]}
   */
  function fieldTags(field) {
    const tags = field.tags.slice();
    parseTags(field.input.value).forEach(function (attribute) {
      if (!tags.includes(attribute.value)) {
        tags.push(attribute.value);
      }
    });
    return /** @type {Attribute[]} */ (
      tags.map(function (tag) {
        return { kind: "tag", value: tag };
      })
    );
  }

  /**
   * Splits on commas and trims each entry. Drops empty entries and repeats. Keeps the
   * order of the remaining tags.
   *
   * @param {string} raw
   * @returns {Attribute[]}
   */
  function parseTags(raw) {
    /** @type {Record<string, boolean>} */
    const seen = Object.create(null);

    return raw.split(",").reduce(function (tags, part) {
      const tag = part.trim();
      if (!tag || seen[tag]) {
        return tags;
      }
      seen[tag] = true;
      tags.push({ kind: "tag", value: tag });
      return tags;
    }, /** @type {Attribute[]} */ ([]));
  }

  /**
   * @returns {string[]} Every key used by a text attribute in alphabetical order.
   */
  function existingAttributeKeys() {
    /** @type {Set<string>} */
    const keys = new Set();
    items.forEach(function (item) {
      item.attributes.forEach(function (attribute) {
        if (attribute.kind === "text") {
          keys.add(attribute.key);
        }
      });
    });
    return Array.from(keys).sort();
  }

  /**
   * @param {string} key
   * @returns {string[]} Every value used with the key in alphabetical order.
   */
  function existingAttributeValues(key) {
    const lowerKey = key.toLowerCase();
    /** @type {Set<string>} */
    const values = new Set();
    items.forEach(function (item) {
      item.attributes.forEach(function (attribute) {
        if (
          attribute.kind === "text" && attribute.key.toLowerCase() === lowerKey
        ) {
          values.add(attribute.value);
        }
      });
    });
    return Array.from(values).sort();
  }

  /**
   * Finds a candidate that extends the typed text.
   * An exact match yields nothing so an enter keypress will submit without recompleting.
   *
   * @param {string[]} candidates
   * @param {string} typed
   * @returns {string | null} The candidate that completes the typed text, if any.
   */
  function completeFrom(candidates, typed) {
    if (!typed) {
      return null;
    }
    const lower = typed.toLowerCase();
    const exact = candidates.some(function (candidate) {
      return candidate.toLowerCase() === lower;
    });
    if (exact) {
      return null;
    }
    const match = candidates.find(function (candidate) {
      return candidate.toLowerCase().startsWith(lower) &&
        candidate.length > typed.length;
    });
    return match ?? null;
  }

  /**
   * Offers the completion for a typed attribute entry. The key completes before the
   * colon and the value completes after it. Completing a key automatically inserts the colon.
   *
   * @param {string} value
   * @returns {string | null} The whole entry after completion.
   */
  function attributeCompletion(value) {
    const separator = value.indexOf(":");
    if (separator === -1) {
      const key = completeFrom(existingAttributeKeys(), value.trim());
      return key === null ? null : key + ": ";
    }
    const key = value.slice(0, separator).trim();
    const typed = value.slice(separator + 1).trimStart();
    const match = completeFrom(existingAttributeValues(key), typed);
    if (match === null) {
      return null;
    }
    const spacing = value.slice(separator + 1, value.length - typed.length);
    return value.slice(0, separator + 1) + (spacing || " ") + match;
  }

  /**
   * Shows the rest of the completing entry after the typed text in gray.
   *
   * @param {AttributeField} field
   */
  function renderAttributeCompletion(field) {
    const completion = attributeCompletion(field.input.value);
    drawGhost(
      field.input,
      field.ghost,
      completion === null ? "" : completion.slice(field.input.value.length),
    );
  }

  /**
   * @param {{key: string, value: string}} entry
   * @returns {string} The entry as it should be shown in a chip.
   */
  function formatEntry(entry) {
    return entry.value ? entry.key + ": " + entry.value : entry.key + ":";
  }

  /**
   * Draws the field's attributes as chips with remove buttons.
   *
   * @param {AttributeField} field
   */
  function renderAttributeChips(field) {
    field.list.replaceChildren();
    field.entries.forEach(function (entry, index) {
      const chip = document.createElement("li");
      chip.className = "tag-chip";
      const text = document.createElement("span");
      text.textContent = formatEntry(entry);
      const remove = document.createElement("button");
      remove.className = "tag-chip__remove";
      remove.type = "button";
      remove.textContent = "\u00d7";
      remove.setAttribute("aria-label", "Remove " + formatEntry(entry));
      remove.addEventListener("click", function () {
        removeAttribute(field, index);
      });
      chip.addEventListener("click", function (event) {
        const target = /** @type {Element} */ (event.target);
        if (!target.closest(".tag-chip__remove")) {
          yankAttribute(field, index);
        }
      });
      chip.append(text, remove);
      field.list.append(chip);
    });
  }

  /**
   * Adds one entry to the field. An entry with the same key is replaced.
   *
   * @param {AttributeField} field
   * @param {{key: string, value: string}} entry
   */
  function addEntry(field, entry) {
    const index = field.entries.findIndex(function (existing) {
      return existing.key === entry.key;
    });
    if (index === -1) {
      field.entries.push(entry);
    } else {
      field.entries[index] = entry;
    }
    renderAttributeChips(field);
  }

  /**
   * Removes one entry from the field.
   *
   * @param {AttributeField} field
   * @param {number} index
   */
  function removeAttribute(field, index) {
    field.entries.splice(index, 1);
    renderAttributeChips(field);
  }

  /**
   * Moves an entry out of the chips and back into the input for editing.
   *
   * @param {AttributeField} field
   * @param {number} index
   */
  function yankAttribute(field, index) {
    const text = formatEntry(field.entries[index]);
    removeAttribute(field, index);
    field.input.value = text;
    field.input.setSelectionRange(text.length, text.length);
    field.ghost.replaceChildren();
    field.input.focus();
  }

  /**
   * Replaces the field's entries and clears the input.
   *
   * @param {AttributeField} field
   * @param {{key: string, value: string}[]} entries
   */
  function setAttributes(field, entries) {
    field.entries = entries;
    field.input.value = "";
    renderAttributeChips(field);
  }

  /**
   * Commits the typed entry into the field. A repeated key keeps the last value.
   *
   * @param {AttributeField} field
   * @returns {string | null} The message for a refused entry or null when accepted.
   */
  function commitAttribute(field) {
    const raw = field.input.value.trim();
    if (!raw) {
      return null;
    }
    const separator = raw.indexOf(":");
    if (separator === -1) {
      return "Use key: value.";
    }
    const key = raw.slice(0, separator).trim();
    if (!key) {
      return "Enter a key before the colon.";
    }
    const value = raw.slice(separator + 1).trim();
    if (!value) {
      return "Enter a value after the colon.";
    }
    addEntry(field, { key: key, value: value });
    field.input.value = "";
    return null;
  }

  /**
   * Commits on Enter.
   * Fills in the suggestion on Tab, Enter or Right Arrow while one shows.
   * Dismisses the suggestion on Escape.
   * Moves the last chip back into the field on Backspace if the field is empty.
   * Enter in an empty field submits the form.
   *
   * @param {KeyboardEvent} event
   * @param {AttributeField} field
   */
  function handleAttributeKey(event, field) {
    const completion = field.ghost.firstChild
      ? attributeCompletion(field.input.value)
      : null;
    if (completion !== null && acceptsCompletion(event, field.input)) {
      event.preventDefault();
      field.input.value = completion;
      field.ghost.replaceChildren();
      return;
    }
    if (event.key === "Escape" && field.ghost.firstChild) {
      event.preventDefault();
      event.stopPropagation();
      field.ghost.replaceChildren();
      return;
    }
    if (event.key === "Enter" && field.input.value.trim() === "") {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const error = commitAttribute(field);
      field.error.textContent = error ?? "";
      field.ghost.replaceChildren();
      return;
    }
    if (event.key === "Backspace" && field.input.value === "") {
      const last = field.entries[field.entries.length - 1];
      if (last !== undefined) {
        event.preventDefault();
        yankAttribute(field, field.entries.length - 1);
      }
    }
  }

  /**
   * Adds the key handling and the completion preview to one attribute field. The
   * preview clears when the field loses focus.
   *
   * @param {AttributeField} field
   */
  function wireAttributeField(field) {
    field.input.addEventListener("keydown", function (event) {
      handleAttributeKey(event, field);
    });
    field.input.addEventListener("input", function () {
      renderAttributeCompletion(field);
      field.error.textContent = "";
    });
    field.input.addEventListener("blur", function () {
      field.ghost.replaceChildren();
    });
  }

  /**
   * Lists the field's committed entries as text attributes.
   *
   * @param {AttributeField} field
   * @returns {Attribute[]}
   */
  function fieldAttributes(field) {
    return /** @type {Attribute[]} */ (
      field.entries.map(function (entry) {
        return { kind: "text", key: entry.key, value: entry.value };
      })
    );
  }

  /**
   * Validates the name and the attributes.
   * On a failure: shows the message and leaves every field as typed.
   * On a success: adds the item, clears the form, and focuses the name field.
   *
   * @param {SubmitEvent} event
   */
  function submitForm(event) {
    event.preventDefault();

    const name = elements.nameInput.value.trim();
    if (!name) {
      elements.formError.textContent = "Enter a name for the item.";
      elements.nameInput.focus();
      return;
    }

    const attributeError = commitAttribute(createAttributes);
    if (attributeError !== null) {
      elements.attributeError.textContent = attributeError;
      elements.attributesInput.focus();
      return;
    }

    items.unshift({
      id: createId(),
      name: name,
      description: elements.descriptionInput.value,
      state: "live",
      createdAt: new Date().toISOString(),
      attributes: fieldTags(createTags).concat(
        fieldAttributes(createAttributes),
      ),
    });

    elements.formError.textContent = "";
    elements.attributeError.textContent = "";
    elements.form.reset();
    setTags(createTags, []);
    setAttributes(createAttributes, []);
    saveItems();
    renderList();
    renderSpace();
    elements.nameInput.focus();
  }

  /**
   * Input handler. Clears the form error when the name is edited.
   */
  function clearFormError() {
    if (elements.formError.textContent) {
      elements.formError.textContent = "";
    }
  }

  /**
   * Hides the corrupt-data notice.
   */
  function dismissStorageNotice() {
    elements.storageNotice.hidden = true;
  }

  /**
   * Submits the form on Control+Enter. A plain Enter still inserts a newline.
   *
   * @param {KeyboardEvent} event
   */
  function submitOnControlEnter(event) {
    if (event.key === "Enter" && event.ctrlKey) {
      event.preventDefault();
      elements.form.requestSubmit();
    }
  }

  /**
   * Submits the panel's form on Control+Enter. A plain Enter still inserts a newline.
   *
   * @param {KeyboardEvent} event
   */
  function submitPopupOnControlEnter(event) {
    if (event.key === "Enter" && event.ctrlKey) {
      event.preventDefault();
      elements.popupForm.requestSubmit();
    }
  }

  const stored = loadStoredItems();
  items.push(...stored.items);
  elements.storageNotice.hidden = !stored.corrupt;

  elements.form.addEventListener("submit", submitForm);
  wireTagField(createTags);
  wireTagField(editTags);
  wireAttributeField(createAttributes);
  wireAttributeField(editAttributes);
  elements.nameInput.addEventListener("input", clearFormError);
  elements.descriptionInput.addEventListener("keydown", submitOnControlEnter);
  elements.storageNoticeDismiss.addEventListener("click", dismissStorageNotice);
  elements.popupClose.addEventListener("click", closePopup);
  elements.popupForm.addEventListener("submit", saveEdit);
  elements.popup.addEventListener("click", function (event) {
    if (editingItemId !== null || pinnedItemId === null) {
      return;
    }
    if (
      event.target instanceof Element && event.target.closest(".popup__close")
    ) {
      return;
    }
    openItem(pinnedItemId, true);
  });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") {
      return;
    }
    if (!elements.valueMenu.hidden) {
      closeValueMenu();
      return;
    }
    if (!elements.popup.hidden) {
      closePopup();
    }
  });
  elements.popupDescriptionInput.addEventListener(
    "keydown",
    submitPopupOnControlEnter,
  );
  document.addEventListener("click", function (event) {
    if (elements.popup.hidden) {
      return;
    }
    const path = event.composedPath();
    if (path.includes(elements.popup) || path.includes(elements.world)) {
      return;
    }
    closePopup();
  });
  elements.clearItems.addEventListener("click", clearItems);
  elements.matchToggle.addEventListener("click", function () {
    matchAll = !matchAll;
    setMatchMode();
    colorDots();
  });
  elements.filterInvert.addEventListener("click", function () {
    invertFilters = !invertFilters;
    elements.filterInvert.textContent = invertFilters ? "Inverted" : "Invert";
    elements.filterInvert.setAttribute(
      "aria-pressed",
      invertFilters ? "true" : "false",
    );
    elements.filterInvert.classList.toggle(
      "filter-chip--inverted",
      invertFilters,
    );
    colorDots();
  });
  elements.viewChips.addEventListener("click", function (event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }
    const caret = target.closest(".filter-chip__more");
    if (caret instanceof HTMLElement && caret.dataset.filter) {
      openValueMenu(caret.dataset.filter, caret);
      return;
    }
    const chip = target.closest(".filter-chip");
    if (chip instanceof HTMLElement && chip.dataset.filter) {
      toggleFilter(chip, chip.dataset.filter);
    }
  });
  elements.viewChips.addEventListener("scroll", function () {
    const caret = elements.viewChips.querySelector(
      '.filter-chip__more[aria-expanded="true"]',
    );
    if (caret instanceof HTMLElement) {
      placeValueMenu(caret);
    }
  });
  elements.valueMenu.addEventListener("click", function (event) {
    const button = event.target instanceof Element
      ? event.target.closest(".value-menu__value")
      : null;
    const filter = elements.valueMenu.dataset.filter;
    if (button instanceof HTMLElement && button.dataset.value && filter) {
      toggleValue(filter, button.dataset.value, button);
    }
  });
  document.addEventListener("click", function (event) {
    if (elements.valueMenu.hidden) {
      return;
    }
    if (event.composedPath().includes(elements.valueMenu)) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target && target.closest(".filter-chip__more")) {
      return;
    }
    closeValueMenu();
  });
  elements.exportButton.addEventListener("click", exportItems);
  elements.importButton.addEventListener("click", function () {
    elements.importFile.click();
  });
  elements.importFile.addEventListener("change", function () {
    const file = elements.importFile.files
      ? elements.importFile.files[0]
      : null;
    if (file) {
      importItems(file);
    }
    elements.importFile.value = "";
  });
  renderList();
  renderSpace();
  loadViewCount();
})();
