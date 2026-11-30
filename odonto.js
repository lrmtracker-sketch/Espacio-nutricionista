function dateOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const patients = [
  {
    id: "p1",
    name: "Lucía Fernández",
    detail: "28 años · última visita reciente",
    status: "En control",
    conditions: "Caries oclusal tratada en el primer molar superior derecho. Sensibilidad leve al frío.",
    allergies: "Sin alergias conocidas (dato ficticio).",
    teeth: {
      16: {
        status: "restaurado",
        description: "Restauración de resina en cara oclusal.",
        events: [{
          appointmentId: "a-p1-restoration",
          procedure: "Eliminación de caries y restauración con resina compuesta.",
          note: "Se verificó el ajuste oclusal. La paciente toleró bien el procedimiento."
        }]
      },
      26: {
        status: "sellado",
        description: "Sellante preventivo en molar superior izquierdo.",
        events: [{
          appointmentId: "a-p1-restoration",
          procedure: "Aplicación de sellante de fosas y fisuras.",
          note: "Superficie limpia y seca antes de la aplicación."
        }]
      }
    }
  },
  {
    id: "p2",
    name: "Mateo González",
    detail: "41 años · tratamiento activo",
    status: "En tratamiento",
    conditions: "Endodoncia en curso en pieza 26. Antecedente de bruxismo nocturno.",
    allergies: "Refiere sensibilidad a algunos analgésicos (simulación; verificar).",
    teeth: {
      26: {
        status: "endodoncia",
        description: "Tratamiento endodóntico en curso.",
        events: [
          {
            appointmentId: "a-p2-endodontics-1",
            procedure: "Apertura cameral, limpieza y conformación inicial de conductos.",
            note: "Se dejó medicación intraconducto y restauración provisional."
          },
          {
            appointmentId: "a-p2-endodontics-2",
            procedure: "Irrigación, instrumentación y obturación de conductos.",
            note: "Se comprobó longitud de trabajo y sellado radiográfico."
          }
        ]
      },
      36: {
        status: "caries",
        description: "Lesión cariosa oclusal para evaluación.",
        events: [{
          appointmentId: "a-p2-endodontics-2",
          procedure: "Se detectó lesión cariosa incipiente; se indicó evaluación restauradora.",
          note: "Hallazgo de ejemplo asociado a la revisión clínica."
        }]
      }
    }
  },
  {
    id: "p3",
    name: "Sofía Ramírez",
    detail: "35 años · control periodontal",
    status: "En control",
    conditions: "Gingivitis leve y acumulación de placa. Restauración antigua en pieza 36.",
    allergies: "No refiere alergias (dato ficticio).",
    teeth: {
      36: {
        status: "restaurado",
        description: "Restauración oclusal existente.",
        events: [{
          appointmentId: "a-p3-periodontal",
          procedure: "Profilaxis y evaluación de restauración oclusal.",
          note: "Se entregaron indicaciones de higiene interdental."
        }]
      },
      11: {
        status: "caries",
        description: "Mancha blanca en evaluación en incisivo central superior derecho.",
        events: [{
          appointmentId: "a-p3-periodontal",
          procedure: "Evaluación de mancha blanca; se recomienda control y medidas preventivas.",
          note: "Sin intervención restauradora en esta cita de demostración."
        }]
      }
    }
  },
  {
    id: "p4",
    name: "Tomás Herrera",
    detail: "52 años · primera consulta",
    status: "Nuevo",
    conditions: "Primera consulta. Refiere sensibilidad al frío y ausencia de una pieza posterior.",
    allergies: "Pendiente de confirmar en consulta.",
    teeth: {
      46: {
        status: "ausente",
        description: "Pieza ausente, pendiente de evaluación protésica.",
        events: []
      }
    }
  },
  {
    id: "p5",
    name: "Valentina Cruz",
    detail: "23 años · ortodoncia",
    status: "En tratamiento",
    conditions: "Tratamiento de ortodoncia fijo. Apiñamiento anterior leve en seguimiento.",
    allergies: "Sin alergias conocidas (dato ficticio).",
    teeth: {
      11: {
        status: "ortodoncia",
        description: "Bracket y arco de ortodoncia en seguimiento.",
        events: [{
          appointmentId: "a-p5-orthodontics",
          procedure: "Control de ortodoncia y cambio de arco superior.",
          note: "Se recolocó ligadura en incisivo central superior derecho."
        }]
      },
      21: {
        status: "ortodoncia",
        description: "Bracket de ortodoncia en seguimiento.",
        events: [{
          appointmentId: "a-p5-orthodontics",
          procedure: "Revisión de bracket y ajuste de ligadura.",
          note: "Sin incidencias durante el control."
        }]
      }
    }
  }
];

