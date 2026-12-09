import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { listAppointments, seedAppointments } from "./appointments/appointments.mjs";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

export function createApp({ appointments = seedAppointments() } = {}) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/api/appointments") {
      return json(res, 200, listAppointments(appointments));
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
    json(res, 404, { error: "not found" });
  });
}

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`Clinic Reminders on http://localhost:${port}`));
}
