import { findPatient } from "../patients/patients.mjs";

// Appointments are relative to "today" so the demo always has data.
function at(daysFromToday, hour, minute = 0, now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + daysFromToday);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

// reminderCalled: whether the front desk has made tomorrow's reminder call.
// Kept in memory only, so a restart resets every mark.
export function seedAppointments(now = new Date()) {
  return [
    { id: "a1", patientId: "p1", startsAt: at(0, 9, 0, now), reason: "Check-up", reminderCalled: false },
    { id: "a2", patientId: "p2", startsAt: at(0, 10, 30, now), reason: "Follow-up", reminderCalled: false },
    { id: "a3", patientId: "p3", startsAt: at(1, 11, 0, now), reason: "Vaccination", reminderCalled: false },
    { id: "a4", patientId: "p4", startsAt: at(1, 14, 15, now), reason: "Check-up", reminderCalled: false },
    { id: "a5", patientId: "p1", startsAt: at(3, 16, 0, now), reason: "Lab results", reminderCalled: false },
  ];
}

// The front desk sees the patient's name, never their phone number.
export function listAppointments(appointments) {
  return [...appointments]
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((a) => ({
      id: a.id,
      startsAt: a.startsAt,
      reason: a.reason,
      patientName: findPatient(a.patientId)?.name ?? "Unknown patient",
    }));
}
