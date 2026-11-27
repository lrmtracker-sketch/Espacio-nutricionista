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
      }
    ],
    exercises: [{
      name: "Caminata",
      frequency: "Según tolerancia y recomendación profesional.",
      notes: "Ejemplo de actividad; adaptar a la condición y preferencias de cada persona."
    }],
    plans: []
  };
}
