import { findPatient } from "../patients/patients.mjs";

// Reminder calls: the front desk calls each patient the day before their
// appointment. "Tomorrow" is the calendar day after `now` in the server's
// local time zone, so every desk talking to this server agrees on it.

export const APPOINTMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

// Start of the local calendar day `days` after `now`'s day. setDate and
// setHours work in local time, so a day is 23 or 25 hours across a DST change.
function startOfLocalDay(now, days) {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function isTomorrow(startsAt, now) {
  const t = typeof startsAt === "string" ? Date.parse(startsAt) : NaN;
  if (Number.isNaN(t)) return false;
  return t >= startOfLocalDay(now, 1) && t < startOfLocalDay(now, 2);
}

// The only shape a reminder route returns. An explicit allow-list: the
// patient's name and nothing else from their record, never the phone.
function toRow(a) {
  return {
    id: a.id,
    startsAt: a.startsAt,
    reason: a.reason,
    patientName: findPatient(a.patientId)?.name ?? "Unknown patient",
    called: a.reminderCalled === true,
  };
}

export function listReminderCalls(appointments, now) {
  return appointments
    .filter((a) => isTomorrow(a.startsAt, now))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(toRow);
}

// Sets or clears the mark on one of tomorrow's appointments. Setting it to the
// value it already has succeeds. A refusal (404 unknown, 409 not tomorrow)
// changes nothing and carries no row, so no patient is named.
export function setReminderCalled(appointments, id, called, now) {
  const a = typeof id === "string" && APPOINTMENT_ID.test(id)
    ? appointments.find((x) => x.id === id)
    : undefined;
  if (!a) return { status: 404 };
  if (!isTomorrow(a.startsAt, now)) return { status: 409 };
  a.reminderCalled = called === true;
  return { status: 200, row: toRow(a) };
}
