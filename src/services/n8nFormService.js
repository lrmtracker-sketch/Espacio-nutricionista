const FORM_URL = import.meta.env.VITE_N8N_FORM_URL;

export const N8N_FORM_FIELDS = Object.freeze({
  patientName: "Nombre del paciente",
  patientEmail: "Correo del paciente",
  planPdf: "Plan en PDF"
});

export async function createPatientPdf(element, patientName) {
  const { default: html2pdf } = await import("html2pdf.js");
  const printable = element.cloneNode(true);
  printable.querySelectorAll(".no-print, .page-back").forEach(node => node.remove());
  printable.querySelectorAll("details").forEach(section => { section.open = true; });
  Object.assign(printable.style, {
    width: "800px",
    maxWidth: "none",
    margin: "0",
    padding: "20px",
    color: "#222",
    background: "#fff",
    font: "14px/1.45 Arial, Helvetica, sans-serif"
  });

  const filename = `ficha-${String(patientName || "paciente")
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
      pagebreak: { mode: ["css", "legacy"], avoid: [".item-card"] }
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
    throw new Error("Selecciona un archivo PDF válido.");
  }
  if (!pdf.name.toLowerCase().endsWith(".pdf") || await pdf.slice(0, 5).text() !== "%PDF-") {
    throw new Error("El archivo seleccionado no parece ser un PDF válido.");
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
