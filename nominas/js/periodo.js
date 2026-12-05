const ventasDeSemana = (asistencia, movimientosEjecutivos, movimientosAdministrativos, rows) => {
  const totales = new Map();
  const registrados = new Set();
  asistencia.forEach((registro) => {
    if (registro.tipo !== "EJECUTIVO" && registro.tipo !== "ADMIN") return;
    const key = `${registro.tipo}:${registro.empleado_id}`;
    registrados.add(key);
    totales.set(
      registro.tipo,
      (totales.get(registro.tipo) || 0) +
      (registro.dias || []).reduce((total, dia) => total + (dia.a === "B" ? 0 : Number(dia.p) || 0), 0),
    );
  });
  const agregarMovimientos = (tipo, movimientos, campoId) => {
    movimientos.forEach((movimiento) => {
      if (registrados.has(`${tipo}:${movimiento[campoId]}`)) return;
      totales.set(tipo, (totales.get(tipo) || 0) + (Number(movimiento.ventas) || 0));
    });
  };
  agregarMovimientos("EJECUTIVO", movimientosEjecutivos, "ejecutivo_id");
  agregarMovimientos("ADMIN", movimientosAdministrativos, "admin_id");
  const total = (tipo) =>
    totales.has(tipo)
      ? totales.get(tipo)
      : rows.filter((row) => row.tipo === tipo).reduce((sum, row) => sum + (Number(row.ventas) || 0), 0);
  return { ejecutivos: total("EJECUTIVO"), administrativos: total("ADMIN") };
};

