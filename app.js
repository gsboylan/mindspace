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

  const STORAGE_KEY = "mindspace.items";
  const STORAGE_VERSION = 1;
  const DOT_RADIUS = 8;
  const DOT_MIN_DISTANCE = 24;
  /// How far each attribute initially pushes a point from the origin
  const ATTRIBUTE_DISTANCE = 100;
  /// How much of the distance from a dot's initial position should be closed each cycle
  const ANCHOR_PULL_PCT = 2.5;
  /// Target distance for two dots with nothing in common
  const DISSIMILARITY_SPREAD = 400;
  /// How strongly similarity draws dots together
  const SIMILARITY_SLOPE = 1.5;
  /// Number of spring force cycles to evaluate
  const LAYOUT_STEPS = 10;
  /// Number of separation passes to run each round.
  /// 1 is not enough to prevent dots from landing too close, but after 2 returns diminish
  const SEPARATION_PASS_LIMIT = 3;
  /// How much of the distance from the spring force destination should be closed each cycle
  const LAYOUT_PULL_PCT = 25;
  const HUE_START = 0;
  const HUE_WIDTH = 360;
  const SATURATION_MIN_PCT = 10;
  const SATURATION_MAX_PCT = 100;
  const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

  const elements = {
    form: /** @type {HTMLFormElement} */ (document.getElementById("item-form")),
    nameInput:
      /** @type {HTMLInputElement} */ (document.getElementById("item-name")),
    descriptionInput:
      /** @type {HTMLTextAreaElement} */ (document.getElementById(
        "item-description",
      )),
    tagsInput:
      /** @type {HTMLInputElement} */ (document.getElementById("item-tags")),
    attributesInput:
      /** @type {HTMLTextAreaElement} */ (document.getElementById(
        "item-attributes",
      )),
    formError:
      /** @type {HTMLElement} */ (document.getElementById("form-error")),
    attributeError:
      /** @type {HTMLElement} */ (document.getElementById("attribute-error")),
    itemList:
      /** @type {HTMLOListElement} */ (document.getElementById("item-list")),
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
    world: /** @type {SVGGElement} */ (/** @type {unknown} */ (
      document.getElementById("space-world")
    )),
    storageNotice:
      /** @type {HTMLElement} */ (document.getElementById("storage-notice")),
    storageNoticeDismiss:
      /** @type {HTMLButtonElement} */ (document.getElementById(
        "storage-notice-dismiss",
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
    popupAttributesInput:
      /** @type {HTMLTextAreaElement} */ (document.getElementById(
        "item-popup-attributes-input",
      )),
    popupError:
      /** @type {HTMLElement} */ (document.getElementById("item-popup-error")),
    popupAttributeError: /** @type {HTMLElement} */ (document.getElementById(
      "item-popup-attribute-error",
    )),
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
   * @returns {boolean} Whether the value has every field of an item.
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
    return attribute.key + " = " + String(attribute.value);
  }

  /**
   * Rebuilds every list row from `items`. Rows follow the order of `items`.
   */
  function renderList() {
    elements.itemList.replaceChildren();

    items.forEach(function (item) {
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
        attributes.textContent = item.attributes.map(formatAttribute).join(
          ", ",
        );
        content.append(attributes);
      }

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "item-list__delete";
      deleteButton.setAttribute("aria-label", "Delete " + item.name);

      const deleteIcon = document.createElementNS(SVG_NAMESPACE, "svg");
      deleteIcon.setAttribute("class", "item-list__delete-icon");
      deleteIcon.setAttribute("viewBox", "0 0 12 12");
      deleteIcon.setAttribute("aria-hidden", "true");
      const cross = document.createElementNS(SVG_NAMESPACE, "path");
      cross.setAttribute("d", "M2 2 10 10M10 2 2 10");
      deleteIcon.append(cross);
      deleteButton.append(deleteIcon);
      deleteButton.addEventListener("click", function () {
        deleteItem(item.id);
      });

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "item-list__edit";
      editButton.setAttribute("aria-label", "Edit " + item.name);

      const editIcon = document.createElementNS(SVG_NAMESPACE, "svg");
      editIcon.setAttribute("class", "item-list__edit-icon");
      editIcon.setAttribute("viewBox", "0 0 12 12");
      editIcon.setAttribute("aria-hidden", "true");
      const pencil = document.createElementNS(SVG_NAMESPACE, "path");
      pencil.setAttribute("d", "M8.5 1.5 10.5 3.5 4 10 1.5 10.5 2 8Z");
      editIcon.append(pencil);
      editButton.append(editIcon);
      editButton.addEventListener("click", function (event) {
        event.stopPropagation();
        openItem(item.id, true);
      });

      row.addEventListener("click", function (event) {
        if (event.target instanceof Element && event.target.closest("button")) {
          return;
        }
        event.stopPropagation();
        openItem(item.id, false);
      });

      row.append(content, editButton, deleteButton);
      elements.itemList.append(row);
    });

    elements.listEmptyNote.hidden = items.length > 0;
    elements.clearItems.disabled = items.length === 0;
    elements.exportButton.disabled = items.length === 0;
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
   * Draws one dot per live item at the locations computed by layoutDots.
   *
   * A dot's hue is derived from its angle from the origin. Saturation and lightness scale with distance.
   * An item with no attributes is gray.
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
    let farthestRadius = 1;
    positions.forEach(function (position) {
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
        dot.style.setProperty("--dot-saturation", "0%");
      } else {
        const hue = hues[index];
        const reach = Math.min(
          Math.hypot(position.x, position.y) / farthestRadius,
          1,
        );
        const saturation = SATURATION_MIN_PCT +
          reach * (SATURATION_MAX_PCT - SATURATION_MIN_PCT);
        const lightness = 1 - reach;
        dot.style.setProperty("--dot-hue", hue.toFixed(1));
        dot.style.setProperty("--dot-saturation", saturation.toFixed(0) + "%");
        dot.style.setProperty("--dot-light-fraction", lightness.toFixed(3));
      }

      dot.addEventListener("pointerenter", function () {
        if (pinnedItemId === null) {
          showPopup(item, dot);
        }
      });

      dot.addEventListener("pointerleave", function () {
        if (pinnedItemId === null) {
          closePopup();
        }
      });

      dot.addEventListener("click", function () {
        openItem(item.id, false);
      });

      elements.world.append(dot);
    });
  }

  /**
   * Shows the details panel beside a dot and leaves edit mode.
   *
   * @param {Item} item
   * @param {SVGCircleElement | null} dot The dot to sit beside, or null to center the panel.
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
   */
  function startEditing(item) {
    /** @type {string[]} */
    const tags = [];
    /** @type {string[]} */
    const attributes = [];
    item.attributes.forEach(function (attribute) {
      if (attribute.kind === "tag") {
        tags.push(attribute.value);
      } else {
        attributes.push(attribute.key + ": " + attribute.value);
      }
    });

    editingItemId = item.id;
    elements.popupNameInput.value = item.name;
    elements.popupDescriptionInput.value = item.description;
    elements.popupTagsInput.value = tags.join(", ");
    elements.popupAttributesInput.value = attributes.join("\n");
    elements.popupError.textContent = "";
    elements.popupAttributeError.textContent = "";

    elements.popupDetails.hidden = true;
    elements.popupForm.hidden = false;
    elements.popup.hidden = false;
    placePopup(dotsById.get(item.id) ?? null);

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

    const parsed = parseAttributes(elements.popupAttributesInput.value);
    if (parsed.error !== undefined) {
      elements.popupAttributeError.textContent = parsed.error;
      elements.popupAttributesInput.focus();
      return;
    }

    item.name = name;
    item.description = elements.popupDescriptionInput.value;
    item.attributes = parseTags(elements.popupTagsInput.value).concat(
      parsed.attributes,
    );

    saveItems();
    renderList();
    renderSpace();
    openItem(item.id, false);
  }

  /**
   * Opens the panel for an item, in details mode or in edit mode.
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
    const dot = dotsById.get(itemId) ?? null;
    if (edit) {
      startEditing(item);
    } else {
      showPopup(item, dot);
    }
    centrePopup(dot);
  }

  /**
   * Places the panel beside a dot, or in the middle when there is no dot.
   *
   * @param {SVGCircleElement | null} dot
   */
  function placePopup(dot) {
    const spaceBounds = elements.space.getBoundingClientRect();

    if (!dot) {
      const centredLeft = (spaceBounds.width - elements.popup.offsetWidth) / 2;
      const centredTop = (spaceBounds.height - elements.popup.offsetHeight) / 2;
      elements.popup.style.left = centredLeft + "px";
      elements.popup.style.top = centredTop + "px";
      return;
    }

    const dotBounds = dot.getBoundingClientRect();
    const left = dotBounds.right - spaceBounds.left + 12;
    const top = dotBounds.top - spaceBounds.top;
    const maxLeft = spaceBounds.width - elements.popup.offsetWidth - 8;
    const maxTop = spaceBounds.height - elements.popup.offsetHeight - 8;

    elements.popup.style.left = Math.max(8, Math.min(left, maxLeft)) + "px";
    elements.popup.style.top = Math.max(8, Math.min(top, maxTop)) + "px";
  }

  /**
   * Pans the space so the panel sits in the middle, then places the panel again
   * against the moved dot.
   *
   * @param {SVGCircleElement | null} dot
   */
  function centrePopup(dot) {
    const spaceBounds = elements.space.getBoundingClientRect();
    const popupBounds = elements.popup.getBoundingClientRect();
    const offsetX = spaceBounds.left + spaceBounds.width / 2 -
      (popupBounds.left + popupBounds.width / 2);
    const offsetY = spaceBounds.top + spaceBounds.height / 2 -
      (popupBounds.top + popupBounds.height / 2);
    if (Math.abs(offsetX) < 0.5 && Math.abs(offsetY) < 0.5) {
      return;
    }

    elements.space.dispatchEvent(
      new CustomEvent("spacepan", { detail: { x: offsetX, y: offsetY } }),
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
        score += match.value === attribute.value ? 1 : 0.25;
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
   * score, and pulls each dot back toward the point its attributes give it, so
   * a new item moves the others only as far as the springs reach. Each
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
   * Reads one `key: value` per line and splits each line on its first colon. Skips blank
   * lines. Error messages number lines as typed. A value may be empty. A repeated key
   * keeps the last value.
   *
   * @param {string} raw
   * @returns {{attributes: Attribute[], error?: undefined} | {attributes?: undefined, error: string}}
   */
  function parseAttributes(raw) {
    const lines = raw.split("\n");
    /** @type {Attribute[]} */
    const attributes = [];
    /** @type {Record<string, number>} */
    const indexByKey = Object.create(null);

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index].trim();
      if (!line) {
        continue;
      }

      const separator = line.indexOf(":");
      if (separator === -1) {
        return { error: "Line " + (index + 1) + ": use key: value." };
      }

      const key = line.slice(0, separator).trim();
      if (!key) {
        return {
          error: "Line " + (index + 1) + ": enter a key before the colon.",
        };
      }

      /** @type {Attribute} */
      const attribute = {
        kind: "text",
        key: key,
        value: line.slice(separator + 1).trim(),
      };
      if (key in indexByKey) {
        attributes[indexByKey[key]] = attribute;
      } else {
        indexByKey[key] = attributes.length;
        attributes.push(attribute);
      }
    }

    return { attributes: attributes };
  }

  /**
   * Validates the name and the attributes. On a failure, shows the message and leaves
   * every field as typed. On success, adds the item, clears the form and focuses the
   * name field.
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

    const parsed = parseAttributes(elements.attributesInput.value);
    if (parsed.error !== undefined) {
      elements.attributeError.textContent = parsed.error;
      elements.attributesInput.focus();
      return;
    }

    items.unshift({
      id: createId(),
      name: name,
      description: elements.descriptionInput.value,
      state: "live",
      createdAt: new Date().toISOString(),
      attributes: parseTags(elements.tagsInput.value).concat(parsed.attributes),
    });

    elements.formError.textContent = "";
    elements.attributeError.textContent = "";
    elements.form.reset();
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
   * Input handler. Clears the attribute error when the attributes text is edited.
   */
  function clearAttributeError() {
    if (elements.attributeError.textContent) {
      elements.attributeError.textContent = "";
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
  elements.nameInput.addEventListener("input", clearFormError);
  elements.attributesInput.addEventListener("input", clearAttributeError);
  elements.descriptionInput.addEventListener("keydown", submitOnControlEnter);
  elements.attributesInput.addEventListener("keydown", submitOnControlEnter);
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
    if (event.key === "Escape" && !elements.popup.hidden) {
      closePopup();
    }
  });
  elements.popupDescriptionInput.addEventListener(
    "keydown",
    submitPopupOnControlEnter,
  );
  elements.popupAttributesInput.addEventListener(
    "keydown",
    submitPopupOnControlEnter,
  );
  document.addEventListener("click", function (event) {
    const target = event.target;
    if (elements.popup.hidden || !(target instanceof Node)) {
      return;
    }
    if (elements.popup.contains(target) || elements.world.contains(target)) {
      return;
    }
    closePopup();
  });
  elements.clearItems.addEventListener("click", clearItems);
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
})();
