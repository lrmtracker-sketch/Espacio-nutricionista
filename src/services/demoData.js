const patientNames = [
  "Valeria Ríos", "Andrés Molina", "Camila Duarte", "Mateo Salazar", "Lucía Herrera",
  "Daniela Pardo", "Santiago León", "Mariana Cruz", "Nicolás Vega", "Isabella Torres",
  "Samuel Cárdenas", "Gabriela Mejía", "Tomás Navarro", "Juliana Castro", "Emilio Vargas",
  "Paula Mendoza", "Felipe Rojas", "Renata Silva", "Julián Romero", "Elena Fuentes"
];

function dateAfter(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function createDemoId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createDemoRecords() {
  const patients = [{
    id: createDemoId(),
    name: "Paciente de ejemplo",
    phone: "555-010-0000",
    birthDate: "1992-06-14",
    email: "ejemplo@correo.test",
    schedule: "Trabajo de 9:00 a 17:00; suele cenar temprano.",
    conditions: "Sin datos clínicos reales (registro ficticio).",
    familyHistory: "Pendiente de conversar.",
    surgeries: "Ninguna indicada.",
    childrenBirths: "No aplica / por conversar.",
    eatingMode: "Pendiente de evaluación.",
    dislikes: "Sin datos registrados.",
    allergies: "Por confirmar."
  }, ...patientNames.map((name, index) => ({
    id: createDemoId(),
    name,
    phone: `555-010-${String(index + 1).padStart(4, "0")}`,
    birthDate: `${1970 + (index * 11) % 35}-${String(index % 12 + 1).padStart(2, "0")}-${String(index % 27 + 1).padStart(2, "0")}`,
    email: `paciente${index + 1}@demo.test`,
    schedule: "Dato ficticio de demostración.",
    conditions: "Sin datos clínicos reales.",
    familyHistory: "Pendiente de evaluación.",
    surgeries: "Sin datos registrados.",
    childrenBirths: "Sin datos registrados.",
    eatingMode: "Pendiente de evaluación.",
    dislikes: "Sin datos registrados.",
    allergies: "Pendiente de evaluación."
  }))];

  const appointmentOffsets = [-7, -2, 0, 0, 1, 2, 3, 4, 5, 7, 9, 12, 14, 16, 20, 22, 25, 30, 35, 40];
  const followups = [{
    id: createDemoId(),
    patientIndex: 0,
    date: dateAfter(3),
    time: "09:00",
    type: "Cita de seguimiento inicial",
    topic: "Cita de seguimiento inicial",
    notes: "Ejemplo de seguimiento ficticio.",
    status: "Programada"
  }, ...appointmentOffsets.map((offset, index) => ({
    id: createDemoId(),
    patientIndex: index + 1,
    date: dateAfter(offset),
    time: `${String(9 + index % 8).padStart(2, "0")}:00`,
    type: "Cita de demostración",
    topic: "Cita de demostración",
    notes: "Cita ficticia para probar el calendario; no corresponde a una persona real.",
    ...(offset < 0 ? {
      measurements: {
        weight: 68.5 + index,
        muscleMass: 29.4 + index * 0.3,
        bodyFat: 24.5 + index * 0.5,
        waist: 82 + index,
        hip: 98 + index,
        chest: 91 + index,
        arm: 29 + index * 0.2,
        thigh: 54 + index * 0.5,
        calf: 36 + index * 0.2
      }
    } : {}),
    status: offset < 0 ? "Completada" : "Programada"
  }))];

  const recipes = [
      {
        id: createDemoId(),
        name: "Avena con fruta",
        category: "Desayuno",
        ingredients: "Avena, leche o bebida elegida, fruta de temporada.",
        instructions: "Ejemplo de receta ficticia. Ajustar ingredientes y porciones según indicación profesional."
      },
      {
        id: createDemoId(),
        name: "Ensalada de legumbres",
        category: "Almuerzo",
        ingredients: "Legumbres cocidas, tomate, pepino, hojas verdes y aderezo al gusto.",
        instructions: "Ejemplo de receta ficticia. Revisar tolerancias individuales."
      },
      {
        id: createDemoId(),
        name: "Yogur con fruta y frutos secos",
        category: "Desayuno o merienda",
        ingredients: "Yogur natural, fruta fresca y frutos secos.",
        instructions: "Combinar los ingredientes y ajustar la selección a las preferencias y necesidades individuales."
      },
      {
        id: createDemoId(),
        name: "Tostadas con aguacate y huevo",
        category: "Desayuno",
        ingredients: "Pan, aguacate, huevo y hierbas al gusto.",
        instructions: "Tostar el pan, preparar el huevo al gusto y servir con aguacate."
      },
      {
        id: createDemoId(),
        name: "Bowl de arroz y vegetales",
        category: "Almuerzo",
        ingredients: "Arroz cocido, vegetales variados y garbanzos.",
        instructions: "Servir los ingredientes en un bowl y añadir el aderezo elegido."
      },
      {
        id: createDemoId(),
        name: "Pescado al horno con vegetales",
        category: "Cena",
        ingredients: "Filete de pescado, vegetales de temporada, limón y hierbas.",
        instructions: "Hornear hasta que el pescado esté bien cocido. Adaptar ingredientes según tolerancias."
      },
      {
        id: createDemoId(),
        name: "Sopa de lentejas y verduras",
        category: "Almuerzo o cena",
        ingredients: "Lentejas, zanahoria, tomate, cebolla y caldo.",
        instructions: "Cocinar a fuego medio hasta que las lentejas estén tiernas."
      },
      {
        id: createDemoId(),
        name: "Hummus con vegetales",
        category: "Merienda",
        ingredients: "Garbanzos, tahini, limón y vegetales para acompañar.",
        instructions: "Procesar los garbanzos con tahini y limón. Servir con vegetales."
      }
    ];
  const exercises = [
      {
        id: createDemoId(),
        name: "Caminata",
        frequency: "Según tolerancia y recomendación profesional.",
        notes: "Ejemplo de actividad; adaptar a la condición y preferencias de cada persona."
      },
      {
        id: createDemoId(),
        name: "Movilidad articular suave",
        frequency: "Duración y frecuencia individualizadas.",
        notes: "Movimientos cómodos y controlados, ajustados a la movilidad de cada persona."
      },
      {
        id: createDemoId(),
        name: "Bicicleta estática",
        frequency: "Según tolerancia y recomendación profesional.",
        notes: "Ajustar resistencia y duración de forma individual."
      },
      {
        id: createDemoId(),
        name: "Baile recreativo",
        frequency: "Al ritmo que resulte cómodo.",
        notes: "Elegir música y movimientos acordes a las preferencias personales."
      },
      {
        id: createDemoId(),
        name: "Ejercicios de fuerza adaptados",
        frequency: "Planificar con orientación profesional.",
        notes: "Seleccionar ejercicios y cargas de acuerdo con la condición y experiencia."
      },
      {
        id: createDemoId(),
        name: "Estiramientos guiados",
        frequency: "Según comodidad y rango de movimiento.",
        notes: "Evitar movimientos dolorosos y adaptar a las necesidades individuales."
      }
    ];
  const createdAt = new Date();
  const nutritionSnapshot = {
    type: "nutrition",
    name: "Plan nutricional de muestra",
    description: "Plantilla ficticia para demostración.",
    recommendations: "Ajustar porciones y selección según la evaluación individual.",
    meals: [{
      id: createDemoId(),
      name: "Desayuno",
      order: 1,
      time: "08:00",
      recipeIds: [recipes[0].id],
      notes: "Ejemplo de referencia a la biblioteca."
    }, {
      id: createDemoId(),
      name: "Almuerzo",
      order: 2,
      time: "13:00",
      recipeIds: [recipes[1].id]
    }]
  };
  const trainingSnapshot = {
    type: "training",
    name: "Plan de actividad de muestra",
    description: "Plantilla ficticia para demostración.",
    recommendations: "Adaptar cada actividad a la condición y tolerancia individuales.",
    activities: [{
      activityId: exercises[0].id,
      order: 1,
      schedule: "Según disponibilidad",
      notes: "Ejemplo de referencia a la biblioteca."
    }, {
      activityId: exercises[1].id,
      order: 2,
      schedule: "Según tolerancia"
    }]
  };
  const planTemplates = [{
    id: createDemoId(),
    type: "nutrition",
    version: 1,
    status: "active",
    snapshot: nutritionSnapshot,
    createdAt,
    updatedAt: createdAt
  }, {
    id: createDemoId(),
    type: "training",
    version: 1,
    status: "active",
    snapshot: trainingSnapshot,
    createdAt,
    updatedAt: createdAt
  }];
  const assignedAt = new Date();
  const planAssignments = [{
    id: createDemoId(),
    patientId: patients[0].id,
    type: "nutrition",
    templateId: planTemplates[0].id,
    templateVersion: planTemplates[0].version,
    planSnapshot: nutritionSnapshot,
    status: "current",
    assignedAt,
    effectiveFrom: dateAfter(0)
  }, {
    id: createDemoId(),
    patientId: patients[0].id,
    type: "training",
    templateId: planTemplates[1].id,
    templateVersion: planTemplates[1].version,
    planSnapshot: trainingSnapshot,
    status: "current",
    assignedAt,
    effectiveFrom: dateAfter(0)
  }];

  return {
    patients,
    followups,
    recipes,
    exercises,
    planTemplates,
    planAssignments
  };
}
