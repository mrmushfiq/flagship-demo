import { test } from "node:test";
import assert from "node:assert/strict";
import { seedAppointments } from "../src/appointments/appointments.mjs";
import { isTomorrow, listReminderCalls, setReminderCalled } from "../src/appointments/reminders.mjs";
import { listPatients } from "../src/patients/patients.mjs";

// A fixed "now" in the server's local time zone, so the tests hold in any zone.
const NOW = new Date(2026, 2, 2, 8, 0, 0, 0);
const ROW_KEYS = ["called", "id", "patientName", "reason", "startsAt"];

// Local wall-clock time, days from NOW's date.
function local(days, hour, minute = 0, second = 0, ms = 0) {
  return new Date(2026, 2, 2 + days, hour, minute, second, ms).toISOString();
}

function appt(id, startsAt, extra = {}) {
  return { id, patientId: "p3", startsAt, reason: "Vaccination", reminderCalled: false, ...extra };
}

function assertNoPhone(value) {
  const text = JSON.stringify(value);
  for (const p of listPatients()) assert.equal(text.includes(p.phone), false, "a phone number leaked");
}

test("seeded appointments start with reminderCalled false", () => {
  for (const a of seedAppointments(NOW)) assert.equal(a.reminderCalled, false);
});

test("lists only tomorrow's appointments in time order", () => {
  const appointments = [
    appt("t2", local(1, 14, 15), { patientId: "p4", reason: "Check-up" }),
    appt("d1", local(0, 9)),
    appt("t1", local(1, 11)),
    appt("d2", local(0, 10, 30)),
    appt("f1", local(3, 16)),
  ];
  const rows = listReminderCalls(appointments, NOW);
  assert.deepEqual(rows.map((r) => r.id), ["t1", "t2"]);
  assert.deepEqual(rows[0], {
    id: "t1",
    startsAt: local(1, 11),
    reason: "Vaccination",
    patientName: "Cleo Placeholder",
    called: false,
  });
  assert.equal(rows[1].patientName, "Dev Testperson");
});

test("lists the seed's two appointments for tomorrow", () => {
  const rows = listReminderCalls(seedAppointments(NOW), NOW);
  assert.deepEqual(rows.map((r) => r.id), ["a3", "a4"]);
});

test("includes 00:00 and 23:59 tomorrow, excludes 23:59 today and 00:00 the day after", () => {
  const appointments = [
    appt("lateToday", local(0, 23, 59)),
    appt("startTomorrow", local(1, 0, 0)),
    appt("endTomorrow", local(1, 23, 59)),
    appt("dayAfter", local(2, 0, 0)),
  ];
  const rows = listReminderCalls(appointments, NOW);
  assert.deepEqual(rows.map((r) => r.id), ["startTomorrow", "endTomorrow"]);
  assert.equal(isTomorrow(local(1, 23, 59, 59, 999), NOW), true);
  assert.equal(isTomorrow(local(0, 23, 59, 59, 999), NOW), false);
});

test("tomorrow follows the moment of the request, not the time of day", () => {
  const startsAt = local(1, 0, 0);
  assert.equal(isTomorrow(startsAt, new Date(2026, 2, 2, 0, 0, 0, 0)), true);
  assert.equal(isTomorrow(startsAt, new Date(2026, 2, 2, 23, 59, 59, 999)), true);
  assert.equal(isTomorrow(startsAt, new Date(2026, 2, 3, 0, 0, 0, 0)), false);
});

test("tomorrow crosses month and year ends", () => {
  assert.equal(isTomorrow(new Date(2027, 0, 1, 9).toISOString(), new Date(2026, 11, 31, 17)), true);
  assert.equal(isTomorrow(new Date(2026, 2, 1, 9).toISOString(), new Date(2026, 1, 28, 17)), true);
});

test("an unparseable start time is never tomorrow", () => {
  assert.equal(isTomorrow("not a date", NOW), false);
  assert.equal(isTomorrow(undefined, NOW), false);
});

test("returns an empty list when nothing is tomorrow", () => {
  const appointments = [appt("d1", local(0, 9)), appt("f1", local(3, 16))];
  assert.deepEqual(listReminderCalls(appointments, NOW), []);
  assert.deepEqual(listReminderCalls([], NOW), []);
});

test("reports called true and false per appointment", () => {
  const appointments = [
    appt("t1", local(1, 11), { reminderCalled: true }),
    appt("t2", local(1, 14, 15)),
    appt("t3", local(1, 15)),
  ];
  delete appointments[2].reminderCalled; // a record without the field reads as not called
  appointments.push(appt("t4", local(1, 16), { reminderCalled: "yes" })); // only true counts
  const rows = listReminderCalls(appointments, NOW);
  assert.deepEqual(rows.map((r) => [r.id, r.called]), [
    ["t1", true],
    ["t2", false],
    ["t3", false],
    ["t4", false],
  ]);
});