const appointments = [
  {
    id: "a-p1-restoration",
    patientId: "p1",
    date: dateOffset(-14),
    time: "09:00",
    service: "Restauración y prevención",
    kind: "Realizada",
    summary: "Restauración de resina en pieza 16 y aplicación de sellante en pieza 26."
  },
  {
    id: "a-p1-control",
    patientId: "p1",
    date: dateOffset(3),
    time: "09:00",
    service: "Control y limpieza",
    kind: "Próximo turno",
    summary: "Revisión de sensibilidad y control preventivo."
  },
  {
    id: "a-p2-endodontics-1",
    patientId: "p2",
    date: dateOffset(-20),
    time: "10:30",
    service: "Endodoncia · sesión 1",
    kind: "Realizada",
    summary: "Apertura cameral y preparación inicial de pieza 26."
  },
  {
    id: "a-p2-endodontics-2",
    patientId: "p2",
    date: dateOffset(-6),
    time: "10:30",
    service: "Endodoncia · sesión 2",
    kind: "Realizada",
    summary: "Instrumentación y obturación de conductos de pieza 26; revisión de pieza 36."
  },
  {
    id: "a-p2-endodontics-next",
    patientId: "p2",
    date: dateOffset(2),
    time: "10:30",
    service: "Control de endodoncia",
    kind: "Próximo turno",
    summary: "Control de evolución y valoración de restauración definitiva."
  },
  {
    id: "a-p3-periodontal",
    patientId: "p3",
    date: dateOffset(-9),
    time: "12:00",
    service: "Control periodontal",
    kind: "Realizada",
    summary: "Profilaxis, evaluación de pieza 11 e indicaciones de higiene."
  },
  {
    id: "a-p3-periodontal-next",
    patientId: "p3",
    date: dateOffset(5),
    time: "12:00",
    service: "Seguimiento periodontal",
    kind: "Próximo turno",
    summary: "Revisión de encías y seguimiento de medidas preventivas."
  },
  {
    id: "a-p4-first-visit",
    patientId: "p4",
    date: dateOffset(0),
    time: "14:00",
    service: "Primera consulta",
    kind: "Próximo turno",
    summary: "Historia clínica inicial y evaluación de sensibilidad."
  },
  {
    id: "a-p5-orthodontics",
    patientId: "p5",
    date: dateOffset(-12),
    time: "15:30",
    service: "Control de ortodoncia",
    kind: "Realizada",
    summary: "Cambio de arco y revisión de brackets en piezas 11 y 21."
  },
  {
    id: "a-p5-orthodontics-next",
    patientId: "p5",
    date: dateOffset(7),
    time: "15:30",
    service: "Seguimiento de ortodoncia",
    kind: "Próximo turno",
    summary: "Control de alineación y ajuste del aparato."
  }
];

const treatments = [
  { patientId: "p2", name: "Endodoncia · pieza 26", progress: 70, next: "Próxima sesión: en 2 días" },
  { patientId: "p5", name: "Ortodoncia", progress: 42, next: "Control: en 7 días" },
  { patientId: "p3", name: "Plan periodontal", progress: 85, next: "Control: en 5 días" }
];

const upperTeeth = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const lowerTeeth = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const toothLabels = {
  restaurado: "Restaurado",
  sellado: "Sellado",
  endodoncia: "Endodoncia",
  caries: "En evaluación",
  ausente: "Ausente",
  ortodoncia: "Ortodoncia"
};
const today = dateOffset(0);