async function periodData() {
  await setPid();
  const nom = await q(
    sb
      .from("nominas")
      .select("id,created_at")
      .eq("periodo_id", S.pid)
      .maybeSingle(),
  );
  if (nom) {
    const [rows, asistenciaSemana, movimientosEjecutivos, movimientosAdministrativos] = await Promise.all([
      q(
        sb
          .from("nomina_detalle")
          .select("*")
          .eq("nomina_id", nom.id)
          .order("nombre"),
      ),
      q(sb.from("asistencia_registros").select("tipo,empleado_id,dias").eq("semana_inicio", S.week)),
      q(sb.from("mov_ejecutivos").select("ejecutivo_id,ventas").eq("periodo_id", S.pid)),
      q(sb.from("mov_administrativos").select("admin_id,ventas").eq("periodo_id", S.pid)),
    ]);
    return {
      nom,
      rows,
      ventas: ventasDeSemana(asistenciaSemana, movimientosEjecutivos, movimientosAdministrativos, rows),
    };
  }
  const [ejActivos, adActivos, archivados, me, ma, asistenciaSemana] = await Promise.all([
    q(sb.from("ejecutivos").select("*").eq("activo", true).order("nombre")),
    q(
      sb.from("administrativos").select("*").eq("activo", true).order("nombre"),
    ),
    q(sb.from("personal_archivado").select("*")),
    q(sb.from("mov_ejecutivos").select("*").eq("periodo_id", S.pid)),
    q(sb.from("mov_administrativos").select("*").eq("periodo_id", S.pid)),
    q(sb.from("asistencia_registros").select("tipo,empleado_id,dias").eq("semana_inicio", S.week)),
  ]);
  const fin = new Date(S.week + "T00:00:00");
  fin.setDate(fin.getDate() + 6);
  const fechaFin = fmt(fin);
  const creadoAntesDeCierre = (e) => String(e.created_at).slice(0, 10) <= fechaFin;
  const registradosEnAsistencia = new Set(asistenciaSemana.map((r) => `${r.tipo}:${r.empleado_id}`));
  const asistenciaPorEmpleado = new Map(
    asistenciaSemana.map((registro) => [
      `${registro.tipo}:${registro.empleado_id}`,
      (registro.dias || []).reduce((resumen, dia) => {
        if (dia.a === "B") resumen.diasBaja++;
        else resumen.ventas += Number(dia.p) || 0;
        return resumen;
      }, { ventas: 0, diasBaja: 0 }),
    ]),
  );
  const ej = [
    ...ejActivos.filter(creadoAntesDeCierre),
    ...archivados.filter((e) => e.tipo === "EJECUTIVO" && creadoAntesDeCierre(e) && e.fecha_baja >= S.week && registradosEnAsistencia.has(`EJECUTIVO:${e.id}`)),
  ];
  const ad = [
    ...adActivos.filter(creadoAntesDeCierre),
    ...archivados.filter((e) => e.tipo === "ADMIN" && creadoAntesDeCierre(e) && e.fecha_baja >= S.week && registradosEnAsistencia.has(`ADMIN:${e.id}`)),
  ];
  const rows = [];
  ej.forEach((e) => {
    const m = me.find((x) => x.ejecutivo_id === e.id);
    const asistencia = asistenciaPorEmpleado.get(`EJECUTIVO:${e.id}`);
    const mov = {
      ...(m || { ventas: 0, bonos: 0, faltas: 0, retardos: 0 }),
      ventas: asistencia ? asistencia.ventas : (m?.ventas ?? 0),
    };
    const diasBaja = asistencia?.diasBaja ?? 0;
    const salarioBaseSemanal = e.esquema === "BASE" ? (e.horario === "9-4" ? 1600 : 1300) : 0;
    const c = calcEjecutivo({ ...e, ...mov, nombre: e.nombre, bonos: +mov.bonos, diasBaja });
    rows.push({
      tipo: "EJECUTIVO",
      nombre: e.nombre,
      esquema: e.esquema,
      horario: e.horario,
      ventas: mov.ventas,
      salario_base: c.salario,
      salario_base_semanal: salarioBaseSemanal,
      dias_baja: diasBaja,
      tarifa: c.tarifa,
      comision: c.comision,
      bonos: esSoloVentas(e.nombre) ? 0 : +mov.bonos,
      faltas: esSoloVentas(e.nombre) ? 0 : mov.faltas,
      retardos: esSoloVentas(e.nombre) ? 0 : mov.retardos,
      descuentos: c.descuentos,
      excedente_descuento: c.excedente,
      pago_final: c.pago,
    });
  });
  ad.forEach((a) => {
    const m = ma.find((x) => x.admin_id === a.id);
    const asistencia = asistenciaPorEmpleado.get(`ADMIN:${a.id}`);
    const mov = {
      ...(m || { ventas: 0, salario_base: 0, bonos: 0 }),
      ventas: asistencia ? asistencia.ventas : (m?.ventas ?? 0),
    };
    const diasBaja = asistencia?.diasBaja ?? 0;
    const c = calcAdmin({ nombre: a.nombre, ventas: +mov.ventas, salario_base: +mov.salario_base, bonos: +mov.bonos, diasBaja });
    rows.push({
      tipo: "ADMIN",
      nombre: a.nombre,
      ventas: mov.ventas,
      salario_base: c.salario,
      salario_base_semanal: +mov.salario_base,
      dias_baja: diasBaja,
      tarifa: c.tarifa,
      comision: c.comision,
      bonos: esSoloVentas(a.nombre) ? 0 : +mov.bonos,
      faltas: 0,
      retardos: 0,
      descuentos: 0,
      excedente_descuento: 0,
      pago_final: c.pago,
    });
  });
  return {
    nom: null,
    rows,
    pend: {
      ej: ej.filter((e) => !me.some((x) => x.ejecutivo_id === e.id)).length,
      ad: ad.filter((a) => !ma.some((x) => x.admin_id === a.id)).length,
    },
    act: { ej: ej.length, ad: ad.length },
    ventas: ventasDeSemana(asistenciaSemana, me, ma, rows),
  };
}
const table = (rows, extra, mobileExtra) => {
  if (!rows.length) return '<p class="muted">Aún no hay empleados en esta nómina.</p>';
  const nombreVisible = crearNombreVisible(rows.map((row) => row.nombre));
  const groups = [
    ["BASE", "SUELDO BASE"],
    ["COMISIONISTA", "COMISIONISTA"],
    ["ADMIN", "ADMINISTRATIVOS"],
  ];
  const body = groups.map(([key, label]) => {
    const list = rows.filter((r) => (r.tipo === "ADMIN" ? "ADMIN" : r.esquema) === key);
    if (!list.length) return "";
    return `<tr class="payroll-section"><th colspan="${extra ? 15 : 14}">${label}</th></tr>${list.map((r, i) => `<tr class="${r.pagado ? "payroll-paid" : ""}"><td data-col="number">${i + 1}</td><td data-col="name"><b title="${esc(r.nombre)}">${esc(nombreVisible(r.nombre))}</b>${r.pagado ? ' <span class="tag paid-tag">Pagado</span>' : ""}${r.corregido ? ' <span class="tag">corregida</span>' : ""}</td><td data-col="shift">${r.tipo === "ADMIN" ? "Administrativo" : esc(r.horario || r.esquema)}</td><td data-col="base">${mxnWhole(r.salario_base)}</td><td data-col="bonus">${mxn(r.bonos)}</td><td data-col="absence">${r.faltas}</td><td data-col="tardy">${r.retardos}</td><td data-col="sales">${r.ventas}</td><td data-col="rate">${r.tipo === "ADMIN" ? "?" : mxn(r.tarifa)}</td><td data-col="commission">${mxn(r.comision)}</td><td data-col="discount">${mxn(r.descuentos)}</td><td data-col="excess">${+r.excedente_descuento > 0 ? mxn(r.excedente_descuento) : "—"}</td><td data-col="total"><b>${mxnWhole(r.pago_final)}</b></td><td data-col="details"><span class="payroll-row-actions"><button type="button" class="payroll-detail-btn" data-payroll-detail data-name="${esc(r.nombre)}" data-type="${esc(r.tipo)}" data-scheme="${esc(r.esquema || "")}" data-shift="${esc(r.horario || "")}" data-base="${mxnWhole(r.salario_base)}" data-bonus="${mxn(r.bonos)}" data-absence="${esc(r.faltas)}" data-tardy="${esc(r.retardos)}" data-sales="${esc(r.ventas)}" data-rate="${esc(r.tarifa)}" data-commission="${mxn(r.comision)}" data-discount="${mxn(r.descuentos)}" data-excess="${+r.excedente_descuento > 0 ? mxn(r.excedente_descuento) : "—"}" aria-label="Ver detalle de ${esc(r.nombre)}">Detalle</button>${mobileExtra ? mobileExtra(r) : ""}</span></td>${extra ? `<td data-col="actions">${extra(r)}</td>` : ""}</tr>`).join("")}`;
  }).join("");
  const actionHeader = extra
    ? '<th data-col="actions" scope="col" aria-label="Acciones"><span class="payroll-actions-heading">Acciones</span></th>'
    : "";
  return `<div class="scroll payroll ${extra ? "has-actions" : ""}"><table><thead><tr><th data-col="number">#</th><th data-col="name">Empleado</th><th data-col="shift">Turno</th><th data-col="base">Sueldo base</th><th data-col="bonus">Bonos</th><th data-col="absence">Faltas</th><th data-col="tardy">Retardos</th><th data-col="sales">Ventas</th><th data-col="rate">Bracket</th><th data-col="commission">Comisión</th><th data-col="discount">Descuento</th><th data-col="excess">Exceso</th><th data-col="total">Total</th><th data-col="details" scope="col">Detalle</th>${actionHeader}</tr></thead><tbody>${body}</tbody></table></div>`;
};
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-payroll-detail]");
  if (!button) return;
  const fields = [
    ["Tipo", button.dataset.type === "ADMIN" ? "Administrativo" : "Ejecutivo", ""],
    ...(button.dataset.scheme ? [["Esquema", button.dataset.scheme, ""]] : []),
    ...(button.dataset.shift ? [["Turno", button.dataset.shift, ""]] : []),
    ["Sueldo base", button.dataset.base, "is-positive"],
    ["Bonos", button.dataset.bonus, "is-positive"],
    ["Faltas", button.dataset.absence, "is-negative"],
    ["Retardos", button.dataset.tardy, "is-negative"],
    ["Ventas", button.dataset.sales, "is-positive"],
    [button.dataset.type === "ADMIN" ? "Tarifa por venta" : "Bracket", mxn(button.dataset.rate), ""],
    ["Comisión", button.dataset.commission, "is-positive"],
    ["Descuento", button.dataset.discount, "is-negative"],
    ["Exceso de descuento", button.dataset.excess, "is-negative"],
  ];
  $("#dlg").innerHTML = `<section class="payroll-detail"><h2>Detalle de ${esc(button.dataset.name)}</h2><div class="payroll-detail-grid">${fields.map(([label, value, status]) => `<div class="${status}"><span>${label}</span><b>${esc(value)}</b></div>`).join("")}</div><button type="button" class="btn pri" id="closePayrollDetail">Cerrar</button></section>`;
  $("#closePayrollDetail").onclick = () => $("#dlg").close();
  $("#dlg").showModal();
});
const sum = (rows, t) =>
  rows
    .filter((r) => r.tipo === t)
    .reduce((a, r) => ({ v: a.v + r.ventas, p: a.p + +r.pago_final }), {
      v: 0,
      p: 0,
    });
const V = {};
