async function prepararAsistenciaPersona(persona, target) {
  const primerNombre = persona.nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es-MX").split(/\s+/)[0];
  if (primerNombre === "alma") return 0;
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  if (new Date().getDay() === 0) monday.setDate(monday.getDate() + 7);
  const desde = fmt(monday);
  const semanas = await q(sb.from("asistencia_semanas").select("inicio,meta").gte("inicio", desde).order("inicio"));
  if (!semanas.some((semana) => semana.inicio === desde)) {
    const ultima = await q(sb.from("asistencia_semanas").select("meta").order("inicio", { ascending: false }).limit(1));
    await q(sb.from("asistencia_semanas").upsert({ inicio: desde, meta: ultima[0]?.meta ?? 30 }, { onConflict: "inicio" }));
    semanas.unshift({ inicio: desde });
  }
  const tipo = target === "ejecutivos" ? "EJECUTIVO" : "ADMIN";
  const equipo = tipo === "EJECUTIVO" ? "EJECUTIVOS" : "ADMINISTRATIVOS";
  const anteriores = await q(sb.from("asistencia_registros").select("semana_inicio,equipo,dias").eq("tipo", tipo).eq("empleado_id", persona.id).gte("semana_inicio", desde));
  const byWeek = new Map(anteriores.map((row) => [row.semana_inicio, row]));
  const registros = semanas.map(({ inicio }) => {
    const anterior = byWeek.get(inicio);
    return {
      semana_inicio: inicio, tipo, empleado_id: persona.id,
      nombre: persona.nombre, usuario: persona.usuario || "", rfc: persona.rfc || "",
      equipo: anterior?.equipo || equipo,
      dias: anterior?.dias || Array.from({ length: 6 }, () => ({ a: "", u: "", p: "" })),
    };
  });
  if (registros.length) await q(sb.from("asistencia_registros").upsert(registros, { onConflict: "semana_inicio,tipo,empleado_id" }));
  return registros.length;
}

