(function () {
  "use strict";

  const script = document.currentScript;
  const gameId = script && script.dataset.gameId;
  const savePrefixes = [
    "ricochet_",
    "ricochet.v",
    "ricochetRush.",
    "shardlock.",
    "sporeling",
    "nukesnake_",
    "nukeSnake",
    "skyNinja",
    "tk_",
    "mg_",
    "ll.",
    "fl_",
    "moogen_",
    "turfborn."
  ];

  function isGameSaveKey(key) {
    return savePrefixes.some((prefix) => key.startsWith(prefix));
  }

  function notifyParent(action, key, value) {
    if (!gameId || window.parent === window || !isGameSaveKey(key || "")) return;
    window.parent.postMessage({
      type: "arcade:storage",
      gameId,
      action,
      key,
      value
    }, "*");
  }

  const setItem = Storage.prototype.setItem;
  const removeItem = Storage.prototype.removeItem;

  Storage.prototype.setItem = function (key, value) {
    setItem.call(this, key, value);
    if (this === window.localStorage) notifyParent("set", String(key), String(value));
  };

  Storage.prototype.removeItem = function (key) {
    removeItem.call(this, key);
    if (this === window.localStorage) notifyParent("remove", String(key));
  };
})();
