import { test } from "node:test";
import assert from "node:assert/strict";
import { connect } from "node:net";
import { createApp } from "../src/server.mjs";
import { seedAppointments } from "../src/appointments/appointments.mjs";
import { listPatients } from "../src/patients/patients.mjs";

// A fixed "now" in local time. The seed puts a1 and a2 today, a3 (11:00) and
// a4 (14:15) tomorrow, and a5 three days on.
const NOW = new Date(2026, 2, 2, 8, 0, 0, 0);
const ROW_KEYS = ["called", "id", "patientName", "reason", "startsAt"];
const JSON_TYPE = { "content-type": "application/json" };

function start(t, options = {}) {
  const appointments = options.appointments ?? seedAppointments(NOW);
  const server = createApp({ appointments, now: () => NOW, ...options }).listen(0);
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  return { appointments, base, port: server.address().port };
}

async function call(base, path, init = {}) {
  const res = await fetch(base + path, init);
  const text = await res.text();
  return { res, text, body: text ? JSON.parse(text) : undefined };
}

function assertJson(res) {
  assert.equal(res.headers.get("content-type"), "application/json");
}

function assertNoPhone(text) {
  for (const p of listPatients()) assert.equal(text.includes(p.phone), false, "a phone number leaked");
}

function assertNoPatientName(text) {
  for (const p of listPatients()) assert.equal(text.includes(p.name), false, "a patient name leaked");
}

function marks(appointments) {
  return appointments.map((a) => [a.id, a.reminderCalled]);
}

// Sends raw bytes and returns the raw response, so a malformed request target
// reaches the server as written.
function raw(port, request) {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "localhost", () => socket.write(request));
    let data = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => (data += chunk));
    socket.on("end", () => resolve(data));
    socket.on("error", reject);
    socket.setTimeout(2000, () => {
      socket.destroy();
      resolve(data);
    });
  });
}

test("GET /api/appointments returns the list", async (t) => {
  const server = createApp().listen(0);
  t.after(() => server.close());
  const { port } = server.address();
  const res = await fetch(`http://localhost:${port}/api/appointments`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).length, 5);
});

test("GET /api/appointments keeps its four fields, even after a mark", async (t) => {
  const { base } = start(t);
  await call(base, "/api/reminder-calls/a3", { method: "POST", headers: JSON_TYPE, body: "{}" });
  const { res, body, text } = await call(base, "/api/appointments");
  assert.equal(res.status, 200);
  assert.equal(body.length, 5);
  for (const row of body) assert.deepEqual(Object.keys(row).sort(), ["id", "patientName", "reason", "startsAt"]);
  assertNoPhone(text);
});

test("GET /api/reminder-calls returns tomorrow's two appointments", async (t) => {
  const { base } = start(t);
  const { res, body } = await call(base, "/api/reminder-calls");
  assert.equal(res.status, 200);
  assertJson(res);
  assert.deepEqual(body.map((r) => r.id), ["a3", "a4"]);
  assert.deepEqual(body[0], {
    id: "a3",
    startsAt: new Date(2026, 2, 3, 11, 0).toISOString(),
    reason: "Vaccination",
    patientName: "Cleo Placeholder",
    called: false,
  });
  assert.equal(body[1].patientName, "Dev Testperson");
});

test("GET /api/reminder-calls ignores the query string", async (t) => {
  const { base } = start(t);
  const { res, body } = await call(base, "/api/reminder-calls?day=today&id=a1");
  assert.equal(res.status, 200);
  assert.deepEqual(body.map((r) => r.id), ["a3", "a4"]);
});

test("GET /api/reminder-calls returns [] when nothing is tomorrow", async (t) => {
  const appointments = seedAppointments(NOW).filter((a) => !["a3", "a4"].includes(a.id));
  const { base } = start(t, { appointments });
  const { res, body } = await call(base, "/api/reminder-calls");
  assert.equal(res.status, 200);
  assert.deepEqual(body, []);
});

test("GET /api/reminder-calls follows the now option", async (t) => {
  // The seed is laid out for NOW; a day later, a3 and a4 are "today" and nothing is tomorrow.
  const later = new Date(2026, 2, 3, 8, 0);
  const { base } = start(t, { now: () => later });
  const { body } = await call(base, "/api/reminder-calls");
  assert.deepEqual(body, []);
});

test("createApp seeds the appointments from now() when none are passed", async (t) => {
  const server = createApp({ now: () => NOW }).listen(0);
  t.after(() => server.close());
  const { body } = await call(`http://localhost:${server.address().port}`, "/api/reminder-calls");
  assert.deepEqual(body.map((r) => r.id), ["a3", "a4"]);
});

