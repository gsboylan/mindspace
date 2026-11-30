(function () {
  "use strict";

  function init() {
    console.log("loaded")
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
