const $ = (s) => document.querySelector(s);
const MSG = {
  cfg: "Falta configurar js/config.js (URL y clave anon de Supabase).",
  auth: "No se pudo validar la sesión. Inicia sesión de nuevo.",
  storage: "El navegador bloqueó el inicio de sesión. Habilita el almacenamiento de sesión e inténtalo de nuevo.",
};
$("#lerr").textContent =
  MSG[new URLSearchParams(location.search).get("e")] || "";
$("#lform").onsubmit = async (e) => {
  e.preventDefault();
  $("#lerr").textContent = "";
  if (!sb) {
    $("#lerr").textContent = MSG.cfg;
    return;
  }
  const submit = $("#lform button[type=submit]");
  if (submit.disabled) return;
  const submitText = submit.textContent;
  submit.disabled = true;
  submit.textContent = "Ingresando…";
  let result;
  try {
    const identifier = $("#identifier").value.trim();
    const password = $("#pass").value;
    if (identifier.includes("@")) {
      result = await sb.auth.signInWithPassword({
        email: identifier,
        password,
      });
    } else {
      const { data, error } = await sb.functions.invoke(
        "iniciar-sesion-usuario",
        { body: { usuario: identifier, password } },
      );
      if (error || data?.error || !data?.session) {
        $("#lerr").textContent = "Usuario o contraseña incorrectos.";
        return;
      }
      result = await sb.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
    }
  } catch (error) {
    console.error("Error al iniciar sesión:", error);
    $("#lerr").textContent =
      "No se pudo conectar con el servicio de inicio de sesión. Intenta de nuevo.";
    return;
  } finally {
    submit.disabled = false;
    submit.textContent = submitText;
  }
  const { error } = result;
  if (error)
    $("#lerr").textContent = error.message.includes("Invalid")
      ? "Correo o contraseña incorrectos."
      : error.message;
  else {
    try {
      sessionStorage.setItem("nominas-login-pending", "1");
    } catch (error) {
      console.error("No se pudo preparar el inicio de sesión:", error);
      $("#lerr").textContent = MSG.storage;
      return;
    }
    location.replace("index.html");
  }
};
