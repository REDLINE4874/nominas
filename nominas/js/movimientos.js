V.movimientos = async () => {
  await setPid();
  const nom = await q(
    sb.from("nominas").select("id").eq("periodo_id", S.pid).maybeSingle(),
  );
  const [adActivos, archivados, ma, asistenciaSemana] = await Promise.all([
    q(sb.from("administrativos").select("*").eq("activo", true).order("nombre")),
    q(sb.from("personal_archivado").select("*")),
    q(sb.from("mov_administrativos").select("*").eq("periodo_id", S.pid)),
    q(sb.from("asistencia_registros").select("tipo,empleado_id").eq("semana_inicio", S.week)),
  ]);
  const fin = new Date(S.week + "T00:00:00");
  fin.setDate(fin.getDate() + 6);
  const fechaFin = fmt(fin);
  const creadoAntesDeCierre = (e) => String(e.created_at).slice(0, 10) <= fechaFin;
  const registradosEnAsistencia = new Set(asistenciaSemana.map((r) => `${r.tipo}:${r.empleado_id}`));
  const ad = [
    ...adActivos.filter(creadoAntesDeCierre),
    ...archivados.filter((e) => e.tipo === "ADMIN" && creadoAntesDeCierre(e) && e.fecha_baja >= S.week && registradosEnAsistencia.has(`ADMIN:${e.id}`)),
  ];
  const input = (key, value, step = "1") =>
    `<label>${key}<input type="number" inputmode="decimal" min="0" step="${step}" data-k="${key}" value="${value}" ${nom ? "disabled" : ""}></label>`;
  const administrativeCards = ad.map((employee) => {
    const movement = ma.find((row) => row.admin_id === employee.id) || {};
    const fields = esSoloVentas(employee.nombre)
      ? '<p class="muted">Solo se cuentan sus ventas; no genera pago de n&oacute;mina.</p>'
      : `<div class="f4">${input("Salario base", movement.salario_base ?? 0, "0.01")}${input("Bonos", movement.bonos ?? 0, "0.01")}</div>`;
    return `<details class="card mov" data-t="a" data-id="${employee.id}"><summary class="mov-heading"><b>${esc(employee.nombre)}</b><span class="muted">Ventas desde asistencia (PRE)</span><span class="material-symbols-rounded mov-disclosure-icon" aria-hidden="true">expand_more</span></summary>${fields}</details>`;
  }).join("");
  const count = ad.length;
  $("#main").innerHTML =
    weekBar() +
    (nom ? '<p class="tag warn">Esta nómina ya fue generada; la captura está bloqueada.</p>' : '<p class="muted">Ventas, incidencias y bonos de ejecutivos se capturan desde Asistencia. Aquí captura únicamente el sueldo base semanal y los bonos de administrativos.</p>') +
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
    const administrativeRows = [];
    document.querySelectorAll(".mov").forEach((card) => {
      const read = (key) => Number(card.querySelector(`[data-k="${key}"]`).value),
        amount = (key) => {
          const value = read(key);
          if (!Number.isFinite(value) || value < 0) throw new Error(`${key} debe ser un importe no negativo`);
          return value;
        };
      const movement = ma.find((row) => row.admin_id === card.dataset.id) || {};
      const employee = ad.find((row) => row.id === card.dataset.id);
      administrativeRows.push({ periodo_id: S.pid, admin_id: card.dataset.id, ventas: movement.ventas ?? 0,
        salario_base: esSoloVentas(employee?.nombre) ? 0 : amount("Salario base"),
        bonos: esSoloVentas(employee?.nombre) ? 0 : amount("Bonos") });
    });
    save.disabled = true;
    const writes = [];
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
