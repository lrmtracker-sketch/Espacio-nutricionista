function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateAfter(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

const today = new Date();
const todayKey = localDateKey(today);
const patients = [
  {
    id: "p1",
    name: "Lucía Fernández",
    age: 28,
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
    age: 41,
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
    age: 35,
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
    age: 52,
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
    age: 23,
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
    date: dateAfter(-14),
    time: "09:00",
    service: "Restauración y prevención",
    kind: "Realizada",
    summary: "Restauración de resina en pieza 16 y aplicación de sellante en pieza 26."
  },
  {
    id: "a-p1-control",
    patientId: "p1",
    date: dateAfter(3),
    time: "09:00",
    service: "Control y limpieza",
    kind: "Pendiente",
    summary: "Revisión de sensibilidad y control preventivo."
  },
  {
    id: "a-p2-endodontics-1",
    patientId: "p2",
    date: dateAfter(-20),
    time: "10:30",
    service: "Endodoncia · sesión 1",
    kind: "Realizada",
    summary: "Apertura cameral y preparación inicial de pieza 26."
  },
  {
    id: "a-p2-endodontics-2",
    patientId: "p2",
    date: dateAfter(-6),
    time: "10:30",
    service: "Endodoncia · sesión 2",
    kind: "Realizada",
    summary: "Instrumentación y obturación de conductos de pieza 26; revisión de pieza 36."
  },
  {
    id: "a-p2-endodontics-next",
    patientId: "p2",
    date: dateAfter(2),
    time: "10:30",
    service: "Control de endodoncia",
    kind: "Pendiente",
    summary: "Control de evolución y valoración de restauración definitiva."
  },
  {
    id: "a-p3-periodontal",
    patientId: "p3",
    date: dateAfter(-9),
    time: "12:00",
    service: "Control periodontal",
    kind: "Realizada",
    summary: "Profilaxis, evaluación de pieza 11 e indicaciones de higiene."
  },
  {
    id: "a-p3-periodontal-next",
    patientId: "p3",
    date: dateAfter(5),
    time: "12:00",
    service: "Seguimiento periodontal",
    kind: "Pendiente",
    summary: "Revisión de encías y seguimiento de medidas preventivas."
  },
  {
    id: "a-p4-first-visit",
    patientId: "p4",
    date: dateAfter(0),
    time: "14:00",
    service: "Primera consulta",
    kind: "Pendiente",
    summary: "Historia clínica inicial y evaluación de sensibilidad."
  },
  {
    id: "a-p5-orthodontics",
    patientId: "p5",
    date: dateAfter(-12),
    time: "15:30",
    service: "Control de ortodoncia",
    kind: "Realizada",
    summary: "Cambio de arco y revisión de brackets en piezas 11 y 21."
  },
  {
    id: "a-p5-orthodontics-next",
    patientId: "p5",
    date: dateAfter(7),
    time: "15:30",
    service: "Seguimiento de ortodoncia",
    kind: "Pendiente",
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
let activeView = "inicio";
let selectedPatientId = "";
let selectedCalendarDate = todayKey;
let calendarMonth = new Date(today.getFullYear(), today.getMonth(), 1);
let mobileNavOpen = false;
let patientSearchQuery = "";
let newPatientNumber = patients.length + 1;
let noticeTimer;

const loginScreen = document.getElementById("loginScreen");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const app = document.getElementById("app");
const content = document.getElementById("content");
const actionDialog = document.getElementById("interactionDialog");
const dialogContent = document.getElementById("dialogContent");

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatDate(value, options = { day: "numeric", month: "short", year: "numeric" }) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("es", options);
}

function patientById(id) {
  return patients.find(patient => patient.id === id);
}

function appointmentById(id) {
  return appointments.find(appointment => appointment.id === id);
}

function patientName(id) {
  return patientById(id)?.name || "Paciente";
}

function empty(message) {
  return `<div class="empty">${esc(message)}</div>`;
}

function heading(kicker, title, description, extra = "") {
  const backButton = activeView === "inicio"
    ? ""
    : '<button class="btn subtle page-back" type="button" data-view="inicio">← Resumen</button>';
  return `<div class="page-heading"><div>${backButton}<div class="eyebrow">${esc(kicker)}</div><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ""}</div>${extra}</div>`;
}

function appointmentCard(appointment) {
  return `<button class="agenda-item" type="button" data-appointment-detail="${esc(appointment.id)}"><span class="agenda-meta"><strong>${esc(patientName(appointment.patientId))}</strong><span class="pill${appointment.kind === "Realizada" ? " done" : " pending"}">${esc(appointment.kind)}</span></span><p>${esc(formatDate(appointment.date))} · ${esc(appointment.time)} · ${esc(appointment.service)}</p></button>`;
}

function calendarView() {
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const firstWeekday = (firstOfMonth.getDay() + 6) % 7;
  const appointmentsByDate = new Map();
  appointments.forEach(appointment => {
    appointmentsByDate.set(appointment.date, (appointmentsByDate.get(appointment.date) || 0) + 1);
  });
  const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
  const dayButtons = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(year, month, index - firstWeekday + 1);
    const key = localDateKey(date);
    const inMonth = date.getMonth() === month;
    const count = appointmentsByDate.get(key) || 0;
    const selected = key === selectedCalendarDate;
    const isToday = key === todayKey;
    const label = `${date.toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" })}${count ? `, ${count} ${count === 1 ? "turno" : "turnos"}` : ", sin turnos"}`;
    return `<button class="calendar-day${inMonth ? "" : " outside"}${selected ? " selected" : ""}${isToday ? " today" : ""}" type="button" data-calendar-date="${key}" aria-label="${esc(label)}" aria-pressed="${selected}"${inMonth ? "" : " disabled"}>${date.getDate()}${count ? `<span class="calendar-day-count">${count}</span>` : ""}</button>`;
  }).join("");
  const selectedDate = new Date(`${selectedCalendarDate}T12:00:00`);
  const selectedAppointments = appointments
    .filter(appointment => appointment.date === selectedCalendarDate)
    .sort((a, b) => a.time.localeCompare(b.time));
  const upcoming = appointments
    .filter(appointment => appointment.date >= todayKey && appointment.date > selectedCalendarDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    .slice(0, 5);

  return `
    <div class="grid calendar-dashboard">
      <section class="card">
        <div class="calendar-heading">
          <h3>Calendario de turnos</h3>
          <div class="calendar-month-controls">
            <button class="calendar-arrow" type="button" data-calendar-action="previous" aria-label="Mes anterior">‹</button>
            <strong>${esc(calendarMonth.toLocaleDateString("es", { month: "long", year: "numeric" }))}</strong>
            <button class="calendar-arrow" type="button" data-calendar-action="next" aria-label="Mes siguiente">›</button>
          </div>
        </div>
        <div class="calendar-grid" role="group" aria-label="Calendario mensual">
          ${weekdays.map(day => `<span class="calendar-weekday">${day}</span>`).join("")}
          ${dayButtons}
        </div>
        <p class="calendar-legend">Selecciona un día para consultar sus turnos. Los números indican cuántos hay.</p>
      </section>
      <section class="card">
        <div class="agenda-section">
          <h3>Turnos del ${esc(selectedDate.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" }))}</h3>
          ${selectedAppointments.length ? selectedAppointments.map(appointmentCard).join("") : empty("No hay turnos para este día.")}
        </div>
        <div class="agenda-section">
          <h4>Próximos turnos</h4>
          ${upcoming.length ? upcoming.map(appointmentCard).join("") : empty("No hay próximos turnos.")}
        </div>
      </section>
    </div>
  `;
}

function dashboard() {
  const appointmentsToday = appointments.filter(appointment => appointment.date === todayKey).length;
  return `
    ${heading("Resumen de consulta", "Tu espacio de trabajo", "Agenda y actividad de la consulta odontológica.")}
    <section class="summary-grid" aria-label="Resumen de la consulta">
      <article class="summary-card"><span class="summary-icon" aria-hidden="true">♙</span><div><p>Pacientes</p><strong>${patients.length}</strong></div></article>
      <article class="summary-card"><span class="summary-icon" aria-hidden="true">◷</span><div><p>Turnos de hoy</p><strong>${appointmentsToday}</strong></div></article>
      <article class="summary-card"><span class="summary-icon" aria-hidden="true">✚</span><div><p>Tratamientos activos</p><strong>${treatments.length}</strong></div></article>
    </section>
    <section class="quick-actions" aria-label="Accesos rápidos">
      <h3>Accesos rápidos</h3>
      <button class="btn solid" type="button" data-quick-action="new-patient">＋ Nuevo paciente</button>
      <button class="btn" type="button" data-quick-action="new-appointment">＋ Agendar cita</button>
      <button class="btn" type="button" data-quick-action="odontogram">Ver odontograma</button>
      <button class="btn" type="button" data-quick-action="history">Historial clínico</button>
    </section>
    ${calendarView()}
    <div class="grid two-col">
      <section class="card">
        <h3>Tratamientos en curso</h3>
        <div class="stack">${treatments.map(treatment => `
          <article class="item-card">
            <div class="item-meta"><h4>${esc(treatment.name)}</h4><span class="pill">${esc(patientName(treatment.patientId))}</span></div>
            <p>${esc(treatment.next)} · ${treatment.progress}% completado</p>
          </article>
        `).join("")}</div>
      </section>
      <aside class="note">Demo visual con pacientes y citas ficticias. Los cambios que agregues solo viven en esta sesión del navegador.</aside>
    </div>
  `;
}

function patientsPage() {
  const filtered = patients.filter(patient => {
    const query = patientSearchQuery.trim().toLocaleLowerCase("es");
    return patient.name.toLocaleLowerCase("es").includes(query)
      || patient.conditions.toLocaleLowerCase("es").includes(query);
  });
  return `
    ${heading("Fichas", "Pacientes", "Selecciona un paciente para consultar su odontograma e historial.", `<div class="toolbar"><input id="patientSearch" type="search" placeholder="Buscar por nombre o afección" value="${esc(patientSearchQuery)}" aria-label="Buscar pacientes"></div>`)}
    <section class="card patient-list-card">
      <h3>Listado (${filtered.length})</h3>
      ${filtered.length ? `<div class="table-wrap"><table><thead><tr><th>Paciente</th><th>Afección / motivo</th><th>Estado</th><th></th></tr></thead><tbody>${filtered.map(patient => `
        <tr class="patient-row">
          <td><button class="text-button" type="button" data-select-patient="${esc(patient.id)}">${esc(patient.name)}<small>${esc(patient.detail)}</small></button></td>
          <td>${esc(patient.conditions)}</td>
          <td><span class="pill">${esc(patient.status)}</span></td>
          <td><button class="text-button" type="button" data-select-patient="${esc(patient.id)}">Abrir ficha →</button></td>
        </tr>
      `).join("")}</tbody></table></div>` : empty("No se encontraron pacientes.")}
    </section>
  `;
}

function toothRow(numbers, patient, selectedTooth) {
  return numbers.map((number, index) => {
    const tooth = patient.teeth[number];
    const status = tooth ? tooth.status : "sin-registro";
    const selected = String(number) === String(selectedTooth);
    return `
      <button class="tooth-button ${esc(status)}${index === 8 ? " midline" : ""}${selected ? " selected" : ""}" type="button" data-tooth="${number}" aria-pressed="${selected}" aria-label="Diente ${number}: ${esc(tooth ? (toothLabels[status] || status) : "sin registro")}${tooth ? `. ${esc(tooth.description)}` : ""}">
        <span class="tooth-number">${number}</span><span class="tooth-shape" aria-hidden="true"></span>
      </button>
    `;
  }).join("");
}

function toothHistory(patient, number) {
  const tooth = patient.teeth[number];
  if (!tooth) {
    return `<p class="tooth-status">Sin registro asociado a la pieza ${number}.</p><p class="history-note">Esto no representa una valoración clínica del diente.</p>`;
  }
  const events = [...tooth.events].sort((a, b) => {
    const dateA = appointmentById(a.appointmentId)?.date || "";
    const dateB = appointmentById(b.appointmentId)?.date || "";
    return dateB.localeCompare(dateA);
  });
  return `
    <p class="tooth-status"><strong>${esc(toothLabels[tooth.status] || "Con registro")}</strong> · ${esc(tooth.description)}</p>
    ${events.length ? `<ol class="tooth-history">${events.map(event => {
      const appointment = appointmentById(event.appointmentId);
      return `<li class="tooth-event">
        <time>${appointment ? esc(formatDate(appointment.date)) : "Fecha no disponible"}</time>
        <strong>${esc(event.procedure)}</strong>
        <p>${esc(event.note)}</p>
        ${appointment ? `<button class="appointment-link" type="button" data-appointment-detail="${esc(appointment.id)}">Abrir cita del ${esc(formatDate(appointment.date, { day: "numeric", month: "long" }))} →</button>` : '<span class="history-note">Cita vinculada no disponible.</span>'}
      </li>`;
    }).join("")}</ol>` : '<p class="history-note">No hay intervenciones previas registradas.</p>'}
  `;
}

function patientDetailPage() {
  const patient = patientById(selectedPatientId);
  if (!patient) {
    activeView = "pacientes";
    return patientsPage();
  }
  const firstRecordedTooth = Object.keys(patient.teeth)[0] || "11";
  const selectedTooth = patient.selectedTooth || firstRecordedTooth;
  const patientAppointments = appointments
    .filter(appointment => appointment.patientId === patient.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  const toothButtons = `
    <div class="odontogram-scroll" role="group" aria-label="Selecciona un diente para consultar su informe">
      <div class="jaw-label">Arcada superior</div>
      <div class="teeth-row">${toothRow(upperTeeth, patient, selectedTooth)}</div>
      <div class="jaw-divider" aria-hidden="true"></div>
      <div class="teeth-row">${toothRow(lowerTeeth, patient, selectedTooth)}</div>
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
  `;
  return `
    ${heading("Ficha odontológica", patient.name, patient.detail, `<button class="btn subtle" type="button" data-view="pacientes">← Volver a pacientes</button>`)}
    <section class="grid two-col patient-profile-grid">
      <div class="grid">
        <section class="card">
          <h3>Antecedentes y afecciones</h3>
          <p>${esc(patient.conditions)}</p>
          <p class="muted"><strong>Alergias / alertas:</strong> ${esc(patient.allergies)}</p>
        </section>
        <section class="card">
          <div class="item-meta"><h3>Odontograma · sistema FDI</h3><span class="pill">${esc(patient.status)}</span></div>
          <p class="odontogram-intro">Selecciona cualquier diente para ver el estado y las intervenciones registradas.</p>
          ${toothButtons}
        </section>
      </div>
      <div class="grid">
        <section class="card tooth-report" aria-live="polite">
          <p class="eyebrow">Informe por pieza</p>
          <h3 id="toothReportTitle">Diente ${esc(selectedTooth)}</h3>
          ${toothHistory(patient, selectedTooth)}
        </section>
        <section class="card">
          <h3>Historial de citas</h3>
          ${patientAppointments.length ? `<div class="stack">${patientAppointments.map(appointmentCard).join("")}</div>` : empty("Este paciente todavía no tiene citas.")}
        </section>
      </div>
    </section>
  `;
}

function agendaPage() {
  const ordered = [...appointments].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  return `${heading("Agenda", "Citas y turnos", "Consulta las citas pasadas y próximas de la clínica.")}<section class="card"><div class="stack">${ordered.length ? ordered.map(appointmentCard).join("") : empty("No hay citas registradas.")}</div></section>`;
}

function historyPage() {
  const entries = [];
  patients.forEach(patient => {
    Object.entries(patient.teeth).forEach(([toothNumber, tooth]) => {
      tooth.events.forEach(event => {
        const appointment = appointmentById(event.appointmentId);
        entries.push({ patient, toothNumber, event, appointment });
      });
    });
  });
  entries.sort((a, b) => (appointmentById(b.event.appointmentId)?.date || "").localeCompare(appointmentById(a.event.appointmentId)?.date || ""));
  return `
    ${heading("Registro clínico", "Historial clínico", "Intervenciones mock vinculadas a la cita y al diente correspondiente.")}
    <section class="card"><div class="stack">${entries.length ? entries.map(({ patient, toothNumber, event, appointment }) => `
      <article class="item-card">
        <div class="item-meta"><h4>${esc(patient.name)} · Diente ${esc(toothNumber)}</h4><span class="pill">${appointment ? esc(formatDate(appointment.date)) : "Sin fecha"}</span></div>
        <p><strong>${esc(event.procedure)}</strong><br>${esc(event.note)}</p>
        <div class="form-actions">
          <button class="btn subtle" type="button" data-select-patient="${esc(patient.id)}">Ver odontograma</button>
          ${appointment ? `<button class="btn" type="button" data-appointment-detail="${esc(appointment.id)}">Abrir cita</button>` : ""}
        </div>
      </article>
    `).join("") : empty("No hay registros clínicos.")}</div></section>
  `;
}

function draw() {
  const views = {
    inicio: dashboard,
    pacientes: patientsPage,
    pacienteDetalle: patientDetailPage,
    agenda: agendaPage,
    historial: historyPage
  };
  content.innerHTML = (views[activeView] || dashboard)();
  content.classList.toggle("print-summary", activeView === "pacienteDetalle");
}

function navTo(view) {
  if (view === "odontograma") {
    selectedPatientId = selectedPatientId || patients[0]?.id || "";
    view = selectedPatientId ? "pacienteDetalle" : "pacientes";
  }
  activeView = view;
  const navView = view === "pacienteDetalle" ? "odontograma" : view;
  document.querySelectorAll(".nav-button").forEach(button => {
    button.classList.toggle("active", button.dataset.view === navView);
  });
  mobileNavOpen = false;
  document.querySelector(".sidebar").classList.remove("nav-open");
  document.getElementById("mobileNavToggle").setAttribute("aria-expanded", "false");
  draw();
  content.focus({ preventScroll: true });
}

function openDialog(title, markup) {
  document.getElementById("dialogTitle").textContent = title;
  dialogContent.innerHTML = markup;
  actionDialog.showModal();
}

function openNewPatientDialog() {
  openDialog("Nuevo paciente", `
    <form data-dialog-form="patient">
      <div class="form-grid">
        <div class="field full"><label for="newPatientName">Nombre y apellido *</label><input id="newPatientName" name="name" required></div>
        <div class="field"><label for="newPatientAge">Edad</label><input id="newPatientAge" name="age" type="number" min="0" max="120" inputmode="numeric"></div>
        <div class="field full"><label for="newPatientConditions">Afección o motivo de consulta</label><textarea id="newPatientConditions" name="conditions"></textarea></div>
        <div class="field full"><label for="newPatientAllergies">Alergias / alertas</label><textarea id="newPatientAllergies" name="allergies"></textarea></div>
      </div>
      <div class="dialog-actions"><button class="btn solid" type="submit">Guardar paciente</button></div>
    </form>
  `);
}

function openNewAppointmentDialog() {
  openDialog("Agendar cita", `
    <form data-dialog-form="appointment">
      <div class="form-grid">
        <div class="field full"><label for="appointmentPatient">Paciente *</label><select id="appointmentPatient" name="patientId" required>${patients.map(patient => `<option value="${esc(patient.id)}">${esc(patient.name)}</option>`).join("")}</select></div>
        <div class="field"><label for="appointmentDate">Fecha *</label><input id="appointmentDate" name="date" type="date" value="${esc(selectedCalendarDate)}" required></div>
        <div class="field"><label for="appointmentTime">Hora *</label><input id="appointmentTime" name="time" type="time" value="09:00" required></div>
        <div class="field full"><label for="appointmentService">Tratamiento / motivo *</label><input id="appointmentService" name="service" placeholder="Limpieza dental, control..." required></div>
        <div class="field full"><label for="appointmentSummary">Notas</label><textarea id="appointmentSummary" name="summary"></textarea></div>
      </div>
      <div class="dialog-actions"><button class="btn solid" type="submit">Guardar cita</button></div>
    </form>
  `);
}

function showAppointmentDetails(appointmentId) {
  const appointment = appointmentById(appointmentId);
  if (!appointment) return;
  openDialog("Detalle de la cita", `
    <dl class="appointment-detail">
      <div><dt>Paciente</dt><dd>${esc(patientName(appointment.patientId))}</dd></div>
      <div><dt>Fecha y hora</dt><dd>${esc(formatDate(appointment.date))} · ${esc(appointment.time)}</dd></div>
      <div><dt>Tratamiento</dt><dd>${esc(appointment.service)}</dd></div>
      <div><dt>Estado</dt><dd>${esc(appointment.kind)}</dd></div>
      <div><dt>Registro</dt><dd>${esc(appointment.summary)}</dd></div>
    </dl>
    <div class="dialog-actions"><button class="btn solid" type="button" data-select-patient="${esc(appointment.patientId)}">Abrir ficha del paciente</button></div>
  `);
}

function flash(message) {
  const root = document.getElementById("noticeRoot");
  root.innerHTML = `<div class="notice">${esc(message)}</div>`;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { root.innerHTML = ""; }, 3000);
}

loginForm.addEventListener("submit", event => {
  event.preventDefault();
  const formData = new FormData(loginForm);
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  if (!username || !password) {
    loginMessage.textContent = "Escribe un usuario y una contraseña para continuar.";
    return;
  }
  loginMessage.textContent = "";
  loginScreen.style.display = "none";
  app.style.display = "block";
  document.getElementById("todayLabel").textContent = today.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  navTo("inicio");
});

document.getElementById("logoutButton").addEventListener("click", () => {
  loginForm.reset();
  loginMessage.textContent = "";
  app.style.display = "none";
  loginScreen.style.display = "grid";
  document.getElementById("loginUser").focus();
});

document.getElementById("mobileNavToggle").addEventListener("click", () => {
  mobileNavOpen = !mobileNavOpen;
  document.querySelector(".sidebar").classList.toggle("nav-open", mobileNavOpen);
  document.getElementById("mobileNavToggle").setAttribute("aria-expanded", String(mobileNavOpen));
});

document.addEventListener("click", event => {
  const closeButton = event.target.closest("[data-close-dialog]");
  if (closeButton) {
    actionDialog.close();
    return;
  }
  if (event.target === actionDialog) {
    actionDialog.close();
    return;
  }

  const quickAction = event.target.closest("[data-quick-action]");
  if (quickAction) {
    const action = quickAction.dataset.quickAction;
    if (action === "new-patient") openNewPatientDialog();
    if (action === "new-appointment") openNewAppointmentDialog();
    if (action === "odontogram") navTo("odontograma");
    if (action === "history") navTo("historial");
    return;
  }

  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    navTo(viewButton.dataset.view);
    return;
  }

  const calendarAction = event.target.closest("[data-calendar-action]");
  if (calendarAction) {
    const offset = calendarAction.dataset.calendarAction === "previous" ? -1 : 1;
    calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + offset, 1);
    selectedCalendarDate = localDateKey(calendarMonth);
    draw();
    return;
  }

  const calendarDay = event.target.closest("[data-calendar-date]");
  if (calendarDay && !calendarDay.disabled) {
    selectedCalendarDate = calendarDay.dataset.calendarDate;
    draw();
    return;
  }

  const toothButton = event.target.closest("[data-tooth]");
  if (toothButton) {
    const patient = patientById(selectedPatientId);
    if (patient) {
      patient.selectedTooth = toothButton.dataset.tooth;
      draw();
      content.querySelector(`[data-tooth="${patient.selectedTooth}"]`)?.focus();
    }
    return;
  }

  const appointmentButton = event.target.closest("[data-appointment-detail]");
  if (appointmentButton) {
    showAppointmentDetails(appointmentButton.dataset.appointmentDetail);
    return;
  }

  const patientButton = event.target.closest("[data-select-patient]");
  if (patientButton) {
    selectedPatientId = patientButton.dataset.selectPatient;
    if (actionDialog.contains(patientButton)) actionDialog.close();
    navTo("pacienteDetalle");
  }
});

