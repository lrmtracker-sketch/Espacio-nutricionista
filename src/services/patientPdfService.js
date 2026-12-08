function appendText(parent, tagName, text) {
  const element = document.createElement(tagName);
  element.textContent = text;
  parent.append(element);
  return element;
}

function formatPlanDate(value, fallback) {
  if (!value) return `Día ${fallback}`;
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
}

function appendPlanContent(section, plan, index) {
  const planSection = document.createElement("section");
  planSection.className = "nutrition-pdf-plan";
  appendText(planSection, "h2", `Plan de alimentación · ${formatPlanDate(plan.date, index + 1)}`);

  (plan.recipes || []).forEach(recipe => {
    const card = document.createElement("article");
    card.className = "nutrition-pdf-card";
    appendText(card, "h3", [recipe.category, recipe.name].filter(Boolean).join(" · "));
    if (recipe.ingredients) {
      appendText(card, "p", `Ingredientes: ${recipe.ingredients}`).className = "nutrition-pdf-detail";
    }
    if (recipe.instructions) {
      appendText(card, "p", `Preparación: ${recipe.instructions}`).className = "nutrition-pdf-detail";
    }
    planSection.append(card);
  });

  if (plan.exercises?.length) {
    appendText(planSection, "h3", "Actividad y movimiento").className = "nutrition-pdf-subtitle";
    plan.exercises.forEach(exercise => {
      const card = document.createElement("article");
      card.className = "nutrition-pdf-card";
      appendText(card, "h3", exercise.name);
      if (exercise.frequency) appendText(card, "p", `Frecuencia o duración: ${exercise.frequency}`).className = "nutrition-pdf-detail";
      if (exercise.notes) appendText(card, "p", exercise.notes).className = "nutrition-pdf-detail";
      planSection.append(card);
    });
  }

  if (plan.notes) {
    const notes = document.createElement("aside");
    notes.className = "nutrition-pdf-notes";
    appendText(notes, "strong", "Indicaciones");
    appendText(notes, "p", plan.notes);
    planSection.append(notes);
  }

  section.append(planSection);
}

export async function createPatientPdf({ patientName, plans }) {
  if (!Array.isArray(plans) || plans.length === 0) {
    throw new Error("Este paciente todavía no tiene planes para generar un PDF.");
  }
  const hasPlanContent = plans.some(plan =>
    plan.recipes?.length || plan.exercises?.length || String(plan.notes || "").trim()
  );
  if (!hasPlanContent) {
    throw new Error("Añade recetas, actividades o indicaciones antes de generar el PDF.");
  }

  const printable = document.createElement("main");
  printable.className = "nutrition-pdf";
  const style = document.createElement("style");
  style.textContent = `
    .nutrition-pdf { box-sizing: border-box; width: 720px; padding: 38px; color: #33241a; background: #fff; font: 14px/1.6 "Montserrat", Arial, sans-serif; }
    .nutrition-pdf *, .nutrition-pdf *::before, .nutrition-pdf *::after { box-sizing: border-box; }
    .nutrition-pdf .nutrition-pdf-stripe { height: 7px; margin: -38px -38px 30px; background: repeating-linear-gradient(90deg, #e0489b 0 5px, transparent 5px 10px, #f3a5cd 10px 15px, transparent 15px 20px); }
    .nutrition-pdf .nutrition-pdf-brand { margin: 0 0 7px; color: #b85a10; font-size: 10px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; }
    .nutrition-pdf h1 { margin: 0; color: #33241a; font: 500 36px/1.1 "Bodoni Moda", Georgia, serif; }
    .nutrition-pdf .nutrition-pdf-patient { margin: 12px 0 0; color: #7a6656; font-size: 15px; }
    .nutrition-pdf .nutrition-pdf-patient strong { color: #33241a; }
    .nutrition-pdf .nutrition-pdf-intro { margin: 20px 0 26px; padding: 12px 15px; border-left: 4px solid #e0489b; border-radius: 0 10px 10px 0; color: #7a6656; background: #fff6ec; }
    .nutrition-pdf .nutrition-pdf-plan { margin-top: 24px; padding-top: 19px; border-top: 2px solid #f2d9c2; page-break-inside: avoid; }
    .nutrition-pdf .nutrition-pdf-plan > h2 { margin: 0 0 14px; color: #b85a10; font: 500 23px/1.2 "Bodoni Moda", Georgia, serif; }
    .nutrition-pdf .nutrition-pdf-card { margin: 0 0 10px; padding: 14px 16px; border: 1px solid #f2d9c2; border-radius: 12px; background: #fffaf5; page-break-inside: avoid; }
    .nutrition-pdf .nutrition-pdf-card h3, .nutrition-pdf .nutrition-pdf-subtitle { margin: 0 0 7px; color: #33241a; font: 600 15px/1.35 "Montserrat", Arial, sans-serif; }
    .nutrition-pdf .nutrition-pdf-detail { margin: 5px 0 0; color: #7a6656; white-space: pre-line; overflow-wrap: anywhere; }
    .nutrition-pdf .nutrition-pdf-subtitle { margin-top: 17px; color: #b85a10; }
    .nutrition-pdf .nutrition-pdf-notes { margin-top: 14px; padding: 13px 15px; border-radius: 12px; color: #33241a; background: #ffe3f1; }
    .nutrition-pdf .nutrition-pdf-notes strong { color: #e0489b; font-size: 10px; letter-spacing: .12em; text-transform: uppercase; }
    .nutrition-pdf .nutrition-pdf-notes p { margin: 5px 0 0; white-space: pre-line; overflow-wrap: anywhere; }
    .nutrition-pdf .nutrition-pdf-footer { margin-top: 30px; padding-top: 10px; border-top: 1px solid #f2d9c2; color: #7a6656; font-size: 10px; }
  `;
  printable.append(style);

  const stripe = document.createElement("div");
  stripe.className = "nutrition-pdf-stripe";
  printable.append(stripe);
  appendText(printable, "p", "Marialbe Mayor · Nutricionista-Dietista").className = "nutrition-pdf-brand";
  appendText(printable, "h1", "Plan nutricional");
  const patient = appendText(printable, "p", "");
  patient.className = "nutrition-pdf-patient";
  appendText(patient, "strong", "Paciente: ");
  patient.append(document.createTextNode(patientName || "Paciente"));
  appendText(printable, "p", "Una guía personalizada para acompañar tus hábitos y bienestar.").className = "nutrition-pdf-intro";

  plans.forEach((plan, index) => appendPlanContent(printable, plan, index));
  appendText(printable, "footer", "Contenido elaborado de forma individual. No sustituye la consulta profesional.").className = "nutrition-pdf-footer";

  printable.style.visibility = "hidden";
  document.body.append(printable);
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    const { default: html2pdf } = await import("html2pdf.js");
    const blob = await html2pdf()
      .set({
        margin: 10,
        image: { type: "jpeg", quality: 0.96 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          backgroundColor: "#fff",
          windowWidth: 720,
          onclone: clonedDocument => {
            const clonedPrintable = clonedDocument.querySelector(".nutrition-pdf");
            if (clonedPrintable) clonedPrintable.style.visibility = "visible";
          }
        },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: [".nutrition-pdf-card"] }
      })
      .from(printable)
      .outputPdf("blob");
    const safeName = String(patientName || "paciente")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "paciente";
    return new File([blob], `plan-nutricional-${safeName}.pdf`, { type: "application/pdf" });
  } finally {
    printable.remove();
  }
}

export async function downloadPatientPdf(options) {
  const pdf = await createPatientPdf(options);
  const url = URL.createObjectURL(pdf);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdf.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