test("POST /api/reminder-calls/:id returns the row with called true", async (t) => {
  const { base, appointments } = start(t);
  const { res, body, text } = await call(base, "/api/reminder-calls/a3", { method: "POST", headers: JSON_TYPE, body: "{}" });
  assert.equal(res.status, 200);
  assertJson(res);
  assert.deepEqual(Object.keys(body).sort(), ROW_KEYS);
  assert.deepEqual(body, {
    id: "a3",
    startsAt: new Date(2026, 2, 3, 11, 0).toISOString(),
    reason: "Vaccination",
    patientName: "Cleo Placeholder",
    called: true,
  });
  assertNoPhone(text);
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, true);
});

test("POST twice succeeds and stays called", async (t) => {
  const { base } = start(t);
  await call(base, "/api/reminder-calls/a3", { method: "POST", headers: JSON_TYPE, body: "{}" });
  const { res, body } = await call(base, "/api/reminder-calls/a3", { method: "POST", headers: JSON_TYPE, body: "{}" });
  assert.equal(res.status, 200);
  assert.equal(body.called, true);
});

test("a mark shows in a later GET /api/reminder-calls", async (t) => {
  const { base } = start(t);
  await call(base, "/api/reminder-calls/a4", { method: "POST", headers: JSON_TYPE, body: "{}" });
  const { body } = await call(base, "/api/reminder-calls");
  assert.deepEqual(body.map((r) => [r.id, r.called]), [["a3", false], ["a4", true]]);
});

test("DELETE /api/reminder-calls/:id returns the row with called false", async (t) => {
  const { base, appointments } = start(t);
  await call(base, "/api/reminder-calls/a3", { method: "POST", headers: JSON_TYPE, body: "{}" });
  const { res, body, text } = await call(base, "/api/reminder-calls/a3", { method: "DELETE", headers: JSON_TYPE, body: "{}" });
  assert.equal(res.status, 200);
  assertJson(res);
  assert.deepEqual(Object.keys(body).sort(), ROW_KEYS);
  assert.equal(body.id, "a3");
  assert.equal(body.called, false);
  assertNoPhone(text);
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, false);
  const list = await call(base, "/api/reminder-calls");
  assert.equal(list.body.find((r) => r.id === "a3").called, false);
});

test("DELETE of an unmarked appointment succeeds and stays unmarked", async (t) => {
  const { base } = start(t);
  const { res, body } = await call(base, "/api/reminder-calls/a4", { method: "DELETE", headers: JSON_TYPE });
  assert.equal(res.status, 200);
  assert.equal(body.called, false);
});

test("POST for an unknown id answers 404 and changes nothing", async (t) => {
  const { base, appointments } = start(t);
  const before = marks(appointments);
  for (const method of ["POST", "DELETE"]) {
    for (const id of ["zz9", "a3%20", "a%33", "a".repeat(65), "a3.json", "%2e%2e"]) {
      const { res, text } = await call(base, `/api/reminder-calls/${id}`, { method, headers: JSON_TYPE, body: "{}" });
      assert.equal(res.status, 404, `${method} ${id}`);
      assertJson(res);
      assert.equal(text, '{"error":"not found"}');
    }
  }
  assert.deepEqual(marks(appointments), before);
});

test("POST for today's appointment answers 409 with no patient name", async (t) => {
  const { base, appointments } = start(t);
  const before = marks(appointments);
  for (const method of ["POST", "DELETE"]) {
    for (const id of ["a1", "a2", "a5"]) {
      const { res, text } = await call(base, `/api/reminder-calls/${id}`, { method, headers: JSON_TYPE, body: "{}" });
      assert.equal(res.status, 409, `${method} ${id}`);
      assertJson(res);
      assert.equal(text, '{"error":"not tomorrow"}');
      assertNoPatientName(text);
    }
  }
  assert.deepEqual(marks(appointments), before);
});

test("POST without a JSON content type answers 415 and changes nothing", async (t) => {
  const { base, appointments } = start(t);
  const before = marks(appointments);
  const refused = [
    { "content-type": "application/x-www-form-urlencoded" },
    { "content-type": "text/plain" },
    { "content-type": "application/jsonx" },
    { "content-type": "text/json" },
    { "content-type": "application/json-patch+json" },
    { "content-type": "multipart/form-data; boundary=x" },
    {}, // no content type header at all
  ];
  for (const method of ["POST", "DELETE"]) {
    for (const headers of refused) {
      const init = { method, headers };
      if (headers["content-type"]) init.body = "a=1";
      const { res, text } = await call(base, "/api/reminder-calls/a3", init);
      assert.equal(res.status, 415, `${method} ${JSON.stringify(headers)}`);
      assertJson(res);
      assert.equal(text, '{"error":"unsupported media type"}');
    }
  }
  assert.deepEqual(marks(appointments), before);
});

