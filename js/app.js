/* Controlador principal: navegación, formularios, cálculos y eventos. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { money, escapeHTML, downloadCSV, downloadBackup } = window.FCReports;
  const storage = window.FCStorage;
  let db = storage.empty();
  let storageReady = false;
  let saving = false;
  const sessionEvent = "fincontrol_session_changed";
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
    items.reduce((total, x) => total + BigInt(x.amount), 0n);
  function notify(message, error = false) {
    const el = $("message");
    el.textContent = message;
    el.classList.toggle("error", error);
    el.classList.remove("hidden");
    clearTimeout(notify.timer);
    if (!error) notify.timer = setTimeout(() => el.classList.add("hidden"), 4000);
  }
  function updateControls() {
    $("workspace").querySelectorAll('form button[type="submit"], [data-write], [data-export], #backup').forEach((control) => {
      control.disabled = !storageReady || saving;
    });
    $("workspace").querySelectorAll("form").forEach((form) => { form.inert = saving; });
  }
  async function persist(next, message) {
    if (!storageReady || saving) return false;
    saving = true;
    updateControls();
    try {
      db = await storage.save(next);
      render();
      notify(message);
      return true;
    } catch (error) {
      if (error.status === 401) window.location.reload();
      notify(error.message || "No se pudo guardar en SQLite.", true);
      return false;
    } finally {
      saving = false;
      updateControls();
    }
  }
  function saveRecord(key, id, record, message) {
    if (id && !db[key].some((item) => item.id === id)) {
      notify("El registro ya no está disponible.", true);
      return false;
    }
    const records = id
      ? db[key].map((item) => item.id === id ? record : item)
      : [...db[key], record];
    return persist({ ...db, [key]: records }, message);
  }
  function showTab(tab) {
    document.querySelectorAll("[data-tab]").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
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
  // Los pagos viven en sus cuentas. La vista genera un único movimiento por fecha registrada.
  function allMovements() {
    const payments = [];
    for (const type of ["r", "p"]) {
      for (const account of db[type]) {
        if (!account.paidOn) continue;
        payments.push({
          id: account.id,
          accountType: type,
          type: type === "r" ? "Ingreso" : "Gasto",
          date: account.paidOn,
          concept: account.concept,
          cat: type === "r" ? "Cobro de cuenta" : "Pago de cuenta",
          amount: account.amount,
        });
      }
    }
    return [...db.m, ...payments];
  }
  const categoryColors = {
    incomeCategories: ["#177a50", "#2665a5", "#9552a4", "#9a5b16", "#187e82", "#ad456b"],
    expenseCategories: ["#a52f4c", "#6553a3", "#a55815", "#286a9b", "#247968", "#8e5377"],
  };
  const percent = new Intl.NumberFormat("es-CO", {
    style: "percent",
    maximumFractionDigits: 1,
  });

  function renderCategories(id, records, emptyMessage) {
    const chart = $(id);
    const totals = new Map();
    for (const { cat, amount } of records) {
      totals.set(cat, (totals.get(cat) ?? 0n) + BigInt(amount));
    }
    if (totals.size === 0) {
      chart.innerHTML = `<p class="empty">${escapeHTML(emptyMessage)}</p>`;
      return;
    }

    const ranking = [...totals].sort(([left, a], [right, b]) => {
      if (a === b) return left.localeCompare(right, "es");
      return a > b ? -1 : 1;
    });
    const total = sum(records);
    const segments = [];
    let cumulative = 0n;
    const legend = ranking.map(([category, amount], index) => {
      const share = Number(amount) / Number(total);
      const start = Number(cumulative) / Number(total) * 100;
      cumulative += amount;
      const end = Number(cumulative) / Number(total) * 100;
      const color = categoryColors[id][index] ?? `hsl(${(index * 137.508) % 360} 50% 37%)`;
      segments.push({ color, stop: `${color} ${start}% ${end}%` });

      const highest = amount === ranking[0][1] ? '<span class="category-leader">Mayor total</span>' : "";
      const percentage = share < 0.001 ? "&lt; 0,1 %" : percent.format(share);
      return `<li>
        <span class="chart-swatch" aria-hidden="true"></span>
        <span>${escapeHTML(category)}${highest}</span>
        <span class="chart-amount"><strong>${money(amount)}</strong><span>${percentage}</span></span>
      </li>`;
    });

    chart.innerHTML = `<div class="category-donut">
      <div class="donut-total"><span>Total del mes</span><strong>${money(total)}</strong></div>
    </div>
    <ul class="category-legend" aria-label="Distribución por categoría">${legend.join("")}</ul>`;
    const donut = chart.querySelector(".category-donut");
    if (segments.length === 1) donut.style.backgroundColor = segments[0].color;
    else donut.style.backgroundImage = `conic-gradient(${segments.map(({ stop }) => stop).join(", ")})`;
    chart.querySelectorAll(".chart-swatch").forEach((swatch, index) => {
      swatch.style.backgroundColor = segments[index].color;
    });
  }
  function render() {
    const movements = allMovements();
    const inc = sum(movements.filter((x) => x.type === "Ingreso"));
    const exp = sum(movements.filter((x) => x.type === "Gasto"));
    $("mi").textContent = money(inc);
    $("me").textContent = money(exp);
    $("mn").textContent = money(inc - exp);
    $("mn").className = "metric " + (inc >= exp ? "positive" : "negative");
    const pendingR = sum(db.r.filter((x) => x.status === "Pendiente"));
    const pendingP = sum(db.p.filter((x) => x.status === "Pendiente"));
    $("pendingReceivable").textContent = money(pendingR);
    $("pendingPayable").textContent = money(pendingP);
    const selectedMonth = $("month").value.trim();
    const month = storage.validDate(selectedMonth + "-01") ? selectedMonth : "";
    const current = movements.filter((record) => record.date.slice(0, 7) === month);
    const monthlyIncome = current.filter((record) => record.type === "Ingreso");
    const monthlyExpenses = current.filter((record) => record.type === "Gasto");
    const income = sum(monthlyIncome);
    const expense = sum(monthlyExpenses);
    renderCategories("incomeCategories", monthlyIncome,
      month ? "No hay ingresos en este mes." : "Selecciona un mes.");
    renderCategories("expenseCategories", monthlyExpenses,
      month ? "No hay gastos en este mes." : "Selecciona un mes.");
    $("monthly").textContent = month
      ? `Ingresos ${money(income)} · Gastos ${money(expense)} · Resultado ${money(income - expense)}`
      : "Selecciona el mes que quieres consultar.";
    const scale = Number(income > expense ? income : expense) || 1;
    $("incomeBar").value = Number(income) / scale;
    $("expenseBar").value = Number(expense) / scale;
    const recent = [...movements].reverse()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 5);
    table(
      "recent",
      ["Fecha", "Tipo", "Concepto", "Categoría", "Valor"],
      recent.map(
        (x) =>
          `<tr><td>${escapeHTML(x.date)}</td><td>${escapeHTML(x.type)}</td><td>${escapeHTML(x.concept)}</td><td>${escapeHTML(x.cat)}</td><td>${money(x.amount)}</td></tr>`,
      ),
    );
    renderMoves(movements);
    renderAccounts("r");
    renderAccounts("p");
  }
  function renderMoves(movements = allMovements()) {
    const filter = $("filter").value,
      query = $("search").value.trim().toLocaleLowerCase("es");
    const items = movements
      .filter(
        (x) =>
          (filter === "Todos" || x.type === filter) &&
          [x.concept, x.cat].some((value) => value.toLocaleLowerCase("es").includes(query)),
      )
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    table(
      "mlist",
      ["Fecha", "Tipo", "Concepto", "Categoría", "Valor", "Acciones"],
      items.map((x) => {
        const id = escapeHTML(x.id);
        const actions = x.accountType
          ? `<button type="button" data-action="view-a" data-type="${x.accountType}" data-id="${id}">Ver cuenta</button>`
          : `<button type="button" data-action="edit-m" data-id="${id}">Editar</button><button type="button" class="danger" data-action="delete-m" data-id="${id}">Borrar</button>`;
        return `<tr><td>${escapeHTML(x.date)}</td><td>${escapeHTML(x.type)}</td><td>${escapeHTML(x.concept)}</td><td>${escapeHTML(x.cat)}</td><td>${money(x.amount)}</td><td><div class="actions">${actions}</div></td></tr>`;
      }),
    );
  }
  function resetMovement() {
    $("mf").reset();
    $("mid").value = "";
    $("date").value = today();
    $("mTitle").textContent = "Registrar movimiento";
    $("cancelM").classList.add("hidden");
  }
  async function saveMovement(event) {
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
      !storage.validDate(record.date) ||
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
    if (await saveRecord("m", id, record, "Movimiento guardado.")) resetMovement();
  }
  function editMovement(id) {
    const x = db.m.find((item) => item.id === id);
    if (!x) return;
    $("mid").value = x.id;
    $("type").value = x.type;
    $("date").value = x.date;
    $("concept").value = x.concept;
    if (![...$("cat").options].some((option) => option.value === x.cat)) {
      $("cat").add(new Option(x.cat, x.cat));
    }
    $("cat").value = x.cat;
    $("amount").value = x.amount;
    $("mTitle").textContent = "Editar movimiento";
    $("cancelM").classList.remove("hidden");
    showTab("moves");
    $("concept").focus();
  }
  const accountConfig = {
    r: { title: "rTitle", tab: "recv" },
    p: { title: "pTitle", tab: "pay" },
  };
  function updatePaymentField(type) {
    const checked = $(type + "paid").checked;
    const dateField = $(type + "paidOn");
    $(type + "payment").classList.toggle("hidden", !checked);
    dateField.disabled = !checked;
    dateField.required = checked;
    if (dateField.required && !dateField.value) dateField.value = today();
  }
  function resetAccount(type) {
    const c = accountConfig[type];
    $(type + "f").reset();
    $(type + "id").value = "";
    updatePaymentField(type);
    $(c.title).textContent =
      type === "r" ? "Nueva cuenta por cobrar" : "Nueva cuenta por pagar";
    $("cancel" + type.toUpperCase()).classList.add("hidden");
  }
  async function saveAccount(event, type) {
    event.preventDefault();
    const id = $(type + "id").value;
    const paid = $(type + "paid").checked;
    const x = {
      id: id || uid(),
      name: $(type + "name").value.trim(),
      concept: $(type + "concept").value.trim(),
      due: $(type + "due").value,
      amount: Number($(type + "amount").value),
      status: paid ? "Pagada" : "Pendiente",
      paidOn: paid ? $(type + "paidOn").value || null : null,
    };
    if (
      !x.name ||
      !x.concept ||
      !storage.validDate(x.due) ||
      (paid && !storage.validDate(x.paidOn)) ||
      !Number.isSafeInteger(x.amount) ||
      x.amount <= 0
    ) {
      notify("Completa todos los campos con un valor positivo.", true);
      return;
    }
    const previous = db[type].find((account) => account.id === id);
    if (previous?.status === "Pagada") return viewAccount(type, id);
    const message = x.paidOn ? "Cuenta guardada con su movimiento en el Resumen." : "Cuenta guardada.";
    if (await saveRecord(type, id, x, message)) resetAccount(type);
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
        "Pago",
        "Acciones",
      ],
      [...db[type]].sort((a, b) => a.due.localeCompare(b.due)).map((x) => {
        const overdue = x.status === "Pendiente" && x.due < today();
        const state = overdue ? "Vencida" : x.status;
        const statusClass = overdue ? "overdue" : state === "Pendiente" ? "pending" : "paid";
        const id = escapeHTML(x.id);
        const paid = x.status === "Pagada";
        const payment = paid
          ? escapeHTML(x.paidOn ?? "Sin fecha registrada")
          : `<label class="check-label"><input type="checkbox" data-paid-type="${type}" data-id="${id}" aria-label="Pagada: ${escapeHTML(x.concept)}" /> Pagada</label>`;
        const actions = paid
          ? `<button type="button" data-action="view-a" data-type="${type}" data-id="${id}">Ver detalle</button>`
          : `<button type="button" data-action="edit-a" data-type="${type}" data-id="${id}">Editar</button><button type="button" class="danger" data-action="delete-a" data-type="${type}" data-id="${id}">Borrar</button>`;
        return `<tr><td>${escapeHTML(x.name)}</td><td>${escapeHTML(x.concept)}</td><td>${escapeHTML(x.due)}</td><td>${money(x.amount)}</td><td><span class="status ${statusClass}">${state}</span></td><td>${payment}</td><td><div class="actions">${actions}</div></td></tr>`;
      }),
    );
  }
  function viewAccount(type, id) {
    const account = db[type]?.find((item) => item.id === id);
    if (!account) return;
    const receivable = type === "r";
    $("detailTitle").textContent = receivable ? "Detalle de la cuenta por cobrar" : "Detalle de la cuenta por pagar";
    $("detailPartyLabel").textContent = receivable ? "Cliente" : "Proveedor";
    $("detailParty").textContent = account.name;
    $("detailConcept").textContent = account.concept;
    $("detailAmount").textContent = money(account.amount);
    $("detailDue").textContent = account.due;
    $("detailStatus").textContent = account.status;
    $("detailPaidOn").textContent = account.paidOn ?? "Sin fecha registrada";
    $("detailMovement").textContent = account.paidOn
      ? (receivable ? "Ingreso" : "Gasto")
      : "Sin movimiento asociado";
    $("accountDetail").showModal();
  }
  function editAccount(type, id) {
    const c = accountConfig[type],
      x = db[type].find((item) => item.id === id);
    if (!x) return;
    if (x.status === "Pagada") return viewAccount(type, id);
    $(type + "id").value = x.id;
    $(type + "name").value = x.name;
    $(type + "concept").value = x.concept;
    $(type + "due").value = x.due;
    $(type + "amount").value = x.amount;
    $(type + "paid").checked = false;
    $(type + "paidOn").value = "";
    updatePaymentField(type);
    $(c.title).textContent = "Editar cuenta";
    $("cancel" + type.toUpperCase()).classList.remove("hidden");
    showTab(c.tab);
    $(type + "name").focus();
  }
  async function togglePayment(event) {
    const checkbox = event.target.closest("input[data-paid-type]");
    if (!checkbox) return;
    const { paidType: type, id } = checkbox.dataset;
    const account = db[type].find((item) => item.id === id);
    checkbox.checked = false;
    if (!account || account.status !== "Pendiente" || saving) return;
    if (!confirm("¿Registrar el pago con fecha de hoy? La cuenta quedará disponible solo para consulta.")) return;
    const record = { ...account, status: "Pagada", paidOn: today() };
    const label = type === "r" ? "Ingreso" : "Gasto";
    if (await saveRecord(type, id, record, label + " registrado en el Resumen.")) {
      if ($(type + "id").value === id) resetAccount(type);
      const detailButton = [...$(type + "list").querySelectorAll('button[data-action="view-a"]')]
        .find((button) => button.dataset.id === id);
      detailButton?.focus();
    }
  }

  async function handleTableAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button || saving) return;
    const { action, id, type } = button.dataset;
    if (action === "edit-m") return editMovement(id);
    if (action === "edit-a") return editAccount(type, id);
    if (action === "view-a") return viewAccount(type, id);
    const movement = action === "delete-m";
    const key = movement ? "m" : type;
    const record = db[key]?.find((item) => item.id === id);
    if (!record || record.status === "Pagada") return;
    const question = movement ? "¿Eliminar este movimiento?" : "¿Eliminar esta cuenta pendiente?";
    if (!confirm(question)) return;
    const records = db[key].filter((item) => item.id !== id);
    if (await persist({ ...db, [key]: records }, movement ? "Movimiento eliminado." : "Cuenta eliminada.")) {
      if (movement && $("mid").value === id) resetMovement();
      if (!movement && $(key + "id").value === id) resetAccount(key);
    }
  }
  function resetForms() {
    resetMovement();
    resetAccount("r");
    resetAccount("p");
  }
  async function restoreBackup(event) {
    const input = event.target;
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    try {
      const restored = storage.readBackup(await file.text());
      const count = restored.m.length + restored.r.length + restored.p.length;
      if (confirm(`El respaldo contiene ${count} registros y debe incluir las cuentas pagadas actuales sin cambios. ¿Restaurarlo?`) &&
          await persist(restored, "Respaldo restaurado.")) resetForms();
    } catch {
      notify("No se pudo leer el archivo. Selecciona un respaldo JSON válido de FinControl Pyme.", true);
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
    const demo = storage.empty();
    demo.m.push(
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
    demo.r.push({
      id: uid(),
      name: "Cliente de ejemplo",
      concept: "Pedido pendiente",
      due: m + "-25",
      amount: 380000,
      status: "Pendiente",
    });
    demo.p.push({
      id: uid(),
      name: "Proveedor de ejemplo",
      concept: "Materiales",
      due: m + "-28",
      amount: 210000,
      status: "Pendiente",
    });
    persist({
      m: [...db.m, ...demo.m],
      r: [...db.r, ...demo.r],
      p: [...db.p, ...demo.p],
    }, "Datos de ejemplo agregados.");
  }
  async function initialize() {
    updateControls();
    showTab("dash");
    $("month").value = today().slice(0, 7);
    resetForms();
    document
      .querySelectorAll("[data-tab]")
      .forEach((b) =>
        b.addEventListener("click", () => showTab(b.dataset.tab)),
      );
    $("month").addEventListener("change", render);
    $("filter").addEventListener("change", () => renderMoves());
    $("search").addEventListener("input", () => renderMoves());
    $("mf").addEventListener("submit", saveMovement);
    $("cancelM").addEventListener("click", resetMovement);
    $("rf").addEventListener("submit", (event) => saveAccount(event, "r"));
    $("pf").addEventListener("submit", (event) => saveAccount(event, "p"));
    $("cancelR").addEventListener("click", () => resetAccount("r"));
    $("cancelP").addEventListener("click", () => resetAccount("p"));
    for (const type of ["r", "p"]) {
      $(type + "paid").addEventListener("change", () => updatePaymentField(type));
      $(type + "list").addEventListener("change", togglePayment);
    }
    ["mlist", "rlist", "plist"].forEach((id) =>
      $(id).addEventListener("click", handleTableAction),
    );
    document.querySelectorAll("[data-export]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.export;
        downloadCSV(key, key === "m" ? allMovements() : db[key]);
        notify("Archivo CSV generado.");
      });
    });
    $("backup").addEventListener("click", () => {
      downloadBackup(db);
      notify("Respaldo generado.");
    });
    $("restore").addEventListener("change", restoreBackup);
    $("demo").addEventListener("click", loadDemo);
    $("clear").addEventListener("click", async () => {
      const remaining = {
        m: [],
        r: db.r.filter((account) => account.status === "Pagada"),
        p: db.p.filter((account) => account.status === "Pagada"),
      };
      if (confirm("Se eliminarán los movimientos manuales y las cuentas pendientes. Las cuentas pagadas se conservarán. ¿Continuar?") &&
          await persist(remaining, "Movimientos manuales y cuentas pendientes eliminados.")) resetForms();
    });

    await initializeSession();
  }

  function reloadSession() {
    try {
      localStorage.setItem(sessionEvent, uid());
    } catch {
      // La sesión funciona aunque el navegador bloquee localStorage.
    }
    window.location.reload();
  }

  async function initializeSession() {
    const form = $("authForm");
    let registering = false;
    const password = $("authPassword");
    const passwordHelp = $("passwordHelp");
    const updatePasswordHelp = () => {
      const count = [...password.value].length;
      passwordHelp.textContent = count >= 10
        ? "Cumple el mínimo de 10 caracteres."
        : `Usa entre 10 y 128 caracteres. Llevas ${count} de 10.`;
    };
    password.addEventListener("input", updatePasswordHelp);
    $("authToggle").addEventListener("click", () => {
      registering = !registering;
      $("authTitle").textContent = registering ? "Registrar empresa" : "Iniciar sesión";
      $("authSubmit").textContent = registering ? "Crear cuenta" : "Entrar";
      $("authToggle").textContent = registering ? "Ya tengo una cuenta" : "Registrar empresa";
      $("companyField").classList.toggle("hidden", !registering);
      $("authCompany").required = registering;
      $("authPassword").minLength = registering ? 10 : 1;
      $("authPassword").autocomplete = registering ? "new-password" : "current-password";
      $("authPassword").value = "";
      passwordHelp.classList.toggle("hidden", !registering);
      if (registering) password.setAttribute("aria-describedby", "passwordHelp");
      else password.removeAttribute("aria-describedby");
      updatePasswordHelp();
      $("authStatus").textContent = "";
      $(registering ? "authCompany" : "authEmail").focus();
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const credentials = {
        email: $("authEmail").value,
        password: $("authPassword").value,
        name: $("authCompany").value,
      };
      form.inert = true;
      $("authStatus").textContent = "Comprobando credenciales…";
      try {
        await storage.session(registering ? "register" : "login", credentials);
        reloadSession();
      } catch (error) {
        $("authStatus").textContent = error.message;
      } finally {
        $("authPassword").value = "";
        updatePasswordHelp();
        form.inert = false;
      }
    });
    $("logout").addEventListener("click", async () => {
      $("logout").disabled = true;
      try {
        await storage.session("logout");
        reloadSession();
      } catch (error) {
        notify(error.message, true);
        $("logout").disabled = false;
      }
    });
    window.addEventListener("storage", (event) => {
      if (event.key === sessionEvent) window.location.reload();
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) window.location.reload();
    });
    try {
      const result = await storage.load();
      db = result.data;
      $("companyName").textContent = result.company.nombre;
      $("companyName").classList.remove("hidden");
      $("logout").classList.remove("hidden");
      $("authArea").classList.add("hidden");
      $("workspace").classList.remove("hidden");
      storageReady = true;
      render();
      const expiresIn = result.company.vence * 1000 - Date.now();
      setTimeout(() => window.location.reload(), Math.max(0, expiresIn));
    } catch (error) {
      $("authStatus").textContent = error.status === 401 ? "" : error.message;
      if (error.status === 401) {
        $("authCard").classList.remove("hidden");
        $("authEmail").focus();
      }
    } finally {
      updateControls();
    }
  }
  initialize();
})();
