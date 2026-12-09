import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// "Tomorrow" is the server's local calendar day (R1). In a UTC process a rule
// built on UTC days would pass every other test, so these checks run again in
// child processes whose TZ is far from UTC, on both sides of it.

const REMINDERS = new URL("../src/appointments/reminders.mjs", import.meta.url).href;

// Runs in the child. Times are built from local wall-clock parts, so each
// expectation is the local-day rule whatever TZ the child has.
const CHILD = `
const { isTomorrow, listReminderCalls } = await import(process.env.REMINDERS_URL);
const at = (day, h, m = 0, s = 0, ms = 0) => new Date(2026, 2, day, h, m, s, ms);
const failures = [];
// Early, mid-morning and late "now" on 2 March, so the UTC date of "now"
// differs from the local one in at least one of them in every zone below.
for (const hour of [0, 8, 23]) {
  const now = at(2, hour, 30);
  const checks = [
    ["00:00 tomorrow", at(3, 0, 0), true],
    ["23:59:59.999 tomorrow", at(3, 23, 59, 59, 999), true],
    ["23:59:59.999 today", at(2, 23, 59, 59, 999), false],
    ["00:00 the day after", at(4, 0, 0), false],
    ["noon today", at(2, 12), false],
    ["noon tomorrow", at(3, 12), true],
  ];
  for (const [name, when, want] of checks) {
    const got = isTomorrow(when.toISOString(), now);
    if (got !== want) failures.push(\`now \${hour}:30, \${name}: got \${got}\`);
  }
  const appointments = [
    ["lateToday", at(2, 23, 59)],
    ["startTomorrow", at(3, 0, 0)],
    ["endTomorrow", at(3, 23, 59)],
    ["dayAfter", at(4, 0, 0)],
  ].map(([id, when]) => ({ id, patientId: "p3", startsAt: when.toISOString(), reason: "Vaccination", reminderCalled: false }));
  const ids = listReminderCalls(appointments, now).map((r) => r.id).join(",");
  if (ids !== "startTomorrow,endTomorrow") failures.push(\`now \${hour}:30, midnight boundaries: got [\${ids}]\`);
}
process.stdout.write(JSON.stringify({ offset: new Date(2026, 2, 2).getTimezoneOffset(), failures }));
`;

function runIn(tz) {
  const child = spawnSync(process.execPath, ["--input-type=module", "--eval", CHILD], {
    env: { ...process.env, TZ: tz, REMINDERS_URL: REMINDERS },
    encoding: "utf8",
  });
  assert.equal(child.status, 0, `child in ${tz} exited ${child.status}: ${child.stderr}`);
  return JSON.parse(child.stdout);
}

// Expected UTC offsets on 2 March 2026 (getTimezoneOffset is minutes behind UTC),
// so a zone the runtime doesn't know (it would fall back to UTC) fails the test.
for (const [tz, offset] of [["Pacific/Kiritimati", -840], ["America/New_York", 300], ["Pacific/Pago_Pago", 660]]) {
  test(`tomorrow and the midnight boundaries follow the local day in ${tz}`, () => {
    const result = runIn(tz);
    assert.equal(result.offset, offset, `the child did not run in ${tz}`);
    assert.deepEqual(result.failures, []);
  });
}
