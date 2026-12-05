// @ts-check

(function () {
  "use strict";

  const elements = {
    space: /** @type {HTMLElement} */ (document.getElementById("space")),
    world: /** @type {SVGGElement} */ (/** @type {unknown} */ (
      document.getElementById("space-world")
    )),
    zoomIn:
      /** @type {HTMLButtonElement} */ (document.getElementById("zoom-in")),
    zoomOut:
      /** @type {HTMLButtonElement} */ (document.getElementById("zoom-out")),
  };

  const MIN_SCALE = 0.25;
  const MAX_SCALE = 4;
  const ZOOM_STEP = 1.2;
  /// Zoom-to-fit will not take up more than this much of the window in either axis
  const FIT_FRACTION_PCT = 75;

  const camera = { x: 0, y: 0, scale: 1 };

  /** @type {number | null} */
  let panPointerId = null;
  let panX = 0;
  let panY = 0;

  /**
   * @param {number} value
   * @param {number} minimum
   * @param {number} maximum
   * @returns {number} The value held between the two bounds.
   */
  function clamp(value, minimum, maximum) {
    return Math.min(Math.max(value, minimum), maximum);
  }

  /**
   * Writes the camera into the world transform and disables each zoom button at
   * its limit.
   */
  function applyCamera() {
    elements.world.setAttribute(
      "transform",
      "translate(" + camera.x + " " + camera.y + ") scale(" + camera.scale +
        ")",
    );
    elements.zoomIn.disabled = camera.scale >= MAX_SCALE;
    elements.zoomOut.disabled = camera.scale <= MIN_SCALE;
  }

  /**
   * Scales the camera about a point in space coordinates.
   *
   * @param {number} x
   * @param {number} y
   * @param {number} factor
   */
  function zoomAround(x, y, factor) {
    const nextScale = clamp(camera.scale * factor, MIN_SCALE, MAX_SCALE);
    const ratio = nextScale / camera.scale;
    camera.x = x - (x - camera.x) * ratio;
    camera.y = y - (y - camera.y) * ratio;
    camera.scale = nextScale;
    applyCamera();
  }

  /**
   * @param {EventTarget | null} target
   * @returns {boolean} Whether the target sits inside the zoom control.
   */
  function isControl(target) {
    return target instanceof Element &&
      target.closest(".space__controls") !== null;
  }

  /**
   * @param {EventTarget | null} target
   * @returns {boolean} Whether the target is a dot.
   */
  function isDot(target) {
    return target instanceof Element && target.classList.contains("dot");
  }

  /**
   * @param {EventTarget | null} target
   * @returns {boolean} Whether the target sits inside the details panel.
   */
  function isPopup(target) {
    return target instanceof Element && target.closest(".popup") !== null;
  }

  /**
   * Begins a drag. Ignores secondary buttons, the zoom control, dots and the
   * details panel.
   *
   * Capturing the pointer on the space would retarget the click away from the
   * pressed element so a press on a dot or the panel leaves the pointer alone.
   *
   * @param {PointerEvent} event
   */
  function startPan(event) {
    if (
      event.button !== 0 || isControl(event.target) || isDot(event.target) ||
      isPopup(event.target)
    ) {
      return;
    }
    panPointerId = event.pointerId;
    panX = event.clientX;
    panY = event.clientY;
    try {
      elements.space.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events have no pointer to capture.
    }
    elements.space.classList.add("space--panning");
  }

  /**
   * Moves the camera by the pointer delta since the previous move.
   *
   * @param {PointerEvent} event
   */
  function movePan(event) {
    if (event.pointerId !== panPointerId) {
      return;
    }
    camera.x += event.clientX - panX;
    camera.y += event.clientY - panY;
    panX = event.clientX;
    panY = event.clientY;
    applyCamera();
  }

  /**
   * Ends the drag and drops the pointer capture.
   *
   * @param {PointerEvent} event
   */
  function endPan(event) {
    if (event.pointerId !== panPointerId) {
      return;
    }
    panPointerId = null;
    if (elements.space.hasPointerCapture(event.pointerId)) {
      elements.space.releasePointerCapture(event.pointerId);
    }
    elements.space.classList.remove("space--panning");
  }

  /**
   * Zooms about the pointer position by an amount that grows with the wheel
   * delta.
   *
   * @param {WheelEvent} event
   */
  function zoomOnWheel(event) {
    event.preventDefault();
    const bounds = elements.space.getBoundingClientRect();
    const factor = Math.exp(-event.deltaY * 0.0015);
    zoomAround(event.clientX - bounds.left, event.clientY - bounds.top, factor);
  }

  function zoomIn() {
    const bounds = elements.space.getBoundingClientRect();
    zoomAround(bounds.width / 2, bounds.height / 2, ZOOM_STEP);
  }

  function zoomOut() {
    const bounds = elements.space.getBoundingClientRect();
    zoomAround(bounds.width / 2, bounds.height / 2, 1 / ZOOM_STEP);
  }

  /**
   * Frames a box defined in space coordinates and centers it. If needed, zooms out so
   * neither side of the box occupies more than FIT_FRACTION_PCT percent of the window.
   *
   * @param {Event} event
   */
  function fitBox(event) {
    const box =
      /** @type {{left: number, top: number, right: number, bottom: number}} */ (
        /** @type {CustomEvent} */ (event).detail
      );
    const bounds = elements.space.getBoundingClientRect();
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    const widthScale = width > 0 ? bounds.width / width : Infinity;
    const heightScale = height > 0 ? bounds.height / height : Infinity;
    const fitted = Math.min(widthScale, heightScale);
    const scale = Number.isFinite(fitted)
      ? fitted * (FIT_FRACTION_PCT / 100)
      : 1;
    camera.scale = clamp(scale, MIN_SCALE, MAX_SCALE);
    camera.x = bounds.width / 2 -
      ((box.left + box.right) / 2) * camera.scale;
    camera.y = bounds.height / 2 -
      ((box.top + box.bottom) / 2) * camera.scale;
    applyCamera();
  }

  /**
   * Moves the view by an offset in screen pixels.
   *
   * @param {Event} event
   */
  function panByOffset(event) {
    const detail = /** @type {{x: number, y: number}} */ (
      /** @type {CustomEvent} */ (event).detail
    );
    camera.x += detail.x;
    camera.y += detail.y;
    applyCamera();
  }

  /**
   * Finds the distance in one axis required to fit a defined span within some
   * minimum and maximum coordinates. A span already within the coordinates
   * returns 0.
   *
   * @param {number} start Start of the span
   * @param {number} end End of the span
   * @param {number} minimum Minimum allowable coordinate in the axis
   * @param {number} maximum Maximum allowable coordinate in the axis
   * @returns {number} Pixels to move the span. Zero when it already fits.
   */
  function panIntoBand(start, end, minimum, maximum) {
    if (start < minimum) {
      return minimum - start;
    }
    if (end > maximum) {
      return maximum - end;
    }
    return 0;
  }

  /**
   * Pans the space just enough to bring a box inside the zoom-to-fit area. A box
   * already inside that area leaves the camera alone.
   *
   * @param {Event} event
   */
  function ensureInsideFit(event) {
    const box =
      /** @type {{left: number, top: number, right: number, bottom: number}} */ (
        /** @type {CustomEvent} */ (event).detail
      );
    const bounds = elements.space.getBoundingClientRect();
    const insetX = (bounds.width * (100 - FIT_FRACTION_PCT)) / 200;
    const insetY = (bounds.height * (100 - FIT_FRACTION_PCT)) / 200;
    const offsetX = panIntoBand(
      box.left,
      box.right,
      bounds.left + insetX,
      bounds.right - insetX,
    );
    const offsetY = panIntoBand(
      box.top,
      box.bottom,
      bounds.top + insetY,
      bounds.bottom - insetY,
    );
    if (offsetX === 0 && offsetY === 0) {
      return;
    }
    camera.x += offsetX;
    camera.y += offsetY;
    applyCamera();
  }

  elements.space.addEventListener("pointerdown", startPan);
  elements.space.addEventListener("pointermove", movePan);
  elements.space.addEventListener("pointerup", endPan);
  elements.space.addEventListener("pointercancel", endPan);
  elements.space.addEventListener("wheel", zoomOnWheel, { passive: false });
  elements.space.addEventListener("spacepan", panByOffset);
  elements.space.addEventListener("spaceensure", ensureInsideFit);
  elements.space.addEventListener("spacefit", fitBox);
  elements.zoomIn.addEventListener("click", zoomIn);
  elements.zoomOut.addEventListener("click", zoomOut);

  applyCamera();
})();
