/* Pruebas de Estudio: `npm run test-estudio` */
import assert from "node:assert/strict";
import { parsearTarjetas, nuevaTarjeta, paraHoy, misErrores, responder, armarSimulacro, notaDe, proximoParcial, promptTarjetas } from "../src/app/estudioLogic.js";

let n = 0;
const prueba = (nombre, fn) => { fn(); n++; console.log("  ok", nombre); };
const hoy = "2026-11-25";

prueba("pega en formato P: / R:", () => {
  const r = parsearTarjetas("```\nP: ¿Qué es una pila?\nR: Una estructura LIFO.\nSe entra y sale por arriba.\n\n2) **Pregunta:** ¿Y una cola?\n**Respuesta:** FIFO.\n```");
  assert.equal(r.length, 2);
  assert.equal(r[0].a, "Una estructura LIFO.\nSe entra y sale por arriba.");
  assert.deepEqual(r[1], { q: "¿Y una cola?", a: "FIFO." });
});

prueba("pega JSON, '::' y tabulaciones", () => {
  assert.deepEqual(parsearTarjetas('acá van: [{"pregunta":"A","respuesta":"B"}]'), [{ q: "A", a: "B" }]);
  assert.deepEqual(parsearTarjetas("1. uno :: 1\ndos\t2"), [{ q: "uno", a: "1" }, { q: "dos", a: "2" }]);
});

prueba("texto que no son tarjetas no crea nada", () => {
  assert.deepEqual(parsearTarjetas("Claro, te ayudo con eso."), []);
  assert.deepEqual(parsearTarjetas("P: sin respuesta"), []);
  assert.deepEqual(parsearTarjetas(""), []);
});

prueba("repaso: subir de caja aleja, fallar la trae hoy", () => {
  const c = nuevaTarjeta("1", "m", { q: "q", a: "a" }, hoy);
  const bien = responder(c, true, hoy);
  assert.equal(bien.proxima, "2026-11-26");
  assert.equal(responder(bien, true, hoy).proxima, "2026-11-28");
  const mal = responder(bien, false, hoy);
  assert.deepEqual([mal.caja, mal.proxima, mal.fallos, mal.vistas], [0, hoy, 1, 2]);
});

prueba("con parcial cerca no la manda para después", () => {
  const c = { ...nuevaTarjeta("1", "m", { q: "q", a: "a" }, hoy), caja: 3 };
  assert.equal(responder(c, true, hoy, "2026-11-28").proxima, "2026-11-27");
  assert.equal(responder(c, true, hoy, "2026-11-26").proxima, hoy);
});

prueba("para hoy y mis errores", () => {
  const cs = [{ id: 1, proxima: hoy, fallos: 0, caja: 0 }, { id: 2, proxima: "2026-12-01", fallos: 3, caja: 1 }, { id: 3, proxima: "2026-11-01", fallos: 1, caja: 4 }];
  assert.deepEqual(paraHoy(cs, hoy).map((c) => c.id), [1, 3]);
  assert.deepEqual(misErrores(cs).map((c) => c.id), [2]);
});

prueba("simulacro sin repetir y con las flojas adentro", () => {
  const cs = Array.from({ length: 12 }, (_, i) => ({ id: i, fallos: i === 7 ? 2 : 0, caja: 0 }));
  const s = armarSimulacro(cs, 5, () => 0.3);
  assert.equal(s.length, 5);
  assert.equal(new Set(s.map((c) => c.id)).size, 5);
  assert.ok(s.some((c) => c.id === 7));
  assert.equal(armarSimulacro(cs.slice(0, 3), 10).length, 3);
  assert.equal(notaDe(7, 10), 7);
  assert.equal(notaDe(0, 10), 1);
});

prueba("próximo parcial de la materia", () => {
  const s = { id: "s1", name: "X", lists: { fechas: [{ t: "Entrega TP", date: "2026-11-26" }, { t: "Segundo parcial", date: "2026-12-05" }, { t: "Primer parcial", date: "2026-10-01" }] } };
  const p = proximoParcial(s, [{ subjectId: "s1", title: "Recuperatorio", date: "2026-12-12", kind: "parcial" }], hoy);
  assert.deepEqual([p.titulo, p.dias], ["Segundo parcial", 10]);
  assert.equal(proximoParcial({ id: "s2", lists: {} }, [], hoy), null);
});

prueba("el pedido para otra IA lleva temas y formato", () => {
  const s = { name: "Algoritmos", lists: { temas: [{ t: "pilas" }, { t: "recursión", estudiado: true }] } };
  const p = promptTarjetas(s, { titulo: "Parcial 1", fecha: "2026-12-05" });
  assert.match(p, /Algoritmos/); assert.match(p, /05\/12\/2026/); assert.match(p, /Me cuestan: pilas/); assert.match(p, /P: la pregunta\nR: la respuesta/);
});

console.log(`\nEstudio: ${n} pruebas OK`);