document.addEventListener("input", event => {
  if (event.target.id !== "patientSearch") return;
  patientSearchQuery = event.target.value;
  const cursorPosition = event.target.selectionStart;
  draw();
  const search = document.getElementById("patientSearch");
  if (search) {
    search.focus();
    search.setSelectionRange(cursorPosition, cursorPosition);
  }
});

document.addEventListener("submit", event => {
  const form = event.target.closest("form[data-dialog-form]");
  if (!form) return;
  event.preventDefault();
  const values = new FormData(form);
  const value = name => String(values.get(name) || "").trim();

  if (form.dataset.dialogForm === "patient") {
    const patient = {
      id: `p${newPatientNumber++}`,
      name: value("name"),
      age: Number(value("age")) || 0,
      detail: `${value("age") ? `${value("age")} años · ` : ""}nuevo paciente`,
      status: "Nuevo",
      conditions: value("conditions") || "Motivo de consulta pendiente de registrar.",
      allergies: value("allergies") || "Pendiente de confirmar.",
      teeth: {}
    };
    patients.push(patient);
    selectedPatientId = patient.id;
    actionDialog.close();
    navTo("pacienteDetalle");
    flash("Paciente agregado a los datos de esta sesión.");
    return;
  }

  if (form.dataset.dialogForm === "appointment") {
    const appointment = {
      id: `a-demo-${Date.now()}`,
      patientId: value("patientId"),
      date: value("date"),
      time: value("time"),
      service: value("service"),
      kind: "Pendiente",
      summary: value("summary") || "Cita agendada desde la demo."
    };
    appointments.push(appointment);
    selectedCalendarDate = appointment.date;
    calendarMonth = new Date(`${appointment.date}T12:00:00`);
    actionDialog.close();
    navTo("agenda");
    flash("Cita agregada a los datos de esta sesión.");
  }
});

window.addEventListener("keydown", event => {
  if (event.key === "Escape" && mobileNavOpen) {
    mobileNavOpen = false;
    document.querySelector(".sidebar").classList.remove("nav-open");
    document.getElementById("mobileNavToggle").setAttribute("aria-expanded", "false");
  }
});
