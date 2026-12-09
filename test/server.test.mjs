import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.mjs";

test("GET /api/appointments returns the list", async (t) => {
  const server = createApp().listen(0);
  t.after(() => server.close());
  const { port } = server.address();
  const res = await fetch(`http://localhost:${port}/api/appointments`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).length, 5);
});