V.personal = async () => {
  const [ej, ad] = await Promise.all([
    q(sb.from("ejecutivos").select("*").order("nombre")),
    q(sb.from("administrativos").select("*").order("nombre")),
  ]);
  const rows = [
    ...ej.map((r) => ({ ...r, _table: "ejecutivos", _role: "EJECUTIVO" })),
    ...ad.map((r) => ({ ...r, _table: "administrativos", _role: "ADMIN" })),
  ].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const draw = () => {
    const term = $("#qs").value.trim().toLocaleLowerCase("es"),
      filter = $("#qf").value;
    const list = rows.filter((r) => {
      if (!r.nombre.toLocaleLowerCase("es").includes(term)) return false;
      if (filter === "inactivo") return !r.activo;
      if (filter === "activo") return r.activo;
      if (filter === "ADMIN" || filter === "EJECUTIVO") return r._role === filter;
      if (filter === "BASE" || filter === "COMISIONISTA") return r.esquema === filter;
      return true;
    });
    $("#lst").innerHTML = list.length
      ? list.map((r) => {
          const category = r._role === "ADMIN"
            ? "Administrativo"
            : `${r.esquema}${r.horario ? ` · ${r.horario === "9-3" ? "9:00–3:00" : "9:00–4:00"}` : ""}`;
          return `<div class="card item"><div><b>${esc(r.nombre)}</b> ${r.activo ? "" : '<span class="tag warn">inactivo</span>'}<br><span class="muted">${category}</span></div>${canManageStaff() ? `<div class="btns"><button class="btn" data-edit="${r.id}" data-table="${r._table}">Editar</button><button class="btn" data-toggle="${r.id}" data-table="${r._table}">${r.activo ? "Dar de baja" : "Reactivar"}</button></div>` : ""}</div>`;
        }).join("")
      : '<p class="muted">No se encontraron empleados.</p>';

    document.querySelectorAll("[data-edit]").forEach((button) => {
      button.onclick = () => form(rows.find((r) => r.id === button.dataset.edit && r._table === button.dataset.table));
    });
    document.querySelectorAll("[data-toggle]").forEach((button) => {
      button.onclick = run(async () => {
        const r = rows.find((x) => x.id === button.dataset.toggle && x._table === button.dataset.table);
        await q(sb.rpc("archivar_personal", {
          p_tipo: r._role,
          p_id: r.id,
          p_fecha: fmt(new Date()),
        }));
        toast("Personal retirado; sus asistencias y nóminas pasadas se conservaron");
        go("personal");
      });
    });
  };

  const form = (r = null) => {
    const role = r?._role || "EJECUTIVO";
    $("#dlg").innerHTML = `<form method="dialog" id="df"><h3>${r ? "Editar empleado" : "Dar de alta empleado"}</h3><label>Nombre completo<input id="fn" required maxlength="120" value="${esc(r?.nombre || "")}"></label><label>Usuario<input id="fuser" required maxlength="80" value="${esc(r?.usuario || "")}"></label><label>RFC<input id="frfc" required maxlength="32" value="${esc(r?.rfc || "")}"></label><div class="field"><span class="field-label">Rol del empleado</span>${dropdownMarkup("fr", [["EJECUTIVO", "Ejecutivo"], ["ADMIN", "Administrativo"]], role, Boolean(r))}</div><div id="efields"><div class="field"><span class="field-label">Esquema de pago</span>${dropdownMarkup("fe", [["BASE", "Sueldo base"], ["COMISIONISTA", "Comisionista"]], r?.esquema || "BASE")}</div><div class="field" id="fhl"><span class="field-label">Turno</span>${dropdownMarkup("fh", [["9-3", "9:00 a 3:00"], ["9-4", "9:00 a 4:00"]], r?.horario || "9-3")}</div></div>${r ? '<p class="muted">El rol se conserva para mantener el historial de nómina.</p>' : ""}<div class="btns"><button type="button" class="btn" id="dc">Cancelar</button><button class="btn pri">Guardar empleado</button></div></form>`;
    initDropdowns($("#dlg"));
    const showRoleFields = () => {
      const isExecutive = $("#fr").value === "EJECUTIVO";
      $("#efields").hidden = !isExecutive;
      $("#fhl").hidden = !isExecutive || $("#fe").value !== "BASE";
    };
    $("#fr").onchange = showRoleFields;
    $("#fe").onchange = showRoleFields;
    showRoleFields();
    $("#dc").onclick = () => $("#dlg").close();
    $("#df").onsubmit = run(async (event) => {
      event.preventDefault();
      const target = r?._table || ($("#fr").value === "ADMIN" ? "administrativos" : "ejecutivos");
      const payload = { nombre: $("#fn").value.trim(), usuario: $("#fuser").value.trim(), rfc: $("#frfc").value.trim().toLocaleUpperCase("es-MX") };
      if (target === "ejecutivos") {
        payload.esquema = $("#fe").value;
        payload.horario = payload.esquema === "BASE" ? $("#fh").value : null;
      }
      const request = r
        ? sb.from(target).update(payload).eq("id", r.id).select("id,nombre,usuario,rfc,created_at").single()
        : sb.from(target).insert(payload).select("id,nombre,usuario,rfc,created_at").single();
      const persona = await q(request);
      let semanasPreparadas = 0;
      let errorAsistencia = "";
      try {
        semanasPreparadas = await prepararAsistenciaPersona(persona, target);
      } catch (error) {
        errorAsistencia = error.message || "No se pudo sincronizar la asistencia";
      }
      $("#dlg").close();
      toast(semanasPreparadas
        ? `${r ? "Empleado actualizado" : "Empleado dado de alta"}; asistencia actualizada desde esta semana (${semanasPreparadas})`
        : (r ? "Empleado actualizado" : "Empleado dado de alta"));
      if (errorAsistencia) toast(`No se pudo sincronizar asistencia: ${errorAsistencia}`, true);
      go("personal");
    });
    $("#dlg").showModal();
  };

  $("#main").innerHTML = `<div class="card row staff-filters"><input id="qs" placeholder="Buscar por nombre" type="search">${dropdownMarkup("qf", [["", "Todos los roles"], ["EJECUTIVO", "Ejecutivos"], ["BASE", "Sueldo base"], ["COMISIONISTA", "Comisionistas"], ["ADMIN", "Administrativos"], ["activo", "Activos"], ["inactivo", "Inactivos"]])}${canManageStaff() ? '<button class="btn pri" id="nw">Dar de alta empleado</button>' : ""}</div><div id="lst"></div>`;
  initDropdowns($("#main"));
  $("#qs").oninput = draw;
  $("#qf").onchange = draw;
  if ($("#nw")) $("#nw").onclick = () => form();
  draw();
};
V.ejecutivos = V.personal;
V.administrativos = V.personal;
