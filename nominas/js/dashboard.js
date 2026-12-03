V.dashboard = async () => {
  const { nom, rows, act, ventas } = await periodData();
  const e = sum(rows, "EJECUTIVO"),
    a = sum(rows, "ADMIN");
  const ne = act ? act.ej : rows.filter((r) => r.tipo === "EJECUTIVO").length,
    na = act ? act.ad : rows.filter((r) => r.tipo === "ADMIN").length;
  const renderGroup = (title, kind, metrics) =>
    `<section class="dashboard-section dashboard-section--${kind}"><h2>${title}</h2><div class="dashboard-grid">${metrics
      .map(
        ([label, value, featured = false]) =>
          `<article class="card stat dashboard-stat${featured ? " dashboard-stat--featured" : ""}"><span>${label}</span><b>${value}</b></article>`,
      )
      .join("")}</div></section>`;
  $("#main").innerHTML =
    weekBar() +
    `${nom ? '<p class="muted">N\u00f3mina generada</p>' : ""}` +
    renderGroup(act ? "Personal activo" : "Personal en n\u00f3mina", "people", [
      ["Ejecutivos", ne],
      ["Administrativos", na],
    ]) +
    renderGroup("Ventas de la semana", "sales", [
      ["Ventas de ejecutivos", ventas.ejecutivos],
      ["Ventas administrativas", ventas.administrativos],
      ["Ventas totales", ventas.ejecutivos + ventas.administrativos, true],
    ]) +
    renderGroup("N\u00f3mina de la semana", "payroll", [
      ["Pago a ejecutivos", mxn(e.p)],
      ["Pago a administrativos", mxn(a.p)],
      ["Total de n\u00f3mina", mxn(e.p + a.p), true],
    ]);
  bindWeek();
};
