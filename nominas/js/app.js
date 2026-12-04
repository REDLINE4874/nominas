const sidebarToggle = document.querySelector("#sidebar-toggle");
const mobileMenu = document.querySelector("#mobile-menu");
const mobileMenuToggle = document.querySelector("#mobile-menu-toggle");
const closeMobileMenu = () => {
  if (mobileMenu?.open) mobileMenu.close();
};
mobileMenuToggle?.addEventListener("click", () => {
  if (!mobileMenu || mobileMenu.open) return;
  mobileMenu.showModal();
  mobileMenuToggle.setAttribute("aria-expanded", "true");
  document.querySelector("#mobile-menu-close")?.focus();
});
document.querySelector("#mobile-menu-close")?.addEventListener("click", closeMobileMenu);
mobileMenu?.addEventListener("close", () => {
  mobileMenuToggle?.setAttribute("aria-expanded", "false");
  if (window.innerWidth <= 899) mobileMenuToggle?.focus();
});
mobileMenu?.addEventListener("click", (event) => {
  if (event.target === mobileMenu) closeMobileMenu();
});
document.querySelector("#mobile-menu-logout")?.addEventListener("click", () => {
  closeMobileMenu();
  document.querySelector("#logout")?.click();
});
window.addEventListener("resize", () => {
  if (window.innerWidth > 899) closeMobileMenu();
});
const setSidebarCompact = (compact) => {
  document.querySelector("#app").classList.toggle("sidebar-compact", compact);
  sidebarToggle?.setAttribute("aria-expanded", String(!compact));
  sidebarToggle?.setAttribute("aria-label", compact ? "Expandir barra lateral" : "Compactar barra lateral");
  sidebarToggle?.setAttribute("title", compact ? "Expandir barra lateral" : "Compactar barra lateral");
  const icon = sidebarToggle?.querySelector(".material-symbols-rounded");
  if (icon) icon.textContent = compact ? "left_panel_open" : "left_panel_close";
};
// La navegación ahora ocupa la barra superior; no se conserva el modo compacto lateral.
setSidebarCompact(false);
localStorage.setItem("sidebar-compact", "false");
sidebarToggle?.addEventListener("click", () => {
  const compact = !document.querySelector("#app").classList.contains("sidebar-compact");
  setSidebarCompact(compact);
  localStorage.setItem("sidebar-compact", String(compact));
});
document
  .querySelectorAll("[data-v]")
  .forEach((b) => (b.onclick = () => {
    closeMobileMenu();
    go(b.dataset.v);
  }));
const go = run(async (v) => {
  S.view = v;
  $("#app").classList.toggle("attendance-app", v === "asistencia");
  $("#main").classList.toggle("attendance-page", v === "asistencia");
  $("#main").classList.toggle("capture-page", v === "movimientos");
  $("#main").classList.toggle("payroll-page", v === "nomina");
  $("#main").classList.toggle("history-page", v === "historial");
  document
    .querySelectorAll("[data-v]")
    .forEach((b) => {
      const current = b.dataset.v === v;
      b.classList.toggle("on", current);
      if (current) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
  $("#main").innerHTML = '<p class="muted">Cargando…</p>';
  await V[v]();
});
const weekLabel = (weekStart) => {
  const start = new Date(weekStart + "T00:00:00"), end = new Date(start);
  end.setDate(end.getDate() + 6);
  const options = { day: "numeric", month: "short" };
  return `${start.toLocaleDateString("es-MX", options)} - ${end.toLocaleDateString("es-MX", { ...options, year: "numeric" })}`;
};
const weekBar = () =>
  `<div class="card week-picker ${S.view === "nomina" ? "payroll-week-sticky" : S.view === "movimientos" ? "capture-week-sticky" : ""}"><button type="button" class="week-arrow" id="wkprev" aria-label="Semana anterior"><span class="material-symbols-rounded" aria-hidden="true">arrow_back</span></button><div class="week-current"><span>SEMANA DE PRODUCCI&Oacute;N</span><b>${weekLabel(S.week)}</b></div><button type="button" class="week-today" id="wktoday">Semana Actual</button><button type="button" class="week-arrow" id="wknext" aria-label="Semana siguiente" ${S.week >= lastClosedWeek() ? "disabled" : ""}><span class="material-symbols-rounded" aria-hidden="true">arrow_forward</span></button></div>`;
const bindWeek = () => {
  const shiftWeek = (amount) => {
    const d = new Date(S.week + "T00:00:00");
    d.setDate(d.getDate() + amount * 7);
    const target = fmt(d);
    if (target > lastClosedWeek()) return;
    S.week = target;
    go(S.view);
  };
  $("#wkprev").onclick = () => shiftWeek(-1);
  $("#wknext").onclick = () => shiftWeek(1);
  $("#wktoday").onclick = () => {
    S.week = lastClosedWeek();
    go(S.view);
  };
};
const setPid = async () => {
  S.pid = await q(sb.rpc("get_periodo", { p_fecha: S.week }));
};
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload());
  navigator.serviceWorker.register("service-worker.js").then((registration) => registration.update());
}
