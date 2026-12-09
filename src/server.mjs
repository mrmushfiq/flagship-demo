import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { listAppointments, seedAppointments } from "./appointments/appointments.mjs";
import { listReminderCalls, setReminderCalled } from "./appointments/reminders.mjs";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

const REMINDER_CALLS = "/api/reminder-calls";
// One appointment's reminder call. The segment is the raw :id, never URL-decoded.
const REMINDER_CALL = /^\/api\/reminder-calls\/([^/]+)$/;

// Fixed bodies: an error never echoes the id or names a patient.
const ERRORS = {
  404: { error: "not found" },
  409: { error: "not tomorrow" },
  415: { error: "unsupported media type" },
  500: { error: "server error" },
};

// `now` returns the current Date; tests pass a fixed one to pin "tomorrow".
export function createApp({ now = () => new Date(), appointments = seedAppointments(now()) } = {}) {
  const handle = async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/api/appointments") {
      return json(res, 200, listAppointments(appointments));
    }
    // Reminder routes match the raw request path, never the resolved one, so a
    // target that only resolves to them (dot segments, backslashes, "//host")
    // falls through to the 404 below and changes nothing.
    const path = exactPath(req.url);
    if (req.method === "GET" && path === REMINDER_CALLS) {
      return json(res, 200, listReminderCalls(appointments, now()));
    }
    const reminderCall = path === null ? null : REMINDER_CALL.exec(path);
    if (reminderCall && (req.method === "POST" || req.method === "DELETE")) {
      // Mark and undo need a JSON content type: a cross-site form can't send it
      // without a CORS preflight, and no preflight is ever answered. Body ignored.
      if (mediaType(req.headers["content-type"]) !== "application/json") return json(res, 415, ERRORS[415]);
      // setReminderCalled answers 404 for an id that doesn't match the id pattern.
      const result = setReminderCalled(appointments, reminderCall[1], req.method === "POST", now());
      return result.status === 200 ? json(res, 200, result.row) : json(res, result.status, ERRORS[result.status]);
    }
    if (req.method === "GET") {
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (!file.includes("..")) {
        try {
          const body = await readFile(join(PUBLIC, file));
          res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain" });
          return res.end(body);
        } catch {}
      }
    }
    json(res, 404, ERRORS[404]);
  };

  // Any error thrown while handling a request answers a fixed 500 and keeps the
  // server (and every mark in memory) running. Nothing from the request is logged.
  return createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch {
      if (res.headersSent) return res.destroy();
      try {
        json(res, 500, ERRORS[500]);
      } catch {
        res.destroy();
      }
    }
  });
}

// The request target's path, raw (not decoded or resolved), without the query
// string. null when it isn't an exact origin-form path: it must start with a
// single "/", hold no backslash, and have no "." or ".." segment, written
// plainly or percent-encoded in any case ("%2e", ".%2E", ...).
function exactPath(target) {
  const path = target.split("?", 1)[0];
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;
  if (path.split("/").some((segment) => /^(?:\.|%2e){1,2}$/i.test(segment))) return null;
  return path;
}

// The Content-Type header's part before the first ";", trimmed and lower-cased.
// A missing header is an empty media type.
function mediaType(header) {
  return typeof header === "string" ? header.split(";", 1)[0].trim().toLowerCase() : "";
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(text) });
  res.end(text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`Clinic Reminders on http://localhost:${port}`));
}
