// @ts-check

(function() {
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
   * @property {string} createdAt ISO 8601 timestamp.
   * @property {Attribute[]} attributes
   */

  /** @type {Item[]} */
  const items = [];

  /** @type {string | null} */
  let pinnedItemId = null;

  const STORAGE_KEY = "mindspace.items";
  const STORAGE_VERSION = 1;
  const DOT_RADIUS = 6;
  const DOT_GAP = 8;
  const SIMILARITY_TARGET = 400;
  const SIMILARITY_SLOPE = 2;
  const HUE_PER_PIXEL = 0.4;
  const LAYOUT_STEPS = 400;
  const LAYOUT_PULL = 0.05;
  const SEPARATION_PASSES = 20;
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

    items.forEach(function(item) {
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
      deleteButton.addEventListener("click", function() {
        deleteItem(item.id);
      });

      row.append(content, deleteButton);
      elements.itemList.append(row);
    });

    elements.listEmptyNote.hidden = items.length > 0;
    elements.clearItems.disabled = items.length === 0;
  }

  /**
   * Deletes an item. Prompts for confirmation first.
   *
   * @param {string} itemId
   */
  function deleteItem(itemId) {
    const index = items.findIndex(function(item) {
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
   *
   * Raises an error if an item list can't be read from the file.
   *
   * @param {File} file
   */
  function importItems(file) {
    elements.importError.textContent = "";

    file.text().then(function(text) {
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

      const question = "Replace all " + items.length + " items with the " +
        storedDocument.items.length + " items from the selected file?";
      if (!confirm(question)) {
        return;
      }

      items.length = 0;
      items.push(...storedDocument.items);
      saveItems();
      renderList();
      renderSpace();
    });
  }

  /**
   * Draws one dot per live item. A dot's hue follows its place in the space. An
   * item with no attributes is grey. Hovering a dot shows the item details and
   * clicking it keeps the panel open.
   */
  function renderSpace() {
    const liveItems = items.filter(function(item) {
      return item.state === "live";
    });
    const bounds = elements.space.getBoundingClientRect();
    const middleX = bounds.width / 2;
    const middleY = bounds.height / 2;
    const positions = layoutDots(liveItems);
    pinnedItemId = null;
    elements.popup.hidden = true;
    elements.world.replaceChildren();
    elements.spaceEmptyNote.hidden = liveItems.length > 0;

    liveItems.forEach(function(item, index) {
      const position = positions[index];
      const dot = document.createElementNS(SVG_NAMESPACE, "circle");
      dot.setAttribute("class", "dot");
      dot.setAttribute("r", String(DOT_RADIUS));
      dot.setAttribute("cx", String(middleX + position.x));
      dot.setAttribute("cy", String(middleY + position.y));

      if (item.attributes.length === 0) {
        dot.style.setProperty("--dot-saturation", "0%");
      } else {
        const hueOffset = (position.x + position.y) * HUE_PER_PIXEL;
        const hue = ((hueOffset % 360) + 360) % 360;
        dot.style.setProperty("--dot-hue", hue.toFixed(1));
      }

      dot.addEventListener("pointerenter", function() {
        if (pinnedItemId === null) {
          showPopup(item, dot);
        }
      });

      dot.addEventListener("pointerleave", function() {
        if (pinnedItemId === null) {
          closePopup();
        }
      });

      dot.addEventListener("click", function() {
        pinnedItemId = item.id;
        showPopup(item, dot);
      });

      elements.world.append(dot);
    });
  }

  /**
   * Shows the details panel beside a dot.
   *
   * @param {Item} item
   * @param {SVGCircleElement} dot
   */
  function showPopup(item, dot) {
    elements.popupName.textContent = item.name;
    elements.popupDescription.textContent = item.description;
    elements.popupDescription.hidden = !item.description;

    elements.popupAttributes.replaceChildren();
    item.attributes.forEach(function(attribute) {
      const entry = document.createElement("li");
      entry.className = "popup__attribute";
      entry.textContent = formatAttribute(attribute);
      elements.popupAttributes.append(entry);
    });
    elements.popupAttributes.hidden = item.attributes.length === 0;

    elements.popup.hidden = false;

    const spaceBounds = elements.space.getBoundingClientRect();
    const dotBounds = dot.getBoundingClientRect();
    const left = dotBounds.right - spaceBounds.left + 12;
    const top = dotBounds.top - spaceBounds.top;
    const maxLeft = spaceBounds.width - elements.popup.offsetWidth - 8;
    const maxTop = spaceBounds.height - elements.popup.offsetHeight - 8;

    elements.popup.style.left = Math.max(8, Math.min(left, maxLeft)) + "px";
    elements.popup.style.top = Math.max(8, Math.min(top, maxTop)) + "px";
  }

  /**
   * Hides the details panel and lets the next hover replace it.
   */
  function closePopup() {
    pinnedItemId = null;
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
    first.attributes.forEach(function(attribute) {
      if (attribute.kind === "tag") {
        const shared = second.attributes.some(function(other) {
          return other.kind === "tag" && other.value === attribute.value;
        });
        if (shared) {
          score += 1;
        }
        return;
      }
      const match = second.attributes.find(function(other) {
        return other.kind === "text" && other.key === attribute.key;
      });
      if (match && match.kind === "text") {
        score += match.value === attribute.value ? 1 : 0.25;
      }
    });
    return score;
  }

  /**
   * Places live items by pulling each pair toward the distance set by its
   * similarity score, then pushing overlapping dots apart.
   *
   * @param {Item[]} liveItems
   * @returns {{x: number, y: number}[]} One point per item, centred on the origin.
   */
  function layoutDots(liveItems) {
    const points = liveItems.map(function(item) {
      const angle = hashFraction(item.id) * Math.PI * 2;
      const radius = 40 + hashFraction(item.id + "radius") * 100;
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    });
    const scores = liveItems.map(function(first, firstIndex) {
      return liveItems.map(function(second, secondIndex) {
        return firstIndex < secondIndex ? similarity(first, second) : 0;
      });
    });

    for (let step = 0; step < LAYOUT_STEPS; step += 1) {
      const cooling = 1 - step / LAYOUT_STEPS;
      for (let first = 0; first < points.length; first += 1) {
        for (let second = first + 1; second < points.length; second += 1) {
          const score = scores[first][second];
          const target = SIMILARITY_TARGET / (1 + SIMILARITY_SLOPE * score);
          const dx = points[second].x - points[first].x;
          const dy = points[second].y - points[first].y;
          const distance = Math.max(Math.hypot(dx, dy), 0.001);
          const shift = (distance - target) * LAYOUT_PULL * cooling;
          const stepX = (dx / distance) * shift;
          const stepY = (dy / distance) * shift;
          points[first].x += stepX;
          points[first].y += stepY;
          points[second].x -= stepX;
          points[second].y -= stepY;
        }
      }
    }

    separateDots(points);
    return centrePoints(points);
  }

  /**
   * Pushes apart every pair closer than two radii and a gap.
   *
   * @param {{x: number, y: number}[]} points
   */
  function separateDots(points) {
    const minimum = DOT_RADIUS * 2 + DOT_GAP;
    for (let pass = 0; pass < SEPARATION_PASSES; pass += 1) {
      for (let first = 0; first < points.length; first += 1) {
        for (let second = first + 1; second < points.length; second += 1) {
          const dx = points[second].x - points[first].x;
          const dy = points[second].y - points[first].y;
          const distance = Math.hypot(dx, dy);
          if (distance >= minimum) {
            continue;
          }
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
    }
  }

  /**
   * @param {{x: number, y: number}[]} points
   * @returns {{x: number, y: number}[]} The same points, moved so their middle
   * sits at the origin.
   */
  function centrePoints(points) {
    if (points.length === 0) {
      return [];
    }
    let sumX = 0;
    let sumY = 0;
    points.forEach(function(point) {
      sumX += point.x;
      sumY += point.y;
    });
    const middleX = sumX / points.length;
    const middleY = sumY / points.length;
    return points.map(function(point) {
      return { x: point.x - middleX, y: point.y - middleY };
    });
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

    return raw.split(",").reduce(function(tags, part) {
      const tag = part.trim();
      if (!tag || seen[tag]) {
        return tags;
      }
      seen[tag] = true;
      tags.push({ kind: "tag", value: tag });
      return tags;
    }, /** @type {Attribute[]} */([]));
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
  document.addEventListener("click", function(event) {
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
  elements.importButton.addEventListener("click", function() {
    elements.importFile.click();
  });
  elements.importFile.addEventListener("change", function() {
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
