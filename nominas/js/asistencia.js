V.asistencia = async () => {
  $("#main").innerHTML = '<section id="seguimiento" aria-label="Asistencia y productividad"></section>';
  await (async () => {

/* ===== ALMACENAMIENTO =====
   Por defecto guarda en este navegador (localStorage) para que puedas probar.
   Para produccion, reemplaza cargar() y guardar() con llamadas a tu API:
   window.SEGUIMIENTO_API = { cargar: async()=>fetch(...).then(r=>r.json()), guardar: async(semanas)=>fetch(...,{method:"PUT",body:JSON.stringify(semanas)}).then(r=>r.ok) } */
const KEY = "seguimiento_semanas_v1";
const API = window.SEGUIMIENTO_API || {
  async cargar() { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : null; } catch (e) { return null; } },
  async guardar(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; } }
};

const dia = () => ({ a: "", u: "", p: "", j: false, motivo_justificacion: "", r: 0 });
const DIAS = ["LUNES","MARTES","MI\u00c9RCOLES","JUEVES","VIERNES","S\u00c1BADO"];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const num = v => Number(v) || 0;
const pct = (p, t) => t > 0 ? p / t : null;
const fmt = v => v === null ? "\u2014" : (v * 100).toFixed(1).replace(".0", "") + "%";
const tone = v => v === null ? "na" : v >= .5 ? "ok" : v >= .3 ? "wn" : "bd";
const f2 = d => new Date(+d.slice(0,4), +d.slice(5,7) - 1, +d.slice(8,10));
const fechaISO = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const rango = ini => { if (!ini) return "Sin fecha"; const a = f2(ini), b = new Date(a); b.setDate(a.getDate() + 5); const o = { day: "numeric", month: "short" }; return a.toLocaleDateString("es-MX", o) + " \u2013 " + b.toLocaleDateString("es-MX", o); };

let ALL = [], W = null, sucio = false, PERSONAL = [], filtroMes = "", filtroAnio = "", selectedIncidenceExecutiveId = "", inicioSemanaActual = "", asistenciaBajaPendiente = false;
let bonosEjecutivos = new Map();
let estadoTimer = 0, estadoVersion = 0;

function marcar(v) {
  sucio = v;
  mostrarEstado(v ? "Cambios sin guardar" : "", v ? "unsaved" : "", v ? 4000 : 0);
}

function mostrarEstado(mensaje, tipo, duracion = 4000) {
  const estado = $("est");
  if (!estado) return;
  window.clearTimeout(estadoTimer);
  const version = ++estadoVersion;
  estado.textContent = mensaje;
  ["saved", "unsaved", "pending", "error"].forEach(clase => estado.classList.toggle(clase, clase === tipo));
  estado.classList.toggle("status-expired", !mensaje);
  if (!mensaje || tipo === "pending" || duracion <= 0) return;
  estadoTimer = window.setTimeout(() => {
    if (version === estadoVersion) estado.classList.add("status-expired");
  }, duracion);
}

function iniciarAccion(boton, mensaje) {
  const textoOriginal = boton.firstChild.textContent;
  boton.disabled = true;
  boton.setAttribute("aria-busy", "true");
  boton.classList.add("is-busy");
  boton.firstChild.textContent = mensaje;
  return () => {
    boton.disabled = false;
    boton.removeAttribute("aria-busy");
    boton.classList.remove("is-busy");
    boton.firstChild.textContent = textoOriginal;
  };
}

function soloNomina(nombre) {
  return normalizarNombre(nombre).split(/\s+/)[0] === "alma";
}

async function cargarPersonalYAsistencia() {
  const [ejecutivos, administrativos, archivados, semanas, registros] = await Promise.all([
    q(sb.from("ejecutivos").select("id,nombre,usuario,rfc,created_at").eq("activo", true).order("nombre")),
    q(sb.from("administrativos").select("id,nombre,usuario,rfc,salario_base,created_at").eq("activo", true).order("nombre")),
    q(sb.from("personal_archivado").select("id,nombre,usuario,rfc,tipo,esquema,horario,salario_base,created_at,fecha_baja")),
    q(sb.from("asistencia_semanas").select("inicio,meta").order("inicio")),
    q(sb.from("asistencia_registros").select("semana_inicio,tipo,empleado_id,nombre,usuario,rfc,equipo,dias")),
  ]);
  const roster = [
    ...ejecutivos.map(x => ({ ...x, tipo: "EJECUTIVO", equipo: "EJECUTIVOS" })),
    ...administrativos.map(x => ({ ...x, tipo: "ADMIN", equipo: "ADMINISTRATIVOS" })),
    ...archivados.map(x => ({ ...x, archivado: true, equipo: x.tipo === "EJECUTIVO" ? "EJECUTIVOS" : "ADMINISTRATIVOS" })),
  ];
  PERSONAL = roster;
  const guardados = new Map(registros.map(r => [`${r.semana_inicio}|${r.tipo}|${r.empleado_id}`, r]));
  const local = (await API.cargar()) || [];
  const dates = new Map(semanas.map(s => [s.inicio, s.meta]));
  if (!dates.size) local.forEach(w => dates.set(w.inicio, w.meta));
  if (!dates.size) dates.set(lastClosedWeek(), 30);
  const hoy = new Date();
  hoy.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
  inicioSemanaActual = fechaISO(hoy);
  // La lista de asistencia debe ofrecer la semana en curso aunque solo existan
  // semanas futuras guardadas o todavía no se haya creado un registro para ella.
  if (!dates.has(inicioSemanaActual)) {
    const metaActual = [...dates.entries()].sort(([a], [b]) => b.localeCompare(a))[0]?.[1] ?? 30;
    dates.set(inicioSemanaActual, metaActual);
  }
  // La semana anterior debe estar disponible para consultar el periodo
  // cerrado, incluso si el endpoint de semanas devuelve solo la actual.
  const anteriorDate = new Date(hoy);
  anteriorDate.setDate(anteriorDate.getDate() - 7);
  const inicioSemanaAnterior = `${anteriorDate.getFullYear()}-${String(anteriorDate.getMonth() + 1).padStart(2, "0")}-${String(anteriorDate.getDate()).padStart(2, "0")}`;
  if (!dates.has(inicioSemanaAnterior)) dates.set(inicioSemanaAnterior, dates.get(inicioSemanaActual));
  let bajasPendientes = false;
  ALL = [...dates].map(([inicio, meta]) => {
    const previous = local.find(w => w.inicio === inicio);
    const localByName = new Map((previous?.equipos || []).flatMap(e => e.agentes).map(a => [normalizarNombre(a.nombre), a]));
    const teams = ["EJECUTIVOS", "ADMINISTRATIVOS"].map(equipo => ({
      nombre: equipo,
      agentes: roster.filter(person => {
        if (person.equipo !== equipo) return false;
        if (soloNomina(person.nombre)) return false;
        const key = `${inicio}|${person.tipo}|${person.id}`;
        const end = f2(inicio); end.setDate(end.getDate() + 6);
        const fin = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
        if (String(person.created_at || "0000-01-01").slice(0, 10) > fin && !guardados.has(key)) return false;
        return !person.archivado || (inicio <= person.fecha_baja
          && (inicio === inicioSemanaActual || guardados.has(key) || localByName.has(normalizarNombre(person.nombre))));
      }).map(person => {
        const row = guardados.get(`${inicio}|${person.tipo}|${person.id}`);
        const prior = localByName.get(normalizarNombre(person.nombre));
        const semanaActualOFutura = inicio >= inicioSemanaActual;
        const diasGuardados = row?.dias ?? prior?.dias;
        return {
          empleado_id: person.id, tipo: person.tipo, equipo, salario_base: person.salario_base ?? 0,
          archivado: Boolean(person.archivado), fecha_baja: person.fecha_baja,
          nombre: semanaActualOFutura ? person.nombre : (row?.nombre || prior?.nombre || person.nombre),
          usuario: semanaActualOFutura
            ? (person.usuario || row?.usuario || prior?.usuario || "")
            : (row?.usuario || prior?.usuario || person.usuario || ""),
          rfc: semanaActualOFutura
            ? (person.rfc || row?.rfc || prior?.rfc || "")
            : (row?.rfc || prior?.rfc || person.rfc || ""),
          dias: Array.from({ length: 6 }, (_, index) => {
            const guardado = diasGuardados?.[index] || {};
            const fechaDia = f2(inicio);
            fechaDia.setDate(fechaDia.getDate() + index);
            const esDiaBaja = person.archivado
              && inicio === inicioSemanaActual
              && fechaISO(fechaDia) >= person.fecha_baja;
            if (esDiaBaja && guardado.a !== "B") bajasPendientes = true;
            return {
              ...dia(),
              ...guardado,
              a: esDiaBaja ? "B" : guardado.a || "",
              j: !esDiaBaja && guardado.a === "F" && guardado.j === true,
              motivo_justificacion: !esDiaBaja && guardado.a === "F" && guardado.j === true
                ? String(guardado.motivo_justificacion ?? "")
                : "",
              r: guardado.r ?? 0,
            };
          }),
        };
      }),
    }));
    return { id: inicio, inicio, meta, equipos: teams };
  }).sort((a, b) => a.inicio.localeCompare(b.inicio));
  asistenciaBajaPendiente = bajasPendientes;
  return roster;
}

async function guardarAsistenciaEnBase(semana) {
  const inicio = semana.inicio;
  const agentes = semana.equipos.flatMap(e => e.agentes);
  const periodoId = await q(sb.rpc("get_periodo", { p_fecha: inicio }));
  const nomina = await q(sb.from("nominas").select("id").eq("periodo_id", periodoId).maybeSingle());
  if (nomina) throw new Error("la nómina de esta semana ya fue generada y está bloqueada");
  const movimientosEjecutivos = await q(
    sb.from("mov_ejecutivos").select("ejecutivo_id,ventas,bonos,faltas,retardos").eq("periodo_id", periodoId),
  );
  const movimientoPorEjecutivo = new Map(movimientosEjecutivos.map(movimiento => [movimiento.ejecutivo_id, movimiento]));
  await q(sb.from("asistencia_semanas").upsert({ inicio, meta: num(semana.meta) }, { onConflict: "inicio" }));
  if (agentes.length) await q(sb.from("asistencia_registros").upsert(agentes.map(a => ({
    semana_inicio: inicio, tipo: a.tipo, empleado_id: a.empleado_id,
    nombre: a.nombre, usuario: a.usuario || "", rfc: a.rfc || "", equipo: a.equipo,
    dias: a.dias.map(d => ({
      ...d,
      j: d.a === "F" && d.j === true,
      motivo_justificacion: d.a === "F" && d.j === true ? String(d.motivo_justificacion || "").trim() : "",
      r: Number(d.r) || 0,
    })),
  })), { onConflict: "semana_inicio,tipo,empleado_id" }));
  const bonosRows = agentes
    .filter(a => a.tipo === "EJECUTIVO" && !soloNomina(a.nombre) && !esSoloVentas(a.nombre))
    .map(a => {
      const movimiento = movimientoPorEjecutivo.get(a.empleado_id);
      return {
        periodo_id: periodoId,
        ejecutivo_id: a.empleado_id,
        ventas: movimiento?.ventas ?? 0,
        bonos: Number(bonosEjecutivos.get(a.empleado_id)) || 0,
        faltas: movimiento?.faltas ?? 0,
        retardos: movimiento?.retardos ?? 0,
      };
    });
  if (bonosRows.length) {
    await q(sb.from("mov_ejecutivos").upsert(bonosRows, { onConflict: "periodo_id,ejecutivo_id" }));
  }
  return agentes.length;
}

async function cargarBonosEjecutivos(semana) {
  const periodoId = await q(sb.rpc("get_periodo", { p_fecha: semana.inicio }));
  const movimientos = await q(
    sb.from("mov_ejecutivos").select("ejecutivo_id,bonos").eq("periodo_id", periodoId),
  );
  bonosEjecutivos = new Map(movimientos.map(movimiento => [movimiento.ejecutivo_id, Number(movimiento.bonos) || 0]));
}

async function registrarVentasEnNomina() {
  const periodoId = await q(sb.rpc("get_periodo", { p_fecha: W.inicio }));
  const nomina = await q(sb.from("nominas").select("id").eq("periodo_id", periodoId).maybeSingle());
  if (nomina) throw new Error("la nómina de esta semana ya fue generada y está bloqueada");
  const agentes = W.equipos.flatMap(e => e.agentes);
  const [ejMovs, adMovs] = await Promise.all([
    q(sb.from("mov_ejecutivos").select("ejecutivo_id,ventas,bonos,faltas,retardos").eq("periodo_id", periodoId)),
    q(sb.from("mov_administrativos").select("admin_id,ventas,salario_base,bonos").eq("periodo_id", periodoId)),
  ]);
  const ejById = new Map(ejMovs.map(x => [x.ejecutivo_id, x]));
  const adById = new Map(adMovs.map(x => [x.admin_id, x]));
  const ejRows = [], adRows = [];
  let omitidos = 0;
  agentes.forEach(a => {
    if (soloNomina(a.nombre)) { omitidos++; return; }
    const capturado = a.dias.some(d => d.a === "A" || d.a === "F" || d.a === "H" || d.a === "B" || d.u !== "" || d.p !== "" || (a.tipo === "EJECUTIVO" && Number(d.r) > 0));
    if (!capturado) { omitidos++; return; }
    const ventas = a.dias.reduce((total, d) => total + (d.a === "B" ? 0 : num(d.p)), 0);
    const movimiento = a.tipo === "EJECUTIVO" ? ejById.get(a.empleado_id) : adById.get(a.empleado_id);
    if (a.tipo === "EJECUTIVO") {
      const incidencias = resumenIncidencias(a.dias);
      const soloVentas = esSoloVentas(a.nombre);
      ejRows.push({ periodo_id: periodoId, ejecutivo_id: a.empleado_id, ventas,
        bonos: soloVentas ? 0 : Number(bonosEjecutivos.get(a.empleado_id) ?? movimiento?.bonos) || 0,
        retardos: soloVentas ? 0 : incidencias.retardos,
        faltas: soloVentas ? 0 : incidencias.faltas });
    } else {
      adRows.push({ periodo_id: periodoId, admin_id: a.empleado_id, ventas,
        salario_base: movimiento?.salario_base ?? 0, bonos: movimiento?.bonos ?? 0 });
    }
  });
  const writes = [];
  if (ejRows.length) writes.push(q(sb.from("mov_ejecutivos").upsert(ejRows, { onConflict: "periodo_id,ejecutivo_id" })));
  if (adRows.length) writes.push(q(sb.from("mov_administrativos").upsert(adRows, { onConflict: "periodo_id,admin_id" })));
  await Promise.all(writes);
  return { actualizados: ejRows.length + adRows.length, omitidos };
}

function asistenciaSelect(d, ei, ai, i, bloqueada = false) {
  const id = `att-${W.id}-${ei}-${ai}-${i}`;
  const labels = { "": "Sin captura", A: "Asistió", F: "Falta", H: "Festivo", B: "Baja" };
  const value = d.a || "";
  const statusLabel = labels[value] || labels[""];
  const shortLabel = value === "A" || value === "F" || value === "H" || value === "B" ? value : "\u2014";
  const options = [["", labels[""]], ["A", labels.A], ["F", labels.F], ["H", labels.H]];
  if (bloqueada || value === "B") options.push(["B", labels.B]);
  let html = dropdownMarkup(id, options, value);
  html = html.replace('type="hidden"', `type="hidden"${bloqueada ? " disabled" : ""} data-f="a" data-d="${i}" aria-label="Asistencia ${DIAS[i]}"`);
  html = html.replace('data-value=""', 'data-value="" data-short-label="\u2014" data-attendance="empty"')
    .replace('data-value="A"', 'data-value="A" data-short-label="A" data-attendance="present"')
    .replace('data-value="F"', 'data-value="F" data-short-label="F" data-attendance="absent"')
    .replace('data-value="H"', 'data-value="H" data-short-label="H" data-attendance="holiday"')
    .replace('data-value="B"', 'data-value="B" data-short-label="B" data-attendance="withdrawn"');
  html = html.replace(/<span class="dropdown-label">.*?<\/span>/, `<span class="dropdown-label">${shortLabel}</span>`);
  const statusClass = value === "A" ? " attendance-present" : value === "F" ? " attendance-absent" : value === "H" ? " attendance-holiday" : value === "B" ? " attendance-withdrawn" : "";
  const readOnlyLabel = bloqueada ? " · bloqueada por baja" : "";
  html = html.replace('class="dropdown-trigger"', `class="dropdown-trigger${statusClass}" aria-label="Asistencia ${DIAS[i]}: ${statusLabel}${readOnlyLabel}" data-label-prefix="Asistencia ${DIAS[i]}"`);
  return html;
}

const mesesAsistencia = Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, "0"), new Intl.DateTimeFormat("es-MX", { month: "long" }).format(new Date(2020, i, 1))]);
// Clasifica cada semana por el jueves (día central laboral), no por el lunes
// de inicio. Así, una semana como 30 nov–5 dic aparece bajo diciembre.
const periodoSemana = w => {
  const fecha = f2(w.inicio);
  fecha.setDate(fecha.getDate() + 3);
  return { anio: String(fecha.getFullYear()), mes: String(fecha.getMonth() + 1).padStart(2, "0") };
};
const coincideFiltroSemana = w => {
  const periodo = periodoSemana(w);
  return (!filtroAnio || periodo.anio === filtroAnio) && (!filtroMes || periodo.mes === filtroMes);
};
const semanasFiltradas = () => ALL.filter(coincideFiltroSemana)
  .sort((a, b) => b.inicio.localeCompare(a.inicio));
