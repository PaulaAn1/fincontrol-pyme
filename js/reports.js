/* Formato monetario, escape de HTML y descarga de archivos. */
(function () {
  "use strict";
  const currency = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
  const money = (value) => currency.format(value);
  const escapeHTML = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
    );

  function download(filename, contents, mimeType) {
    const url = URL.createObjectURL(new Blob([contents], { type: mimeType }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvCell(value) {
    let safe = String(value ?? "");
    // Impide que Excel interprete conceptos o nombres como fórmulas.
    if (typeof value === "string" && /^[\s\uFEFF]*[=+\-@\t\r\n]/u.test(safe)) {
      safe = "'" + safe;
    }
    return '"' + safe.replace(/"/g, '""') + '"';
  }

  function downloadCSV(type, records) {
    const movement = type === "m";
    const headings = movement
      ? ["fecha", "tipo", "concepto", "categoria", "valor_cop"]
      : [type === "r" ? "cliente" : "proveedor", "concepto", "vencimiento", "estado", "fecha_pago", "valor_cop"];
    const rows = records.map((record) => movement
      ? [record.date, record.type, record.concept, record.cat, record.amount]
      : [record.name, record.concept, record.due, record.status, record.paidOn, record.amount]);
    const csv = [headings, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
    const names = { m: "movimientos", r: "por_cobrar", p: "por_pagar" };
    download("fincontrol_" + names[type] + ".csv", "\ufeff" + csv, "text/csv;charset=utf-8");
  }

  function downloadBackup(data) {
    const backup = { app: "FinControl Pyme", version: 2, data };
    download("fincontrol_respaldo.json", JSON.stringify(backup, null, 2), "application/json");
  }

  window.FCReports = { money, escapeHTML, downloadCSV, downloadBackup };
})();
