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
const fechaDiaSemana = (inicio, desplazamiento) => { const date = f2(inicio); date.setDate(date.getDate() + desplazamiento); return fechaISO(date); };
const etiquetaFechaCorta = fecha => f2(fecha).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
const rango = ini => { if (!ini) return "Sin fecha"; const a = f2(ini), b = new Date(a); b.setDate(a.getDate() + 5); const o = { day: "numeric", month: "short" }; return a.toLocaleDateString("es-MX", o) + " \u2013 " + b.toLocaleDateString("es-MX", o); };

let ALL = [], W = null, sucio = false, PERSONAL = [], filtroMes = "", filtroAnio = "", selectedIncidenceExecutiveId = "", inicioSemanaActual = "", asistenciaBajaPendiente = false;
let bonosEjecutivos = new Map();
let comentariosSemana = [], comentarioCeldaSeleccionada = null, errorComentarios = "", comentariosCargando = false, usuarioActualComentarioId = "";
let reposicionarComentario = null, temporizadorAperturaComentario = 0, temporizadorCierreComentario = 0, ignorarFocusComentario = null;
let celdaBajoPunteroComentario = null, popoverBajoPunteroComentario = false;
let temporizadorGuardadoAutomatico = 0;
let temporizadorEstado = 0;
let guardadoEnCurso = false;
let revisionEdicion = 0;
let faltaEnEdicion = null;

function marcar(v) {
  sucio = v;
  mostrarEstado(v ? "Cambios sin guardar" : "", v ? "unsaved" : "");
  if (v) {
    revisionEdicion++;
    programarGuardadoAutomatico();
  } else {
    window.clearTimeout(temporizadorGuardadoAutomatico);
  }
}

