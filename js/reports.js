/* Formato monetario, protección de HTML y descarga de reportes. */
(function () {
  "use strict";
  const money = (value) =>
    new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      maximumFractionDigits: 0,
    }).format(Number(value) || 0);
  const escapeHTML = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  function downloadCSV(records) {
    const rows = [
      ["fecha", "tipo", "concepto", "categoria", "valor_cop"],
      ...records.map((x) => [x.date, x.type, x.concept, x.cat, x.amount]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map((value) => '"' + String(value ?? "").replace(/"/g, '""') + '"')
          .join(","),
      )
      .join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "fincontrol_movimientos.csv";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  window.FCReports = { money, escapeHTML, downloadCSV };
})();
