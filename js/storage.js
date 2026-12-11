/* Cliente de la API y lectura de respaldos JSON. */
(function () {
  "use strict";
  const empty = () => ({ m: [], r: [], p: [] });
  let revision;
  let companyId;

  function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function normalize(data) {
    const text = (value) => typeof value === "string" && value.trim().length > 0;
    const result = empty();
    for (const key of Object.keys(result)) {
      if (!Array.isArray(data?.[key])) throw new Error("El archivo no contiene todas las listas.");
      const ids = new Set();
      result[key] = data[key].map((record) => {
        const amount = typeof record?.amount === "string" && /^\d+$/.test(record.amount)
          ? Number(record.amount)
          : record?.amount;
        if (!text(record?.id) || ids.has(record.id) || !text(record.concept) ||
            !Number.isSafeInteger(amount) || amount <= 0) {
          throw new Error("Hay registros inválidos o duplicados.");
        }
        ids.add(record.id);
        const common = { id: record.id, concept: record.concept, amount };
        if (key === "m") {
          if (!["Ingreso", "Gasto"].includes(record.type) || !validDate(record.date) || !text(record.cat)) {
            throw new Error("Hay movimientos con datos inválidos.");
          }
          return { ...common, type: record.type, date: record.date, cat: record.cat };
        }
        if (!text(record.name) || !validDate(record.due) || !["Pendiente", "Pagada"].includes(record.status)) {
          throw new Error("Hay cuentas con datos inválidos.");
        }
        const paidOn = record.paidOn ?? null;
        if (paidOn !== null && (record.status !== "Pagada" || !validDate(paidOn))) {
          throw new Error("Hay cuentas con fechas de pago inválidas.");
        }
        return { ...common, name: record.name, due: record.due, status: record.status, paidOn };
      });
    }
    return result;
  }

  async function request(route, options) {
    let response;
    try {
      response = await fetch("/api/" + route, options);
    } catch {
      throw new Error("No se pudo conectar al servidor. Verifica que python3 server.py esté en ejecución.");
    }
    if (!response.headers.get("Content-Type")?.includes("application/json")) {
      throw new Error("Inicia la aplicación con python3 server.py y abre la dirección que muestra la terminal.");
    }
    const payload = await response.json();
    if (!response.ok) {
      const error = new Error(payload.error);
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  async function load() {
    const payload = await request("data");
    const data = normalize(payload.data);
    revision = payload.revision;
    companyId = payload.company.id;
    return { data, company: payload.company };
  }

  async function save(data) {
    const validated = normalize(data);
    const payload = await request("data", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revision, companyId, data: validated }),
    });
    revision = payload.revision;
    return validated;
  }

  function session(action, credentials = {}) {
    return request(action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
    });
  }

  function readBackup(raw) {
    const backup = JSON.parse(raw);
    if (![1, 2].includes(backup?.version) || backup?.app !== "FinControl Pyme") {
      throw new Error("Selecciona un respaldo JSON de FinControl Pyme, versión 1 o 2.");
    }
    return normalize(backup.data);
  }

  window.FCStorage = { load, save, empty, validDate, readBackup, session };
})();