const loginView = document.getElementById("loginView");
const dashboardView = document.getElementById("dashboardView");
const profileView = document.getElementById("profileView");
const profileContent = document.getElementById("profileContent");
const loginForm = document.getElementById("loginForm");
const loginFeedback = document.getElementById("loginFeedback");
const patientList = document.getElementById("patientList");
const appointmentList = document.getElementById("appointmentList");
const appointmentHistoryList = document.getElementById("appointmentHistoryList");
const treatmentList = document.getElementById("treatmentList");
let currentPatientId = "";

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function initials(name) {
  return name.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
}

function formatDate(value, options = { day: "numeric", month: "short", year: "numeric" }) {
  const date = new Date(`${value}T12:00:00`);
  return date.toLocaleDateString("es", options);
}

function patientById(id) {
  return patients.find(patient => patient.id === id);
}

function appointmentById(id) {
  return appointments.find(appointment => appointment.id === id);
}

function renderPatients(search = "") {
  const normalizedSearch = search.trim().toLocaleLowerCase("es");
  const filteredPatients = patients.filter(patient =>
    patient.name.toLocaleLowerCase("es").includes(normalizedSearch)
  );

  patientList.innerHTML = filteredPatients.length
    ? filteredPatients.map(patient => `
        <button class="patient-row" type="button" data-patient-id="${escapeHtml(patient.id)}">
          <span class="avatar" aria-hidden="true">${escapeHtml(initials(patient.name))}</span>
          <span class="patient-info">
            <strong>${escapeHtml(patient.name)}</strong>
            <span>${escapeHtml(patient.detail)}</span>
          </span>
          <span class="patient-tag">${escapeHtml(patient.status)}</span>
          <span class="patient-arrow" aria-hidden="true">→</span>
        </button>
      `).join("")
    : '<p class="empty-state">No se encontraron pacientes.</p>';
}

function appointmentMarkup(appointment) {
  const patient = patientById(appointment.patientId);
  const dateTime = `${appointment.date}T${appointment.time}`;

  return `
    <li class="appointment-item" id="appointment-${escapeHtml(appointment.id)}" tabindex="-1">
      <time class="appointment-time" datetime="${escapeHtml(dateTime)}">
        <span>${escapeHtml(formatDate(appointment.date, { day: "numeric", month: "short" }))}</span>
        <span>${escapeHtml(appointment.time)}</span>
      </time>
      <div class="appointment-info">
        <strong>${escapeHtml(patient ? patient.name : "Paciente")}</strong>
        <span>${escapeHtml(appointment.service)} · ${escapeHtml(appointment.summary)}</span>
      </div>
      <span class="appointment-kind${appointment.date < today ? " completed" : ""}">${escapeHtml(appointment.kind)}</span>
    </li>
  `;
}

