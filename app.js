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
  };

  /**
   * @returns {string} Identifier unique within one page session.
   */
  function createId() {
    return Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 8);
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
    renderList();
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

  elements.form.addEventListener("submit", submitForm);
  elements.nameInput.addEventListener("input", clearFormError);
  elements.attributesInput.addEventListener("input", clearAttributeError);

  renderList();
})();
