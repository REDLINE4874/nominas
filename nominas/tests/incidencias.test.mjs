import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const today = new Date();
today.setDate(today.getDate() - ((today.getDay() + 6) % 7));
const week = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
const previousDate = new Date(today);
previousDate.setDate(previousDate.getDate() - 7);
const previousWeek = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, "0")}-${String(previousDate.getDate()).padStart(2, "0")}`;
const lateHireDate = new Date(today);
lateHireDate.setDate(lateHireDate.getDate() + 14);
const lateHire = `${lateHireDate.getFullYear()}-${String(lateHireDate.getMonth() + 1).padStart(2, "0")}-${String(lateHireDate.getDate()).padStart(2, "0")}`;
const bajaDate = new Date(today);
bajaDate.setDate(bajaDate.getDate() + 3);
const fechaBaja = `${bajaDate.getFullYear()}-${String(bajaDate.getMonth() + 1).padStart(2, "0")}-${String(bajaDate.getDate()).padStart(2, "0")}`;
const periodId = "period-1";
let delayNextPeriod = false;
let releaseDelayedPeriod;
let failNextPeriod = false;
let failCommentLoad = false;
const confirmedMessages = [];
const data = {
  ejecutivos: [
    { id: "e1", nombre: "Ana", created_at: "2025-01-01", activo: true },
    { id: "e2", nombre: "Beto", created_at: "2025-01-01", activo: true },
  ],
  administrativos: [
    { id: "a1", nombre: "Luis Daniel", usuario: "Agente01_TGT", rfc: "DERL960328", salario_base: 0, created_at: lateHire, activo: true },
    { id: "a2", nombre: "Nuevo administrativo", created_at: lateHire, activo: true },
  ],
  personal_archivado: [{
    id: "a-archived",
    tipo: "ADMIN",
    nombre: "Zzz Baja esta semana",
    usuario: "AgenteBaja",
    created_at: "2025-01-01",
    fecha_baja: fechaBaja,
  }],
  asistencia_semanas: [{ inicio: previousWeek, meta: 30 }, { inicio: week, meta: 30 }],
  asistencia_registros: [{
    semana_inicio: week,
    tipo: "EJECUTIVO",
    empleado_id: "e1",
    nombre: "Ana",
    equipo: "EJECUTIVOS",
    dias: [{ a: "F" }, { a: "F", j: true, motivo_justificacion: "Permiso médico", r: 1 }],
  }, {
    semana_inicio: week,
    tipo: "ADMIN",
    empleado_id: "a1",
    nombre: "Luis Daniel",
    usuario: "Agente01_TGT",
    rfc: "DERL960328",
    equipo: "ADMINISTRATIVOS",
    dias: Array.from({ length: 6 }, () => ({ a: "", u: "", p: "", j: false, r: 0 })),
  }, {
    semana_inicio: week,
    tipo: "ADMIN",
    empleado_id: "a-archived",
    nombre: "Zzz Baja esta semana",
    equipo: "ADMINISTRATIVOS",
    dias: [{ a: "A", p: 2 }, { a: "A", p: 3 }, { a: "", p: 0 }, { a: "", p: 100 }, { a: "", p: 200 }, { a: "", p: 300 }],
  }],
  mov_ejecutivos: [
    { ejecutivo_id: "e1", ventas: 6, bonos: 100, faltas: 7, retardos: 8 },
    { ejecutivo_id: "e2", ventas: 5, bonos: 50, faltas: 2, retardos: 3 },
  ],
  mov_administrativos: [],
  nominas: [],
  asistencia_comentarios: [],
};
const calls = [];
const query = (table) => {
  let single = false;
  let inserted = null;
  let deleting = false;
  let deleteId = null;
  let deleteCall = null;
  const builder = {
    select: () => builder,
    eq: (column, value) => {
      if (deleting && column === "id") {
        deleteId = value;
        deleteCall.id = value;
      }
      return builder;
    },
    order: () => builder,
    upsert: (rows) => { calls.push({ type: "upsert", table, rows }); return builder; },
    insert: (rows) => {
      calls.push({ type: "insert", table, rows });
      if (table === "asistencia_comentarios") {
        inserted = { id: `comment-${data[table].length + 1}`, created_at: "2026-01-01T12:00:00Z", ...rows };
        data[table].push(inserted);
      }
      return builder;
    },
    delete: () => {
      deleting = true;
      deleteCall = { type: "delete", table };
      calls.push(deleteCall);
      return builder;
    },
    single: () => { single = true; return builder; },
    maybeSingle: () => { single = true; return builder; },
    then: (resolve, reject) => {
      let eliminado = null;
      if (deleting) {
        eliminado = data[table]?.find((comentario) => comentario.id === deleteId) ?? null;
        if (eliminado) {
          data[table] = data[table].filter((comentario) =>
            comentario.id !== deleteId && comentario.responde_a !== deleteId);
        }
      }
      return Promise.resolve({
        data: deleting ? (single ? eliminado : []) : (single ? (inserted ?? data[table]?.[0] ?? null) : [...(data[table] ?? [])]),
        error: table === "asistencia_comentarios" && failCommentLoad ? new Error("Tabla no disponible") : null,
      }).then(resolve, reject);
    },
  };
  return builder;
};
const dom = new JSDOM(fs.readFileSync(path.join(root, "index.html"), "utf8")
  .replace(/<script[^>]*src[^>]*><\/script>/g, ""), {
    runScripts: "outside-only",
    url: "http://localhost/index.html",
    pretendToBeVisual: true,
  });
const { window } = dom;
let confirmNextResult = true;
window.confirm = (message) => {
  confirmedMessages.push(message);
  const result = confirmNextResult;
  confirmNextResult = true;
  return result;
};
window.matchMedia = (query) => ({ matches: query === "(min-width: 641px)" && window.innerWidth >= 641 });
window.supabase = {
  createClient: () => ({
    from: query,
    rpc: async (name) => {
      if (name === "get_periodo" && delayNextPeriod) {
        delayNextPeriod = false;
        await new Promise((resolve) => { releaseDelayedPeriod = resolve; });
      }
      if (name === "get_periodo" && failNextPeriod) {
        failNextPeriod = false;
        return { data: null, error: new Error("Fallo de prueba") };
      }
      return { data: name === "get_periodo" ? periodId : null, error: null };
    },
    auth: {
      getUser: async () => ({
        data: { user: { id: "staff-1", email: "staff@example.test", user_metadata: { full_name: "Personal" } } },
        error: null,
      }),
    },
  }),
};
window.CFG = { SUPABASE_URL: "http://local", SUPABASE_ANON_KEY: "test" };
const scripts = ["calculations", "supabase", "utils", "periodo"].map((name) =>
  fs.readFileSync(path.join(root, "js", `${name}.js`), "utf8")
    .replace(/^if\(typeof module.*$/m, ""));
scripts.push(`
  const setPid = async () => { S.pid = await q(sb.rpc("get_periodo", { p_fecha: S.week })); };
  const weekBar = () => '<div class="card week-picker"></div>';
  const bindWeek = () => {};
  const go = async () => {};
