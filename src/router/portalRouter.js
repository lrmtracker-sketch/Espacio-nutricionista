const VIEW_PATHS = Object.freeze({
  inicio: "/",
  pacientes: "/pacientes",
  planes: "/planes",
  recetas: "/recetas",
  ejercicios: "/ejercicios",
  conflictos: "/conflictos"
});

export function resolvePortalRoute(pathname) {
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const staticRoute = Object.entries(VIEW_PATHS).find(([, path]) => path === normalizedPath);
  if (staticRoute) return { view: staticRoute[0], patientId: null, notFound: false };
  if (normalizedPath === "/portal.html") {
    return { view: "inicio", patientId: null, notFound: false, legacyPath: true };
  }

  const patientMatch = normalizedPath.match(/^\/pacientes\/([^/]+)$/);
  if (patientMatch) {
    try {
      const patientId = decodeURIComponent(patientMatch[1]);
      if (patientId && !patientId.includes("/")) {
        return { view: "pacienteDetalle", patientId, notFound: false };
      }
    } catch {
      return { view: null, patientId: null, notFound: true };
    }
  }

  return { view: null, patientId: null, notFound: true };
}

export function portalPathForView(view, patientId = "") {
  if (view === "pacienteDetalle") {
    if (!patientId) throw new Error("Se requiere el ID del paciente para construir su ruta.");
    return `/pacientes/${encodeURIComponent(patientId)}`;
  }

  const path = VIEW_PATHS[view];
  if (!path) throw new Error(`Vista sin ruta: ${view}`);
  return path;
}
