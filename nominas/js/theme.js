(() => {
  const root = document.documentElement;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  const storedTheme = localStorage.getItem("theme");
  const initialTheme =
    storedTheme === "light" || storedTheme === "dark"
      ? storedTheme
      : matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark";

  const applyTheme = (theme, persist = false) => {
    root.dataset.theme = theme;
    if (persist) localStorage.setItem("theme", theme);
    metaTheme?.setAttribute("content", theme === "dark" ? "#202124" : "#ffffff");
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      const icon = button.querySelector(".material-symbols-rounded");
      const label =
        theme === "dark" ? "Cambiar al tema claro" : "Cambiar al tema oscuro";
      if (icon) icon.textContent = theme === "dark" ? "light_mode" : "dark_mode";
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(theme === "dark"));
      button.setAttribute("title", label);
    });
  };

  applyTheme(initialTheme);

  document.addEventListener("DOMContentLoaded", () => {
    applyTheme(root.dataset.theme);
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      button.addEventListener("click", () => {
        applyTheme(root.dataset.theme === "dark" ? "light" : "dark", true);
      });
    });
  });
})();
