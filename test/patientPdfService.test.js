import test from "node:test";
import assert from "node:assert/strict";
import {
  resolvePatientAssignmentsAtDate,
  resolvePatientPlanAssignments
} from "../src/services/patientPdfService.js";

test("PDF resolver includes only current assignments and resolves snapshot references", () => {
  const plans = resolvePatientPlanAssignments("patient-1", [
    {
      patientId: "patient-1",
      status: "current",
      type: "nutrition",
      effectiveFrom: "2026-01-01",
      templateVersion: 2,
      planSnapshot: {
        type: "nutrition",
        name: "Nutrición",
        recommendations: "Hidratarse",
        meals: [{
          id: "meal-1",
          name: "Desayuno",
          order: 2,
          recipeIds: ["recipe-1", "missing-recipe"]
        }]
      }
    },
    {
      patientId: "patient-1",
      status: "ended",
      type: "training",
      planSnapshot: { type: "training", name: "Histórico", activities: [] }
    },
    {
      patientId: "patient-1",
      status: "current",
      type: "training",
      effectiveFrom: "2026-02-01",
      planSnapshot: {
        type: "training",
        name: "Movimiento",
        activities: [
          { activityId: "missing-exercise", order: 2 },
          { activityId: "exercise-1", order: 1, schedule: "Diario" }
        ]
      }
    },
    {
      patientId: "patient-2",
      status: "current",
      type: "nutrition",
      planSnapshot: { type: "nutrition", name: "Otro paciente", meals: [] }
    }
  ], [
    { id: "recipe-1", name: "Avena", ingredients: "Avena" }
  ], [
    { id: "exercise-1", name: "Caminata", frequency: "3 veces por semana", notes: "Ritmo moderado" }
  ]);

  assert.deepEqual(plans.map(plan => plan.type), ["nutrition", "training"]);
  assert.equal(plans[0].meals[0].recipes[0].name, "Avena");
  assert.equal(plans[0].meals[0].recipes[1].name, "elemento no disponible");
  assert.deepEqual(plans[1].activities.map(activity => activity.name), [
    "Caminata",
    "elemento no disponible"
  ]);
  assert.equal(plans[1].activities[0].schedule, "Diario");
});

test("appointment plan lookup honors effective dates and favors the successor at a transition date", () => {
  const assignments = [
    {
      id: "previous",
      patientId: "patient-1",
      type: "nutrition",
      status: "ended",
      effectiveFrom: "2026-01-01",
      effectiveTo: "2026-02-01",
      assignedAt: 1
    },
    {
      id: "successor",
      patientId: "patient-1",
      type: "nutrition",
      status: "current",
      effectiveFrom: "2026-02-01",
      assignedAt: 2
    }
  ];

  assert.equal(resolvePatientAssignmentsAtDate("patient-1", "2026-01-31", assignments)[0].id, "previous");
  assert.equal(resolvePatientAssignmentsAtDate("patient-1", "2026-02-01", assignments)[0].id, "successor");
  assert.equal(resolvePatientAssignmentsAtDate("patient-1", "2025-12-31", assignments)[0], null);
});
