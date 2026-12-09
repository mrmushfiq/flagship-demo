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
