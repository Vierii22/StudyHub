/* Pruebas de la lógica del Inicio: `npm run test-inicio` */
import assert from "node:assert/strict";
import { columnas, aHora, hhmm, duracionTxt, armarDia, conHuecos, ahoraYSigue, sinHora, resumenDia, racha, huecosDelDia, avisoRacha } from "../src/app/inicioLogic.js";

let n = 0;
const prueba = (nombre, fn) => { fn(); n++; console.log("  ok", nombre); };
const iso = "2026-11-25";

prueba("horas: texto, número, franjas viejas y vacío", () => {
  assert.equal(aHora("18:30"), 18.5);
  assert.equal(aHora(8.25), 8.25);
  assert.equal(aHora("t"), 15);
  assert.equal(aHora(""), null);
  assert.equal(aHora("99:00"), null);
  assert.equal(hhmm(8.5), "08:30");
  assert.equal(duracionTxt(1.5), "1 h 30");
  assert.equal(duracionTxt(0.75), "45 min");
});

const eventos = [
  { id: "c1", title: "Álgebra", time: "08:00", timeTo: "10:00", kind: "clase", subjectId: "s1" },
  { id: "e1", title: "el TP 2", time: "18:00", kind: "entrega" },
  { id: "e2", title: "el informe", time: "", kind: "entrega" },
];
const tareas = [
  { id: "t1", t: "Leer", dueDate: iso, franja: 10.25 },
  { id: "t2", t: "Repasar", dueDate: iso },
  { id: "t3", t: "Atrasada", dueDate: "2026-11-20" },
  { id: "t4", t: "Sin día", dueDate: "" },
  { id: "t5", t: "Futura", dueDate: "2026-12-01" },
  { id: "t6", t: "De otro día con hora", dueDate: "2026-12-01", franja: 9 },
];

prueba("arma el día ordenado y separa lo de todo el día", () => {
  const d = armarDia({ eventos, tareas, iso });
  assert.deepEqual(d.conHora.map((x) => x.id), ["c1", "t1", "e1"]);
  assert.equal(d.conHora[0].e, 10);
  assert.equal(d.conHora[1].e, 10.75);
  assert.deepEqual(d.todoElDia.map((x) => x.id), ["e2"]);
});

prueba("huecos libres de 45 min o más", () => {
  const d = armarDia({ eventos, tareas, iso });
  const c = conHuecos(d.conHora, 7);
  assert.deepEqual(c.filter((x) => x.libre).map((x) => [x.s, x.e]), [[10.75, 18], [18.25, 22]]);
  assert.deepEqual(conHuecos([], 7), []);
});

prueba("lo de ahora y lo que sigue", () => {
  const d = armarDia({ eventos, tareas, iso });
  const a = ahoraYSigue(d.conHora, 9);
  assert.equal(a.enCurso.id, "c1");
  assert.equal(a.sigue.id, "t1");
  assert.equal(ahoraYSigue(d.conHora, 23).enCurso, null);
});

prueba("sin hora: hoy, atrasadas y sin día (no las futuras)", () => {
  assert.deepEqual(sinHora(tareas, iso).map((t) => t.id), ["t2", "t3", "t4"]);
});

prueba("la frase del día", () => {
  const d = armarDia({ eventos, tareas, iso });
  assert.equal(resumenDia({ ...d, pendientesHoy: 2, hayMaterias: true }), "Hoy tenés 1 clase, entregás el TP 2 a las 18, entregás el informe y 2 tareas.");
  assert.equal(resumenDia({ conHora: [], todoElDia: [], pendientesHoy: 0, hayMaterias: true }), "Hoy tenés el día libre. Buen momento para adelantar algo.");
  assert.match(resumenDia({ conHora: [], todoElDia: [], pendientesHoy: 0, hayMaterias: false }), /Cargá tus materias/);
  assert.equal(resumenDia({ conHora: [], todoElDia: [], pendientesHoy: 1, hayMaterias: true }), "Hoy tenés 1 tarea.");
});

prueba("racha: días seguidos que terminan hoy o ayer", () => {
  const hechas = (...f) => f.map((completedAt, i) => ({ id: "h" + i, done: true, completedAt }));
  assert.equal(racha(hechas("2026-11-25", "2026-11-24", "2026-11-23"), iso), 3);
  assert.equal(racha(hechas("2026-11-24", "2026-11-23"), iso), 2);
  assert.equal(racha(hechas("2026-11-22"), iso), 0);
  assert.equal(racha([], iso), 0);
});

prueba("no repite la palabra entrega", () => {
  const d = armarDia({ eventos: [{ id: "e9", title: "Entrega TP redes", time: "", kind: "entrega" }], iso });
  assert.equal(resumenDia({ ...d, pendientesHoy: 0, hayMaterias: true }), "Hoy entregás TP redes.");
});

prueba("agenda: lo que se pisa va en columnas", () => {
  const c = columnas([{ id: "a", s: 9, e: 11 }, { id: "b", s: 10, e: 10.5 }, { id: "c", s: 10.5, e: 11.5 }, { id: "d", s: 14, e: 15 }]);
  assert.deepEqual(c.map((x) => [x.id, x.col, x.cols]), [["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1]]);
});

prueba("planificar: libres de 00 a 24, juntando lo que se pisa", () => {
  const h = huecosDelDia([{ s: 9, e: 11 }, { s: 10, e: 12 }, { s: 12, e: 12.1 }, { s: 20, e: 21.5 }]);
  assert.deepEqual(h.map((x) => [x.s, x.e]), [[0, 9], [12.1, 20], [21.5, 24]]);
  assert.deepEqual(huecosDelDia([]).map((x) => [x.s, x.e]), [[0, 24]]);
});

prueba("planificar: hoy, lo de antes de ahora queda pasado", () => {
  const h = huecosDelDia([{ s: 9, e: 10 }], 14.5);
  assert.deepEqual(h.map((x) => [x.s, x.e, x.pasado]), [[0, 9, true], [10, 14.5, true], [14.5, 24, false]]);
  assert.deepEqual(huecosDelDia([], 23.9).map((x) => x.pasado), [true]);
});

prueba("aviso de racha: solo si hoy sumaste, y récord si supera las anteriores", () => {
  const hechas = (...d) => d.map((c, i) => ({ id: "r" + i, done: true, completedAt: c }));
  assert.equal(avisoRacha(hechas("2026-11-24", "2026-11-23"), iso), null);
  assert.deepEqual(avisoRacha(hechas("2026-11-25", "2026-11-24"), iso), { dias: 2, record: false });
  assert.deepEqual(avisoRacha(hechas("2026-11-25", "2026-11-24", "2026-11-23", "2026-11-10", "2026-11-09"), iso), { dias: 3, record: true });
  assert.deepEqual(avisoRacha(hechas("2026-11-25", "2026-11-24", "2026-11-10", "2026-11-09", "2026-11-08"), iso), { dias: 2, record: false });
});

console.log(`\nInicio: ${n} pruebas OK`);