function renderAppointments() {
  const upcoming = appointments
    .filter(appointment => appointment.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const previous = appointments
    .filter(appointment => appointment.date < today)
    .sort((a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time));

  appointmentList.innerHTML = upcoming.length
    ? upcoming.map(appointmentMarkup).join("")
    : '<li class="empty-state">No hay próximos turnos.</li>';
  appointmentHistoryList.innerHTML = previous.length
    ? previous.map(appointmentMarkup).join("")
    : '<li class="empty-state">Todavía no hay citas anteriores.</li>';
}

function renderTreatments() {
  treatmentList.innerHTML = treatments.map(treatment => {
    const patient = patientById(treatment.patientId);
    return `
      <article class="treatment-item">
        <div class="treatment-top">
          <strong>${escapeHtml(treatment.name)}</strong>
          <span class="treatment-patient">${escapeHtml(patient ? patient.name : "Paciente")}</span>
        </div>
        <div class="treatment-meta">
          <span>${escapeHtml(treatment.next)}</span>
          <span>${treatment.progress}%</span>
        </div>
        <div class="progress-track" role="progressbar" aria-label="Progreso de ${escapeHtml(treatment.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${treatment.progress}">
          <div class="progress-value" style="width: ${treatment.progress}%"></div>
        </div>
      </article>
    `;
  }).join("");
}

function renderTeethRow(teeth, patient, selectedTooth) {
  return teeth.map((number, index) => {
    const tooth = patient.teeth[number];
    const status = tooth ? tooth.status : "sin-registro";
    const statusLabel = toothLabels[status] || "Sin registro";
    const selected = String(number) === String(selectedTooth);
    const description = tooth ? tooth.description : "Sin intervenciones registradas";
    return `
      <button
        class="tooth-button ${escapeHtml(status)}${index === 8 ? " midline" : ""}${selected ? " selected" : ""}"
        type="button"
        data-tooth-number="${number}"
        aria-label="Diente ${number}: ${escapeHtml(statusLabel)}. ${escapeHtml(description)}"
        aria-pressed="${selected}">
        <span class="tooth-number">${number}</span>
        <span class="tooth-shape" aria-hidden="true"></span>
      </button>
    `;
  }).join("");
}

function renderToothHistory(patient, toothNumber) {
  const tooth = patient.teeth[toothNumber];
  if (!tooth) {
    return `
      <p class="tooth-status">Sin registro asociado a la pieza ${toothNumber}.</p>
      <p class="history-note">Este dato de demostración no implica una valoración clínica del diente.</p>
    `;
  }

  const events = [...tooth.events].sort((a, b) => {
    const appointmentA = appointmentById(a.appointmentId);
    const appointmentB = appointmentById(b.appointmentId);
    return (appointmentB?.date || "").localeCompare(appointmentA?.date || "");
  });

  return `
    <p class="tooth-status">${escapeHtml(toothLabels[tooth.status] || "Con registro")} · ${escapeHtml(tooth.description)}</p>
    ${events.length ? `<ol class="tooth-history">${events.map(event => {
      const appointment = appointmentById(event.appointmentId);
      return `
        <li class="tooth-event">
          <time datetime="${appointment ? escapeHtml(appointment.date) : ""}">${appointment ? escapeHtml(formatDate(appointment.date)) : "Fecha no disponible"}</time>
          <strong>${escapeHtml(event.procedure)}</strong>
          <p>${escapeHtml(event.note)}</p>
          ${appointment
            ? `<a class="appointment-link" href="#appointment-${escapeHtml(appointment.id)}" data-appointment-link="${escapeHtml(appointment.id)}">Ver cita del ${escapeHtml(formatDate(appointment.date, { day: "numeric", month: "long" }))} →</a>`
            : '<span class="history-note">La cita vinculada ya no está disponible.</span>'}
        </li>
      `;
    }).join("")}</ol>` : '<p class="history-note">No hay intervenciones previas registradas en esta pieza.</p>'}
  `;
}

function renderPatientProfile(patientId, selectedTooth) {
  const patient = patientById(patientId);
  if (!patient) return;

  const recordedTeeth = Object.keys(patient.teeth);
  const activeTooth = String(selectedTooth || recordedTeeth[0] || upperTeeth[0]);
  currentPatientId = patientId;
  profileContent.innerHTML = `
    <header class="profile-heading">
      <div class="profile-avatar" aria-hidden="true">${escapeHtml(initials(patient.name))}</div>
      <div>
        <p class="eyebrow">Ficha del paciente</p>
        <h1 id="profileTitle" tabindex="-1">${escapeHtml(patient.name)}</h1>
        <p>${escapeHtml(patient.detail)} · <span class="patient-tag">${escapeHtml(patient.status)}</span></p>
      </div>
    </header>
    <div class="profile-facts">
      <section class="profile-fact" aria-labelledby="conditionsTitle">
        <h2 id="conditionsTitle">Antecedentes y afecciones</h2>
        <p>${escapeHtml(patient.conditions)}</p>
      </section>
      <section class="profile-fact" aria-labelledby="allergiesTitle">
        <h2 id="allergiesTitle">Alergias / alertas</h2>
        <p>${escapeHtml(patient.allergies)}</p>
      </section>
    </div>
    <div class="profile-layout">
      <section class="panel odontogram-panel" aria-labelledby="odontogramTitle">
        <div class="panel-heading">
          <div>
            <p class="eyebrow">Dentición permanente · sistema FDI</p>
            <h2 id="odontogramTitle">Odontograma interactivo</h2>
          </div>
        </div>
        <div class="odontogram-scroll" role="group" aria-label="Selecciona un diente para consultar su informe">
          <div class="jaw-label">Arcada superior</div>
          <div class="teeth-row">${renderTeethRow(upperTeeth, patient, activeTooth)}</div>
          <div class="jaw-divider" aria-hidden="true"></div>
          <div class="teeth-row">${renderTeethRow(lowerTeeth, patient, activeTooth)}</div>
          <div class="jaw-label">Arcada inferior</div>
        </div>
        <ul class="tooth-legend" aria-label="Leyenda del odontograma">
          <li><span class="legend-dot restaurado"></span>Restaurado</li>
          <li><span class="legend-dot sellado"></span>Sellado</li>
          <li><span class="legend-dot caries"></span>En evaluación</li>
          <li><span class="legend-dot endodoncia"></span>Endodoncia</li>
          <li><span class="legend-dot ausente"></span>Ausente</li>
          <li><span class="legend-dot ortodoncia"></span>Ortodoncia</li>
        </ul>
      </section>
      <section class="panel tooth-report" aria-labelledby="toothReportTitle" aria-live="polite">
        <p class="eyebrow">Informe por pieza</p>
        <h2 id="toothReportTitle">Diente ${escapeHtml(activeTooth)}</h2>
        ${renderToothHistory(patient, activeTooth)}
      </section>
    </div>
  `;
}

function showPatientProfile(patientId) {
  const patient = patientById(patientId);
  if (!patient) return;
  renderPatientProfile(patientId);
  dashboardView.hidden = true;
  profileView.hidden = false;
  document.getElementById("profileTitle").focus();
}

function showDashboard(username) {
  const firstName = username.trim().split(/\s+/)[0] || "doctora";
  document.getElementById("userGreeting").textContent = firstName;
  document.getElementById("patientCount").textContent = String(patients.length);
  document.getElementById("todayCount").textContent = String(
    appointments.filter(appointment => appointment.date === today).length
  );
  document.getElementById("treatmentCount").textContent = String(treatments.length);

  renderPatients();
  renderAppointments();
  renderTreatments();
  loginView.hidden = true;
  profileView.hidden = true;
  dashboardView.hidden = false;
  document.getElementById("dashboardTitle").focus();
}

loginForm.addEventListener("submit", event => {
  event.preventDefault();
  const formData = new FormData(loginForm);
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");

  if (!username || !password) {
    loginFeedback.textContent = "Escribe un usuario y una contraseña para continuar.";
    return;
  }

  loginFeedback.textContent = "";
  showDashboard(username);
});

patientList.addEventListener("click", event => {
  const patientButton = event.target.closest("[data-patient-id]");
  if (patientButton) showPatientProfile(patientButton.dataset.patientId);
});

profileContent.addEventListener("click", event => {
  const toothButton = event.target.closest("[data-tooth-number]");
  if (!toothButton) return;
  const toothNumber = toothButton.dataset.toothNumber;
  renderPatientProfile(currentPatientId, toothNumber);
  profileContent.querySelector(`[data-tooth-number="${toothNumber}"]`)?.focus();
});

profileContent.addEventListener("click", event => {
  const appointmentLink = event.target.closest("[data-appointment-link]");
  if (!appointmentLink) return;
  event.preventDefault();
  const appointmentId = appointmentLink.dataset.appointmentLink;
  const appointment = appointmentById(appointmentId);
  const target = document.getElementById(`appointment-${appointmentId}`);
  if (!appointment || !target) return;

  profileView.hidden = true;
  dashboardView.hidden = false;
  target.scrollIntoView({ block: "center" });
  target.focus();
});

document.getElementById("patientSearch").addEventListener("input", event => {
  renderPatients(event.target.value);
});

document.getElementById("backToDashboard").addEventListener("click", () => {
  profileView.hidden = true;
  dashboardView.hidden = false;
  document.getElementById("dashboardTitle").focus();
});

document.getElementById("logoutButton").addEventListener("click", () => {
  loginForm.reset();
  loginFeedback.textContent = "";
  profileView.hidden = true;
  dashboardView.hidden = true;
  loginView.hidden = false;
  document.getElementById("username").focus();
});
