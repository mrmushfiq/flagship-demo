// Patient records. Demo data only: every name is made up, and phone
// numbers use the 555-01xx range reserved for fiction.
const PATIENTS = [
  { id: "p1", name: "Ada Example", phone: "555-0101" },
  { id: "p2", name: "Ben Sample", phone: "555-0102" },
  { id: "p3", name: "Cleo Placeholder", phone: "555-0103" },
  { id: "p4", name: "Dev Testperson", phone: "555-0104" },
];

export function findPatient(id) {
  return PATIENTS.find((p) => p.id === id) ?? null;
}

export function listPatients() {
  return PATIENTS.map((p) => ({ ...p }));
}
