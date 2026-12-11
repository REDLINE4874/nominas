// Solo vista previa. El cálculo definitivo lo hace la función SQL calc_ejecutivo.
const esSoloVentas = (nombre) => String(nombre || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-MX").split(/\s+/)[0] === "luis";
const DIAS_LABORALES_SEMANA = 6;
const prorratearSalario = (salario, diasBaja = 0) => {
  const bajas = Math.min(DIAS_LABORALES_SEMANA, Math.max(0, Math.trunc(Number(diasBaja) || 0)));
  return Math.round((Number(salario) || 0) * (DIAS_LABORALES_SEMANA - bajas) / DIAS_LABORALES_SEMANA * 100) / 100;
};
const resumenIncidencias = (dias = []) => dias.reduce((resumen, dia) => {
  if (dia.a === "F") {
    if (dia.j === true) resumen.justificadas++;
    else resumen.faltas++;
  }
  if (dia.a === "A" && Number(dia.r) > 0) resumen.retardos++;
  return resumen;
}, { faltas: 0, justificadas: 0, retardos: 0 });
const tarifaBase = (v) =>
  v >= 10 ? 350 : v >= 8 ? 200 : v >= 6 ? 150 : v >= 3 ? 100 : v >= 1 ? 50 : 0;
function calcEjecutivo({
  esquema,
  horario,
  ventas = 0,
  bonos = 0,
  faltas = 0,
  retardos = 0,
  nombre = "",
  diasBaja = 0,
}) {
  if (esSoloVentas(nombre)) return { salario: 0, tarifa: 0, comision: 0, descuentos: 0, excedente: 0, pago: 0 };
  const salario = prorratearSalario(esquema === "BASE" ? (horario === "9-4" ? 1600 : 1300) : 0, diasBaja);
  const tarifa = esquema === "COMISIONISTA" ? 400 : tarifaBase(ventas);
  const comision = ventas * tarifa,
    descuentos = faltas * 200 + retardos * 50,
    pos = salario + comision + bonos;
  return {
    salario,
    tarifa,
    comision,
    descuentos,
    excedente: Math.max(0, descuentos - pos),
    pago: Math.max(0, pos - descuentos),
  };
}
const calcAdmin = ({ nombre = "", ventas = 0, salario_base = 0, bonos = 0, diasBaja = 0 }) => {
  if (esSoloVentas(nombre)) return { salario: 0, tarifa: 0, comision: 0, pago: 0 };
  const salario = prorratearSalario(salario_base, diasBaja);
  return {
    salario,
    tarifa: 400,
    comision: ventas * 400,
    pago: salario + bonos + ventas * 400,
  };
};
if (typeof module !== "undefined")
  module.exports = { calcEjecutivo, calcAdmin, esSoloVentas, resumenIncidencias };