test("the media type is the part before ';', trimmed and lower-cased", async (t) => {
  const { base } = start(t);
  for (const type of ["application/json; charset=utf-8", "Application/JSON", "  application/json  ;charset=utf-8"]) {
    const { res, body } = await call(base, "/api/reminder-calls/a3", { method: "POST", headers: { "content-type": type }, body: "{}" });
    assert.equal(res.status, 200, type);
    assert.equal(body.called, true);
  }
});

test("checks run in the order 415, 404, 409", async (t) => {
  const { base } = start(t);
  const form = { "content-type": "application/x-www-form-urlencoded" };
  // Wrong type wins over an unknown id and over a day that is not tomorrow.
  assert.equal((await call(base, "/api/reminder-calls/zz9", { method: "POST", headers: form, body: "a=1" })).res.status, 415);
  assert.equal((await call(base, "/api/reminder-calls/a1", { method: "POST", headers: form, body: "a=1" })).res.status, 415);
  assert.equal((await call(base, "/api/reminder-calls/bad.id", { method: "DELETE" })).res.status, 415);
  // With the right type, an unknown id is 404 and a known one not tomorrow is 409.
  assert.equal((await call(base, "/api/reminder-calls/zz9", { method: "POST", headers: JSON_TYPE })).res.status, 404);
  assert.equal((await call(base, "/api/reminder-calls/a1", { method: "POST", headers: JSON_TYPE })).res.status, 409);
});

test("a non-JSON POST to a path outside /api/reminder-calls/:id answers 404, not 415", async (t) => {
  const { base, appointments } = start(t);
  const before = marks(appointments);
  const form = { "content-type": "application/x-www-form-urlencoded" };
  for (const path of ["/api/reminder-calls", "/api/reminder-calls/", "/api/reminder-calls/a3/x", "/api/reminder-calls//a3"]) {
    for (const headers of [form, JSON_TYPE]) {
      const { res, text } = await call(base, path, { method: "POST", headers, body: "{}" });
      assert.equal(res.status, 404, `POST ${path} ${headers["content-type"]}`);
      assertJson(res);
      assert.equal(text, '{"error":"not found"}');
    }
  }
  for (const method of ["PUT", "PATCH"]) {
    const { res } = await call(base, "/api/reminder-calls/a3", { method, headers: JSON_TYPE, body: "{}" });
    assert.equal(res.status, 404, method);
  }
  assert.equal((await call(base, "/api/reminder-calls", { method: "DELETE", headers: JSON_TYPE })).res.status, 404);
  assert.equal((await call(base, "/api/reminder-calls/a3")).res.status, 404); // GET of one row is not a route
  assert.deepEqual(marks(appointments), before);
});

test("OPTIONS /api/reminder-calls/:id sends no Access-Control-Allow-* header", async (t) => {
  const { base } = start(t);
  for (const path of ["/api/reminder-calls/a3", "/api/reminder-calls"]) {
    const res = await fetch(base + path, {
      method: "OPTIONS",
      headers: {
        origin: "http://evil.example",
        "access-control-request-method": "DELETE",
        "access-control-request-headers": "content-type",
      },
    });
    assert.equal(res.status, 404);
    for (const name of res.headers.keys()) assert.equal(name.startsWith("access-control-"), false, name);
  }
  const res = await fetch(base + "/api/reminder-calls", { headers: { origin: "http://evil.example" } });
  for (const name of res.headers.keys()) assert.equal(name.startsWith("access-control-"), false, name);
});

