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
   * Begins a drag. Ignores secondary buttons and presses on the zoom control.
   *
   * @param {PointerEvent} event
   */
  function startPan(event) {
    if (event.button !== 0 || isControl(event.target)) {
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

  elements.space.addEventListener("pointerdown", startPan);
  elements.space.addEventListener("pointermove", movePan);
  elements.space.addEventListener("pointerup", endPan);
  elements.space.addEventListener("pointercancel", endPan);
  elements.space.addEventListener("wheel", zoomOnWheel, { passive: false });
  elements.zoomIn.addEventListener("click", zoomIn);
  elements.zoomOut.addEventListener("click", zoomOut);

  applyCamera();
})();
