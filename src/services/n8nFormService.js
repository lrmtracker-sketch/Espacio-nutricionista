const FORM_URL = import.meta.env.VITE_N8N_FORM_URL;

export const N8N_FORM_FIELDS = Object.freeze({
  patientName: "Nombre del paciente",
  patientEmail: "Correo del paciente",
  planPdf: "Plan en PDF"
});

function appendText(parent, tagName, text) {
  const element = document.createElement(tagName);
  element.textContent = text;
  parent.append(element);
  return element;
}

export async function createPatientPdf({ patientName, plans }) {
  if (!Array.isArray(plans) || plans.length === 0) {
    throw new Error("Este paciente todavía no tiene planes para enviar.");
  }
  const hasPlanContent = plans.some(plan =>
    plan.recipes?.length || plan.exercises?.length || String(plan.notes || "").trim()
  );
  if (!hasPlanContent) {
    throw new Error("Los planes no tienen recetas, actividades ni indicaciones para enviar.");
  }

  const printable = document.createElement("main");
  Object.assign(printable.style, {
    width: "800px",
    margin: "0",
    padding: "24px",
    color: "#222",
    background: "#fff",
    font: "14px/1.5 Arial, Helvetica, sans-serif"
  });
  const title = appendText(printable, "h1", "PLAN NUTRICIONAL");
  title.style.textAlign = "center";
  appendText(printable, "p", `Paciente: ${patientName}`).style.fontSize = "18px";

  plans.forEach((plan, index) => {
    const section = document.createElement("section");
    Object.assign(section.style, {
      marginTop: "24px",
      paddingTop: "12px",
      borderTop: "1px solid #bbb",
      breakInside: "avoid"
    });
    const planTitle = appendText(section, "h2", `Plan de alimentación ${plan.date || index + 1}`);
    planTitle.style.fontSize = "18px";

    (plan.recipes || []).forEach(recipe => {
      const recipeTitle = appendText(section, "h3", [recipe.category, recipe.name].filter(Boolean).join(" · "));
      recipeTitle.style.fontSize = "16px";
      if (recipe.ingredients) {
        appendText(section, "p", `Ingredientes: ${recipe.ingredients}`);
      }
      if (recipe.instructions) {
        appendText(section, "p", `Preparación: ${recipe.instructions}`);
      }
    });

    if (plan.exercises?.length) {
      appendText(section, "h3", "Actividad física");
      plan.exercises.forEach(exercise => {
        appendText(section, "p", [
          exercise.name,
          exercise.frequency,
          exercise.notes
        ].filter(Boolean).join(" · "));
      });
    }
    if (plan.notes) appendText(section, "p", `Indicaciones del plan: ${plan.notes}`);
    printable.append(section);
  });

  const { default: html2pdf } = await import("html2pdf.js");
  const filename = `plan-nutricional-${String(patientName || "paciente")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "paciente"}.pdf`;
  const blob = await html2pdf()
    .set({
      margin: 10,
      image: { type: "jpeg", quality: 0.96 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: "#fff", windowWidth: 840 },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      pagebreak: { mode: ["css", "legacy"], avoid: ["section"] }
    })
    .from(printable)
    .outputPdf("blob");

  return new File([blob], filename, { type: "application/pdf" });
}

export async function submitPlanToN8n({ patientName, patientEmail, pdf }) {
  if (!FORM_URL) {
    throw new Error("Falta configurar VITE_N8N_FORM_URL.");
  }
  if (!patientName || !patientEmail) {
    throw new Error("Se requieren el nombre y el correo del paciente para procesar y enviar el plan.");
  }
  if (!pdf || !pdf.name || pdf.size === 0) {
    throw new Error("No se pudo generar un PDF válido del plan.");
  }
  if (!pdf.name.toLowerCase().endsWith(".pdf") || await pdf.slice(0, 5).text() !== "%PDF-") {
    throw new Error("El archivo generado no parece ser un PDF válido.");
  }

  const formData = new FormData();
  formData.set(N8N_FORM_FIELDS.patientName, patientName);
  formData.set(N8N_FORM_FIELDS.patientEmail, patientEmail);
  formData.set(N8N_FORM_FIELDS.planPdf, pdf, pdf.name);

  let response;
  try {
    response = await fetch(FORM_URL, {
      method: "POST",
      body: formData
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`No se pudo completar o leer la respuesta de n8n. Comprueba la URL, que el Form Trigger esté activo y la configuración CORS. (${detail})`);
  }

  const responseBody = await response.text();
  if (response.status !== 200 && response.status !== 302) {
    const detail = responseBody.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500);
    throw new Error(`n8n respondió con HTTP ${response.status}${detail ? `: ${detail}` : "."}`);
  }
}
