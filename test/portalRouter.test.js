import assert from "node:assert/strict";
import test from "node:test";
import { portalPathForView, resolvePortalRoute } from "../src/router/portalRouter.js";

test("resolves every static portal route", () => {
  const routes = [
    ["/", "inicio"],
    ["/pacientes", "pacientes"],
    ["/planes", "planes"],
    ["/recetas", "recetas"],
    ["/ejercicios", "ejercicios"],
    ["/conflictos", "conflictos"]
  ];

  for (const [pathname, view] of routes) {
    assert.deepEqual(resolvePortalRoute(pathname), {
      view,
      patientId: null,
      notFound: false
    });
  }
});

test("resolves and builds patient routes with encoded IDs", () => {
  assert.deepEqual(resolvePortalRoute("/pacientes/paciente%201"), {
    view: "pacienteDetalle",
    patientId: "paciente 1",
    notFound: false
  });
  assert.equal(portalPathForView("pacienteDetalle", "paciente 1"), "/pacientes/paciente%201");
});

test("marks unknown and malformed routes as not found", () => {
  assert.equal(resolvePortalRoute("/ruta-inexistente").notFound, true);
  assert.equal(resolvePortalRoute("/pacientes/%E0%A4%A").notFound, true);
});
