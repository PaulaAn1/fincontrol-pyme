/* Persistencia local: lectura, validación básica y guardado. */
(function () {
  "use strict";
  const KEY = "fc_pyme_mvp"; // Compatible con los datos del prototipo anterior.
  const empty = () => ({ m: [], r: [], p: [] });
  let memory = empty();
  function normalize(value) {
    if (!value || typeof value !== "object") return empty();
    return {
      m: Array.isArray(value.m) ? value.m : [],
      r: Array.isArray(value.r) ? value.r : [],
      p: Array.isArray(value.p) ? value.p : [],
    };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      memory = normalize(raw ? JSON.parse(raw) : empty());
    } catch (error) {
      console.warn(
        "No fue posible leer localStorage. Se utilizará memoria temporal.",
        error,
      );
    }
    return memory;
  }
  function save(data) {
    memory = normalize(data);
    try {
      localStorage.setItem(KEY, JSON.stringify(memory));
      return true;
    } catch (error) {
      console.warn("No fue posible guardar los datos en el navegador.", error);
      return false;
    }
  }
  window.FCStorage = { load, save, empty };
})();
