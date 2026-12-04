(async () => {
  const out = (e) => location.replace("login.html" + (e ? "?e=" + e : ""));
  if (!sb) return out("cfg");
  let loginPending = false;
  try {
    loginPending = sessionStorage.getItem("nominas-login-pending") === "1";
    sessionStorage.removeItem("nominas-login-pending");
  } catch (error) {
    console.error("No se pudo validar el acceso a la app:", error);
    return out("storage");
  }
  if (!loginPending) return out();
  let session;
  try {
    const { data, error } = await sb.auth.getSession();
    if (error) {
      console.error("No se pudo validar la sesión:", error);
      return out("auth");
    }
    session = data.session;
  } catch (error) {
    console.error("No se pudo validar la sesión:", error);
    return out("auth");
  }
  if (!session) return out();
  S.authenticated = true;
  S.rol = "administrador";
  $("#logout").onclick = async () => {
    await sb.auth.signOut();
    out();
  };
  sb.auth.onAuthStateChange((e) => {
    if (e === "SIGNED_OUT") out();
  });
  try {
    $("#app").hidden = false;
    go(S.view);
  } catch (e) {
    toast(e.message, true);
  }
})();