`);
for (const name of ["movimientos", "asistencia"]) {
  scripts.push(fs.readFileSync(path.join(root, "js", `${name}.js`), "utf8"));
}
scripts.push("window.testViews = V;");
window.eval(scripts.join("\n"));
const $ = (selector) => window.document.querySelector(selector);
const wait = () => new Promise((resolve) => window.setTimeout(resolve, 0));
const waitFor = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

await window.testViews.movimientos();
assert.equal($('.mov[data-t="e"]'), null);
assert.equal($(".capture-executives"), null);
assert.match($("#main").textContent, /bonos de ejecutivos se capturan desde Asistencia/);
assert.equal(calls.some((call) => call.type === "upsert" && call.table === "mov_ejecutivos"), false);

await window.testViews.asistencia();
await wait();
const attendanceCss = fs.readFileSync(path.join(root, "css", "asistencia.css"), "utf8");
assert.match(attendanceCss, /#seguimiento \.comment-cell\.has-comments::after\s*\{[^}]*position:absolute/s);
assert.match(attendanceCss, /#seguimiento \.attendance-cell \.dropdown-caret\s*\{\s*display:none\s*\}/);
assert.match(attendanceCss, /#seguimiento #incidence-general-retardos\.has-retards,\s*#seguimiento \.incidence-total\[data-incidence-total="retardos"\] \[data-incidence-value\]\.has-retards\s*\{color:var\(--text-danger\)\}/);
assert.match(attendanceCss, /#seguimiento \.incidence-retards input\s*\{[^}]*accent-color:var\(--ac\)/s);
assert.match(attendanceCss, /#seguimiento \.incidence-retards input:checked\s*\{accent-color:var\(--text-danger\)\}/);
assert.match(attendanceCss, /#seguimiento \.incidence-table td \.incidence-retards input:disabled\s*\{[^}]*cursor:not-allowed/s);
assert.equal($("#van").classList.contains("ok"), true);
assert.equal($("#falt").classList.contains("wn"), true);
assert.equal($("#est").closest(".kp"), null);
assert.equal($("#est").getAttribute("aria-live"), "polite");
assert.equal($("#seguimiento [data-act='nuevaSem']").closest(".ctl") !== null, true);
assert($("#seguimiento [data-act='nuevaSem']").classList.contains("pri"));
assert.equal($("#comment-cell-action").closest(".attendance-table-toolbar") !== null, true);
assert.equal($(".attendance-caption"), null);
assert($("#est").classList.contains("unsaved"));
assert.match($("#est").textContent, /Cambios sin guardar/);
assert.equal($(".incidence-card details").open, true);
assert($(".attendance-table-card").compareDocumentPosition($(".incidence-card")) & window.Node.DOCUMENT_POSITION_FOLLOWING);
assert.equal(window.document.querySelectorAll(".attendance-mobile-summary-day").length, 6);
assert.equal($('[data-mobile-summary-au="0"]').textContent, $("#r1 .u").textContent);
assert.equal($('[data-mobile-summary-pre="0"]').textContent, $("#r1 .p").textContent);
assert.equal($('[data-mobile-summary-pct="0"]').textContent, $("#r2 .pc").textContent);
assert.equal($("#attendance-mobile-total-au").textContent, $("#r1 .su").textContent);
assert.equal($("#attendance-mobile-total-pre").textContent, $("#r1 .sp").textContent);
assert.equal($("#attendance-mobile-total-pct").textContent, $("#r1 .sc").textContent);
const commentCell = $('tr[data-e="0"][data-a="0"] [data-comment-column="dia:0:au"]');
assert(commentCell);
assert.equal($(".attendance-table").querySelectorAll("th, td").length, $(".attendance-table").querySelectorAll("[data-comment-cell]").length);
assert.equal(commentCell.classList.contains("has-comments"), false);
assert.equal($("#comment-cell-action").disabled, true);
commentCell.click();
assert.equal($("#comment-cell-action").disabled, false);
$("#comment-cell-action").click();
await wait();
assert($("#cell-comments-popover").classList.contains("is-open"));
assert.match($("#cell-comment-context").textContent, /Ana · LUNES · AU/);
assert.equal($(".cell-comments-reference").textContent, "Celda");
assert.equal($("#cell-comments-popover [data-comment-close]"), null);
assert.equal($("#cell-comment-input").placeholder, "Responde al comentario");
const textarea = $("#cell-comment-input");
let alturaTexto = 48;
Object.defineProperty(textarea, "scrollHeight", { configurable: true, get: () => alturaTexto });
textarea.style.maxHeight = "120px";
textarea.value = "Comentario";
textarea.dispatchEvent(new window.Event("input", { bubbles: true }));
assert.equal(textarea.style.height, "48px");
assert.equal(textarea.style.overflowY, "hidden");
alturaTexto = 160;
textarea.dispatchEvent(new window.Event("input", { bubbles: true }));
assert.equal(textarea.style.height, "120px");
assert.equal(textarea.style.overflowY, "auto");
textarea.value = "";
alturaTexto = 40;
textarea.dispatchEvent(new window.Event("input", { bubbles: true }));
$("#cell-comment-input").value = "Revisar <falta>";
$("#cell-comment-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
await wait();
const commentInserts = () => calls.filter((call) => call.type === "insert" && call.table === "asistencia_comentarios");
assert.equal(commentInserts().length, 1);
assert.equal(commentInserts()[0].rows.autor_id, "staff-1");
assert.equal(commentInserts()[0].rows.autor_nombre, "Personal");
assert.equal(commentInserts()[0].rows.fila_id, "empleado:EJECUTIVO:e1");
assert.equal(commentInserts()[0].rows.columna_id, "dia:0:au");
assert.equal(commentInserts()[0].rows.responde_a, null);
assert.equal(commentCell.classList.contains("has-comments"), true);
assert.match(commentCell.querySelector("input").getAttribute("aria-label"), /Tiene comentarios/);
assert.equal($("#cell-comment-thread script"), null);
assert.match($("#cell-comment-thread").textContent, /Revisar <falta>/);
assert.equal($(".cell-comment-avatar").textContent, "PE");
const accionesTrigger = $(".cell-comment-actions-trigger");
assert(accionesTrigger);
const accionesMenu = $(`#${accionesTrigger.getAttribute("popovertarget")}`);
assert.equal(accionesMenu.getAttribute("popover"), "auto");
assert.equal(accionesMenu.querySelector("[data-comment-delete]").dataset.commentDelete, "comment-1");
accionesTrigger.click();
assert(accionesMenu.classList.contains("is-open"));
accionesTrigger.click();
assert.equal(accionesMenu.classList.contains("is-open"), false);
$("#comment-cell-action").click();
await wait();
$("#cell-comment-input").value = "Ya quedó revisado";
$("#cell-comment-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
await wait();
assert.equal(commentInserts().length, 2);
assert.equal(commentInserts()[1].rows.responde_a, data.asistencia_comentarios[0].id);
assert.match($("#cell-comment-thread").textContent, /Ya quedó revisado/);
assert.equal(commentCell.classList.contains("has-comments"), true);
$("#comment-cell-action").click();
await wait();
$("#cell-comment-input").value = "Segundo seguimiento";
$("#cell-comment-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
await wait();
assert.equal(commentInserts().length, 3);
$("#cell-comment-input").blur();
$("#cell-comment-input").dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
assert.equal($("#cell-comments-popover").classList.contains("is-open"), false);
commentCell.blur();
commentCell.dispatchEvent(new window.MouseEvent("pointerover", { bubbles: true }));
await waitFor(320);
assert($("#cell-comments-popover").classList.contains("is-open"));
assert.notEqual(window.document.activeElement, $("#cell-comment-input"));
commentCell.dispatchEvent(new window.MouseEvent("pointerout", {
  bubbles: true,
  relatedTarget: window.document.body,
}));
await waitFor(220);
assert.equal($("#cell-comments-popover").classList.contains("is-open"), false);
commentCell.click();
const respuestaEliminar = $('[data-comment-delete="comment-2"]');
assert(respuestaEliminar);
confirmNextResult = false;
respuestaEliminar.click();
await wait();
assert.equal(data.asistencia_comentarios.length, 3);
assert.equal(calls.filter((call) => call.type === "delete" && call.table === "asistencia_comentarios").length, 0);
respuestaEliminar.click();
await wait();
assert.match($("#cell-comment-thread").textContent, /Revisar <falta>/);
assert.match($("#cell-comment-thread").textContent, /Segundo seguimiento/);
assert.doesNotMatch($("#cell-comment-thread").textContent, /Ya quedó revisado/);
assert.equal(data.asistencia_comentarios.length, 2);
assert.equal(confirmedMessages.length, 2);
assert.match(confirmedMessages[1], /¿Eliminar este comentario\?/);
const raizEliminar = $('[data-comment-delete="comment-1"]');
assert(raizEliminar);
raizEliminar.click();
await wait();
assert.match(confirmedMessages[2], /todas las respuestas del hilo/);
assert.equal(data.asistencia_comentarios.length, 0);
assert.equal(commentCell.classList.contains("has-comments"), false);
assert.doesNotMatch(commentCell.querySelector("input").getAttribute("aria-label"), /Tiene comentarios/);
assert.match($("#cell-comment-thread").textContent, /Todavía no hay comentarios/);
assert.equal(calls.filter((call) => call.type === "delete" && call.table === "asistencia_comentarios").length, 2);
const headerCell = $('[data-comment-row="encabezado"][data-comment-column="nombre"]');
assert.equal(headerCell.tabIndex, 0);
headerCell.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true }));
headerCell.click();
assert.equal($("#cell-comments-popover").classList.contains("is-open"), false);
headerCell.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
await wait();
assert($("#cell-comments-popover").classList.contains("is-open"));
assert.match($("#cell-comments-title").textContent, /Encabezado nombre/);
$("#cell-comment-input").value = "Aclaración del encabezado";
$("#cell-comment-form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
await wait();
assert.equal(commentInserts().length, 4);
assert.equal(commentInserts()[3].rows.fila_id, "encabezado");
assert.equal(commentInserts()[3].rows.columna_id, "nombre");
assert.equal(headerCell.classList.contains("has-comments"), true);
$("#cell-comment-input").dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

assert($(".attendance-mobile-summary-total--attendance"));
assert($(".attendance-mobile-summary-total--successes"));
assert($(".attendance-mobile-summary-total--preassigned"));
const approvalTone = ["ok", "wn", "bd", "na"].find((tone) => $("#r1 .sc").classList.contains(tone));
assert(approvalTone);
assert($(".attendance-mobile-summary-total--approval").classList.contains(approvalTone));
const incidenceExecutive = $("#incidence-executive");
assert.deepEqual([...incidenceExecutive.options].map((option) => option.textContent), ["Ana", "Beto"]);
assert($('tr[data-e="1"] th.s3[title="Luis Daniel"]'));
assert.equal($('tr[data-e="1"] td.s2').textContent, "Agente01_TGT");
assert.equal($('tr[data-e="1"] th.s3[title="Nuevo administrativo"]'), null);
const archivedAdminRow = $('tr th.s3[title="Zzz Baja esta semana"]').closest("tr");
assert(archivedAdminRow);
const archivedMondayAttendance = archivedAdminRow.querySelector('[data-f="a"][data-d="0"]');
const archivedThursdayAttendance = archivedAdminRow.querySelector('[data-f="a"][data-d="3"]');
const archivedThursdayTrigger = archivedThursdayAttendance.closest("[data-dropdown]").querySelector(".dropdown-trigger");
assert.equal(archivedMondayAttendance.value, "A");
assert.equal(archivedMondayAttendance.disabled, true);
assert.equal(archivedThursdayAttendance.value, "B");
assert.equal(archivedThursdayAttendance.disabled, true);
assert.equal(archivedThursdayTrigger.disabled, true);
assert.equal(archivedThursdayTrigger.getAttribute("aria-label"), "Asistencia JUEVES: Baja · bloqueada por baja");
assert.equal(archivedAdminRow.querySelector('.pre-cell input[data-d="3"]').disabled, true);
assert.equal(archivedAdminRow.querySelector('.pre-cell input[data-d="3"]').getAttribute("aria-label"), "PRE JUEVES: Baja, no editable");
const anaRow = $('[data-incidence-row]');
assert.equal(anaRow.hidden, false);
assert.equal(anaRow.querySelector('[data-incidence="bonos"]').value, "100");
assert.equal(anaRow.querySelector('[data-incidence="justificada"]').closest("label").querySelector("span").textContent, "Justificar");
assert.equal(anaRow.querySelector('[data-incidence="retardos"]').type, "checkbox");
assert.equal(anaRow.querySelector('[data-incidence="retardos"]').closest("label").querySelector("span").textContent, "Retardo");
assert.equal(anaRow.querySelector('[data-incidence="retardos"][data-d="0"]').checked, false);
assert.equal(anaRow.querySelector('[data-incidence="retardos"][data-d="1"]').disabled, true);
assert.equal(anaRow.querySelector('[data-incidence="retardos"][data-d="1"]').checked, false);
assert.equal(anaRow.querySelector(".incidence-sanction"), null);
assert.equal($("#seguimiento .incidence-current-day"), null);
assert($("#seguimiento .incidence-table thead th[data-incidence-day='0'] .incidence-column-date").textContent);
const retardosCount = (row) => row.querySelector('[data-incidence-total="retardos"] [data-incidence-value]');
assert.equal(retardosCount(anaRow).classList.contains("has-retards"), false);
assert.equal(retardosCount($('[data-incidence-row][data-incidence-executive="e2"]')).classList.contains("has-retards"), false);
assert.equal($("#incidence-general-retardos").classList.contains("has-retards"), false);
assert.match($(".incidence-rules p").textContent, /asistencia del día se elige en la tabla superior/i);
assert.equal([...window.document.querySelectorAll("[data-incidence-row]")].filter((row) => !row.hidden).length, 1);
assert.equal($("#incidence-selected-discount").textContent, "-$200");
$(".incidence-step[data-incidence-step='1']").click();
assert.equal(incidenceExecutive.value, "e2");
assert.equal($('[data-incidence-row][data-incidence-executive="e2"]').hidden, false);
assert.equal($("#incidence-selected-discount").textContent, "$0");
$(".incidence-step[data-incidence-step='-1']").click();
assert.equal(incidenceExecutive.value, "e1");
assert.deepEqual(
  [...$(".attendance-cell .dropdown-menu").querySelectorAll(".dropdown-option-label")].map((label) => label.textContent.trim()),
  ["Sin captura", "Asistió", "Falta", "Festivo"],
);
const totals = () => [...anaRow.querySelectorAll("[data-incidence-total] [data-incidence-value]")].map((cell) => Number(cell.textContent));
assert.deepEqual(totals(), [1, 1, 0]);
const justifiedDay = anaRow.querySelector('[data-incidence="justificada"][data-d="1"]');
assert.equal(justifiedDay.checked, true);
const anaReason = $('[data-incidence="motivo"][data-ie="0"][data-ia="0"][data-d="1"]');
assert.equal(anaReason.value, "Permiso médico");
assert.equal(anaReason.required, true);
assert.equal(anaReason.closest("[data-incidence-reasons]").hidden, false);
const attendanceDay = $('tr[data-e="0"][data-a="0"] [data-f="a"][data-d="1"]');
attendanceDay.value = "A";
attendanceDay.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(anaRow.querySelector('[data-incidence="retardos"][data-d="1"]').disabled, false);
assert.equal(justifiedDay.disabled, true);
assert.equal(anaReason.closest(".incidence-reason-item").hidden, true);
attendanceDay.value = "F";
attendanceDay.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(anaRow.querySelector('[data-incidence="retardos"][data-d="1"]').disabled, true);
assert.equal(anaRow.querySelector('[data-incidence="retardos"][data-d="1"]').checked, false);
assert.equal(justifiedDay.checked, false);
assert.equal(justifiedDay.disabled, false);
justifiedDay.checked = true;
justifiedDay.dispatchEvent(new window.Event("change", { bubbles: true }));
anaReason.value = "Consulta médica";
anaReason.dispatchEvent(new window.Event("input", { bubbles: true }));
assert.deepEqual(totals(), [1, 1, 0]);

incidenceExecutive.value = "e2";
incidenceExecutive.dispatchEvent(new window.Event("change", { bubbles: true }));
const betoRow = $('[data-incidence-executive="e2"]');
assert.equal(anaRow.hidden, true);
assert.equal(betoRow.hidden, false);
assert.equal([...window.document.querySelectorAll("[data-incidence-row]")].filter((row) => !row.hidden).length, 1);
const betoRetardos = $('[data-incidence="retardos"][data-ie="0"][data-ia="1"][data-d="0"]');
assert.equal(betoRetardos.type, "checkbox");
assert.equal(betoRetardos.disabled, true);
betoRetardos.checked = true;
betoRetardos.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(betoRetardos.checked, false);
const betoAttendanceDay = $('tr[data-e="0"][data-a="1"] [data-f="a"][data-d="0"]');
betoAttendanceDay.value = "A";
betoAttendanceDay.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(betoRetardos.disabled, false);
betoRetardos.checked = true;
betoRetardos.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(retardosCount(betoRow).classList.contains("has-retards"), true);
assert.equal(betoRetardos.checked, true);
assert.equal(retardosCount(betoRow).textContent, "1");
betoRetardos.checked = false;
betoRetardos.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(retardosCount(betoRow).classList.contains("has-retards"), false);
betoRetardos.checked = true;
betoRetardos.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(retardosCount(betoRow).classList.contains("has-retards"), true);
const betoBonus = $('[data-incidence="bonos"][data-ie="0"][data-ia="1"]');
assert.equal(betoBonus.value, "50");
const attendanceWritesBeforeInvalidBonus = calls.filter((call) => call.type === "upsert" && call.table === "asistencia_registros").length;
betoBonus.value = "-1";
betoBonus.dispatchEvent(new window.Event("input", { bubbles: true }));
await waitFor(1000);
assert.equal(calls.filter((call) => call.type === "upsert" && call.table === "asistencia_registros").length, attendanceWritesBeforeInvalidBonus);
betoBonus.value = "125.5";
betoBonus.dispatchEvent(new window.Event("input", { bubbles: true }));
betoAttendanceDay.value = "F";
betoAttendanceDay.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(betoRetardos.disabled, true);
assert.equal(betoRetardos.checked, false);
const betoJustified = $('[data-incidence="justificada"][data-ie="0"][data-ia="1"][data-d="0"]');
assert.equal(betoJustified.disabled, false);
betoJustified.checked = true;
betoJustified.dispatchEvent(new window.Event("change", { bubbles: true }));
const betoReason = $('[data-incidence="motivo"][data-ie="0"][data-ia="1"][data-d="0"]');
assert.equal(betoReason.required, true);
const attendanceWritesBeforeMissingReason = calls.filter((call) => call.type === "upsert" && call.table === "asistencia_registros").length;
await waitFor(1000);
assert.equal(calls.filter((call) => call.type === "upsert" && call.table === "asistencia_registros").length, attendanceWritesBeforeMissingReason);
betoReason.value = "Consulta médica";
betoReason.dispatchEvent(new window.Event("input", { bubbles: true }));
assert.equal(betoReason.getAttribute("aria-invalid"), "false");
assert.equal(betoReason.closest(".incidence-reason-item").querySelector(".incidence-reason-error").hidden, true);
await waitFor(1200);
const attendanceWrite = calls.filter((call) => call.type === "upsert" && call.table === "asistencia_registros").slice(-1)[0];
assert.equal(attendanceWrite.rows[0].dias[1].j, true);
assert.equal(attendanceWrite.rows[0].dias[1].r, 0);
assert.equal(attendanceWrite.rows.find((row) => row.empleado_id === "e1").dias[1].motivo_justificacion, "Consulta médica");
assert.deepEqual(
  JSON.parse(JSON.stringify(attendanceWrite.rows.find((row) => row.empleado_id === "a-archived").dias.map((day) => day.a))),
  ["A", "A", "", "B", "B", "B"],
);
const betoAttendanceWrite = attendanceWrite.rows.find((row) => row.empleado_id === "e2");
assert.equal(betoAttendanceWrite.dias[0].j, true);
assert.equal(betoAttendanceWrite.dias[0].motivo_justificacion, "Consulta médica");
assert.equal(betoAttendanceWrite.dias[0].r, 0);
const bonusWrite = calls.filter((call) => call.type === "upsert" && call.table === "mov_ejecutivos").slice(-1)[0];
assert.equal(bonusWrite.rows.find((row) => row.ejecutivo_id === "e2").bonos, 125.5);
assert.match($("#est").textContent, /Asistencia registrada y cambios subidos a nómina/);
assert($("#est").classList.contains("saved"));
assert.equal($("#est").classList.contains("status-expired"), false);
const payrollRows = calls.filter((call) => call.type === "upsert" && call.table === "mov_ejecutivos").slice(-1)[0].rows;
const archivedAdminSales = calls.filter((call) => call.type === "upsert" && call.table === "mov_administrativos").slice(-1)[0].rows;
assert.equal(archivedAdminSales.find((row) => row.admin_id === "a-archived").ventas, 5);
assert.deepEqual(JSON.parse(JSON.stringify(payrollRows.map(({ ejecutivo_id, faltas, retardos }) => ({ ejecutivo_id, faltas, retardos })))), [
  { ejecutivo_id: "e1", faltas: 1, retardos: 0 },
  { ejecutivo_id: "e2", faltas: 0, retardos: 0 },
]);
assert.deepEqual(JSON.parse(JSON.stringify(payrollRows.map(({ ejecutivo_id, bonos }) => ({ ejecutivo_id, bonos })))), [
  { ejecutivo_id: "e1", bonos: 100 },
  { ejecutivo_id: "e2", bonos: 125.5 },
]);
const archivedPayroll = calls.filter((call) => call.type === "upsert" && call.table === "mov_administrativos").slice(-1)[0].rows;
assert(archivedPayroll.some((row) => row.admin_id === "a-archived"));

$("#seguimiento [data-act='nuevaSem']").click();
for (let i = 0; i < 5; i++) await wait();
assert.equal($('tr th.s3[title="Zzz Baja esta semana"]'), null);
await new Promise((resolve) => setTimeout(resolve, 4100));
assert.equal($("#est").hidden, false);
assert.match($("#est").textContent, /Semana .* creada con el personal vigente/);

$("#seguimiento").innerHTML = "";
window.innerWidth = 390;
failCommentLoad = true;
await window.testViews.asistencia();
await wait();
assert.equal($(".incidence-editor").open, false);
assert.equal(window.document.querySelectorAll(".attendance-table thead th[scope='colgroup']").length, 6);
assert.match($("#comment-target-label").textContent, /migration_comentarios_celda\.sql/);
const unavailableCommentCell = $('tr[data-e="0"][data-a="0"] [data-comment-column="dia:0:au"]');
unavailableCommentCell.click();
assert.equal($("#comment-cell-action").disabled, true);
console.log("Incidencias OK");