test("rows have exactly id, startsAt, reason, patientName, called", () => {
  const appointments = [
    appt("t1", local(1, 11), { phone: "555-0103", notes: "private" }),
    appt("t2", local(1, 12), { patientId: "nobody" }),
  ];
  const rows = listReminderCalls(appointments, NOW);
  for (const row of rows) assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
  assert.equal(rows[1].patientName, "Unknown patient");
  assertNoPhone(rows);
  assertNoPhone(listReminderCalls(seedAppointments(NOW), NOW));
});

test("marking tomorrow's appointment sets called", () => {
  const appointments = seedAppointments(NOW);
  const result = setReminderCalled(appointments, "a3", true, NOW);
  assert.equal(result.status, 200);
  assert.deepEqual(Object.keys(result.row).sort(), ROW_KEYS);
  assert.equal(result.row.id, "a3");
  assert.equal(result.row.called, true);
  assertNoPhone(result);
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, true);
  assert.equal(listReminderCalls(appointments, NOW).find((r) => r.id === "a3").called, true);
  assert.equal(appointments.find((a) => a.id === "a4").reminderCalled, false);
});

test("marking twice succeeds and stays called", () => {
  const appointments = seedAppointments(NOW);
  setReminderCalled(appointments, "a3", true, NOW);
  const again = setReminderCalled(appointments, "a3", true, NOW);
  assert.equal(again.status, 200);
  assert.equal(again.row.called, true);
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, true);
});

test("undo sets called back to false; undo of an unmarked one succeeds", () => {
  const appointments = seedAppointments(NOW);
  setReminderCalled(appointments, "a3", true, NOW);
  const undo = setReminderCalled(appointments, "a3", false, NOW);
  assert.equal(undo.status, 200);
  assert.equal(undo.row.called, false);
  assertNoPhone(undo);
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, false);

  const undoUnmarked = setReminderCalled(appointments, "a4", false, NOW);
  assert.equal(undoUnmarked.status, 200);
  assert.equal(undoUnmarked.row.called, false);
  assert.equal(appointments.find((a) => a.id === "a4").reminderCalled, false);
});

test("refuses an appointment that is not tomorrow", () => {
  const appointments = seedAppointments(NOW);
  const before = structuredClone(appointments);
  for (const id of ["a1", "a2", "a5"]) {
    const result = setReminderCalled(appointments, id, true, NOW);
    assert.deepEqual(result, { status: 409 });
  }
  appointments.find((a) => a.id === "a1").reminderCalled = true;
  before.find((a) => a.id === "a1").reminderCalled = true;
  assert.deepEqual(setReminderCalled(appointments, "a1", false, NOW), { status: 409 });
  assert.deepEqual(appointments, before);
});

test("refuses an unknown id", () => {
  const appointments = seedAppointments(NOW);
  const before = structuredClone(appointments);
  for (const id of ["zz9", "", "a3/x", "../a3", "a".repeat(65), "__proto__", "constructor"]) {
    assert.deepEqual(setReminderCalled(appointments, id, true, NOW), { status: 404 });
  }
  assert.deepEqual(appointments, before);
});

// Property: for many random appointment times around NOW, the list holds exactly
// those whose local calendar date is the day after NOW's, sorted, with five keys.
test("property: the list is exactly the appointments on the next local calendar day", () => {
  let seed = 20260302;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const tomorrow = new Date(NOW);
  tomorrow.setDate(tomorrow.getDate() + 1);
  for (let round = 0; round < 50; round++) {
    const appointments = [];
    for (let i = 0; i < 40; i++) {
      const offsetMs = Math.floor((random() * 4 - 1) * 24 * 60 * 60 * 1000); // -1 to +3 days
      appointments.push(appt(`r${round}-${i}`, new Date(NOW.getTime() + offsetMs).toISOString(), {
        patientId: `p${1 + Math.floor(random() * 4)}`,
        reminderCalled: random() < 0.5,
      }));
    }
    const expected = appointments
      .filter((a) => {
        const d = new Date(a.startsAt);
        return d.getFullYear() === tomorrow.getFullYear()
          && d.getMonth() === tomorrow.getMonth()
          && d.getDate() === tomorrow.getDate();
      })
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const rows = listReminderCalls(appointments, NOW);
    assert.deepEqual(rows.map((r) => r.id), expected.map((a) => a.id));
    assert.deepEqual(rows.map((r) => r.called), expected.map((a) => a.reminderCalled));
    for (const row of rows) assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
    assertNoPhone(rows);
  }
});
