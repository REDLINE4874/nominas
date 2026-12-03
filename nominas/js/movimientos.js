V.movimientos = async () => {
  await setPid();
  const nom = await q(
    sb.from("nominas").select("id").eq("periodo_id", S.pid).maybeSingle(),
  );
  const [ejActivos, adActivos, archivados, me, ma, asistenciaSemana] = await Promise.all([
    q(sb.from("ejecutivos").select("*").eq("activo", true).order("nombre")),
    q(sb.from("administrativos").select("*").eq("activo", true).order("nombre")),
    q(sb.from("personal_archivado").select("*")),
    q(sb.from("mov_ejecutivos").select("*").eq("periodo_id", S.pid)),
    q(sb.from("mov_administrativos").select("*").eq("periodo_id", S.pid)),
    q(sb.from("asistencia_registros").select("tipo,empleado_id").eq("semana_inicio", S.week)),
  ]);
  const fin = new Date(S.week + "T00:00:00");
  fin.setDate(fin.getDate() + 6);
  const fechaFin = fmt(fin);
  const creadoAntesDeCierre = (e) => String(e.created_at).slice(0, 10) <= fechaFin;
  const registradosEnAsistencia = new Set(asistenciaSemana.map((r) => `${r.tipo}:${r.empleado_id}`));
  const ej = [
    ...ejActivos.filter(creadoAntesDeCierre),
    ...archivados.filter((e) => e.tipo === "EJECUTIVO" && creadoAntesDeCierre(e) && e.fecha_baja >= S.week && registradosEnAsistencia.has(`EJECUTIVO:${e.id}`)),
  ];
  const ad = [
    ...adActivos.filter(creadoAntesDeCierre),
    ...archivados.filter((e) => e.tipo === "ADMIN" && creadoAntesDeCierre(e) && e.fecha_baja >= S.week && registradosEnAsistencia.has(`ADMIN:${e.id}`)),
  ];
  const input = (key, value, step = "1") =>
    `<label>${key}<input type="number" inputmode="decimal" min="0" step="${step}" data-k="${key}" value="${value}" ${nom ? "disabled" : ""}></label>`;
  const executiveCards = ej.map((employee) => {
    const movement = me.find((row) => row.ejecutivo_id === employee.id) || {};
    const fields = esSoloVentas(employee.nombre)
      ? '<p class="muted">Solo se cuentan sus ventas; no genera pago de n&oacute;mina.</p>'
      : `<div class="f4">${input("Bonos", movement.bonos ?? 0, "0.01")}</div>`;
    return `<details class="card mov" data-t="e" data-id="${employee.id}"><summary class="mov-heading"><b>${esc(employee.nombre)}</b><span class="muted">Ventas desde asistencia (PRE)</span></summary>${fields}</details>`;
  }).join("");
  const administrativeCards = ad.map((employee) => {
    const movement = ma.find((row) => row.admin_id === employee.id) || {};
    const fields = esSoloVentas(employee.nombre)
      ? '<p class="muted">Solo se cuentan sus ventas; no genera pago de n&oacute;mina.</p>'
      : `<div class="f4">${input("Salario base", movement.salario_base ?? 0, "0.01")}${input("Bonos", movement.bonos ?? 0, "0.01")}</div>`;
    return `<details class="card mov" data-t="a" data-id="${employee.id}"><summary class="mov-heading"><b>${esc(employee.nombre)}</b><span class="muted">Ventas desde asistencia (PRE)</span></summary>${fields}</details>`;
  }).join("");
  const count = ej.length + ad.length;
  $("#main").innerHTML =
    weekBar() +
    (nom ? '<p class="tag warn">Esta nómina ya fue generada; la captura está bloqueada.</p>' : '<p class="muted">Las ventas, faltas sin justificar y retardos de ejecutivos llegan desde Asistencia. Captura sus bonos y el sueldo base semanal y bonos de administrativos; guarda la semana una sola vez.</p>') +
    `<section class="capture-group capture-executives"><h3>Ejecutivos</h3>${executiveCards || '<p class="muted">Sin ejecutivos activos.</p>'}</section>` +
    `<section class="capture-group"><h3>Administrativos</h3>${administrativeCards || '<p class="muted">Sin administrativos activos.</p>'}</section>` +
    (!nom && count ? `<button class="btn pri save-all" id="save-all">Guardar captura de la semana <span>${count}</span></button>` : "");
  bindWeek();
  const capture = $("#main");
  capture.querySelectorAll('.mov input[type="number"]').forEach((field) => {
    field.onfocus = () => {
    field.dataset.initialValue = field.value;
    field.dataset.edited = "false";
    if (Number(field.value) === 0) field.value = "";
    };
    field.oninput = () => {
      field.dataset.edited = "true";
    };
    field.onblur = () => {
      if (!field.value && field.dataset.edited !== "true") {
        field.value = field.dataset.initialValue || "0";
      }
      delete field.dataset.initialValue;
      delete field.dataset.edited;
    };
  });
  const save = $("#save-all");
  if (!save) return;
  save.onclick = run(async () => {
    const executiveRows = [], administrativeRows = [];
    document.querySelectorAll(".mov").forEach((card) => {
      const read = (key) => Number(card.querySelector(`[data-k="${key}"]`).value),
        amount = (key) => {
          const value = read(key);
          if (!Number.isFinite(value) || value < 0) throw new Error(`${key} debe ser un importe no negativo`);
          return value;
        };
      if (card.dataset.t === "e") {
        const movement = me.find((row) => row.ejecutivo_id === card.dataset.id) || {};
        const employee = ej.find((row) => row.id === card.dataset.id);
        executiveRows.push({ periodo_id: S.pid, ejecutivo_id: card.dataset.id, ventas: movement.ventas ?? 0,
          bonos: esSoloVentas(employee?.nombre) ? 0 : amount("Bonos"),
          faltas: esSoloVentas(employee?.nombre) ? 0 : movement.faltas ?? 0,
          retardos: esSoloVentas(employee?.nombre) ? 0 : movement.retardos ?? 0 });
      } else {
        const movement = ma.find((row) => row.admin_id === card.dataset.id) || {};
        const employee = ad.find((row) => row.id === card.dataset.id);
        administrativeRows.push({ periodo_id: S.pid, admin_id: card.dataset.id, ventas: movement.ventas ?? 0,
          salario_base: esSoloVentas(employee?.nombre) ? 0 : amount("Salario base"),
          bonos: esSoloVentas(employee?.nombre) ? 0 : amount("Bonos") });
      }
    });
    save.disabled = true;
    const writes = [];
    if (executiveRows.length) writes.push(q(sb.from("mov_ejecutivos").upsert(executiveRows, { onConflict: "periodo_id,ejecutivo_id" })));
    if (administrativeRows.length) writes.push(q(sb.from("mov_administrativos").upsert(administrativeRows, { onConflict: "periodo_id,admin_id" })));
    try {
      await Promise.all(writes);
    } catch (error) {
      save.disabled = false;
      throw error;
    }
    toast("Captura semanal guardada");
    go("movimientos");
  });
};
