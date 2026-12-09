const when = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

async function load() {
  const rows = await (await fetch("/api/appointments")).json();
  const body = document.getElementById("appointments");
  body.replaceChildren(
    ...rows.map((a) => {
      const tr = document.createElement("tr");
      for (const text of [when.format(new Date(a.startsAt)), a.patientName, a.reason]) {
        const td = document.createElement("td");
        td.textContent = text;
        tr.append(td);
      }
      return tr;
    }),
  );
}

load();

// Reminder calls. Every string is copy.md's, by key; {name} is the patient's name.
// Text is set with textContent only, and nothing here reads or shows a phone number.
const COPY = {
  loading: "Loading…",
  needsCall: "Needs a call",
  called: "Called",
  markCalled: "Mark as called",
  markCalledLabel: "Mark as called: {name}",
  undo: "Undo",
  undoLabel: "Undo called mark: {name}",
  announceCalled: "{name} marked as called.",
  announceUndone: "{name} needs a call again.",
  emptyNone: "No appointments tomorrow.",
  emptyAllDone: "All of tomorrow's patients have been called.",
  errorLoad: "Reminder calls didn't load. Reload the page to try again.",
  errorSave: "That change wasn't saved. Try again.",
  errorDayChanged: "The date has changed. The list now shows the next day's appointments.",
};

const ROUTE = "/api/reminder-calls";
const heading = document.getElementById("reminders-heading");
const notice = document.getElementById("reminders-notice");
const status = document.getElementById("reminders-status");
const table = document.querySelector(".reminders-table");
const list = document.getElementById("reminder-calls");
const live = document.getElementById("reminders-live");

let rows = [];
let loadId = 0;
let announceTimer;

const fill = (text, name) => text.replace("{name}", () => name);

function show(el, text, tone) {
  el.textContent = text;
  if (tone) el.dataset.tone = tone;
  else delete el.dataset.tone;
  el.hidden = false;
}

function hide(el) {
  el.textContent = "";
  delete el.dataset.tone;
  el.hidden = true;
}

// Clear, then set, so the same text announced twice in a row is read twice.
function announce(text) {
  clearTimeout(announceTimer);
  live.textContent = "";
  announceTimer = setTimeout(() => {
    live.textContent = text;
  }, 50);
}

function isRow(r) {
  return (
    r !== null &&
    typeof r === "object" &&
    typeof r.id === "string" &&
    typeof r.startsAt === "string" &&
    typeof r.reason === "string" &&
    typeof r.patientName === "string" &&
    typeof r.called === "boolean"
  );
}

function cell(className, text) {
  const td = document.createElement("td");
  td.setAttribute("role", "cell");
  td.className = className;
  if (text !== undefined) td.textContent = text;
  return td;
}

function buildRow(r) {
  const tr = document.createElement("tr");
  tr.setAttribute("role", "row");
  tr.dataset.state = r.called ? "called" : "needs-call";
  tr.dataset.id = r.id;

  const state = document.createElement("span");
  state.className = "reminder-state";
  state.textContent = r.called ? COPY.called : COPY.needsCall;

  const button = document.createElement("button");
  button.type = "button";
  button.className = r.called ? "btn btn-secondary" : "btn btn-primary";
  button.textContent = r.called ? COPY.undo : COPY.markCalled;
  button.setAttribute("aria-label", fill(r.called ? COPY.undoLabel : COPY.markCalledLabel, r.patientName));
  button.addEventListener("click", () => change(r.id, button));

  const inner = document.createElement("div");
  inner.className = "r-status-inner";
  inner.append(state, button);
  const last = cell("r-status");
  last.append(inner);

  tr.append(
    cell("r-when", when.format(new Date(r.startsAt))),
    cell("r-patient", r.patientName),
    cell("r-reason", r.reason),
    last,
  );
  return tr;
}

// The list's own status line, recomputed every time rows render.
function renderStatus() {
  if (rows.length === 0) show(status, COPY.emptyNone);
  else if (rows.every((r) => r.called)) show(status, COPY.emptyAllDone, "success");
  else hide(status);
}

function render() {
  table.hidden = rows.length === 0;
  list.replaceChildren(...rows.map(buildRow));
  renderStatus();
}

function renderLoading() {
  const td = cell("r-loading", COPY.loading);
  td.colSpan = 4;
  const tr = document.createElement("tr");
  tr.setAttribute("role", "row");
  tr.append(td);
  list.replaceChildren(tr);
  table.hidden = false;
  hide(notice);
  hide(status);
}

async function loadReminders() {
  const id = ++loadId;
  renderLoading();
  let loaded;
  try {
    const res = await fetch(ROUTE);
    if (!res.ok) throw new Error("status");
    loaded = await res.json();
    if (!Array.isArray(loaded) || !loaded.every(isRow)) throw new Error("shape");
  } catch {
    if (id !== loadId) return;
    rows = [];
    table.hidden = true;
    list.replaceChildren();
    show(status, COPY.errorLoad, "error");
    return;
  }
  if (id !== loadId) return;
  rows = loaded;
  render();
}

// Mark (POST) or undo (DELETE) one row, then replace it from the response.
async function change(id, button) {
  if (button.getAttribute("aria-disabled") === "true") return;
  const current = rows.find((r) => r.id === id);
  if (!current) return;
  button.setAttribute("aria-disabled", "true");
  let conflict = false;
  let updated;
  try {
    const res = await fetch(`${ROUTE}/${encodeURIComponent(id)}`, {
      method: current.called ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    conflict = res.status === 409;
    if (res.ok) {
      updated = await res.json();
      if (!isRow(updated) || updated.id !== id) updated = undefined;
    }
  } catch {
    updated = undefined;
  }

  if (conflict) {
    await loadReminders();
    show(notice, COPY.errorDayChanged);
    announce(COPY.errorDayChanged);
    heading.focus();
    return;
  }
  if (!updated) {
    button.removeAttribute("aria-disabled");
    show(notice, COPY.errorSave, "error");
    announce(COPY.errorSave);
    return;
  }

  hide(notice);
  const index = rows.findIndex((r) => r.id === id);
  if (index === -1) return;
  rows[index] = updated;
  const old = Array.from(list.children).find((tr) => tr.dataset.id === id);
  if (!old) return;
  const next = buildRow(updated);
  old.replaceWith(next);
  renderStatus();
  const done = fill(updated.called ? COPY.announceCalled : COPY.announceUndone, updated.patientName);
  announce(updated.called && rows.every((r) => r.called) ? `${done} ${COPY.emptyAllDone}` : done);
  next.querySelector("button").focus();
}

loadReminders();
