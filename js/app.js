/* Controlador principal: navegación, formularios, cálculos y eventos. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { money, escapeHTML, downloadCSV } = window.FCReports;
  const storage = window.FCStorage;
  let db = storage.load();
  const uid = () =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const today = () => {
    const d = new Date();
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, "0"),
      String(d.getDate()).padStart(2, "0"),
    ].join("-");
  };
  const sum = (items) =>
    items.reduce((total, x) => total + (Number(x.amount) || 0), 0);
  function notify(message, error = false) {
    const el = $("message");
    el.textContent = message;
    el.classList.toggle("error", error);
    el.classList.remove("hidden");
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => el.classList.add("hidden"), 3500);
  }
  function persist() {
    if (!storage.save(db))
      notify(
        "Los cambios funcionan, pero el navegador no permitió guardarlos permanentemente.",
        true,
      );
    render();
  }
  function showTab(tab) {
    document.querySelectorAll("[data-tab]").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    document
      .querySelectorAll(".view")
      .forEach((view) => view.classList.toggle("hidden", view.id !== tab));
  }
  function table(id, heads, rows) {
    $(id).innerHTML = rows.length
      ? "<table><thead><tr>" +
        heads
          .map((x) => '<th scope="col">' + escapeHTML(x) + "</th>")
          .join("") +
        "</tr></thead><tbody>" +
        rows.join("") +
        "</tbody></table>"
      : '<div class="empty">No hay registros.</div>';
  }
  function render() {
    const inc = sum(db.m.filter((x) => x.type === "Ingreso"));
    const exp = sum(db.m.filter((x) => x.type === "Gasto"));
    $("mi").textContent = money(inc);
    $("me").textContent = money(exp);
    $("mn").textContent = money(inc - exp);
    $("mn").className = "metric " + (inc >= exp ? "positive" : "negative");
    const pendingR = sum(db.r.filter((x) => x.status === "Pendiente"));
    const pendingP = sum(db.p.filter((x) => x.status === "Pendiente"));
    $("mo").textContent = money(pendingR) + " / " + money(pendingP);
    const month = $("month").value;
    const current = db.m.filter((x) => String(x.date).startsWith(month));
    const a = sum(current.filter((x) => x.type === "Ingreso"));
    const b = sum(current.filter((x) => x.type === "Gasto"));
    $("monthly").textContent =
      `${month}: ingresos ${money(a)}, gastos ${money(b)}, resultado estimado ${money(a - b)}.`;
    const recent = [...db.m]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 5);
    table(
      "recent",
      ["Fecha", "Tipo", "Concepto", "Valor"],
      recent.map(
        (x) =>
          `<tr><td>${escapeHTML(x.date)}</td><td>${escapeHTML(x.type)}</td><td>${escapeHTML(x.concept)}</td><td>${money(x.amount)}</td></tr>`,
      ),
    );
    renderMoves();
    renderAccounts("r");
    renderAccounts("p");
  }
  function renderMoves() {
    const filter = $("filter").value,
      query = $("search").value.trim().toLocaleLowerCase("es");
    const items = db.m
      .filter(
        (x) =>
          (filter === "Todos" || x.type === filter) &&
          String(x.concept).toLocaleLowerCase("es").includes(query),
      )
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    table(
      "mlist",
      ["Fecha", "Tipo", "Concepto", "Categoría", "Valor", "Acciones"],
      items.map(
        (x) =>
          `<tr><td>${escapeHTML(x.date)}</td><td>${escapeHTML(x.type)}</td><td>${escapeHTML(x.concept)}</td><td>${escapeHTML(x.cat)}</td><td>${money(x.amount)}</td><td><div class="actions"><button type="button" data-action="edit-m" data-id="${escapeHTML(x.id)}">Editar</button><button type="button" class="danger" data-action="delete-m" data-id="${escapeHTML(x.id)}">Borrar</button></div></td></tr>`,
      ),
    );
  }
  function resetMovement() {
    $("mf").reset();
    $("mid").value = "";
    $("date").value = today();
    $("mTitle").textContent = "Registrar movimiento";
    $("cancelM").classList.add("hidden");
  }
  function saveMovement(event) {
    event.preventDefault();
    const id = $("mid").value;
    const record = {
      id: id || uid(),
      type: $("type").value,
      date: $("date").value,
      concept: $("concept").value.trim(),
      cat: $("cat").value,
      amount: Number($("amount").value),
    };
    if (
      !record.date ||
      !record.concept ||
      !Number.isSafeInteger(record.amount) ||
      record.amount <= 0
    ) {
      notify(
        "Completa fecha, concepto y valor positivo en pesos enteros.",
        true,
      );
      return;
    }
    if (id) db.m = db.m.map((x) => (x.id === id ? record : x));
    else db.m.push(record);
    resetMovement();
    persist();
    notify("Movimiento guardado.");
  }
  function editMovement(id) {
    const x = db.m.find((item) => item.id === id);
    if (!x) return;
    $("mid").value = x.id;
    $("type").value = x.type;
    $("date").value = x.date;
    $("concept").value = x.concept;
    $("cat").value = x.cat;
    $("amount").value = x.amount;
    $("mTitle").textContent = "Editar movimiento";
    $("cancelM").classList.remove("hidden");
    showTab("moves");
    $("concept").focus();
  }
  const accountConfig = {
    r: { prefix: "r", form: "rf", list: "rlist", title: "rTitle", tab: "recv" },
    p: { prefix: "p", form: "pf", list: "plist", title: "pTitle", tab: "pay" },
  };
  function resetAccount(type) {
    const c = accountConfig[type];
    $(c.form).reset();
    $(c.prefix + "id").value = "";
    $(c.title).textContent =
      type === "r" ? "Nueva cuenta por cobrar" : "Nueva cuenta por pagar";
    $("cancel" + type.toUpperCase()).classList.add("hidden");
  }
  function saveAccount(event, type) {
    event.preventDefault();
    const c = accountConfig[type];
    const p = c.prefix;
    const id = $(p + "id").value;
    const x = {
      id: id || uid(),
      name: $(p + "name").value.trim(),
      concept: $(p + "concept").value.trim(),
      due: $(p + "due").value,
      amount: Number($(p + "amount").value),
      status: $(p + "status").value,
    };
    if (
      !x.name ||
      !x.concept ||
      !x.due ||
      !Number.isSafeInteger(x.amount) ||
      x.amount <= 0
    ) {
      notify("Completa todos los campos con un valor positivo.", true);
      return;
    }
    if (id) db[type] = db[type].map((y) => (y.id === id ? x : y));
    else db[type].push(x);
    resetAccount(type);
    persist();
    notify("Cuenta guardada.");
  }
  function renderAccounts(type) {
    const isR = type === "r",
      id = isR ? "rlist" : "plist";
    table(
      id,
      [
        isR ? "Cliente" : "Proveedor",
        "Concepto",
        "Vence",
        "Valor",
        "Estado",
        "Acciones",
      ],
      db[type].map(
        (x) =>
          `<tr><td>${escapeHTML(x.name)}</td><td>${escapeHTML(x.concept)}</td><td>${escapeHTML(x.due)}</td><td>${money(x.amount)}</td><td><span class="status ${x.status === "Pendiente" ? "pending" : "paid"}">${escapeHTML(x.status)}</span></td><td><div class="actions"><button type="button" data-action="edit-a" data-type="${type}" data-id="${escapeHTML(x.id)}">Editar</button><button type="button" class="danger" data-action="delete-a" data-type="${type}" data-id="${escapeHTML(x.id)}">Borrar</button></div></td></tr>`,
      ),
    );
  }
  function editAccount(type, id) {
    const c = accountConfig[type],
      x = db[type].find((item) => item.id === id);
    if (!x) return;
    const p = c.prefix;
    $(p + "id").value = x.id;
    $(p + "name").value = x.name;
    $(p + "concept").value = x.concept;
    $(p + "due").value = x.due;
    $(p + "amount").value = x.amount;
    $(p + "status").value = x.status;
    $(c.title).textContent = "Editar cuenta";
    $("cancel" + type.toUpperCase()).classList.remove("hidden");
    showTab(c.tab);
    $(p + "name").focus();
  }
  function handleTableAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const { action, id, type } = button.dataset;
    if (action === "edit-m") return editMovement(id);
    if (action === "delete-m" && confirm("¿Eliminar este movimiento?")) {
      db.m = db.m.filter((x) => x.id !== id);
      if ($("mid").value === id) resetMovement();
      persist();
      notify("Movimiento eliminado.");
    }
    if (action === "edit-a") return editAccount(type, id);
    if (action === "delete-a" && confirm("¿Eliminar esta cuenta?")) {
      db[type] = db[type].filter((x) => x.id !== id);
      if ($(type + "id").value === id) resetAccount(type);
      persist();
      notify("Cuenta eliminada.");
    }
  }
  function loadDemo() {
    if (
      !confirm(
        "Se agregarán registros ficticios a tus datos actuales. ¿Continuar?",
      )
    )
      return;
    const m = today().slice(0, 7);
    db.m.push(
      {
        id: uid(),
        type: "Ingreso",
        date: m + "-03",
        concept: "Venta de productos",
        cat: "Ventas",
        amount: 1850000,
      },
      {
        id: uid(),
        type: "Ingreso",
        date: m + "-10",
        concept: "Servicio prestado",
        cat: "Servicios",
        amount: 720000,
      },
      {
        id: uid(),
        type: "Gasto",
        date: m + "-06",
        concept: "Compra de insumos",
        cat: "Insumos",
        amount: 460000,
      },
      {
        id: uid(),
        type: "Gasto",
        date: m + "-12",
        concept: "Transporte y logística",
        cat: "Transporte",
        amount: 125000,
      },
    );
    db.r.push({
      id: uid(),
      name: "Cliente de ejemplo",
      concept: "Pedido pendiente",
      due: m + "-25",
      amount: 380000,
      status: "Pendiente",
    });
    db.p.push({
      id: uid(),
      name: "Proveedor de ejemplo",
      concept: "Materiales",
      due: m + "-28",
      amount: 210000,
      status: "Pendiente",
    });
    persist();
    notify("Datos de ejemplo agregados.");
  }
  function initialize() {
    $("month").value = today().slice(0, 7);
    $("date").value = today();
    document
      .querySelectorAll("[data-tab]")
      .forEach((b) =>
        b.addEventListener("click", () => showTab(b.dataset.tab)),
      );
    $("month").addEventListener("change", render);
    $("filter").addEventListener("change", renderMoves);
    $("search").addEventListener("input", renderMoves);
    $("mf").addEventListener("submit", saveMovement);
    $("cancelM").addEventListener("click", resetMovement);
    $("rf").addEventListener("submit", (event) => saveAccount(event, "r"));
    $("pf").addEventListener("submit", (event) => saveAccount(event, "p"));
    $("cancelR").addEventListener("click", () => resetAccount("r"));
    $("cancelP").addEventListener("click", () => resetAccount("p"));
    ["mlist", "rlist", "plist"].forEach((id) =>
      $(id).addEventListener("click", handleTableAction),
    );
    $("export").addEventListener("click", () => {
      downloadCSV(db.m);
      notify("Archivo CSV generado.");
    });
    $("demo").addEventListener("click", loadDemo);
    $("clear").addEventListener("click", () => {
      if (
        confirm(
          "Se eliminarán TODOS los registros de este navegador. ¿Continuar?",
        )
      ) {
        db = storage.empty();
        resetMovement();
        resetAccount("r");
        resetAccount("p");
        persist();
        notify("Datos eliminados.");
      }
    });
    render();
  }
  initialize();
})();
