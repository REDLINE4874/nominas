const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const normalizarNombre = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("es-MX");
const crearNombreVisible = (nombres) => {
  const frecuenciaNombres = new Map();
  nombres.forEach((nombre) => {
    const first = normalizarNombre(nombre).split(/\s+/)[0];
    if (first) frecuenciaNombres.set(first, (frecuenciaNombres.get(first) || 0) + 1);
  });
  return (nombre) => {
    const partes = String(nombre || "").trim().split(/\s+/).filter(Boolean);
    const first = normalizarNombre(partes[0]);
    return frecuenciaNombres.get(first) > 1 && partes.length > 1
      ? `${partes[0]} ${partes[1]}`
      : (partes[0] || "");
  };
};
const dropdownMarkup = (id, options, selected = "", disabled = false) => {
  const current = options.find(([value]) => value === selected) || options[0];
  return `<div class="custom-dropdown" data-dropdown><input type="hidden" id="${id}" value="${esc(current?.[0] ?? "")}"><button type="button" class="dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" ${disabled ? "disabled" : ""}><span class="dropdown-label">${esc(current?.[1] ?? "")}</span><span class="material-symbols-rounded dropdown-caret" aria-hidden="true">expand_more</span></button><div class="dropdown-menu" role="listbox" hidden>${options.map(([value, label]) => `<button type="button" class="dropdown-option${value === current?.[0] ? " selected" : ""}" role="option" aria-selected="${value === current?.[0]}" data-value="${esc(value)}"><span class="dropdown-option-label">${esc(label)}</span><span class="material-symbols-rounded dropdown-selected-icon" aria-hidden="true">check</span></button>`).join("")}</div></div>`;
};
const initDropdowns = (root = document) => {
  root.querySelectorAll("[data-dropdown]").forEach((dropdown) => {
    const value = dropdown.querySelector('input[type="hidden"]'),
      trigger = dropdown.querySelector(".dropdown-trigger"),
      label = dropdown.querySelector(".dropdown-label"),
      menu = dropdown.querySelector(".dropdown-menu");
    if (!value || !trigger || !menu || dropdown.dataset.ready) return;
    dropdown.dataset.ready = "true";
    const setOpen = (open) => {
      menu.hidden = !open;
      if (open && dropdown.closest(".attendance-cell")) {
        const triggerRect = trigger.getBoundingClientRect();
        const menuRect = menu.getBoundingClientRect();
        const menuWidth = menuRect.width;
        const menuHeight = menuRect.height;
        const gap = 6;
        const opensLeft = window.innerWidth - triggerRect.right < menuWidth + gap;
        const centeredTop = triggerRect.top + (triggerRect.height - menuHeight) / 2;
        menu.classList.toggle("opens-left", opensLeft);
        menu.classList.toggle("align-top", centeredTop < 8);
        menu.classList.toggle("align-bottom", centeredTop + menuHeight > window.innerHeight - 8);
      }
      trigger.setAttribute("aria-expanded", String(open));
      dropdown.classList.toggle("is-open", open);
      dropdown.closest("td")?.classList.toggle("dropdown-cell-open", open);
    };
    const close = () => setOpen(false);
    trigger.onclick = () => {
      document.querySelectorAll("[data-dropdown]").forEach((other) => {
        if (other === dropdown) return;
        const otherMenu = other.querySelector(".dropdown-menu");
        const otherTrigger = other.querySelector(".dropdown-trigger");
        if (otherMenu && otherTrigger) {
          otherMenu.hidden = true;
          otherTrigger.setAttribute("aria-expanded", "false");
          other.classList.remove("is-open");
          other.closest("td")?.classList.remove("dropdown-cell-open");
        }
      });
      setOpen(menu.hidden);
    };
    menu.querySelectorAll("[data-value]").forEach((option) => {
      option.onclick = () => {
        value.value = option.dataset.value;
        label.textContent = option.dataset.shortLabel || option.textContent;
        if (trigger.dataset.labelPrefix) trigger.setAttribute("aria-label", `${trigger.dataset.labelPrefix}: ${option.textContent.trim()}`);
        menu.querySelectorAll("[data-value]").forEach((item) => {
          item.classList.toggle("selected", item === option);
          item.setAttribute("aria-selected", String(item === option));
        });
        close();
        value.dispatchEvent(new Event("change", { bubbles: true }));
      };
    });
    trigger.disabled = value.disabled;
    trigger.onkeydown = (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setOpen(true);
        menu.querySelector("[data-value]")?.focus();
      }
    };
    menu.onkeydown = (event) => {
      if (event.key === "Escape") {
        close();
        trigger.focus();
      }
    };
  });
};
document.addEventListener("click", (event) => {
  if (event.target.closest("[data-dropdown]")) return;
  document.querySelectorAll("[data-dropdown]").forEach((dropdown) => {
    const menu = dropdown.querySelector(".dropdown-menu"), trigger = dropdown.querySelector(".dropdown-trigger");
    if (menu && trigger) {
      menu.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      dropdown.classList.remove("is-open");
      dropdown.closest("td")?.classList.remove("dropdown-cell-open");
    }
  });
});
const mxn = (n) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n || 0);
const mxnWhole = mxn;
const pad = (n) => String(n).padStart(2, "0"),
  fmt = (d) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monday = (s) => {
  const d = new Date(s + "T00:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return fmt(d);
};
const lastClosedWeek = () => {
  const d = new Date(monday(fmt(new Date())) + "T00:00:00");
  d.setDate(d.getDate() - 7);
  return fmt(d);
};
const S = {
  week: lastClosedWeek(),
  pid: null,
  rol: null,
  authenticated: false,
  view: ["dashboard", "nomina", "movimientos", "personal", "historial", "asistencia"].includes(new URLSearchParams(location.search).get("view"))
    ? new URLSearchParams(location.search).get("view")
    : "nomina",
};
const toast = (m, err) => {
  const t = $("#toast");
  t.textContent = m;
  t.className = "show" + (err ? " err" : "");
  setTimeout(() => (t.className = ""), 3500);
};
const q = async (p) => {
  const { data, error } = await p;
  if (error) throw error;
  return data;
};
const run =
  (f) =>
  async (...a) => {
    try {
      await f(...a);
    } catch (e) {
      toast(e.message || "Error", true);
    }
  };
const isAdmin = () => S.authenticated;
const canManageStaff = () => S.authenticated;
const online = () => {
  $("#net").textContent = navigator.onLine ? "En línea" : "Sin conexión";
  $("#net").className = navigator.onLine ? "" : "off";
};
addEventListener("online", online);
addEventListener("offline", online);
online();