function mostrarEstado(mensaje, tipo) {
  const estado = $("est");
  if (!estado) return;
  window.clearTimeout(temporizadorEstado);
  temporizadorEstado = 0;
  estado.textContent = mensaje;
  estado.hidden = !mensaje;
  ["saved", "success", "unsaved", "pending", "error"].forEach(clase => estado.classList.toggle(clase, clase === tipo));
  if (mensaje && (tipo === "saved" || tipo === "success")) {
    temporizadorEstado = window.setTimeout(() => {
      temporizadorEstado = 0;
      estado.textContent = "";
      estado.hidden = true;
      ["saved", "success", "unsaved", "pending", "error"].forEach(clase => estado.classList.remove(clase));
    }, 3500);
  }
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

function asistenciaSelect(d, ei, ai, i, bloqueada = false, tieneComentarios = false) {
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
  const commentLabel = tieneComentarios ? " · Tiene comentarios" : "";
  html = html.replace('class="dropdown-trigger"', `class="dropdown-trigger${statusClass}" aria-label="Asistencia ${DIAS[i]}: ${statusLabel}${readOnlyLabel}${commentLabel}" data-label-prefix="Asistencia ${DIAS[i]}"`);
  return html;
}

function mismaCeldaComentario(comentario, celda) {
  return comentario.semana_inicio === celda.semana_inicio
    && comentario.fila_id === celda.fila_id
    && comentario.columna_id === celda.columna_id;
}

function celdaTieneComentarios(filaId, columnaId) {
  return comentariosSemana.some(comentario => mismaCeldaComentario(comentario, {
    semana_inicio: W.inicio,
    fila_id: filaId,
    columna_id: columnaId,
  }));
}

function atributosCeldaComentario(filaId, columnaId, etiqueta, clase = "", enfocable = true) {
  const tieneComentarios = celdaTieneComentarios(filaId, columnaId);
  return `class="${clase ? `${clase} ` : ""}comment-cell${tieneComentarios ? " has-comments" : ""}" data-comment-cell data-comment-row="${esc(filaId)}" data-comment-column="${esc(columnaId)}" data-comment-label="${esc(etiqueta)}"${enfocable ? ' tabindex="0"' : ""}`;
}

function actualizarEstadoComentario() {
  const boton = $("comment-cell-action");
  const etiqueta = $("comment-target-label");
  if (boton) boton.disabled = comentariosCargando || Boolean(errorComentarios) || !comentarioCeldaSeleccionada;
  if (etiqueta) {
    etiqueta.textContent = errorComentarios || (comentariosCargando
      ? "Cargando comentarios..."
      : comentarioCeldaSeleccionada?.etiqueta || "Selecciona cualquier celda para comentar.");
    etiqueta.classList.toggle("comment-target-error", Boolean(errorComentarios));
  }
}

function establecerCargaComentarios(cargando) {
  comentariosCargando = cargando;
  actualizarEstadoComentario();
}

async function cargarComentariosSemana(inicio) {
  establecerCargaComentarios(true);
  try {
    const { data: sesion, error: errorSesion } = await sb.auth.getUser();
    if (errorSesion) throw new Error(`No se pudo verificar la sesión para comentarios: ${errorSesion.message || "error de conexión"}`);
    if (!sesion?.user) throw new Error("No hay una sesión activa para gestionar comentarios.");
    usuarioActualComentarioId = sesion.user.id;
    comentariosSemana = await q(sb.from("asistencia_comentarios")
      .select("id,semana_inicio,fila_id,columna_id,autor_id,autor_nombre,contenido,responde_a,created_at")
      .eq("semana_inicio", inicio)
      .order("created_at", { ascending: true }));
    errorComentarios = "";
  } catch (error) {
    comentariosSemana = [];
    errorComentarios = error.message?.startsWith("No se pudo verificar la sesión")
      || error.message === "No hay una sesión activa para gestionar comentarios."
      ? error.message
      : `Comentarios no disponibles. Ejecuta database/migration_comentarios_celda.sql. (${error.message || "error de conexión"})`;
  } finally {
    establecerCargaComentarios(false);
  }
}

async function obtenerAutorComentario() {
  const { data, error } = await sb.auth.getUser();
  if (error) throw error;
  const user = data?.user;
  if (!user) throw new Error("No hay una sesión activa.");
  const metadata = user.user_metadata || {};
  const nombre = String(metadata.nombre || metadata.full_name || metadata.name || user.email || "Usuario").trim();
  return { id: user.id, nombre };
}

function comentariosDeCelda(celda) {
  return comentariosSemana.filter(comentario => mismaCeldaComentario(comentario, celda));
}

function fechaComentario(fecha) {
  const timestamp = Date.parse(fecha);
  if (!Number.isFinite(timestamp)) return "Fecha desconocida";
  const date = new Date(timestamp);
  const hoy = new Date();
  const esHoy = date.getFullYear() === hoy.getFullYear()
    && date.getMonth() === hoy.getMonth()
    && date.getDate() === hoy.getDate();
  const hora = date.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
  const dia = esHoy ? "Hoy" : date.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
  return `${hora} · ${dia}`;
}

function inicialesComentario(nombre) {
  const partes = String(nombre || "Usuario").trim().split(/\s+/).filter(Boolean);
  if (partes.length > 1) return `${partes[0][0]}${partes[partes.length - 1][0]}`.toLocaleUpperCase("es-MX");
  return (partes[0] || "U").slice(0, 2).toLocaleUpperCase("es-MX");
}

function ajustarAlturaComentario(textarea) {
  textarea.style.height = "auto";
  const estilo = window.getComputedStyle(textarea);
  const alturaMaxima = Number.parseFloat(estilo.maxHeight);
  const alturaMinima = Number.parseFloat(estilo.minHeight) || 0;
  const alturaContenido = Math.max(textarea.scrollHeight, alturaMinima);
  const altura = Number.isFinite(alturaMaxima) ? Math.min(alturaContenido, alturaMaxima) : alturaContenido;
  textarea.style.height = `${altura}px`;
  textarea.style.overflowY = Number.isFinite(alturaMaxima) && textarea.scrollHeight > alturaMaxima ? "auto" : "hidden";
}

function mostrarHiloComentarios(celda) {
  const hilo = $("cell-comment-thread");
  if (!hilo) return;
  const comentarios = comentariosDeCelda(celda);
  const raices = comentarios.filter(comentario => !comentario.responde_a);
  if (!raices.length) {
    hilo.innerHTML = '<p class="cell-comment-empty">Todavía no hay comentarios para esta celda.</p>';
    $("cell-comment-submit").setAttribute("aria-label", "Publicar comentario");
    return;
  }
  hilo.innerHTML = raices.map(raiz => {
    const respuestas = comentarios.filter(comentario => comentario.responde_a === raiz.id);
    const entrada = comentario => {
      const autor = comentario.autor_nombre || "Usuario";
      const menuId = `cell-comment-actions-${esc(comentario.id)}`;
      const triggerId = `cell-comment-actions-trigger-${esc(comentario.id)}`;
      const eliminar = comentario.autor_id === usuarioActualComentarioId
        ? `<div class="cell-comment-actions">
            <button type="button" id="${triggerId}" class="cell-comment-actions-trigger" popovertarget="${menuId}" data-comment-menu-trigger aria-label="Más opciones para el comentario de ${esc(autor)}"><span class="material-symbols-rounded" aria-hidden="true">more_vert</span></button>
            <div id="${menuId}" class="cell-comment-actions-menu" popover="auto" aria-labelledby="${triggerId}">
              <button type="button" class="cell-comment-delete" data-comment-delete="${esc(comentario.id)}"><span class="material-symbols-rounded" aria-hidden="true">delete</span><span>Eliminar comentario</span></button>
            </div>
          </div>`
        : "";
      return `
      <article class="cell-comment-message">
        <header>
          <span class="cell-comment-avatar" aria-hidden="true">${esc(inicialesComentario(autor))}</span>
          <div class="cell-comment-author">
            <strong title="${esc(autor)}">${esc(autor)}</strong>
            <time datetime="${esc(comentario.created_at)}">${esc(fechaComentario(comentario.created_at))}</time>
          </div>
          ${eliminar}
        </header>
        <p>${esc(comentario.contenido)}</p>
      </article>`;
    };
    return `<section class="cell-comment-thread">${entrada(raiz)}${respuestas.map(respuesta => `<div class="cell-comment-replies">${entrada(respuesta)}</div>`).join("")}</section>`;
  }).join("");
  $("cell-comment-submit").setAttribute("aria-label", "Responder al comentario");
}

function actualizarMarcaComentarioCelda(celda) {
  const tieneComentarios = comentariosDeCelda(celda).length > 0;
  celda.elemento.classList.toggle("has-comments", tieneComentarios);
  const control = celda.elemento.querySelector(".dropdown-trigger, input, button, select");
  if (!control) return;
  const ariaLabel = control.getAttribute("aria-label") || "";
  if (tieneComentarios && !ariaLabel.includes("Tiene comentarios")) {
    control.setAttribute("aria-label", ariaLabel ? `${ariaLabel} · Tiene comentarios` : "Tiene comentarios");
  } else if (!tieneComentarios && ariaLabel === "Tiene comentarios") {
    control.removeAttribute("aria-label");
  } else if (!tieneComentarios && ariaLabel.endsWith(" · Tiene comentarios")) {
    control.setAttribute("aria-label", ariaLabel.slice(0, -" · Tiene comentarios".length));
  }
}

async function eliminarComentario(id) {
  const comentario = comentariosSemana.find(item => item.id === id);
  if (!comentario || comentario.autor_id !== usuarioActualComentarioId) return;
  const celda = comentarioCeldaSeleccionada;
  if (!celda) return;
  const tieneRespuestas = !comentario.responde_a
    && comentariosDeCelda(celda).some(item => item.responde_a === comentario.id);
  const mensaje = tieneRespuestas
    ? "¿Eliminar este comentario y todas las respuestas del hilo? Esta acción no se puede deshacer."
    : "¿Eliminar este comentario? Esta acción no se puede deshacer.";
  if (!(await confirmarEliminarComentario(mensaje))) return;

  const estado = $("cell-comment-status");
  const boton = [...document.querySelectorAll("#cell-comment-thread [data-comment-delete]")]
    .find(elemento => elemento.dataset.commentDelete === id);
  if (boton) boton.disabled = true;
  estado.textContent = "Eliminando comentario...";
  estado.dataset.state = "pending";
  try {
    const eliminado = await q(sb.from("asistencia_comentarios")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle());
    if (!eliminado) throw new Error("No se encontró el comentario o no tienes permiso para eliminarlo.");
    comentariosSemana = comentariosSemana.filter(item => item.id !== id && item.responde_a !== id);
    if (celda.elemento.isConnected) actualizarMarcaComentarioCelda(celda);
    if (comentarioCeldaSeleccionada && mismaCeldaComentario(comentarioCeldaSeleccionada, celda)) {
      mostrarHiloComentarios(celda);
    }
    estado.textContent = "Comentario eliminado.";
    estado.dataset.state = "success";
  } catch (error) {
    estado.textContent = `No se pudo eliminar el comentario: ${error.message || "error de conexión"}`;
    estado.dataset.state = "error";
  } finally {
    if (boton?.isConnected) boton.disabled = false;
  }
}

function confirmarEliminarComentario(mensaje) {
  const dialogo = $("cell-comment-confirm");
  if (!dialogo || typeof dialogo.showModal !== "function") return Promise.resolve(window.confirm(mensaje));
  dialogo.querySelector("#cell-comment-confirm-message").textContent = mensaje;
  return new Promise(resolve => {
    dialogo.addEventListener("close", () => {
      const confirmado = dialogo.returnValue === "delete";
      dialogo.returnValue = "";
      resolve(confirmado);
    }, { once: true });
    dialogo.showModal();
  });
}

function limpiarReposicionComentario() {
  if (!reposicionarComentario) return;
  window.removeEventListener("resize", reposicionarComentario);
  document.removeEventListener("scroll", reposicionarComentario, true);
  reposicionarComentario = null;
}

function colocarPopoverComentario() {
  const panel = $("cell-comments-popover");
  const celda = comentarioCeldaSeleccionada?.elemento;
  if (!panel || !celda) return;
  const soportaAnclaje = typeof CSS !== "undefined"
    && CSS.supports("anchor-name: --comment-cell")
    && CSS.supports("position-area: block-end");
  if (soportaAnclaje) return;
  const rect = celda.getBoundingClientRect();
  const gap = 8;
  const margen = 8;
  const ancho = panel.offsetWidth;
  const alto = panel.offsetHeight;
  let left = rect.right + gap;
  if (left + ancho > window.innerWidth - margen) left = rect.left - ancho - gap;
  let top = rect.top;
  if (top + alto > window.innerHeight - margen) top = rect.bottom - alto;
  left = Math.max(margen, Math.min(left, window.innerWidth - ancho - margen));
  top = Math.max(margen, Math.min(top, window.innerHeight - alto - margen));
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

function colocarFlyoutAccionesComentario(trigger, flyout) {
  const rect = trigger.getBoundingClientRect();
  const margen = 8;
  const ancho = flyout.offsetWidth;
  const alto = flyout.offsetHeight;
  let left = rect.right + 4;
  if (left + ancho > window.innerWidth - margen) left = rect.left - ancho - 4;
  let top = rect.top;
  if (top + alto > window.innerHeight - margen) top = rect.bottom - alto;
  left = Math.max(margen, Math.min(left, window.innerWidth - ancho - margen));
  top = Math.max(margen, Math.min(top, window.innerHeight - alto - margen));
  flyout.style.left = `${left}px`;
  flyout.style.top = `${top}px`;
}

function cerrarPopoverComentario(devolverFoco = false) {
  const panel = $("cell-comments-popover");
  const celda = comentarioCeldaSeleccionada?.elemento;
  window.clearTimeout(temporizadorAperturaComentario);
  window.clearTimeout(temporizadorCierreComentario);
  temporizadorAperturaComentario = 0;
  temporizadorCierreComentario = 0;
  celdaBajoPunteroComentario = null;
  popoverBajoPunteroComentario = false;
  celda?.classList.remove("comment-anchor");
  if (!panel) return;
  panel.querySelectorAll(".cell-comment-actions-menu.is-open").forEach(menu => menu.classList.remove("is-open"));
  if (typeof panel.hidePopover === "function" && panel.matches(":popover-open")) panel.hidePopover();
  panel.classList.remove("is-open");
  panel.commentAnchorElement = null;
  limpiarReposicionComentario();
  if (devolverFoco && celda?.isConnected) {
    ignorarFocusComentario = celda;
    celda.focus({ preventScroll: true });
    window.setTimeout(() => {
      if (ignorarFocusComentario === celda) ignorarFocusComentario = null;
    }, 0);
  }
}

function actualizarCeldaSeleccionada(cell) {
  document.querySelectorAll("#seguimiento .comment-cell.selected-comment-cell").forEach(elemento => {
    elemento.classList.remove("selected-comment-cell", "comment-anchor");
  });
  if (!W || !cell.dataset.commentRow || !cell.dataset.commentColumn) return;
  cell.classList.add("selected-comment-cell");
  comentarioCeldaSeleccionada = {
    semana_inicio: W.inicio,
    fila_id: cell.dataset.commentRow,
    columna_id: cell.dataset.commentColumn,
    etiqueta: cell.dataset.commentLabel || "Celda de asistencia",
    elemento: cell,
  };
  const etiqueta = $("comment-target-label");
  if (etiqueta) etiqueta.textContent = comentarioCeldaSeleccionada.etiqueta;
  $("comment-cell-action")?.setAttribute("aria-label", `Comentar celda: ${comentarioCeldaSeleccionada.etiqueta}`);
  actualizarEstadoComentario();
}

function abrirPopoverComentario(enfocar = true) {
  if (!comentarioCeldaSeleccionada || errorComentarios) return;
  const panel = $("cell-comments-popover");
  if (!panel) return;
  const yaAbierto = panel.classList.contains("is-open")
    && panel.commentAnchorElement === comentarioCeldaSeleccionada.elemento;
  $("cell-comment-context").textContent = comentarioCeldaSeleccionada.etiqueta;
  mostrarHiloComentarios(comentarioCeldaSeleccionada);
  const form = $("cell-comment-form");
  const raiz = comentariosDeCelda(comentarioCeldaSeleccionada).find(comentario => !comentario.responde_a);
  $("cell-comment-submit").setAttribute("aria-label", raiz ? "Responder al comentario" : "Publicar comentario");
  const textarea = form.querySelector("textarea");
  if (!yaAbierto) {
    $("cell-comment-status").textContent = "";
    $("cell-comment-status").dataset.state = "";
    textarea.value = "";
    textarea.oninput = () => {
      textarea.setCustomValidity("");
      ajustarAlturaComentario(textarea);
    };
  }
  panel.classList.add("is-open");
  if (typeof panel.showPopover === "function" && !panel.matches(":popover-open")) panel.showPopover();
  ajustarAlturaComentario(textarea);
  const soportaAnclaje = typeof CSS !== "undefined"
    && CSS.supports("anchor-name: --comment-cell")
    && CSS.supports("position-area: block-end");
  comentarioCeldaSeleccionada.elemento.classList.add("comment-anchor");
  panel.commentAnchorElement = comentarioCeldaSeleccionada.elemento;
  if (!soportaAnclaje) {
    reposicionarComentario = colocarPopoverComentario;
    window.addEventListener("resize", reposicionarComentario, { passive: true });
    document.addEventListener("scroll", reposicionarComentario, { capture: true, passive: true });
    requestAnimationFrame(colocarPopoverComentario);
  }
  if (enfocar) textarea.focus({ preventScroll: true });
}

function programarCierrePopoverComentario() {
  window.clearTimeout(temporizadorCierreComentario);
  temporizadorCierreComentario = window.setTimeout(() => {
    temporizadorCierreComentario = 0;
    const panel = $("cell-comments-popover");
    const celda = comentarioCeldaSeleccionada?.elemento;
    const enfocado = document.activeElement;
    if ($("cell-comment-confirm")?.open) return;
    if (popoverBajoPunteroComentario || celdaBajoPunteroComentario === celda
      || panel?.contains(enfocado) || celda === enfocado || celda?.contains(enfocado)) return;
    cerrarPopoverComentario();
  }, 180);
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
  cerrarPopoverComentario();
  comentarioCeldaSeleccionada = null;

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
  const fechaActual = new Date();
  const fechaActualISO = fechaISO(fechaActual);
  const filasIncidencias = ejecutivos.map(({ agente, ei, ai }) => `
    <tr data-incidence-row data-incidence-executive="${esc(agente.empleado_id)}" data-ie="${ei}" data-ia="${ai}" ${String(agente.empleado_id) === selectedIncidenceExecutiveId ? "" : "hidden"}>
      <th scope="row">${esc(nombreVisible(agente.nombre))}</th>
      ${agente.dias.map((d, i) => `
        <td data-incidence-day="${i}" class="${fechaDiaSemana(W.inicio, i) === fechaActualISO ? "incidence-today-column" : ""}"><div class="incidence-day">
          <span class="incidence-day-label" aria-hidden="true">${DIAS[i]}</span>
          <span class="incidence-state" data-incidence-state="${i}">${d.a === "F" ? d.j ? "Falta justificada" : "Falta sin justificar" : d.a === "A" ? "Asistió" : d.a === "H" ? "Festivo" : d.a === "B" ? "Baja" : "Sin captura"}</span>
          <div class="incidence-controls">
            <label class="incidence-justified" title="Marcar esta falta como justificada"><input type="checkbox" aria-label="Falta justificada de ${esc(agente.nombre)}, ${DIAS[i]}" data-incidence="justificada" data-ie="${ei}" data-ia="${ai}" data-d="${i}" ${d.a === "F" ? "" : "disabled"} ${d.j === true ? "checked" : ""}><span>Justificar</span></label>
            ${d.j === true ? `<button type="button" class="incidence-edit-reason" data-incidence-edit-reason data-ie="${ei}" data-ia="${ai}" data-d="${i}">Ver motivo</button>` : ""}
            <label class="incidence-retards"><input type="checkbox" data-incidence="retardos" data-ie="${ei}" data-ia="${ai}" data-d="${i}" aria-label="Retardo de ${esc(agente.nombre)}, ${DIAS[i]}${d.a !== "A" ? ": requiere asistencia registrada" : ""}" ${d.a === "A" && Number(d.r) > 0 ? "checked" : ""} ${d.a === "A" ? "" : "disabled"}><span>Retardo</span></label>
          </div>
        </div></td>`).join("")}
      <td class="incidence-total" data-incidence-total="faltas"><span class="incidence-total-label" aria-hidden="true">Faltas sin justificar</span><b data-incidence-value>0</b></td>
      <td class="incidence-total" data-incidence-total="justificadas"><span class="incidence-total-label" aria-hidden="true">Faltas justificadas</span><b data-incidence-value>0</b></td>
      <td class="incidence-total" data-incidence-total="retardos"><span class="incidence-total-label" aria-hidden="true">Retardos</span><b data-incidence-value>0</b></td>
      <td class="incidence-bonus"><span class="incidence-total-label" aria-hidden="true">Bonos semanales</span><label><span>Bonos semanales</span><input type="number" name="bonos-${esc(agente.empleado_id)}" min="0" step="0.01" inputmode="decimal" data-incidence="bonos" data-ie="${ei}" data-ia="${ai}" aria-label="Bonos de ${esc(agente.nombre)}" value="${esc(bonosEjecutivos.get(agente.empleado_id) ?? 0)}"></label></td>
    </tr>`).join("");
  const semanasOrdenadas = ALL.slice().sort((a, b) => a.inicio.localeCompare(b.inicio));
  const indiceSemanaActual = semanasOrdenadas.findIndex(semana => semana.id === W.id);
  const filaEmpleadoComentario = agente => `empleado:${agente.tipo}:${agente.empleado_id}`;
  const columnaDiaComentario = (i, campo) => `dia:${i}:${campo}`;
  const eqs = W.equipos.map((e, ei) => {
    const filaEquipo = `equipo:${e.nombre}`;
    return `
    <tr class="grp"><th scope="rowgroup" colspan="4" ${atributosCeldaComentario(filaEquipo, "nombre", `Equipo ${e.nombre}`, "sg")}>${esc(e.nombre)}</th><td colspan="22" ${atributosCeldaComentario(filaEquipo, "espacio", `Espacio del equipo ${e.nombre}`)}></td></tr>
    ${e.agentes.map((a, ai) => {
      const fila = filaEmpleadoComentario(a);
      return `
    <tr data-e="${ei}" data-a="${ai}">
      <td ${atributosCeldaComentario(fila, "numero", `Número ${ai + 1} de ${nombreVisible(a.nombre)}`, "s1")}>${ai + 1}</td>
      <td ${atributosCeldaComentario(fila, "usuario", `Usuario ${a.usuario || "sin usuario"}`, "s2")}>${esc(a.usuario)}</td>
      <th scope="row" ${atributosCeldaComentario(fila, "nombre", `Nombre ${nombreVisible(a.nombre)}`, "s3")} title="${esc(a.nombre)}">${esc(nombreVisible(a.nombre))}</th>
      <td ${atributosCeldaComentario(fila, "rfc", `RFC ${a.rfc || "sin RFC"}`, "s4")}>${esc(a.rfc)}</td>
      ${a.dias.map((d, i) => `
        <td ${atributosCeldaComentario(fila, columnaDiaComentario(i, "asistencia"), `${nombreVisible(a.nombre)} · ${DIAS[i]} · ASIST`, "g attendance-cell", a.archivado && W.inicio === inicioSemanaActual)}>${asistenciaSelect(d, ei, ai, i, a.archivado && W.inicio === inicioSemanaActual, celdaTieneComentarios(fila, columnaDiaComentario(i, "asistencia")))}</td>
        <td ${atributosCeldaComentario(fila, columnaDiaComentario(i, "au"), `${nombreVisible(a.nombre)} · ${DIAS[i]} · AU`, "", d.a === "B")}><input type="number" min="0" data-f="u" data-d="${i}" value="${d.u}" aria-label="AU ${DIAS[i]}${d.a === "B" ? ": Baja, no editable" : ""}${celdaTieneComentarios(fila, columnaDiaComentario(i, "au")) ? " · Tiene comentarios" : ""}" ${d.a === "B" ? "disabled" : ""}></td>
        <td ${atributosCeldaComentario(fila, columnaDiaComentario(i, "pre"), `${nombreVisible(a.nombre)} · ${DIAS[i]} · PRE`, "pre-cell", d.a === "B")}><input type="number" min="0" data-f="p" data-d="${i}" value="${d.p}" aria-label="PRE ${DIAS[i]}${d.a === "B" ? ": Baja, no editable" : ""}${celdaTieneComentarios(fila, columnaDiaComentario(i, "pre")) ? " · Tiene comentarios" : ""}" ${d.a === "B" ? "disabled" : ""}></td>`).join("")}
      <td ${atributosCeldaComentario(fila, "total:asistencias", `${nombreVisible(a.nombre)} · Total de asistencias`, "g ta")}></td>
      <td ${atributosCeldaComentario(fila, "total:au", `${nombreVisible(a.nombre)} · Total de trámites exitosos`, "tu")}></td>
      <td ${atributosCeldaComentario(fila, "total:pre", `${nombreVisible(a.nombre)} · Total de preasignadas`, "tp")}></td>
      <td ${atributosCeldaComentario(fila, "total:aprobacion", `${nombreVisible(a.nombre)} · Porcentaje de aprobación`, "tc")}></td>
    </tr>`;
    }).join("")}`;
  }).join("");

  seguimiento.innerHTML = `
  <div class="top">
    <div class="title-actions">
      <div><h1>Asistencia y productividad</h1><p>Lista semanal del personal</p></div>
    </div>
    <div class="ctl">
      <div class="period-select year-select"><span>Año</span>${dropdownMarkup("filtro-anio", [["", "Todos los años"], ...[...new Set(ALL.map(w => periodoSemana(w).anio))].sort((a, b) => b.localeCompare(a)).map(anio => [anio, anio])], filtroAnio)}</div>
      <div class="period-select month-select"><span>Mes</span>${dropdownMarkup("filtro-mes", [["", "Todos los meses"], ...mesesAsistencia.filter(([mes]) => !filtroAnio || ALL.some(w => { const p = periodoSemana(w); return p.anio === filtroAnio && p.mes === mes; }))], filtroMes)}</div>
      <div class="week-select"><span>Semana</span>${dropdownMarkup("sem", semanasFiltradas().map(w => [w.id, rango(w.inicio)]), W.id)}</div>
        <button type="button" class="pri" data-act="nuevaSem"><span>Crear Nueva Semana</span></button>
    </div>
  </div>
  <div class="card kp">
    <div class="week-summary"><span>Semana seleccionada</span><div class="week-navigation" role="group" aria-label="Cambiar semana">
      <button type="button" class="week-nav-button" data-week-step="-1" aria-label="Semana anterior" ${indiceSemanaActual <= 0 ? "disabled" : ""}><span class="material-symbols-rounded" aria-hidden="true">chevron_left</span></button>
      <b aria-live="polite">${rango(W.inicio)}</b>
      <button type="button" class="week-nav-button" data-week-step="1" aria-label="Semana siguiente" ${indiceSemanaActual < 0 || indiceSemanaActual >= semanasOrdenadas.length - 1 ? "disabled" : ""}><span class="material-symbols-rounded" aria-hidden="true">chevron_right</span></button>
    </div></div>
    <label>Meta<input type="number" min="0" data-w="meta" value="${W.meta}"></label>
    <div class="big">Van<b id="van"></b></div><div class="big">Faltan<b id="falt"></b></div><div class="big">% de aprobaci&oacute;n<b id="pg"></b></div><div class="goal-progress"><span>Avance de la meta</span><span class="bar"><i id="bar"></i></span></div>
  </div>
  <div id="est" class="attendance-status" role="status" aria-live="polite" aria-atomic="true" hidden></div>
  <div class="card attendance-table-card">
    <div class="attendance-table-toolbar">
      <span class="attendance-table-title">Asistencia y actividad semanal por empleado · ${esc(rango(W.inicio))}</span>
      <div class="attendance-table-actions">
        <button type="button" class="comment-cell-action" id="comment-cell-action" data-comment-action aria-describedby="comment-target-label" disabled><span class="material-symbols-rounded" aria-hidden="true">add_comment</span><span>Comentar celda</span></button>
        <span id="comment-target-label" class="comment-target-label${errorComentarios ? " comment-target-error" : ""}" role="status">${esc(errorComentarios || "Selecciona cualquier celda para comentar.")}</span>
      </div>
    </div>
    <div class="wrap" tabindex="0" role="region" aria-label="Tabla desplazable de asistencia"><table class="attendance-table" aria-label="Asistencia y actividad semanal por empleado">
    <colgroup span="4"></colgroup>${DIAS.map(() => '<colgroup span="3"></colgroup>').join("")}<colgroup span="4"></colgroup>
    <thead>
      <tr><th ${atributosCeldaComentario("encabezado", "numero", "Encabezado número", "s1")} rowspan="2" scope="col">N&ordm;</th><th ${atributosCeldaComentario("encabezado", "usuario", "Encabezado usuario", "s2")} rowspan="2" scope="col">Usuario</th><th ${atributosCeldaComentario("encabezado", "nombre", "Encabezado nombre", "s3")} rowspan="2" scope="col">Nombre</th><th ${atributosCeldaComentario("encabezado", "rfc", "Encabezado RFC", "s4")} rowspan="2" scope="col">RFC</th>
        ${DIAS.map((d, i) => `<th ${atributosCeldaComentario("encabezado-dias", `grupo-dia:${i}`, `Encabezado ${d}`, "g")} scope="colgroup" colspan="3">${d}</th>`).join("")}
        <th ${atributosCeldaComentario("encabezado-totales", "asistencias", "Encabezado asistencias", "g")} rowspan="2" scope="col">Asistencias</th><th ${atributosCeldaComentario("encabezado-totales", "au", "Encabezado trámites exitosos")} rowspan="2" scope="col">Tr&aacute;mites exitosos</th><th ${atributosCeldaComentario("encabezado-totales", "pre", "Encabezado preasignadas", "pre-heading")} rowspan="2" scope="col">Preasignadas</th><th ${atributosCeldaComentario("encabezado-totales", "aprobacion", "Encabezado porcentaje de aprobación")} rowspan="2" scope="col">% de aprobaci&oacute;n</th></tr>
      <tr>${DIAS.map((d, i) => `<th ${atributosCeldaComentario("encabezado-columnas", columnaDiaComentario(i, "asistencia"), `${d} · ASIST`, "g")} scope="col" title="Asistencia">ASIST</th><th ${atributosCeldaComentario("encabezado-columnas", columnaDiaComentario(i, "au"), `${d} · AU`)} scope="col" title="Tr&aacute;mites exitosos del d&iacute;a">AU</th><th ${atributosCeldaComentario("encabezado-columnas", columnaDiaComentario(i, "pre"), `${d} · PRE`, "pre-heading")} scope="col" title="Preasignadas del d&iacute;a">PRE</th>`).join("")}</tr>
    </thead>
    <tbody>${eqs}
      <tr class="sum" id="r1"><th ${atributosCeldaComentario("resumen:actividad", "etiqueta", "Resumen de trámites exitosos y preasignadas", "sg")} scope="row" colspan="4">TR&Aacute;MITES EXITOSOS / PREASIGNADAS</th>${DIAS.map((d, i) => `<td ${atributosCeldaComentario("resumen:actividad", columnaDiaComentario(i, "au"), `${d} · trámites exitosos`, "g")}></td><td ${atributosCeldaComentario("resumen:actividad", columnaDiaComentario(i, "total-au"), `${d} · total AU`, "u")}></td><td ${atributosCeldaComentario("resumen:actividad", columnaDiaComentario(i, "total-pre"), `${d} · total PRE`, "p")}></td>`).join("")}<td ${atributosCeldaComentario("resumen:actividad", "total:asistencias", "Resumen · asistencias", "g sa")}></td><td ${atributosCeldaComentario("resumen:actividad", "total:au", "Resumen · trámites exitosos", "su")}></td><td ${atributosCeldaComentario("resumen:actividad", "total:pre", "Resumen · preasignadas", "sp")}></td><td ${atributosCeldaComentario("resumen:actividad", "total:aprobacion", "Resumen · porcentaje de aprobación", "sc")}></td></tr>
      <tr class="sum" id="r2"><th ${atributosCeldaComentario("resumen:aprobacion", "etiqueta", "Porcentaje de aprobación", "sg")} scope="row" colspan="4">% DE APROBACI&Oacute;N</th>${DIAS.map((d, i) => `<td ${atributosCeldaComentario("resumen:aprobacion", columnaDiaComentario(i, "aprobacion"), `${d} · porcentaje de aprobación`, "g pc")} colspan="3"></td>`).join("")}<td ${atributosCeldaComentario("resumen:aprobacion", "totales", "Celda de totales del resumen") } colspan="4"></td></tr>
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
  <aside class="cell-comments-popover" id="cell-comments-popover" popover="auto" aria-labelledby="cell-comments-title">
    <header class="cell-comments-header">
      <h2 id="cell-comments-title"><span id="cell-comment-context">Comentarios de celda</span></h2>
      <span class="cell-comments-reference">Celda</span>
    </header>
    <div id="cell-comment-thread" class="cell-comment-list" aria-live="polite"></div>
    <form id="cell-comment-form" class="cell-comment-form">
      <label for="cell-comment-input">Responde o agrega a otros con @</label>
      <div class="cell-comment-composer">
        <textarea id="cell-comment-input" name="comentario" rows="1" maxlength="1000" placeholder="Responde al comentario" required></textarea>
        <button type="submit" id="cell-comment-submit" class="cell-comment-send" aria-label="Publicar comentario"><span class="material-symbols-rounded" aria-hidden="true">send</span></button>
      </div>
      <span id="cell-comment-status" class="cell-comment-status" role="status"></span>
    </form>
  </aside>
  <dialog id="cell-comment-confirm" aria-labelledby="cell-comment-confirm-title" aria-describedby="cell-comment-confirm-message">
    <form method="dialog" class="cell-comment-confirm-form">
      <h2 id="cell-comment-confirm-title">Eliminar comentario</h2>
      <p id="cell-comment-confirm-message"></p>
      <div class="cell-comment-confirm-actions">
        <button type="submit" value="cancel" autofocus>Cancelar</button>
        <button type="submit" value="delete" class="cell-comment-confirm-delete">Eliminar</button>
      </div>
    </form>
  </dialog>
  <section class="card incidence-card" aria-labelledby="incidence-heading">
    <h2 id="incidence-heading" class="incidence-title">Incidencias y bonos</h2>
    <div class="incidence-overview">
      <span class="incidence-team-label">Equipo · ${ejecutivos.length} ejecutivos</span>
      <div class="incidence-general" aria-label="Contadores generales de incidencias">
        <div class="incidence-general-item"><span>Faltas</span><b id="incidence-general-faltas">0</b></div>
        <div class="incidence-general-item"><span>Justificadas</span><b id="incidence-general-justificadas">0</b></div>
        <div class="incidence-general-item"><span>Retardos</span><b id="incidence-general-retardos">0</b></div>
      </div>
    </div>
    <details class="incidence-editor" ${incidenceEditorOpen ? "open" : ""}>
      <summary class="incidence-summary"><span>Abrir captura semanal</span><span class="material-symbols-rounded disclosure-icon disclosure-icon--expand" aria-hidden="true">add</span><span class="material-symbols-rounded disclosure-icon disclosure-icon--collapse" aria-hidden="true">remove</span></summary>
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
          <p>La asistencia del día se elige en la tabla superior. Marca «Retardo» una sola vez por día y únicamente cuando la asistencia esté como «Asistió»; una falta o un día sin captura no admite retardos. Cuando un día está marcado como falta, activa «Justificar» si corresponde y explica el motivo. Cada falta sin justificar descuenta $200 y cada retardo $50; el descuento total aparece en el resumen semanal. Captura aquí los bonos semanales y guarda los cambios con Guardar asistencia.</p>
        </details>
        <div class="incidence-discount" aria-live="polite">
          <span>Descuento semanal</span>
          <b id="incidence-selected-discount">$0</b>
        </div>
      </div>
      <div class="incidence-wrap" tabindex="0" role="region" aria-label="Incidencias de ejecutivos por día">
        <table class="incidence-table">
          <caption>Incidencias de ejecutivos para la semana ${esc(rango(W.inicio))}</caption>
          <thead><tr><th scope="col">Ejecutivo</th>${DIAS.map((d, i) => `<th scope="col" data-incidence-day="${i}" class="${fechaDiaSemana(W.inicio, i) === fechaActualISO ? "incidence-today-column" : ""}"><span class="incidence-column-heading">${d}<span class="incidence-column-date">${etiquetaFechaCorta(fechaDiaSemana(W.inicio, i))}</span>${fechaDiaSemana(W.inicio, i) === fechaActualISO ? '<span class="incidence-today-badge">HOY</span>' : ""}</span></th>`).join("")}<th scope="col">Faltas sin justificar</th><th scope="col">Faltas justificadas</th><th scope="col">Retardos</th><th scope="col">Bonos</th></tr></thead>
          <tbody>${filasIncidencias || '<tr><td colspan="11">No hay ejecutivos disponibles para esta semana.</td></tr>'}</tbody>
        </table>
      </div>
      <dialog class="incidence-reason-dialog" id="incidence-reason-dialog" aria-labelledby="incidence-reason-title">
        <form id="incidence-reason-form">
          <h2 id="incidence-reason-title">Motivo de falta justificada</h2>
          <p id="incidence-reason-context"></p>
          <label for="incidence-reason-input">Describe brevemente el motivo</label>
          <textarea id="incidence-reason-input" rows="4" maxlength="240" required></textarea>
          <span id="incidence-reason-error" class="incidence-reason-error" hidden>Escribe un motivo para justificar la falta.</span>
          <div class="incidence-reason-actions">
            <button type="button" data-incidence-reason-cancel>Cancelar</button>
            <button type="submit" class="pri">Guardar motivo</button>
          </div>
        </form>
      </dialog>
    </details>
  </section>
  `;
  const commentPanel = $("cell-comments-popover");
  commentPanel.addEventListener("toggle", event => {
    if (event.newState === "closed") {
      commentPanel.classList.remove("is-open");
      commentPanel.commentAnchorElement?.classList.remove("comment-anchor");
      commentPanel.commentAnchorElement = null;
      if (commentPanel === $("cell-comments-popover")) limpiarReposicionComentario();
    }
  });
  document.querySelectorAll("#seguimiento [data-incidence-step]").forEach(button => {
    button.onclick = () => {
      const select = $("incidence-executive");
      if (!select || !select.options.length) return;
      const step = Number(button.dataset.incidenceStep);
      select.selectedIndex = (select.selectedIndex + step + select.options.length) % select.options.length;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
  });
  document.querySelectorAll("#seguimiento [data-week-step]").forEach(button => {
    button.onclick = () => {
      const target = semanasOrdenadas[indiceSemanaActual + Number(button.dataset.weekStep)];
      if (target) cambiarSemana(target);
    };
  });
  $("incidence-executive").onchange = event => {
    selectedIncidenceExecutiveId = event.target.value;
    document.querySelectorAll("#seguimiento [data-incidence-row]").forEach(row => {
      row.hidden = row.dataset.incidenceExecutive !== selectedIncidenceExecutiveId;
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
    establecerCargaComentarios(true);
    try {
      await cargarBonosEjecutivos(semanaSeleccionada);
      await cargarComentariosSemana(semanaSeleccionada.inicio);
    } catch (error) {
      establecerCargaComentarios(false);
      filtroMes = mesAnterior;
      filtroAnio = anioAnterior;
      fijarFiltro("filtro-mes", filtroMes);
      fijarFiltro("filtro-anio", filtroAnio);
      mostrarEstado(`No se pudieron cargar los bonos: ${error.message || "error de conexión"}`, "error");
      return;
    }
    establecerCargaComentarios(false);
    W = semanaSeleccionada;
    if (seleccionMes && filtroMes) filtroAnio = periodoSemana(W).anio;
    render();
  };
  $("filtro-mes").onchange = cambioFiltro;
  $("filtro-anio").onchange = cambioFiltro;
  $("sem").onchange = e => cambiarSemana(ALL.find(w => w.id === e.target.value), true);
  calc(); marcar(sucio);
}

async function cambiarSemana(semanaSeleccionada, desdeSelector = false) {
  if (!semanaSeleccionada) return;
  if (sucio) {
    if (desdeSelector) fijarFiltro("sem", W.id);
    mostrarEstado("Guarda los cambios de esta semana antes de cambiar de semana.", "unsaved");
    return;
  }
  establecerCargaComentarios(true);
  try {
    await cargarBonosEjecutivos(semanaSeleccionada);
    await cargarComentariosSemana(semanaSeleccionada.inicio);
  } catch (error) {
    establecerCargaComentarios(false);
    mostrarEstado(`No se pudieron cargar los bonos: ${error.message || "error de conexión"}`, "error");
    if (desdeSelector) fijarFiltro("sem", W.id);
    return;
  }
  establecerCargaComentarios(false);
  W = semanaSeleccionada;
  ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
  render();
}

function set(el, v, cls) { el.textContent = v; if (cls !== undefined) el.className = el.className.replace(/\b(ok|wn|bd|na)\b/g, "").trim() + " " + cls; }

function calc() {
  const D = DIAS.map(() => ({ u: 0, p: 0 })); let A = 0, U = 0, P = 0;
  document.querySelectorAll("tr[data-a]").forEach(tr => {
    const a = W.equipos[tr.dataset.e].agentes[tr.dataset.a]; let x = 0, u = 0, p = 0;
    a.dias.forEach((d, i) => { if (d.a === "A" || d.a === "H") x++; u += num(d.u); p += num(d.p); D[i].u += num(d.u); D[i].p += num(d.p); });
    tr.querySelector(".ta").textContent = x; tr.querySelector(".tu").textContent = u; tr.querySelector(".tp").textContent = p;
    const c = tr.querySelector(".tc"), v = pct(p, u); c.textContent = fmt(v);
    c.classList.remove("ok", "wn", "bd", "na"); c.classList.add(tone(v));
    A += x; U += u; P += p;
  });
  const r1 = $("r1"), r2 = $("r2");
  r1.querySelectorAll(".u").forEach((el, i) => el.textContent = D[i].u);
  r1.querySelectorAll(".p").forEach((el, i) => el.textContent = D[i].p);
  const mobileSummaryDays = document.querySelectorAll(".attendance-mobile-summary-day");
  r2.querySelectorAll(".pc").forEach((el, i) => {
    const v = pct(D[i].p, D[i].u);
    el.textContent = fmt(v);
    el.classList.remove("ok", "wn", "bd", "na"); el.classList.add(tone(v));
    const day = mobileSummaryDays[i];
    day.querySelector("[data-mobile-summary-au]").textContent = D[i].u;
    day.querySelector("[data-mobile-summary-pre]").textContent = D[i].p;
    const mobilePct = day.querySelector("[data-mobile-summary-pct]");
    mobilePct.textContent = fmt(v);
    mobilePct.className = tone(v);
  });
  r1.querySelector(".sa").textContent = A; r1.querySelector(".su").textContent = U; r1.querySelector(".sp").textContent = P;
  const g = pct(P, U), sc = r1.querySelector(".sc"); sc.textContent = fmt(g);
  sc.classList.remove("ok", "wn", "bd", "na"); sc.classList.add(tone(g));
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
  let retardosNormalizados = false;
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
  const retardosGenerales = $("incidence-general-retardos");
  retardosGenerales.textContent = general.retardos;
  retardosGenerales.classList.toggle("has-retards", general.retardos >= 1);

  document.querySelectorAll("#seguimiento [data-incidence-row]").forEach(row => {
    const agente = W.equipos[Number(row.dataset.ie)].agentes[Number(row.dataset.ia)];
    const resumen = resumenIncidencias(agente.dias);
    row.querySelector('[data-incidence-total="faltas"] [data-incidence-value]').textContent = resumen.faltas;
    row.querySelector('[data-incidence-total="justificadas"] [data-incidence-value]').textContent = resumen.justificadas;
    const retardosTotal = row.querySelector('[data-incidence-total="retardos"] [data-incidence-value]');
    retardosTotal.textContent = resumen.retardos;
    retardosTotal.classList.toggle("has-retards", resumen.retardos >= 1);
    agente.dias.forEach((dia, index) => {
      const justificadas = row.querySelector(`[data-incidence="justificada"][data-d="${index}"]`);
      justificadas.checked = dia.a === "F" && dia.j === true;
      justificadas.disabled = dia.a !== "F";
      const controls = justificadas.closest(".incidence-controls");
      let editButton = controls.querySelector("[data-incidence-edit-reason]");
      if (dia.a === "F" && dia.j === true && !editButton) {
        editButton = document.createElement("button");
        editButton.type = "button";
        editButton.className = "incidence-edit-reason";
        editButton.dataset.incidenceEditReason = "";
        editButton.dataset.ie = row.dataset.ie;
        editButton.dataset.ia = row.dataset.ia;
        editButton.dataset.d = String(index);
        editButton.textContent = "Ver motivo";
        editButton.onclick = () => abrirFormularioMotivo(Number(row.dataset.ie), Number(row.dataset.ia), index);
        controls.append(editButton);
      } else if ((!dia.j || dia.a !== "F") && editButton) {
        editButton.remove();
      }
      if (editButton) editButton.onclick = () => abrirFormularioMotivo(Number(row.dataset.ie), Number(row.dataset.ia), index);
      const estado = row.querySelector(`[data-incidence-state="${index}"]`);
      estado.textContent = dia.a === "F" ? dia.j === true ? "Falta justificada" : "Falta sin justificar" : dia.a === "A" ? "Asistió" : dia.a === "H" ? "Festivo" : "Sin captura";
      estado.dataset.state = dia.a === "F" ? dia.j === true ? "justified" : "unjustified" : dia.a === "A" ? "present" : dia.a === "H" ? "holiday" : "empty";
      const retardoInput = row.querySelector(`[data-incidence="retardos"][data-d="${index}"]`);
      const retardoRegistrado = dia.a === "A" && Number(dia.r) > 0 ? 1 : 0;
      if (Number(dia.r) !== retardoRegistrado) {
        dia.r = retardoRegistrado;
        retardosNormalizados = true;
      }
      retardoInput.disabled = dia.a !== "A";
      retardoInput.checked = retardoRegistrado === 1;
    });
  });
  if (retardosNormalizados) marcar(true);
  actualizarDescuentoIncidencia();
}

function abrirFormularioMotivo(ei, ai, indice) {
  if (!W) return;
  const agente = W.equipos[ei].agentes[ai];
  const checkbox = document.querySelector(`[data-incidence="justificada"][data-ie="${ei}"][data-ia="${ai}"][data-d="${indice}"]`);
  faltaEnEdicion = { ei, ai, dia: indice, checkbox };
  $("incidence-reason-context").textContent = `${agente.nombre} · ${DIAS[indice]} ${etiquetaFechaCorta(fechaDiaSemana(W.inicio, indice))}`;
  $("incidence-reason-input").value = agente.dias[indice].motivo_justificacion || "";
  $("incidence-reason-form").querySelector('[type="submit"]').textContent = agente.dias[indice].j ? "Guardar cambios" : "Guardar motivo";
  $("incidence-reason-error").hidden = true;
  const dialogo = $("incidence-reason-dialog");
  if (dialogo.showModal) dialogo.showModal(); else dialogo.open = true;
  $("incidence-reason-input").focus();
}

function actualizarDescuentoIncidencia() {
  const seleccionado = W.equipos.flatMap(equipo => equipo.agentes)
    .find(agente => String(agente.empleado_id) === selectedIncidenceExecutiveId);
  if (!seleccionado) return;
  const resumen = resumenIncidencias(seleccionado.dias);
  const descuento = resumen.faltas * 200 + resumen.retardos * 50;
  $("incidence-selected-discount").textContent = descuento ? `-$${descuento.toLocaleString("es-MX")}` : "$0";
}

function validarIncidencias(automatico = false) {
  const input = $("seguimiento").querySelector('[data-incidence="bonos"]:invalid');
  if (input) {
    if (!automatico) marcar(true);
    if (!automatico) window.clearTimeout(temporizadorGuardadoAutomatico);
    mostrarEstado(`${input.getAttribute("aria-label")} debe ser un importe no negativo con hasta dos decimales.`, "error");
    if (!automatico) {
      input.closest("details")?.setAttribute("open", "");
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", "est");
      input.focus();
      input.reportValidity();
    }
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
  const checkbox = document.querySelector(`[data-incidence="justificada"][data-ie="${causaFaltante.ei}"][data-ia="${causaFaltante.ai}"][data-d="${causaFaltante.index}"]`);
  faltaEnEdicion = { ei: causaFaltante.ei, ai: causaFaltante.ai, dia: causaFaltante.index, checkbox };
  $("incidence-reason-context").textContent = `${causaFaltante.agente.nombre} · ${DIAS[causaFaltante.index]} ${etiquetaFechaCorta(fechaDiaSemana(W.inicio, causaFaltante.index))}`;
  $("incidence-reason-input").value = "";
  $("incidence-reason-error").hidden = false;
  if (!automatico) {
    marcar(true);
    window.clearTimeout(temporizadorGuardadoAutomatico);
  }
  mostrarEstado(`Escribe el motivo de ${DIAS[causaFaltante.index]} para guardar la falta justificada.`, "error");
  if (!automatico) {
    $("seguimiento").querySelector(".incidence-card details")?.setAttribute("open", "");
    const dialogo = $("incidence-reason-dialog");
    dialogo.showModal ? dialogo.showModal() : (dialogo.open = true);
    $("incidence-reason-input").focus();
  }
  return false;
}

async function guardarSemanaActual({ automatico = false, registrar = false, boton = null } = {}) {
  if (!W) return false;
  if (guardadoEnCurso) {
    if (automatico) programarGuardadoAutomatico(1200);
    return false;
  }
  if (!validarIncidencias(automatico)) return false;
  const semana = {
    ...W,
    equipos: W.equipos.map(e => ({
      ...e,
      agentes: e.agentes.map(a => ({ ...a, dias: a.dias.map(d => ({ ...d })) })),
    })),
  };
  const semanas = ALL.map(item => item.id === semana.id ? semana : item);
  const revision = revisionEdicion;
  const finalizarAccion = boton ? iniciarAccion(boton, "Guardando...") : null;
  guardadoEnCurso = true;
  mostrarEstado("Guardando asistencia, incidencias y bonos...", "pending");
  try {
    const ok = await API.guardar(semanas);
    if (!ok) {
      marcar(true);
      mostrarEstado("No se pudo guardar la asistencia.", "error");
      return false;
    }
    const guardados = await guardarAsistenciaEnBase(semana);
    if (W.id === semana.id && revisionEdicion === revision) {
      asistenciaBajaPendiente = false;
      marcar(false);
      if (registrar) {
        try {
          const resultado = await registrarVentasEnNomina();
          if (W.id === semana.id && revisionEdicion === revision) {
            mostrarEstado(`Asistencia registrada y cambios subidos a nómina para ${resultado.actualizados} empleado(s)${resultado.omitidos ? `; ${resultado.omitidos} sin captura` : ""}.`, "saved");
          }
        } catch (error) {
          if (W.id === semana.id && revisionEdicion === revision) {
            mostrarEstado(`Asistencia guardada, pero no se pudieron subir los cambios a nómina: ${error.message || "error de conexión"}`, "error");
          }
          return false;
        }
      } else {
        mostrarEstado(`Asistencia, incidencias, retardos y bonos guardados: ${guardados} registro(s) de personal.`, "saved");
      }
    }
    return true;
  } catch (error) {
    marcar(true);
    mostrarEstado(`No se pudo guardar la asistencia: ${error.message || "error de conexión"}`, "error");
    return false;
  } finally {
    guardadoEnCurso = false;
    finalizarAccion?.();
  }
}

function programarGuardadoAutomatico(retraso = 900) {
  if (!W || !sucio) return;
  window.clearTimeout(temporizadorGuardadoAutomatico);
  temporizadorGuardadoAutomatico = window.setTimeout(() => {
    temporizadorGuardadoAutomatico = 0;
    guardarSemanaActual({ automatico: true, registrar: true });
  }, retraso);
}

if (window._attendanceCommentClick) document.removeEventListener("click", window._attendanceCommentClick);
window._attendanceCommentClick = event => {
  const menuTrigger = event.target.closest("#seguimiento [data-comment-menu-trigger]");
  if (menuTrigger) {
    const menu = document.getElementById(menuTrigger.getAttribute("popovertarget"));
    if (!menu) return;
    if (typeof menu.showPopover !== "function") {
      event.preventDefault();
      const abierto = menu.classList.contains("is-open");
      document.querySelectorAll("#seguimiento .cell-comment-actions-menu.is-open")
        .forEach(elemento => elemento.classList.remove("is-open"));
      if (!abierto) {
        menu.classList.add("is-open");
        colocarFlyoutAccionesComentario(menuTrigger, menu);
      }
    } else if (typeof CSS === "undefined" || !CSS.supports("position-area: inline-end")) {
      requestAnimationFrame(() => {
        if (menu.matches(":popover-open")) colocarFlyoutAccionesComentario(menuTrigger, menu);
      });
    }
    return;
  }
  const eliminar = event.target.closest("#seguimiento [data-comment-delete]");
  if (eliminar) {
    eliminarComentario(eliminar.dataset.commentDelete);
    return;
  }
  const celda = event.target.closest("#seguimiento [data-comment-cell]");
  if (celda) {
    actualizarCeldaSeleccionada(celda);
    if (celda.classList.contains("has-comments") && event.target === celda) abrirPopoverComentario();
    return;
  }
  if (event.target.closest("#seguimiento [data-comment-action]")) abrirPopoverComentario();
};
document.addEventListener("click", window._attendanceCommentClick);

if (window._attendanceCommentFocus) document.removeEventListener("focusin", window._attendanceCommentFocus);
window._attendanceCommentFocus = event => {
  const celda = event.target.closest("#seguimiento [data-comment-cell]");
  if (!celda) return;
  if (ignorarFocusComentario === celda) {
    ignorarFocusComentario = null;
    return;
  }
  window.clearTimeout(temporizadorCierreComentario);
  temporizadorCierreComentario = 0;
  actualizarCeldaSeleccionada(celda);
  if (celda.classList.contains("has-comments")) abrirPopoverComentario(false);
  else if ($("cell-comments-popover")?.classList.contains("is-open")) cerrarPopoverComentario();
};
document.addEventListener("focusin", window._attendanceCommentFocus);

if (window._attendanceCommentFocusout) document.removeEventListener("focusout", window._attendanceCommentFocusout);
window._attendanceCommentFocusout = event => {
  const panel = $("cell-comments-popover");
  const celda = comentarioCeldaSeleccionada?.elemento;
  if (!panel?.classList.contains("is-open") || panel.contains(event.relatedTarget) || celda?.contains(event.relatedTarget)) return;
  programarCierrePopoverComentario();
};
document.addEventListener("focusout", window._attendanceCommentFocusout);

if (window._attendanceCommentPointerover) document.removeEventListener("pointerover", window._attendanceCommentPointerover);
window._attendanceCommentPointerover = event => {
  const panel = $("cell-comments-popover");
  if (panel?.contains(event.target)) {
    popoverBajoPunteroComentario = true;
    window.clearTimeout(temporizadorCierreComentario);
    temporizadorCierreComentario = 0;
    return;
  }
  const celda = event.target.closest("#seguimiento [data-comment-cell]");
  if (!celda || event.pointerType === "touch" || celda.contains(event.relatedTarget)
    || !celda.classList.contains("has-comments")) return;
  celdaBajoPunteroComentario = celda;
  window.clearTimeout(temporizadorAperturaComentario);
  window.clearTimeout(temporizadorCierreComentario);
  temporizadorAperturaComentario = 0;
  temporizadorCierreComentario = 0;
  actualizarCeldaSeleccionada(celda);
  if (panel?.classList.contains("is-open") && panel.commentAnchorElement === celda) return;
  temporizadorAperturaComentario = window.setTimeout(() => {
    temporizadorAperturaComentario = 0;
    if (celda.isConnected && comentarioCeldaSeleccionada?.elemento === celda) abrirPopoverComentario(false);
  }, 280);
};
document.addEventListener("pointerover", window._attendanceCommentPointerover);

if (window._attendanceCommentPointerout) document.removeEventListener("pointerout", window._attendanceCommentPointerout);
window._attendanceCommentPointerout = event => {
  const panel = $("cell-comments-popover");
  if (panel?.contains(event.target)) {
    if (!panel.contains(event.relatedTarget)) {
      popoverBajoPunteroComentario = false;
      programarCierrePopoverComentario();
    }
    return;
  }
  const celda = event.target.closest("#seguimiento [data-comment-cell]");
  if (!celda || celda.contains(event.relatedTarget)) return;
  if (celdaBajoPunteroComentario === celda) celdaBajoPunteroComentario = null;
  if (celda === comentarioCeldaSeleccionada?.elemento) {
    window.clearTimeout(temporizadorAperturaComentario);
    temporizadorAperturaComentario = 0;
    programarCierrePopoverComentario();
  }
};
document.addEventListener("pointerout", window._attendanceCommentPointerout);

if (window._attendanceCommentKeydown) document.removeEventListener("keydown", window._attendanceCommentKeydown);
window._attendanceCommentKeydown = event => {
  const celda = event.target.closest("#seguimiento [data-comment-cell]");
  if (celda && event.target === celda && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    actualizarCeldaSeleccionada(celda);
    if (event.key === "Enter") abrirPopoverComentario();
    return;
  }
  const panel = $("cell-comments-popover");
  if (event.key === "Escape" && event.target.closest("#cell-comment-confirm")) return;
  if (event.key === "Escape" && panel?.classList.contains("is-open")) {
    event.preventDefault();
    cerrarPopoverComentario(true);
  }
};
document.addEventListener("keydown", window._attendanceCommentKeydown);

if (window._attendanceCommentKeyup) document.removeEventListener("keyup", window._attendanceCommentKeyup);
window._attendanceCommentKeyup = event => {
  const celda = event.target.closest("#seguimiento [data-comment-cell]");
  if (celda && event.target === celda && event.key === " ") abrirPopoverComentario();
};
document.addEventListener("keyup", window._attendanceCommentKeyup);

if (window._attendanceCommentPointerdown) document.removeEventListener("pointerdown", window._attendanceCommentPointerdown);
window._attendanceCommentPointerdown = event => {
  const panel = $("cell-comments-popover");
  if (!panel?.classList.contains("is-open")) return;
  if (panel.contains(event.target)
    || event.target.closest("#cell-comment-confirm, #seguimiento [data-comment-action]")) return;
  const celda = event.target.closest("#seguimiento [data-comment-cell]");
  if (celda && celda === panel.commentAnchorElement) return;
  cerrarPopoverComentario();
};
document.addEventListener("pointerdown", window._attendanceCommentPointerdown);

if (window._attendanceCommentSubmit) document.removeEventListener("submit", window._attendanceCommentSubmit);
window._attendanceCommentSubmit = async event => {
  const form = event.target.closest("#cell-comment-form");
  if (!form) return;
  event.preventDefault();
  const textarea = form.querySelector("textarea");
  const contenido = textarea.value.trim();
  const estado = $("cell-comment-status");
  const boton = $("cell-comment-submit");
  if (!contenido) {
    textarea.setCustomValidity("Escribe un comentario antes de publicarlo.");
    textarea.reportValidity();
    return;
  }
  textarea.setCustomValidity("");
  if (!comentarioCeldaSeleccionada) {
    estado.textContent = "Selecciona una celda antes de publicar.";
    return;
  }
  const celda = comentarioCeldaSeleccionada;
  boton.disabled = true;
  estado.textContent = "Publicando comentario...";
  estado.dataset.state = "pending";
  try {
    const autor = await obtenerAutorComentario();
    const comentarios = comentariosDeCelda(celda);
    const raices = comentarios.filter(comentario => !comentario.responde_a);
    const raizReciente = raices[raices.length - 1];
    const comentario = await q(sb.from("asistencia_comentarios").insert({
      semana_inicio: celda.semana_inicio,
      fila_id: celda.fila_id,
      columna_id: celda.columna_id,
      autor_id: autor.id,
      autor_nombre: autor.nombre,
      contenido,
      responde_a: raizReciente?.id || null,
    }).select("id,semana_inicio,fila_id,columna_id,autor_id,autor_nombre,contenido,responde_a,created_at").single());
    if (!comentario) throw new Error("La base de datos no devolvió el comentario publicado.");
    comentariosSemana.push(comentario);
    if (celda.elemento.isConnected) actualizarMarcaComentarioCelda(celda);
    if (comentarioCeldaSeleccionada && mismaCeldaComentario(comentarioCeldaSeleccionada, celda)) {
      mostrarHiloComentarios(celda);
      estado.textContent = "Comentario publicado.";
      estado.dataset.state = "success";
      textarea.value = "";
      ajustarAlturaComentario(textarea);
    } else {
      mostrarEstado(`Comentario publicado en ${celda.etiqueta}.`, "success");
    }
  } catch (error) {
    const mensaje = `No se pudo publicar el comentario: ${error.message || "error de conexión"}`;
    if (comentarioCeldaSeleccionada && mismaCeldaComentario(comentarioCeldaSeleccionada, celda)) {
      estado.textContent = mensaje;
      estado.dataset.state = "error";
    } else {
      mostrarEstado(mensaje, "error");
    }
  } finally {
    boton.disabled = false;
  }
};
document.addEventListener("submit", window._attendanceCommentSubmit);

document.addEventListener("input", e => {
  if (!e.target.closest("#seguimiento")) return;
  const t = e.target; if (!W) return;
  if (t.id === "incidence-reason-input") {
    if (t.value.trim()) $("incidence-reason-error").hidden = true;
    return;
  }
  if (t.dataset.incidence === "bonos") {
    const agente = W.equipos[Number(t.dataset.ie)].agentes[Number(t.dataset.ia)];
    bonosEjecutivos.set(agente.empleado_id, t.value === "" ? 0 : Number(t.value));
    t.removeAttribute("aria-invalid");
    t.removeAttribute("aria-describedby");
    marcar(true);
    return;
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

document.addEventListener("submit", event => {
  if (event.target.id !== "incidence-reason-form") return;
  event.preventDefault();
  if (!faltaEnEdicion || !W) return;
  const textarea = $("incidence-reason-input");
  const motivo = textarea.value.trim();
  if (!motivo) {
    $("incidence-reason-error").hidden = false;
    textarea.focus();
    return;
  }
  const { ei, ai, dia: indice, checkbox } = faltaEnEdicion;
  const diaCapturado = W.equipos[ei].agentes[ai].dias[indice];
  diaCapturado.j = true;
  diaCapturado.motivo_justificacion = motivo;
  checkbox.checked = true;
  faltaEnEdicion = null;
  const dialogo = $("incidence-reason-dialog");
  if (dialogo.close) dialogo.close(); else dialogo.open = false;
  marcar(true);
  calc();
});
document.addEventListener("click", event => {
  if (!event.target.closest("[data-incidence-reason-cancel]")) return;
  const dialogo = $("incidence-reason-dialog");
  if (dialogo.close) dialogo.close(); else dialogo.open = false;
  faltaEnEdicion = null;
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && event.target.closest("#incidence-reason-dialog")) faltaEnEdicion = null;
});

document.addEventListener("change", e => {
  if (!e.target.closest("#seguimiento")) return;
  const t = e.target;
  if (t.dataset.incidence === "justificada" && W) {
    const agente = W.equipos[Number(t.dataset.ie)].agentes[Number(t.dataset.ia)];
    const diaCapturado = agente.dias[Number(t.dataset.d)];
    if (t.checked) {
      faltaEnEdicion = { ei: Number(t.dataset.ie), ai: Number(t.dataset.ia), dia: Number(t.dataset.d), checkbox: t };
      t.checked = false;
      const dialogo = $("incidence-reason-dialog");
      const textarea = $("incidence-reason-input");
      const fecha = fechaDiaSemana(W.inicio, faltaEnEdicion.dia);
      $("incidence-reason-context").textContent = `${agente.nombre} · ${DIAS[faltaEnEdicion.dia]} ${etiquetaFechaCorta(fecha)}`;
      textarea.value = diaCapturado.motivo_justificacion || "";
      $("incidence-reason-form").querySelector('[type="submit"]').textContent = "Guardar motivo";
      $("incidence-reason-error").hidden = true;
      dialogo.showModal ? dialogo.showModal() : (dialogo.open = true);
      textarea.focus();
      return;
    }
    diaCapturado.j = false;
    diaCapturado.motivo_justificacion = "";
    marcar(true); calc(); return;
  }
  if (t.dataset.incidence === "retardos" && W) {
    const agente = W.equipos[Number(t.dataset.ie)].agentes[Number(t.dataset.ia)];
    const diaCapturado = agente.dias[Number(t.dataset.d)];
    if (diaCapturado.a !== "A") {
      diaCapturado.r = 0;
      t.checked = false;
      t.disabled = true;
      calc();
      return;
    }
    diaCapturado.r = t.checked ? 1 : 0;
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
  if (dia.a !== "A") dia.r = 0;
  const trigger = t.closest("[data-dropdown]")?.querySelector(".dropdown-trigger");
  trigger?.classList.toggle("attendance-present", t.value === "A");
  trigger?.classList.toggle("attendance-absent", t.value === "F");
  trigger?.classList.toggle("attendance-holiday", t.value === "H");
  trigger?.classList.toggle("attendance-withdrawn", t.value === "B");
  if (trigger) trigger.title = t.value === "H" ? "D\u00eda festivo" : "";
  marcar(true); calc();
});

document.addEventListener("focusout", e => {
  if (!e.target.closest("#seguimiento") || !W || !sucio) return;
  if (e.target.matches("input, textarea, select, [data-f='a']")) {
    programarGuardadoAutomatico(300);
  }
});

document.addEventListener("click", async e => {
  if (!e.target.closest("#seguimiento")) return;
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "nuevaSem") {
    if (sucio) {
      mostrarEstado("Guarda los cambios de esta semana antes de crear otra.", "unsaved");
      return;
    }
    await cargarPersonalYAsistencia();
    establecerCargaComentarios(true);
    W = ALL.slice().sort((a, b) => b.inicio.localeCompare(a.inicio))[0];
    ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
    const latest = ALL.map(w => w.inicio).sort().pop() || lastClosedWeek();
    const d = f2(latest); d.setDate(d.getDate() + 7);
    const ini = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const existing = ALL.find(w => w.inicio === ini);
    if (existing) {
      try {
        await cargarBonosEjecutivos(existing);
        await cargarComentariosSemana(existing.inicio);
      } catch (error) {
        establecerCargaComentarios(false);
        mostrarEstado(`No se pudieron cargar los bonos: ${error.message || "error de conexión"}`, "error");
        return;
      }
      establecerCargaComentarios(false);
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
      await cargarComentariosSemana(next.inicio);
      ALL.push(next);
      W = next;
      ({ mes: filtroMes, anio: filtroAnio } = periodoSemana(W));
      const saved = await API.guardar(ALL);
      if (!saved) throw new Error("No se pudo guardar la nueva semana en este navegador");
      marcar(false);
    } catch (error) {
      establecerCargaComentarios(false);
      mostrarEstado(`No se pudo crear la semana: ${error.message || "error de conexión"}`, "error");
      return;
    }
    establecerCargaComentarios(false);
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
  await cargarComentariosSemana(W.inicio);
  render();
  marcar(asistenciaBajaPendiente);
})();

  })();
};


