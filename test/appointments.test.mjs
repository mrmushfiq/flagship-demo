import { test } from "node:test";
import assert from "node:assert/strict";
import { listAppointments, seedAppointments } from "../src/appointments/appointments.mjs";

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
