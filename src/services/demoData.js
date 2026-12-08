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

export function createDemoRecords() {
  const patients = [{
    name: "Paciente de ejemplo",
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
    name,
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
    patientIndex: 0,
    date: dateAfter(3),
    topic: "Cita de seguimiento inicial",
    notes: "Ejemplo de seguimiento ficticio.",
    status: "Pendiente"
  }, ...appointmentOffsets.map((offset, index) => ({
    patientIndex: index + 1,
    date: dateAfter(offset),
    topic: "Cita de demostración",
    notes: "Cita ficticia para probar el calendario; no corresponde a una persona real.",
    status: offset < 0 ? "Realizada" : "Pendiente"
  }))];

  return {
    patients,
    followups,
    recipes: [
      {
        name: "Avena con fruta",
        category: "Desayuno",
        ingredients: "Avena, leche o bebida elegida, fruta de temporada.",
        instructions: "Ejemplo de receta ficticia. Ajustar ingredientes y porciones según indicación profesional."
      },
      {
        name: "Ensalada de legumbres",
        category: "Almuerzo",
        ingredients: "Legumbres cocidas, tomate, pepino, hojas verdes y aderezo al gusto.",
        instructions: "Ejemplo de receta ficticia. Revisar tolerancias individuales."
      },
      {
        name: "Yogur con fruta y frutos secos",
        category: "Desayuno o merienda",
        ingredients: "Yogur natural, fruta fresca y frutos secos.",
        instructions: "Combinar los ingredientes y ajustar la selección a las preferencias y necesidades individuales."
      },
      {
        name: "Tostadas con aguacate y huevo",
        category: "Desayuno",
        ingredients: "Pan, aguacate, huevo y hierbas al gusto.",
        instructions: "Tostar el pan, preparar el huevo al gusto y servir con aguacate."
      },
      {
        name: "Bowl de arroz y vegetales",
        category: "Almuerzo",
        ingredients: "Arroz cocido, vegetales variados y garbanzos.",
        instructions: "Servir los ingredientes en un bowl y añadir el aderezo elegido."
      },
      {
        name: "Pescado al horno con vegetales",
        category: "Cena",
        ingredients: "Filete de pescado, vegetales de temporada, limón y hierbas.",
        instructions: "Hornear hasta que el pescado esté bien cocido. Adaptar ingredientes según tolerancias."
      },
      {
        name: "Sopa de lentejas y verduras",
        category: "Almuerzo o cena",
        ingredients: "Lentejas, zanahoria, tomate, cebolla y caldo.",
        instructions: "Cocinar a fuego medio hasta que las lentejas estén tiernas."
      },
      {
        name: "Hummus con vegetales",
        category: "Merienda",
        ingredients: "Garbanzos, tahini, limón y vegetales para acompañar.",
        instructions: "Procesar los garbanzos con tahini y limón. Servir con vegetales."
      }
    ],
    exercises: [
      {
        name: "Caminata",
        frequency: "Según tolerancia y recomendación profesional.",
        notes: "Ejemplo de actividad; adaptar a la condición y preferencias de cada persona."
      },
      {
        name: "Movilidad articular suave",
        frequency: "Duración y frecuencia individualizadas.",
        notes: "Movimientos cómodos y controlados, ajustados a la movilidad de cada persona."
      },
      {
        name: "Bicicleta estática",
        frequency: "Según tolerancia y recomendación profesional.",
        notes: "Ajustar resistencia y duración de forma individual."
      },
      {
        name: "Baile recreativo",
        frequency: "Al ritmo que resulte cómodo.",
        notes: "Elegir música y movimientos acordes a las preferencias personales."
      },
      {
        name: "Ejercicios de fuerza adaptados",
        frequency: "Planificar con orientación profesional.",
        notes: "Seleccionar ejercicios y cargas de acuerdo con la condición y experiencia."
      },
      {
        name: "Estiramientos guiados",
        frequency: "Según comodidad y rango de movimiento.",
        notes: "Evitar movimientos dolorosos y adaptar a las necesidades individuales."
      }
    ],
    plans: []
  };
}
