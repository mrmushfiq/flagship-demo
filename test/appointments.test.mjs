import { test } from "node:test";
import assert from "node:assert/strict";
import { listAppointments, seedAppointments } from "../src/appointments/appointments.mjs";
import { listPatients } from "../src/patients/patients.mjs";

test("lists appointments in time order with the patient's name", () => {
  const rows = listAppointments(seedAppointments(new Date("2026-03-02T08:00:00")));
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((r) => r.id), ["a1", "a2", "a3", "a4", "a5"]);
  assert.equal(rows[0].patientName, "Ada Example");
});

test("never exposes a phone number", () => {
  const rows = listAppointments(seedAppointments());
  for (const row of rows) assert.equal("phone" in row, false);
});

test("never exposes a phone number or the reminderCalled field", () => {
  const appointments = seedAppointments(new Date("2026-03-02T08:00:00"));
  appointments[2].reminderCalled = true; // a marked record must not leak its mark either
  const rows = listAppointments(appointments);
  const text = JSON.stringify(rows);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ["id", "patientName", "reason", "startsAt"]);
    assert.equal("reminderCalled" in row, false);
    assert.equal("called" in row, false);
  }
  for (const p of listPatients()) assert.equal(text.includes(p.phone), false);
});