const fijarFiltro = (id, value) => {
  const input = $(id);
  if (!input) return;
  input.value = value;
  const dropdown = input.closest("[data-dropdown]");
  const option = [...dropdown.querySelectorAll("[data-value]")].find(item => item.dataset.value === value);
  if (!option) return;
  dropdown.querySelector(".dropdown-label").textContent = option.textContent;
  dropdown.querySelectorAll("[data-value]").forEach(item => {
    item.classList.toggle("selected", item === option);
    item.setAttribute("aria-selected", String(item === option));
  });
};

function render() {
  const seguimiento = $("seguimiento");
  if (!seguimiento) return;

  const isDesktopViewport = window.matchMedia
    ? window.matchMedia("(min-width: 641px)").matches
    : window.innerWidth >= 641;
  const incidenceEditorOpen = document.querySelector(".incidence-editor")?.open ?? isDesktopViewport;
  const nombreVisible = crearNombreVisible(W.equipos.flatMap(e => e.agentes).map(a => a.nombre));
  const ejecutivos = W.equipos.flatMap((equipo, ei) => equipo.agentes
    .map((agente, ai) => ({ agente, ei, ai }))
    .filter(({ agente }) => agente.tipo === "EJECUTIVO" && !esSoloVentas(agente.nombre)));
  const seleccionado = ejecutivos.find(({ agente }) => String(agente.empleado_id) === selectedIncidenceExecutiveId) || ejecutivos[0];
  selectedIncidenceExecutiveId = seleccionado ? String(seleccionado.agente.empleado_id) : "";
  const opcionesIncidencias = ejecutivos.map(({ agente }) => `
    <option value="${esc(agente.empleado_id)}" ${String(agente.empleado_id) === selectedIncidenceExecutiveId ? "selected" : ""}>${esc(nombreVisible(agente.nombre))}</option>`).join("");
  const filasIncidencias = ejecutivos.map(({ agente, ei, ai }) => `
    <tr data-incidence-row data-incidence-executive="${esc(agente.empleado_id)}" data-ie="${ei}" data-ia="${ai}" ${String(agente.empleado_id) === selectedIncidenceExecutiveId ? "" : "hidden"}>
      <th scope="row">${esc(nombreVisible(agente.nombre))}</th>
      ${agente.dias.map((d, i) => `
        <td><div class="incidence-day">
          <span class="incidence-day-label" aria-hidden="true">${DIAS[i]}</span>
          <span class="incidence-state" data-incidence-state="${i}">${d.a === "F" ? d.j ? "Falta justificada" : "Falta sin justificar" : d.a === "A" ? "Asistió" : d.a === "H" ? "Festivo" : d.a === "B" ? "Baja" : "Sin captura"}</span>
          <div class="incidence-controls">
            <label class="incidence-justified" title="Marcar esta falta como justificada"><input type="checkbox" aria-label="Falta justificada de ${esc(agente.nombre)}, ${DIAS[i]}" data-incidence="justificada" data-ie="${ei}" data-ia="${ai}" data-d="${i}" ${d.a === "F" ? "" : "disabled"} ${d.j === true ? "checked" : ""}><span>Justificar</span></label>
            <label class="incidence-retards"><span>Retardos</span><input type="number" min="0" step="1" inputmode="numeric" data-incidence="retardos" data-ie="${ei}" data-ia="${ai}" data-d="${i}" aria-label="Retardos de ${esc(agente.nombre)}, ${DIAS[i]}${d.a === "B" ? ": Baja, no editable" : ""}" value="${esc(d.r ?? 0)}" ${d.a === "B" ? "disabled" : ""}></label>
          </div>
        </div></td>`).join("")}
      <td class="incidence-total" data-incidence-total="faltas"><span class="incidence-total-label" aria-hidden="true">Faltas sin justificar</span><b data-incidence-value>0</b></td>
      <td class="incidence-total" data-incidence-total="justificadas"><span class="incidence-total-label" aria-hidden="true">Faltas justificadas</span><b data-incidence-value>0</b></td>
      <td class="incidence-total" data-incidence-total="retardos"><span class="incidence-total-label" aria-hidden="true">Retardos</span><b data-incidence-value>0</b></td>
      <td class="incidence-bonus"><span class="incidence-total-label" aria-hidden="true">Bonos semanales</span><label><span>Bonos semanales</span><input type="number" name="bonos-${esc(agente.empleado_id)}" min="0" step="0.01" inputmode="decimal" data-incidence="bonos" data-ie="${ei}" data-ia="${ai}" aria-label="Bonos de ${esc(agente.nombre)}" value="${esc(bonosEjecutivos.get(agente.empleado_id) ?? 0)}"></label></td>
    </tr>`).join("");
  const motivosIncidencias = ejecutivos.map(({ agente, ei, ai }) => `
    <section class="incidence-reasons" data-incidence-reasons="${esc(agente.empleado_id)}" data-ie="${ei}" data-ia="${ai}" hidden>
      <h3>Motivos de faltas justificadas</h3>
      <p>Escribe un motivo para cada falta que marques como justificada.</p>
      <div class="incidence-reasons-grid">
        ${agente.dias.map((d, index) => `
          <div class="incidence-reason-item" data-incidence-reason-item="${index}" hidden>
            <label>
              <span>${DIAS[index]} · Motivo de la falta (obligatorio)</span>
              <textarea name="motivo-${esc(agente.empleado_id)}-${index}" rows="2" maxlength="240" data-incidence="motivo" data-ie="${ei}" data-ia="${ai}" data-d="${index}" aria-invalid="false">${esc(d.motivo_justificacion ?? "")}</textarea>
            </label>
            <span class="incidence-reason-error" id="incidence-reason-error-${ei}-${ai}-${index}" hidden>Describe brevemente el motivo para guardar.</span>
          </div>`).join("")}
      </div>
    </section>`).join("");
  const eqs = W.equipos.map((e, ei) => `
    <tr class="grp"><th scope="rowgroup" colspan="4" class="sg">${esc(e.nombre)}</th><td colspan="22" aria-hidden="true"></td></tr>
    ${e.agentes.map((a, ai) => `
    <tr data-e="${ei}" data-a="${ai}">
      <td class="s1">${ai + 1}</td>
      <td class="s2">${esc(a.usuario)}</td>
      <th scope="row" class="s3" title="${esc(a.nombre)}">${esc(nombreVisible(a.nombre))}</th>
      <td class="s4">${esc(a.rfc)}</td>
      ${a.dias.map((d, i) => `
        <td class="g attendance-cell">${asistenciaSelect(d, ei, ai, i, a.archivado && W.inicio === inicioSemanaActual)}</td>
        <td><input type="number" min="0" data-f="u" data-d="${i}" value="${d.u}" aria-label="AU ${DIAS[i]}${d.a === "B" ? ": Baja, no editable" : ""}" ${d.a === "B" ? "disabled" : ""}></td>
        <td class="pre-cell"><input type="number" min="0" data-f="p" data-d="${i}" value="${d.p}" aria-label="PRE ${DIAS[i]}${d.a === "B" ? ": Baja, no editable" : ""}" ${d.a === "B" ? "disabled" : ""}></td>`).join("")}
      <td class="g ta"></td><td class="tu"></td><td class="tp"></td><td class="tc"></td>
    </tr>`).join("")}`).join("");

  seguimiento.innerHTML = `
  <div class="top">
    <div><h1>Asistencia y productividad</h1><p>Lista semanal del personal</p></div>
    <div class="ctl">
      <div class="period-select year-select"><span>Año</span>${dropdownMarkup("filtro-anio", [["", "Todos los años"], ...[...new Set(ALL.map(w => periodoSemana(w).anio))].sort((a, b) => b.localeCompare(a)).map(anio => [anio, anio])], filtroAnio)}</div>
      <div class="period-select month-select"><span>Mes</span>${dropdownMarkup("filtro-mes", [["", "Todos los meses"], ...mesesAsistencia.filter(([mes]) => !filtroAnio || ALL.some(w => { const p = periodoSemana(w); return p.anio === filtroAnio && p.mes === mes; }))], filtroMes)}</div>
      <div class="week-select"><span>Semana</span>${dropdownMarkup("sem", semanasFiltradas().map(w => [w.id, rango(w.inicio)]), W.id)}</div>
    </div>
  </div>
  <div class="attendance-actions" role="group" aria-label="Acciones de asistencia">
    <span id="est" class="status-expired" role="status"></span>
    <button type="button" data-act="nuevaSem">Crear Nueva Semana</button>
    <button type="button" class="pri" data-act="guardar" title="Guarda asistencia, incidencias y bonos"><span>Guardar Semana</span><span class="action-spinner" aria-hidden="true"></span></button>
    <button type="button" data-act="nomina" title="Registra ventas e incidencias en nómina"><span>Registrar Semana</span><span class="action-spinner" aria-hidden="true"></span></button>
  </div>
  <div class="card kp">
    <div class="week-summary"><span>Semana seleccionada</span><b>${rango(W.inicio)}</b></div>
    <label>Meta<input type="number" min="0" data-w="meta" value="${W.meta}"></label>
    <div class="big">Van<b id="van"></b></div><div class="big">Faltan<b id="falt"></b></div><div class="big">% de aprobaci&oacute;n<b id="pg"></b></div><div class="goal-progress">Avance de la meta<span class="bar"><i id="bar"></i></span></div>
  </div>
  <div class="card attendance-table-card"><div class="wrap" tabindex="0" role="region" aria-label="Tabla desplazable de asistencia"><table class="attendance-table">
    <caption class="attendance-caption">Asistencia y actividad semanal por empleado · ${esc(rango(W.inicio))}</caption>
    <colgroup span="4"></colgroup>${DIAS.map(() => '<colgroup span="3"></colgroup>').join("")}<colgroup span="4"></colgroup>
    <thead>
      <tr><th class="s1" rowspan="2" scope="col">N&ordm;</th><th class="s2" rowspan="2" scope="col">Usuario</th><th class="s3" rowspan="2" scope="col">Nombre</th><th class="s4" rowspan="2" scope="col">RFC</th>
        ${DIAS.map(d => `<th scope="colgroup" colspan="3" class="g">${d}</th>`).join("")}
        <th rowspan="2" scope="col" class="g">Asistencias</th><th rowspan="2" scope="col">Tr&aacute;mites exitosos</th><th rowspan="2" scope="col" class="pre-heading">Preasignadas</th><th rowspan="2" scope="col">% de aprobaci&oacute;n</th></tr>
      <tr>${DIAS.map(() => `<th scope="col" class="g" title="Asistencia">ASIST</th><th scope="col" title="Tr&aacute;mites exitosos del d&iacute;a">AU</th><th scope="col" class="pre-heading" title="Preasignadas del d&iacute;a">PRE</th>`).join("")}</tr>
    </thead>
    <tbody>${eqs}
      <tr class="sum" id="r1"><th scope="row" colspan="4" class="sg">TR&Aacute;MITES EXITOSOS / PREASIGNADAS</th>${DIAS.map(() => `<td class="g"></td><td class="u"></td><td class="p"></td>`).join("")}<td class="g sa"></td><td class="su"></td><td class="sp"></td><td class="sc"></td></tr>
      <tr class="sum" id="r2"><th scope="row" colspan="4" class="sg">% DE APROBACI&Oacute;N</th>${DIAS.map(() => `<td colspan="3" class="g pc"></td>`).join("")}<td colspan="4"></td></tr>
    </tbody>
  </table></div>
  <section class="attendance-mobile-summary" aria-labelledby="attendance-mobile-summary-title">
    <h3 id="attendance-mobile-summary-title">Resumen de la semana</h3>
    <ul class="attendance-mobile-summary-days">
      ${DIAS.map((d, i) => `<li class="attendance-mobile-summary-day">
        <h4>${d}</h4>
        <dl>
          <div><dt>AU</dt><dd data-mobile-summary-au="${i}">0</dd></div>
          <div><dt>PRE</dt><dd data-mobile-summary-pre="${i}">0</dd></div>
          <div><dt>Aprob.</dt><dd data-mobile-summary-pct="${i}">—</dd></div>
        </dl>
      </li>`).join("")}
    </ul>
    <h4 class="attendance-mobile-summary-total-title">Totales semanales</h4>
    <dl class="attendance-mobile-summary-totals">
      <div class="attendance-mobile-summary-total attendance-mobile-summary-total--attendance"><dt>Asistencias</dt><dd id="attendance-mobile-total-attendance">0</dd></div>
      <div class="attendance-mobile-summary-total attendance-mobile-summary-total--successes"><dt>Tr&aacute;mites exitosos</dt><dd id="attendance-mobile-total-au">0</dd></div>
      <div class="attendance-mobile-summary-total attendance-mobile-summary-total--preassigned"><dt>Preasignadas</dt><dd id="attendance-mobile-total-pre">0</dd></div>
      <div class="attendance-mobile-summary-total attendance-mobile-summary-total--approval na"><dt>Aprobaci&oacute;n</dt><dd id="attendance-mobile-total-pct">—</dd></div>
    </dl>
  </section>
  <p class="hint">Desliza la tabla para ver todas las columnas. A = Asisti&oacute; · F = Falta · H = Festivo · — = Sin captura. AU = Tr&aacute;mites exitosos · PRE = Preasignadas.</p></div>
  <section class="card incidence-card" aria-labelledby="incidence-heading">
    <h2 id="incidence-heading" class="incidence-title">Incidencias y bonos de ejecutivos</h2>
    <div class="incidence-overview">
      <span class="incidence-team-label">Resumen del equipo · ${ejecutivos.length} ejecutivos</span>
      <div class="incidence-general" aria-label="Contadores generales de incidencias">
        <div class="incidence-general-item"><span>Faltas</span><b id="incidence-general-faltas">0</b></div>
        <div class="incidence-general-item"><span>Justificadas</span><b id="incidence-general-justificadas">0</b></div>
        <div class="incidence-general-item"><span>Retardos</span><b id="incidence-general-retardos">0</b></div>
      </div>
    </div>
    <details class="incidence-editor" ${incidenceEditorOpen ? "open" : ""}>
      <summary class="incidence-summary"><span>Editar incidencias y bonos semanales</span><span class="material-symbols-rounded disclosure-icon disclosure-icon--expand" aria-hidden="true">add</span><span class="material-symbols-rounded disclosure-icon disclosure-icon--collapse" aria-hidden="true">remove</span></summary>
      <div class="incidence-toolbar">
        <div class="incidence-executive-picker">
          <label class="incidence-executive-label" for="incidence-executive">Ejecutivo</label>
          <div class="incidence-picker-controls">
            <button type="button" class="incidence-step" data-incidence-step="-1" aria-label="Ejecutivo anterior" ${ejecutivos.length ? "" : "disabled"}><span class="material-symbols-rounded" aria-hidden="true">chevron_left</span></button>
            <div class="incidence-executive-select-wrap">
              <select class="incidence-executive-select" id="incidence-executive" name="ejecutivo" ${ejecutivos.length ? "" : "disabled"}>
                ${opcionesIncidencias || '<option value="">No hay ejecutivos disponibles</option>'}
              </select>
              <span class="material-symbols-rounded incidence-select-icon" aria-hidden="true">expand_more</span>
            </div>
            <button type="button" class="incidence-step" data-incidence-step="1" aria-label="Ejecutivo siguiente" ${ejecutivos.length ? "" : "disabled"}><span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></button>
          </div>
        </div>
        <details class="incidence-rules">
          <summary><span>Reglas de descuento</span><span class="material-symbols-rounded disclosure-icon disclosure-icon--expand" aria-hidden="true">add</span><span class="material-symbols-rounded disclosure-icon disclosure-icon--collapse" aria-hidden="true">remove</span></summary>
          <p>La asistencia del día se elige en la tabla superior. Cuando un día está marcado como falta, activa «Justificar» si corresponde; aparecerá un campo obligatorio para explicar el motivo. Captura también el número de retardos de cada día. Cada falta sin justificar descuenta $200 y cada retardo $50. Captura aquí los bonos semanales y guarda los cambios con Guardar asistencia.</p>
        </details>
        <div class="incidence-discount" aria-live="polite">
          <span>Descuento semanal</span>
          <b id="incidence-selected-discount">$0</b>
        </div>
      </div>
      <div class="incidence-wrap" tabindex="0" role="region" aria-label="Incidencias de ejecutivos por día">
        <table class="incidence-table">
          <caption>Incidencias de ejecutivos para la semana ${esc(rango(W.inicio))}</caption>
          <thead><tr><th scope="col">Ejecutivo</th>${DIAS.map(d => `<th scope="col">${d}</th>`).join("")}<th scope="col">Faltas sin justificar</th><th scope="col">Faltas justificadas</th><th scope="col">Retardos</th><th scope="col">Bonos</th></tr></thead>
          <tbody>${filasIncidencias || '<tr><td colspan="11">No hay ejecutivos disponibles para esta semana.</td></tr>'}</tbody>
        </table>
      </div>
      ${motivosIncidencias}
    </details>
  </section>
  `;
  document.querySelectorAll("#seguimiento [data-incidence-step]").forEach(button => {
    button.onclick = () => {
      const select = $("incidence-executive");
      if (!select || !select.options.length) return;
      const step = Number(button.dataset.incidenceStep);
      select.selectedIndex = (select.selectedIndex + step + select.options.length) % select.options.length;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
  });
  $("incidence-executive").onchange = event => {
    selectedIncidenceExecutiveId = event.target.value;
    document.querySelectorAll("#seguimiento [data-incidence-row]").forEach(row => {
      row.hidden = row.dataset.incidenceExecutive !== selectedIncidenceExecutiveId;
    });
    document.querySelectorAll("#seguimiento [data-incidence-reasons]").forEach(panel => {
      panel.hidden = panel.dataset.incidenceReasons !== selectedIncidenceExecutiveId
        || !panel.querySelector(".incidence-reason-item:not([hidden])");
    });
    actualizarDescuentoIncidencia();
  };
  const syncAttendanceColumnPositions = () => {
    const container = $("seguimiento");
    const table = container?.querySelector("table");
    if (!table) return;
    let left = 0;
    ["s1", "s2", "s3", "s4"].forEach(cls => {
      table.style.setProperty(`--att-left-${cls}`, `${left}px`);
      const cell = table.querySelector(`tbody tr[data-a] .${cls}`) || table.querySelector(`thead .${cls}`);
      if (cell && getComputedStyle(cell).display !== "none") left += cell.getBoundingClientRect().width;
    });
  };
  requestAnimationFrame(syncAttendanceColumnPositions);
  if (window._attendanceColumnResize) window.removeEventListener("resize", window._attendanceColumnResize);
  window._attendanceColumnResize = syncAttendanceColumnPositions;
  window.addEventListener("resize", syncAttendanceColumnPositions, { passive: true });
  if (window._attendanceArrowScroll) document.removeEventListener("keydown", window._attendanceArrowScroll);
  window._attendanceArrowScroll = (event) => {
    const seguimiento = $("seguimiento");
    if (!seguimiento || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    if (seguimiento.querySelector(".dropdown-menu:not([hidden])")) return;
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const wrap = seguimiento.querySelector(".attendance-table-card .wrap");
    const activeCell = event.target.closest(".attendance-cell .dropdown-trigger, input[type=number][data-d]");
    if (activeCell) {
      const row = activeCell.closest("tr[data-a]");
      const controls = [...row.querySelectorAll(".attendance-cell .dropdown-trigger, input[type=number][data-d]")];
      const next = controls[controls.indexOf(activeCell) + direction];
      event.preventDefault();
      if (!next) {
        if (wrap) wrap.scrollBy({ left: direction * wrap.clientWidth, behavior: "smooth" });
        return;
      }
      next.focus({ preventScroll: true });
      if (wrap) {
        const cell = next.getBoundingClientRect(), viewport = wrap.getBoundingClientRect();
        if (cell.right > viewport.right) wrap.scrollBy({ left: cell.right - viewport.right + 12, behavior: "smooth" });
        else if (cell.left < viewport.left) wrap.scrollBy({ left: cell.left - viewport.left - 12, behavior: "smooth" });
      }
      return;
    }
    if (event.target.closest("input,select,textarea,[contenteditable='true']")) return;
    if (!wrap || wrap.scrollWidth <= wrap.clientWidth) return;
    event.preventDefault();
    wrap.scrollBy({ left: direction * Math.max(120, wrap.clientWidth * 0.65), behavior: "smooth" });
  };
  document.addEventListener("keydown", window._attendanceArrowScroll);
  initDropdowns($("seguimiento"));
  const cambioFiltro = async (event) => {
    if (sucio) {
      fijarFiltro("filtro-mes", filtroMes);
      fijarFiltro("filtro-anio", filtroAnio);
      mostrarEstado("Guarda los cambios de esta semana antes de cambiar el periodo.", "unsaved");
      return;
    }
    const mesAnterior = filtroMes, anioAnterior = filtroAnio;
    const seleccionMes = event.target.id === "filtro-mes";
    if (seleccionMes) {
      filtroMes = event.target.value;
    } else {
      filtroAnio = event.target.value;
      filtroMes = "";
    }
    const weeks = semanasFiltradas();
    if (!weeks.length) {
      // No dejar que el selector de semana conserve un periodo que no coincide
      // con el mes/año elegidos.
      if (seleccionMes) filtroMes = "";
      else filtroAnio = "";
      render();
      return;
    }
    const semanaSeleccionada = weeks[0];
    try {
      await cargarBonosEjecutivos(semanaSeleccionada);
    } catch (error) {
      filtroMes = mesAnterior;
      filtroAnio = anioAnterior;
      fijarFiltro("filtro-mes", filtroMes);
      fijarFiltro("filtro-anio", filtroAnio);
      mostrarEstado(`No se pudieron cargar los bonos: ${error.message || "error de conexión"}`, "error");
      return;
    }
    W = semanaSeleccionada;
    if (seleccionMes && filtroMes) filtroAnio = periodoSemana(W).anio;
    render();
  };
  $("filtro-mes").onchange = cambioFiltro;
  $("filtro-anio").onchange = cambioFiltro;
  $("sem").onchange = async e => {
    if (sucio) {
      fijarFiltro("sem", W.id);
      mostrarEstado("Guarda los cambios de esta semana antes de cambiar de semana.", "unsaved");
      return;
    }
    const semanaSeleccionada = ALL.find(w => w.id === e.target.value);
    if (!semanaSeleccionada) return;
    try {
      await cargarBonosEjecutivos(semanaSeleccionada);
    } catch (error) {
      mostrarEstado(`No se pudieron cargar los bonos: ${error.message || "error de conexión"}`, "error");
      fijarFiltro("sem", W.id);
      return;
    }
    W = semanaSeleccionada;
    ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
    render();
  };
  calc(); marcar(sucio);
}

function set(el, v, cls) { el.textContent = v; if (cls !== undefined) el.className = el.className.replace(/\b(ok|wn|bd|na)\b/g, "").trim() + " " + cls; }

function calc() {
  const D = DIAS.map(() => ({ u: 0, p: 0 })); let A = 0, U = 0, P = 0;
  document.querySelectorAll("tr[data-a]").forEach(tr => {
    const a = W.equipos[tr.dataset.e].agentes[tr.dataset.a]; let x = 0, u = 0, p = 0;
    a.dias.forEach((d, i) => { if (d.a === "A" || d.a === "H") x++; u += num(d.u); p += num(d.p); D[i].u += num(d.u); D[i].p += num(d.p); });
    tr.querySelector(".ta").textContent = x; tr.querySelector(".tu").textContent = u; tr.querySelector(".tp").textContent = p;
    const c = tr.querySelector(".tc"), v = pct(p, u); c.textContent = fmt(v); c.className = "tc " + tone(v);
    A += x; U += u; P += p;
  });
  const r1 = $("r1"), r2 = $("r2");
  r1.querySelectorAll(".u").forEach((el, i) => el.textContent = D[i].u);
  r1.querySelectorAll(".p").forEach((el, i) => el.textContent = D[i].p);
  const mobileSummaryDays = document.querySelectorAll(".attendance-mobile-summary-day");
  r2.querySelectorAll(".pc").forEach((el, i) => {
    const v = pct(D[i].p, D[i].u);
    el.textContent = fmt(v);
    el.className = "g pc " + tone(v);
    const day = mobileSummaryDays[i];
    day.querySelector("[data-mobile-summary-au]").textContent = D[i].u;
    day.querySelector("[data-mobile-summary-pre]").textContent = D[i].p;
    const mobilePct = day.querySelector("[data-mobile-summary-pct]");
    mobilePct.textContent = fmt(v);
    mobilePct.className = tone(v);
  });
  r1.querySelector(".sa").textContent = A; r1.querySelector(".su").textContent = U; r1.querySelector(".sp").textContent = P;
  const g = pct(P, U), sc = r1.querySelector(".sc"); sc.textContent = fmt(g); sc.className = "sc " + tone(g);
  $("attendance-mobile-total-attendance").textContent = A;
  $("attendance-mobile-total-au").textContent = U;
  $("attendance-mobile-total-pre").textContent = P;
  const mobileTotalPct = $("attendance-mobile-total-pct");
  const approvalTone = tone(g);
  mobileTotalPct.textContent = fmt(g);
  mobileTotalPct.className = approvalTone;
  mobileTotalPct.parentElement.className =
    `attendance-mobile-summary-total attendance-mobile-summary-total--approval ${approvalTone}`;
  $("bar").style.width = Math.min(100, W.meta > 0 ? P / W.meta * 100 : 0) + "%";
  $("van").textContent = P; $("van").className = "ok";
  $("falt").textContent = Math.max(num(W.meta) - P, 0); $("falt").className = "wn";
  const pg = $("pg"); pg.textContent = fmt(g); pg.className = tone(g);
  actualizarIncidencias();
}

function actualizarIncidencias() {
  const general = { faltas: 0, justificadas: 0, retardos: 0 };
  W.equipos.forEach(equipo => {
    equipo.agentes.forEach(agente => {
      if (agente.tipo !== "EJECUTIVO" || esSoloVentas(agente.nombre)) return;
      const resumen = resumenIncidencias(agente.dias);
      general.faltas += resumen.faltas;
      general.justificadas += resumen.justificadas;
      general.retardos += resumen.retardos;
    });
  });
  $("incidence-general-faltas").textContent = general.faltas;
  $("incidence-general-justificadas").textContent = general.justificadas;
  $("incidence-general-retardos").textContent = general.retardos;

  document.querySelectorAll("#seguimiento [data-incidence-row]").forEach(row => {
    const agente = W.equipos[Number(row.dataset.ie)].agentes[Number(row.dataset.ia)];
    const resumen = resumenIncidencias(agente.dias);
    row.querySelector('[data-incidence-total="faltas"] [data-incidence-value]').textContent = resumen.faltas;
    row.querySelector('[data-incidence-total="justificadas"] [data-incidence-value]').textContent = resumen.justificadas;
    row.querySelector('[data-incidence-total="retardos"] [data-incidence-value]').textContent = resumen.retardos;
    const panel = document.querySelector(`#seguimiento [data-incidence-reasons][data-ie="${row.dataset.ie}"][data-ia="${row.dataset.ia}"]`);
    agente.dias.forEach((dia, index) => {
      const justificadas = row.querySelector(`[data-incidence="justificada"][data-d="${index}"]`);
      justificadas.checked = dia.a === "F" && dia.j === true;
      justificadas.disabled = dia.a !== "F";
      const item = panel?.querySelector(`[data-incidence-reason-item="${index}"]`);
      const motivo = item?.querySelector('[data-incidence="motivo"]');
      if (item && motivo) {
        const requiereMotivo = dia.a === "F" && dia.j === true;
        item.hidden = !requiereMotivo;
        motivo.required = requiereMotivo;
        if (requiereMotivo) {
          if (motivo.value !== dia.motivo_justificacion) motivo.value = dia.motivo_justificacion;
        } else {
          dia.motivo_justificacion = "";
          motivo.value = "";
          motivo.removeAttribute("aria-invalid");
          motivo.removeAttribute("aria-describedby");
          item.querySelector(".incidence-reason-error").hidden = true;
        }
      }
      const estado = row.querySelector(`[data-incidence-state="${index}"]`);
      estado.textContent = dia.a === "F" ? dia.j === true ? "Falta justificada" : "Falta sin justificar" : dia.a === "A" ? "Asistió" : dia.a === "H" ? "Festivo" : "Sin captura";
      estado.dataset.state = dia.a === "F" ? dia.j === true ? "justified" : "unjustified" : dia.a === "A" ? "present" : dia.a === "H" ? "holiday" : "empty";
    });
    if (panel) {
      panel.hidden = panel.dataset.incidenceReasons !== selectedIncidenceExecutiveId
        || !agente.dias.some(dia => dia.a === "F" && dia.j === true);
    }
  });
  actualizarDescuentoIncidencia();
}

function actualizarDescuentoIncidencia() {
  const seleccionado = W.equipos.flatMap(equipo => equipo.agentes)
    .find(agente => String(agente.empleado_id) === selectedIncidenceExecutiveId);
  if (!seleccionado) return;
  const resumen = resumenIncidencias(seleccionado.dias);
  const descuento = resumen.faltas * 200 + resumen.retardos * 50;
  $("incidence-selected-discount").textContent = descuento ? `-$${descuento.toLocaleString("es-MX")}` : "$0";
}

function validarIncidencias() {
  const input = $("seguimiento").querySelector('[data-incidence="retardos"]:invalid, [data-incidence="bonos"]:invalid');
  if (input) {
    marcar(true);
    mostrarEstado(input.dataset.incidence === "bonos"
      ? `${input.getAttribute("aria-label")} debe ser un importe no negativo con hasta dos decimales.`
      : `${input.getAttribute("aria-label")} debe ser un entero no negativo.`, "error");
    input.closest("details")?.setAttribute("open", "");
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", "est");
    input.focus();
    input.reportValidity();
    return false;
  }
  const causaFaltante = W.equipos.flatMap((equipo, ei) => equipo.agentes.flatMap((agente, ai) => (
    agente.tipo === "EJECUTIVO" && !esSoloVentas(agente.nombre)
      ? agente.dias.map((dia, index) => ({ agente, ei, ai, index, dia }))
      : []
  ))).find(({ dia }) => dia.a === "F" && dia.j === true && !String(dia.motivo_justificacion || "").trim());
  if (!causaFaltante) return true;
  selectedIncidenceExecutiveId = String(causaFaltante.agente.empleado_id);
  const selector = $("incidence-executive");
  if (selector.value !== selectedIncidenceExecutiveId) {
    selector.value = selectedIncidenceExecutiveId;
    selector.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const motivo = document.querySelector(`[data-incidence="motivo"][data-ie="${causaFaltante.ei}"][data-ia="${causaFaltante.ai}"][data-d="${causaFaltante.index}"]`);
  const item = motivo.closest(".incidence-reason-item");
  const error = item.querySelector(".incidence-reason-error");
  error.hidden = false;
  motivo.setAttribute("aria-invalid", "true");
  motivo.setAttribute("aria-describedby", error.id);
  marcar(true);
  mostrarEstado(`Escribe el motivo de ${DIAS[causaFaltante.index]} para guardar la falta justificada.`, "error");
  $("seguimiento").querySelector(".incidence-card details")?.setAttribute("open", "");
  motivo.focus();
  return false;
}

document.addEventListener("input", e => {
  if (!e.target.closest("#seguimiento")) return;
  const t = e.target; if (!W) return;
  if (t.dataset.incidence === "bonos") {
    const agente = W.equipos[Number(t.dataset.ie)].agentes[Number(t.dataset.ia)];
    bonosEjecutivos.set(agente.empleado_id, t.value === "" ? 0 : Number(t.value));
    t.removeAttribute("aria-invalid");
    t.removeAttribute("aria-describedby");
    marcar(true);
    return;
  }
  if (t.dataset.incidence === "retardos") {
    const agente = W.equipos[Number(t.dataset.ie)].agentes[Number(t.dataset.ia)];
    agente.dias[Number(t.dataset.d)].r = t.value === "" ? 0 : Number(t.value);
    t.removeAttribute("aria-invalid");
    t.removeAttribute("aria-describedby");
    marcar(true); calc(); return;
  }
  if (t.dataset.incidence === "motivo") {
    const agente = W.equipos[Number(t.dataset.ie)].agentes[Number(t.dataset.ia)];
    agente.dias[Number(t.dataset.d)].motivo_justificacion = t.value;
    if (t.value.trim()) {
      t.setAttribute("aria-invalid", "false");
      t.removeAttribute("aria-describedby");
      t.closest(".incidence-reason-item").querySelector(".incidence-reason-error").hidden = true;
    }
    marcar(true); return;
  }
  if (t.dataset.w === "meta") W.meta = num(t.value);
  else if (t.dataset.f) {
    const tr = t.closest("tr[data-a]"); if (!tr) return;
    const a = W.equipos[tr.dataset.e].agentes[tr.dataset.a];
    if (t.dataset.d !== undefined) { a.dias[t.dataset.d][t.dataset.f] = t.value; if (t.dataset.f === "a") t.className = t.value === "F" ? "f" : ""; }
    else a[t.dataset.f] = t.value;
  } else return;
  marcar(true); calc();
});

document.addEventListener("change", e => {
  if (!e.target.closest("#seguimiento")) return;
  const t = e.target;
  if (t.dataset.incidence === "justificada" && W) {
    const agente = W.equipos[Number(t.dataset.ie)].agentes[Number(t.dataset.ia)];
    const diaCapturado = agente.dias[Number(t.dataset.d)];
    diaCapturado.j = t.checked;
    if (!t.checked) diaCapturado.motivo_justificacion = "";
    marcar(true); calc(); return;
  }
  if (t.dataset.f !== "a" || t.dataset.d === undefined) return;
  const tr = t.closest("tr[data-a]");
  if (!tr || !W) return;
  const agente = W.equipos[tr.dataset.e].agentes[tr.dataset.a];
  const dia = agente.dias[t.dataset.d];
  if (dia.a !== "F" || t.value !== "F") {
    dia.j = false;
    dia.motivo_justificacion = "";
  }
  dia.a = t.value;
  const trigger = t.closest("[data-dropdown]")?.querySelector(".dropdown-trigger");
  trigger?.classList.toggle("attendance-present", t.value === "A");
  trigger?.classList.toggle("attendance-absent", t.value === "F");
  trigger?.classList.toggle("attendance-holiday", t.value === "H");
  trigger?.classList.toggle("attendance-withdrawn", t.value === "B");
  if (trigger) trigger.title = t.value === "H" ? "D\u00eda festivo" : "";
  marcar(true); calc();
});

document.addEventListener("click", async e => {
  if (!e.target.closest("#seguimiento")) return;
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "guardar") {
    if (!validarIncidencias()) return;
    const semana = {
      ...W,
      equipos: W.equipos.map(e => ({
        ...e,
        agentes: e.agentes.map(a => ({ ...a, dias: a.dias.map(d => ({ ...d })) })),
      })),
    };
    const semanas = ALL.map(item => item.id === semana.id ? semana : item);
    const finalizarAccion = iniciarAccion(b, "Guardando...");
    mostrarEstado("Guardando asistencia, incidencias y bonos...", "pending");
    try {
      const ok = await API.guardar(semanas);
      if (!ok) {
        marcar(true);
        mostrarEstado("No se pudo guardar la asistencia.", "error");
        return;
      }
      const guardados = await guardarAsistenciaEnBase(semana);
      if (W.id === semana.id) {
        asistenciaBajaPendiente = false;
        marcar(false);
        mostrarEstado(`Asistencia, incidencias, retardos y bonos guardados: ${guardados} registro(s) de personal.`, "saved");
      }
    } catch (error) {
      marcar(true);
      mostrarEstado(`No se pudo guardar la asistencia: ${error.message || "error de conexión"}`, "error");
    } finally { finalizarAccion(); }
    return;
  }
  if (act === "nomina") {
    if (!validarIncidencias()) return;
    if (sucio) {
      mostrarEstado("Guarda primero la asistencia antes de registrar ventas e incidencias en nómina.", "unsaved");
      return;
    }
    const finalizarAccion = iniciarAccion(b, "Registrando...");
    mostrarEstado("Registrando ventas e incidencias en nómina...", "pending");
    try {
      const r = await registrarVentasEnNomina();
      mostrarEstado(`Ventas e incidencias registradas en nómina para ${r.actualizados} empleado(s)${r.omitidos ? `; ${r.omitidos} sin captura` : ""}.`, "saved");
    } catch (error) {
      mostrarEstado(`No se pudieron registrar las ventas en nómina: ${error.message || "error de conexión"}`, "error");
    } finally { finalizarAccion(); }
    return;
  }
  if (act === "nuevaSem") {
    if (sucio) {
      mostrarEstado("Guarda los cambios de esta semana antes de crear otra.", "unsaved");
      return;
    }
    await cargarPersonalYAsistencia();
    W = ALL.slice().sort((a, b) => b.inicio.localeCompare(a.inicio))[0];
    ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
    const latest = ALL.map(w => w.inicio).sort().pop() || lastClosedWeek();
    const d = f2(latest); d.setDate(d.getDate() + 7);
    const ini = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const existing = ALL.find(w => w.inicio === ini);
    if (existing) {
      try {
        await cargarBonosEjecutivos(existing);
      } catch (error) {
        mostrarEstado(`No se pudieron cargar los bonos: ${error.message || "error de conexión"}`, "error");
        return;
      }
      W = existing;
      ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
      render();
      return;
    }
    const end = f2(ini); end.setDate(end.getDate() + 6);
    const fin = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
    const equipos = ["EJECUTIVOS", "ADMINISTRATIVOS"].map(equipo => ({
      nombre: equipo,
      agentes: PERSONAL.filter(person => person.equipo === equipo && !person.archivado && !soloNomina(person.nombre)
        && String(person.created_at || "0000-01-01").slice(0, 10) <= fin)
        .map(person => ({
          empleado_id: person.id, tipo: person.tipo, equipo,
          salario_base: person.salario_base ?? 0, archivado: Boolean(person.archivado), fecha_baja: person.fecha_baja,
          nombre: person.nombre, usuario: person.usuario || "", rfc: person.rfc || "",
          dias: Array.from({ length: 6 }, () => dia()),
        })),
    }));
    const next = { id: ini, inicio: ini, meta: W.meta, equipos };
    try {
      await q(sb.from("asistencia_semanas").upsert({ inicio: ini, meta: num(W.meta) }, { onConflict: "inicio" }));
      await cargarBonosEjecutivos(next);
      ALL.push(next);
      W = next;
      ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
      const saved = await API.guardar(ALL);
      if (!saved) throw new Error("No se pudo guardar la nueva semana en este navegador");
      marcar(false);
    } catch (error) {
      mostrarEstado(`No se pudo crear la semana: ${error.message || "error de conexión"}`, "error");
      return;
    }
    render();
    mostrarEstado(`Semana ${rango(ini)} creada con el personal vigente.`, "saved");
    return;
  }
  marcar(true); render();
});

(async () => {
  await cargarPersonalYAsistencia();
  const hoy = new Date();
  hoy.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
  const inicioSemanaActual = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
  W = ALL.find(semana => semana.inicio === inicioSemanaActual) || ALL.slice().sort((x, y) => y.inicio.localeCompare(x.inicio))[0];
  ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
  await cargarBonosEjecutivos(W);
  render();
  marcar(asistenciaBajaPendiente);
})();

  })();
};