test("a malformed request target answers without crashing, and the server still answers a following request", async (t) => {
  const { base, port, appointments } = start(t);
  await call(base, "/api/reminder-calls/a3", { method: "POST", headers: JSON_TYPE, body: "{}" });
  // Nothing from the request may be logged (threat model F6).
  const logs = ["log", "error", "warn", "info", "debug"].map((name) => t.mock.method(console, name, () => {}));
  for (const target of ["http://localhost:99999/api/reminder-calls", "http://[bad/"]) {
    const response = await raw(port, `GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
    const [head, body] = response.split("\r\n\r\n");
    assert.match(head, /^HTTP\/1\.1 500 /, target);
    assert.match(head, /content-type: application\/json/i);
    assert.equal(body, '{"error":"server error"}');
  }
  for (const mock of logs) assert.equal(mock.mock.callCount(), 0);
  // The process kept running, so the mark made before is still there.
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, true);
  const { res, body } = await call(base, "/api/reminder-calls");
  assert.equal(res.status, 200);
  assert.deepEqual(body.map((r) => [r.id, r.called]), [["a3", true], ["a4", false]]);
});

// fetch resolves dot segments before sending, so these go over a raw socket to
// reach the server exactly as written.
function rawJson(port, method, target, contentType = "application/json") {
  return raw(port, `${method} ${target} HTTP/1.1\r\nHost: localhost\r\nContent-Type: ${contentType}\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}`);
}

function statusOf(response) {
  return Number(response.split(" ", 2)[1]);
}

const NOT_EXACT_TARGETS = [
  "/api/reminder-calls/x/../a3",
  "/api/reminder-calls/zz/%2e%2e/a3",
  "/api/reminder-calls/zz/%2E%2e/a3",
  "/api/reminder-calls/zz/.%2E/a3",
  "/api\\reminder-calls\\a3",
  "/api/reminder-calls\\a3",
  "//evil/api/reminder-calls/a3",
  "/api/reminder-calls/./a3",
  "/api/reminder-calls/%2e/a3",
  "/api/./reminder-calls/a3",
  "/x/../api/reminder-calls/a3",
  "/api/reminder-calls/a3/.",
  "/api/reminder-calls/a3/..",
  "http://localhost/api/reminder-calls/a3",
];

test("a mark on a path that only resolves to /api/reminder-calls/:id answers 404 and changes nothing", async (t) => {
  const { port, appointments } = start(t);
  for (const method of ["POST", "DELETE"]) {
    for (const target of NOT_EXACT_TARGETS) {
      for (const type of ["application/json", "application/x-www-form-urlencoded"]) {
        const response = await rawJson(port, method, target, type);
        assert.equal(statusOf(response), 404, `${method} ${target} ${type}`);
        assert.match(response, /content-type: application\/json/i);
        assert.equal(response.split("\r\n\r\n")[1], '{"error":"not found"}');
      }
    }
  }
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, false);
});

test("an undo on a path that only resolves to /api/reminder-calls/:id answers 404 and keeps the mark", async (t) => {
  const { base, port, appointments } = start(t);
  await call(base, "/api/reminder-calls/a3", { method: "POST", headers: JSON_TYPE, body: "{}" });
  for (const target of NOT_EXACT_TARGETS) {
    assert.equal(statusOf(await rawJson(port, "DELETE", target)), 404, target);
  }
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, true);
});

test("the list on a path that only resolves to /api/reminder-calls answers 404", async (t) => {
  const { port } = start(t);
  for (const target of ["/api/x/../reminder-calls", "/api/%2e/reminder-calls", "//evil/api/reminder-calls", "/api\\reminder-calls"]) {
    const response = await raw(port, `GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
    assert.equal(statusOf(response), 404, target);
  }
});

test("an exact raw path still marks, with or without a query string", async (t) => {
  const { port, appointments } = start(t);
  const response = await rawJson(port, "POST", "/api/reminder-calls/a3?from=desk");
  assert.equal(statusOf(response), 200);
  assert.equal(JSON.parse(response.split("\r\n\r\n")[1]).called, true);
  assert.equal(statusOf(await rawJson(port, "POST", "/api/reminder-calls/a1", "text/plain")), 415);
  assert.equal(statusOf(await rawJson(port, "POST", "/api/reminder-calls/a1")), 409);
  assert.equal(appointments.find((a) => a.id === "a3").reminderCalled, true);
});

test("GET /api/appointments and static files are served as before", async (t) => {
  const { base } = start(t);
  const list = await fetch(base + "/api/appointments?x=1");
  assert.equal(list.status, 200);
  assert.equal((await list.json()).length, 5);
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("content-type"), "text/html");
  const script = await fetch(base + "/app.js");
  assert.equal(script.status, 200);
  assert.equal(script.headers.get("content-type"), "text/javascript");
  assert.equal((await fetch(base + "/missing.css")).status, 404);
});

test("never exposes a phone number: GET /api/reminder-calls, POST and DELETE bodies hold no seeded phone number", async (t) => {
  const { base } = start(t);
  const texts = [];
  texts.push((await call(base, "/api/reminder-calls")).text);
  for (const id of ["a3", "a4"]) {
    texts.push((await call(base, `/api/reminder-calls/${id}`, { method: "POST", headers: JSON_TYPE, body: "{}" })).text);
    texts.push((await call(base, `/api/reminder-calls/${id}`, { method: "DELETE", headers: JSON_TYPE, body: "{}" })).text);
  }
  texts.push((await call(base, "/api/reminder-calls/a1", { method: "POST", headers: JSON_TYPE })).text);
  texts.push((await call(base, "/api/reminder-calls/zz9", { method: "POST", headers: JSON_TYPE })).text);
  texts.push((await call(base, "/api/reminder-calls/a3", { method: "POST" })).text);
  for (const text of texts) assertNoPhone(text);
  const [list, mark, undo] = texts.map((text) => JSON.parse(text));
  for (const row of list) assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
  assert.deepEqual(Object.keys(mark).sort(), ROW_KEYS);
  assert.deepEqual(Object.keys(undo).sort(), ROW_KEYS);
});
