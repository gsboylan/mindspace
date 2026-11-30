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
   * @property {string} createdAt ISO 8601 timestamp.
   * @property {Attribute[]} attributes
   */

  /** @type {Item[]} */
  const items = [];

  const STORAGE_KEY = "mindspace.items";
  const STORAGE_VERSION = 1;
  const DOT_RADIUS = 6;
  const DOT_SPACING = 36;
  const DOT_COLUMNS = 8;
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

      const name = document.createElement("span");
      name.className = "item-list__name";
      name.textContent = item.name;
      row.append(name);

      if (item.description) {
        const description = document.createElement("span");
        description.className = "item-list__description";
        description.textContent = item.description;
        row.append(description);
      }

      if (item.attributes.length > 0) {
        const attributes = document.createElement("span");
        attributes.className = "item-list__attributes";
        attributes.textContent = item.attributes.map(formatAttribute).join(
          " · ",
        );
        row.append(attributes);
      }

      elements.itemList.append(row);
    });

    elements.listEmptyNote.hidden = items.length > 0;
  }

  /**
   * Draws one dot per live item on a grid centred in the space, each named by a
   * native tooltip.
   */
  function renderSpace() {
    const liveItems = items.filter(function (item) {
      return item.state === "live";
    });
    const bounds = elements.space.getBoundingClientRect();
    const columns = Math.min(DOT_COLUMNS, liveItems.length);
    const rows = Math.ceil(liveItems.length / DOT_COLUMNS);
    const offsetX = (bounds.width - (columns - 1) * DOT_SPACING) / 2;
    const offsetY = (bounds.height - (rows - 1) * DOT_SPACING) / 2;

    elements.world.replaceChildren();
    elements.spaceEmptyNote.hidden = liveItems.length > 0;

    liveItems.forEach(function (item, index) {
      const dot = document.createElementNS(SVG_NAMESPACE, "circle");
      dot.setAttribute("class", "dot");
      dot.setAttribute("r", String(DOT_RADIUS));
      dot.setAttribute(
        "cx",
        String(offsetX + (index % DOT_COLUMNS) * DOT_SPACING),
      );
      dot.setAttribute(
        "cy",
        String(offsetY + Math.floor(index / DOT_COLUMNS) * DOT_SPACING),
      );

      const name = document.createElementNS(SVG_NAMESPACE, "title");
      name.textContent = item.name;
      dot.append(name);

      elements.world.append(dot);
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
   * every field as typed. On success, adds the item, clears the form, and focuses the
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

  const stored = loadStoredItems();
  items.push(...stored.items);
  elements.storageNotice.hidden = !stored.corrupt;

  elements.form.addEventListener("submit", submitForm);
  elements.nameInput.addEventListener("input", clearFormError);
  elements.attributesInput.addEventListener("input", clearAttributeError);
  elements.storageNoticeDismiss.addEventListener("click", dismissStorageNotice);
  renderList();
  renderSpace();
})();
