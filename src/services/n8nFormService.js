const FORM_URL = import.meta.env.VITE_N8N_FORM_URL;

const FORM_FIELDS = Object.freeze({
  patientName: "Nombre del paciente",
  patientEmail: "Correo del paciente",
  workflowPatientName: "cliente_nombre",
  workflowPatientEmail: "cliente_email",
  planPdf: "Plan en PDF"
});

export const n8nFormConfigured = Boolean(FORM_URL);

export async function submitPlanToN8n({ patientName, patientEmail, pdf }) {
  if (!FORM_URL) throw new Error("Configura VITE_N8N_FORM_URL para habilitar el envío por n8n.");
  if (!patientName || !patientEmail) {
    throw new Error("Se requieren el nombre y un correo válido para enviar el plan.");
  }
  if (!pdf || !pdf.name || pdf.size === 0) {
    throw new Error("No se pudo generar un PDF válido del plan.");
  }
  if (!pdf.name.toLowerCase().endsWith(".pdf") || await pdf.slice(0, 5).text() !== "%PDF-") {
    throw new Error("El archivo generado no parece ser un PDF válido.");
  }

  const formData = new FormData();
  formData.set(FORM_FIELDS.patientName, patientName);
  formData.set(FORM_FIELDS.patientEmail, patientEmail);
  formData.set(FORM_FIELDS.workflowPatientName, patientName);
  formData.set(FORM_FIELDS.workflowPatientEmail, patientEmail);
  formData.set(FORM_FIELDS.planPdf, pdf, pdf.name);

  let response;
  try {
    response = await fetch(FORM_URL, { method: "POST", body: formData });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`No se pudo comunicar con n8n. Comprueba el webhook, que el Form Trigger esté activo y CORS. (${detail})`);
  }

  const responseBody = await response.text();
  if (response.status !== 200 && response.status !== 302) {
    const detail = responseBody.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500);
    throw new Error(`n8n respondió con HTTP ${response.status}${detail ? `: ${detail}` : "."}`);
  }
}
