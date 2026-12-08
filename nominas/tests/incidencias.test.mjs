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
};
const calls = [];
const query = (table) => {
  let single = false;
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    upsert: (rows) => { calls.push({ type: "upsert", table, rows }); return builder; },
    maybeSingle: () => { single = true; return builder; },
    then: (resolve, reject) => Promise.resolve({
      data: single ? (data[table]?.[0] ?? null) : (data[table] ?? []),
      error: null,
    }).then(resolve, reject),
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

await window.testViews.movimientos();
assert.equal($('.mov[data-t="e"]'), null);
assert.equal($(".capture-executives"), null);
assert.match($("#main").textContent, /bonos de ejecutivos se capturan desde Asistencia/);
assert.equal(calls.some((call) => call.type === "upsert" && call.table === "mov_ejecutivos"), false);

await window.testViews.asistencia();
await wait();
assert.equal($("#van").classList.contains("ok"), true);
assert.equal($("#falt").classList.contains("wn"), true);
assert.equal($("#est").parentElement.classList.contains("attendance-actions"), true);
assert.equal($(".top").nextElementSibling.classList.contains("attendance-actions"), true);
assert.equal($("#seguimiento [data-act='nuevaSem']").parentElement.classList.contains("attendance-actions"), true);
assert.equal($("#seguimiento [data-act='guardar']").classList.contains("pri"), true);
assert.equal($("#seguimiento [data-act='nomina']").classList.contains("pri"), false);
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
assert.equal(anaRow.querySelector('[data-incidence="retardos"]').closest("label").querySelector("span").textContent, "Retardos");
assert.match($(".incidence-rules p").textContent, /asistencia del día se elige en la tabla superior/i);
assert.equal([...window.document.querySelectorAll("[data-incidence-row]")].filter((row) => !row.hidden).length, 1);
assert.equal($("#incidence-selected-discount").textContent, "-$250");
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
assert.deepEqual(totals(), [1, 1, 1]);
const justifiedDay = anaRow.querySelector('[data-incidence="justificada"][data-d="1"]');
assert.equal(justifiedDay.checked, true);
const anaReason = $('[data-incidence="motivo"][data-ie="0"][data-ia="0"][data-d="1"]');
assert.equal(anaReason.value, "Permiso médico");
assert.equal(anaReason.required, true);
assert.equal(anaReason.closest("[data-incidence-reasons]").hidden, false);
const attendanceDay = $('tr[data-e="0"][data-a="0"] [data-f="a"][data-d="1"]');
attendanceDay.value = "A";
attendanceDay.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(justifiedDay.disabled, true);
assert.equal(anaReason.closest(".incidence-reason-item").hidden, true);
attendanceDay.value = "F";
attendanceDay.dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal(justifiedDay.checked, false);
assert.equal(justifiedDay.disabled, false);
justifiedDay.checked = true;
justifiedDay.dispatchEvent(new window.Event("change", { bubbles: true }));
anaReason.value = "Consulta médica";
anaReason.dispatchEvent(new window.Event("input", { bubbles: true }));
assert.deepEqual(totals(), [1, 1, 1]);

incidenceExecutive.value = "e2";
incidenceExecutive.dispatchEvent(new window.Event("change", { bubbles: true }));
const betoRow = $('[data-incidence-executive="e2"]');
assert.equal(anaRow.hidden, true);
assert.equal(betoRow.hidden, false);
assert.equal([...window.document.querySelectorAll("[data-incidence-row]")].filter((row) => !row.hidden).length, 1);
const betoRetardos = $('[data-incidence="retardos"][data-ie="0"][data-ia="1"][data-d="0"]');
betoRetardos.value = "-1";
betoRetardos.dispatchEvent(new window.Event("input", { bubbles: true }));
$("#seguimiento [data-act='guardar']").click();
await wait();
assert.equal(betoRetardos.getAttribute("aria-invalid"), "true");
assert.equal($(".incidence-card details").open, true);
assert.equal(calls.some((call) => call.type === "upsert" && call.table === "asistencia_registros"), false);
betoRetardos.value = "2";
betoRetardos.dispatchEvent(new window.Event("input", { bubbles: true }));
const betoBonus = $('[data-incidence="bonos"][data-ie="0"][data-ia="1"]');
assert.equal(betoBonus.value, "50");
betoBonus.value = "-1";
betoBonus.dispatchEvent(new window.Event("input", { bubbles: true }));
$("#seguimiento [data-act='guardar']").click();
await wait();
assert.equal(betoBonus.getAttribute("aria-invalid"), "true");
assert.equal(calls.some((call) => call.type === "upsert" && call.table === "asistencia_registros"), false);
betoBonus.value = "125.5";
betoBonus.dispatchEvent(new window.Event("input", { bubbles: true }));
const betoAttendanceDay = $('tr[data-e="0"][data-a="1"] [data-f="a"][data-d="0"]');
betoAttendanceDay.value = "F";
betoAttendanceDay.dispatchEvent(new window.Event("change", { bubbles: true }));
const betoJustified = $('[data-incidence="justificada"][data-ie="0"][data-ia="1"][data-d="0"]');
assert.equal(betoJustified.disabled, false);
betoJustified.checked = true;
betoJustified.dispatchEvent(new window.Event("change", { bubbles: true }));
const betoReason = $('[data-incidence="motivo"][data-ie="0"][data-ia="1"][data-d="0"]');
assert.equal(betoReason.required, true);
$("#seguimiento [data-act='guardar']").click();
await wait();
assert.equal(betoReason.getAttribute("aria-invalid"), "true");
assert.equal(betoReason.closest(".incidence-reason-item").querySelector(".incidence-reason-error").hidden, false);
assert.equal(window.document.activeElement, betoReason);
assert.match($("#est").textContent, /motivo de lunes/i);
assert.equal(calls.some((call) => call.type === "upsert" && call.table === "asistencia_registros"), false);
betoReason.value = "Consulta médica";
betoReason.dispatchEvent(new window.Event("input", { bubbles: true }));
assert.equal(betoReason.getAttribute("aria-invalid"), "false");
assert.equal(betoReason.closest(".incidence-reason-item").querySelector(".incidence-reason-error").hidden, true);
$("#seguimiento [data-act='guardar']").click();
await wait();
const attendanceWrite = calls.find((call) => call.type === "upsert" && call.table === "asistencia_registros");
assert.equal(attendanceWrite.rows[0].dias[1].j, true);
assert.equal(attendanceWrite.rows[0].dias[1].r, 1);
assert.equal(attendanceWrite.rows.find((row) => row.empleado_id === "e1").dias[1].motivo_justificacion, "Consulta médica");
assert.deepEqual(
  JSON.parse(JSON.stringify(attendanceWrite.rows.find((row) => row.empleado_id === "a-archived").dias.map((day) => day.a))),
  ["A", "A", "", "B", "B", "B"],
);
const betoAttendanceWrite = attendanceWrite.rows.find((row) => row.empleado_id === "e2");
assert.equal(betoAttendanceWrite.dias[0].j, true);
assert.equal(betoAttendanceWrite.dias[0].motivo_justificacion, "Consulta médica");
assert.equal(betoAttendanceWrite.dias[0].r, 2);
const bonusWrite = calls.find((call) => call.type === "upsert" && call.table === "mov_ejecutivos");
assert.equal(bonusWrite.rows.find((row) => row.ejecutivo_id === "e2").bonos, 125.5);
assert.equal($("#seguimiento [data-act='guardar']").textContent, "Guardar asistencia");
assert.equal($("#seguimiento [data-act='nomina']").textContent, "Registrar ventas");
assert.match($("#est").textContent, /Asistencia, incidencias, retardos y bonos guardados/);
assert($("#est").classList.contains("saved"));
assert.equal($("#est").classList.contains("status-expired"), false);

$("#seguimiento [data-act='nomina']").click();
await wait();
const payrollRows = calls.filter((call) => call.type === "upsert" && call.table === "mov_ejecutivos").slice(-1)[0].rows;
const archivedAdminSales = calls.filter((call) => call.type === "upsert" && call.table === "mov_administrativos").slice(-1)[0].rows;
assert.equal(archivedAdminSales.find((row) => row.admin_id === "a-archived").ventas, 5);
assert.deepEqual(JSON.parse(JSON.stringify(payrollRows.map(({ ejecutivo_id, faltas, retardos }) => ({ ejecutivo_id, faltas, retardos })))), [
  { ejecutivo_id: "e1", faltas: 1, retardos: 1 },
  { ejecutivo_id: "e2", faltas: 0, retardos: 2 },
]);
assert.deepEqual(JSON.parse(JSON.stringify(payrollRows.map(({ ejecutivo_id, bonos }) => ({ ejecutivo_id, bonos })))), [
  { ejecutivo_id: "e1", bonos: 100 },
  { ejecutivo_id: "e2", bonos: 125.5 },
]);
assert.match($("#est").textContent, /Ventas e incidencias registradas en nómina/);
assert($("#est").classList.contains("saved"));
const archivedPayroll = calls.filter((call) => call.type === "upsert" && call.table === "mov_administrativos").slice(-1)[0].rows;
assert(archivedPayroll.some((row) => row.admin_id === "a-archived"));

failNextPeriod = true;
$("#seguimiento [data-act='nomina']").click();
await wait();
assert.match($("#est").textContent, /No se pudieron registrar las ventas en nómina: Fallo de prueba/);
assert($("#est").classList.contains("error"));
assert.equal($("#seguimiento [data-act='nomina']").textContent, "Registrar ventas");
assert.equal($("#seguimiento [data-act='nomina']").getAttribute("aria-busy"), null);

const attendanceWritesBeforeRace = calls.filter((call) => call.type === "upsert" && call.table === "asistencia_registros").length;
delayNextPeriod = true;
$("#seguimiento [data-act='guardar']").click();
await wait();
assert.equal(typeof releaseDelayedPeriod, "function");
assert.equal($("#seguimiento [data-act='guardar']").textContent, "Guardando...");
assert.equal($("#seguimiento [data-act='guardar']").disabled, true);
assert.equal($("#seguimiento [data-act='guardar']").getAttribute("aria-busy"), "true");
assert.match($("#est").textContent, /Guardando asistencia/);
assert($("#est").classList.contains("pending"));
$("#sem").value = previousWeek;
$("#sem").dispatchEvent(new window.Event("change", { bubbles: true }));
assert.equal($("#sem").value, previousWeek);
releaseDelayedPeriod();
for (let i = 0; i < 5; i++) await wait();
assert.equal($("#seguimiento [data-act='guardar']").textContent, "Guardar asistencia");
assert.equal($("#seguimiento [data-act='guardar']").getAttribute("aria-busy"), null);
const raceWrite = calls.filter((call) => call.type === "upsert" && call.table === "asistencia_registros")[attendanceWritesBeforeRace];
assert(raceWrite.rows.length > 0);
assert(raceWrite.rows.every((row) => row.semana_inicio === week));

$("#seguimiento [data-act='nuevaSem']").click();
for (let i = 0; i < 5; i++) await wait();
assert.equal($('tr th.s3[title="Zzz Baja esta semana"]'), null);
await new Promise((resolve) => setTimeout(resolve, 4100));
assert($("#est").classList.contains("status-expired"));
assert.match($("#est").textContent, /Semana .* creada con el personal vigente/);

$("#seguimiento").innerHTML = "";
window.innerWidth = 390;
await window.testViews.asistencia();
await wait();
assert.equal($(".incidence-editor").open, false);
assert.equal($(".attendance-actions").previousElementSibling.classList.contains("top"), true);
assert.equal(window.document.querySelectorAll(".attendance-table thead th[scope='colgroup']").length, 6);
console.log("Incidencias OK");
