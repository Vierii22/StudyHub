// Prueba del anotar sin IA (src/app/anotar.js). Uso: npm run test-anotar
import { parseNota, esPregunta, aAccion } from '../src/app/anotar.js';
let f = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) f++; };
const hoy = new Date(2026, 9, 1); // jueves 1 de octubre de 2026
const materias = [{ id: 'm1', name: 'Algoritmos y programación' }, { id: 'm2', name: 'Álgebra lineal' }, { id: 'm3', name: 'Cálculo 2' }, { id: 'm4', name: 'Filosofía' }, { id: 'm5', name: 'Física 1' }];
const P = (s) => parseNota(s, { hoy, materias });
let p;
p = P('parcial de álgebra el 24'); ok(p.tipo === 'parcial' && p.matId === 'm2' && p.fecha === '2026-10-24', 'parcial de álgebra el 24 → parcial, Álgebra, 24/10');
p = P('parcial de álgebra el 24 a las 18'); ok(p.hora === '18:00' && p.title === 'Parcial de álgebra', 'con hora 18:00 y título limpio → ' + p.title);
p = P('entregar TP de algoritmos mañana'); ok(p.tipo === 'entrega' && p.matId === 'm1' && p.fecha === '2026-10-02' && p.dia === 'man', 'TP de algoritmos mañana → entrega, mañana');
p = P('estudiar para el parcial de cálculo'); ok(p.tipo === 'estudio' && p.matId === 'm3', '"estudiar para el parcial" es estudio, no el examen');
p = P('resumen de Kant para el viernes'); ok(p.tipo === 'resumen' && p.fecha === '2026-10-02', 'resumen de Kant para el viernes → resumen, viernes 2/10 (' + p.fecha + ')');
p = P('mañana a la mañana estudiar física'); ok(p.fecha === '2026-10-02' && p.franja === 'manana' && p.matId === 'm5', 'mañana a la mañana, Física');
p = P('a las 9 de la noche llamar a mamá'); ok(p.hora === '21:00' && p.tipo === 'personal', '"a las 9 de la noche" = 21:00');
p = P('ya hice el TP'); ok(!p.prio, '"ya" no es urgente');
p = P('urgente: guía de física hoy'); ok(p.prio && p.dia === 'hoy' && p.fecha === '2026-10-01', 'urgente + hoy');
p = P('en 3 días final de filosofía'); ok(p.fecha === '2026-10-04' && p.tipo === 'final' && p.matId === 'm4', 'en 3 días → 4/10');
p = P('clase de cálculo el lunes 15:30'); ok(p.tipo === 'clase' && p.fecha === '2026-10-05' && p.hora === '15:30', 'lunes 15:30 → lunes 5/10');
p = P('comprar cartuchera 5 min'); ok(p.tipo === 'personal' && Math.abs(p.dur - 5 / 60) < 1e-9 && p.title === 'Comprar cartuchera', 'duración 5 min fuera del título');
p = P('parcial de algo el 3/11'); ok(p.fecha === '2026-11-03', '3/11 → noviembre');
p = P('parcial el 5 de marzo'); ok(p.fecha === '2027-03-05', 'una fecha que ya pasó va al año que viene');
p = P('revisar apuntes sin fecha'); ok(p.dia === null && p.fecha === null, 'sin fecha');
p = P('la semana que viene entregar informe de física'); ok(p.fecha === '2026-10-05' && p.tipo === 'entrega', 'semana que viene → lunes 5/10 (' + p.fecha + ')');
// acciones
let a = aAccion(P('parcial de álgebra el 24 a las 18'));
ok(a.type === 'add_event' && a.date === '2026-10-24' && a.time === '18:00' && a.kind === 'parcial' && a.subject === 'Álgebra lineal', 'parcial con fecha → evento del calendario');
a = aAccion(P('entregar TP de algoritmos mañana')); ok(a.type === 'add_task' && a.due === '2026-10-02' && a.subject === 'Algoritmos y programación', 'entrega → tarea con fecha');
a = aAccion(P('parcial de física')); ok(a.type === 'add_task', 'parcial sin fecha → tarea (no hay qué poner en el calendario)');
a = aAccion(P('urgente: comprar pilas')); ok(a.type === 'add_task' && a.prio === 'alta', 'urgente → prioridad alta');
// materias del alumno que no son las de ejemplo
const otras = [{ id: 'x', name: 'Teología' }, { id: 'y', name: 'Base de Datos I' }];
ok(parseNota('leer teologia mañana', { hoy, materias: otras }).matId === 'x', 'materia propia (Teología) sin tilde');
ok(parseNota('tp de base de datos el 20', { hoy, materias: otras }).matId === 'y', 'materia de varias palabras');
ok(parseNota('hola', { hoy, materias: [] }).title === 'Hola', 'sin materias no se rompe');
// preguntas → IA
ok(esPregunta('¿cuándo es mi próximo parcial?') && esPregunta('armame un plan para el parcial') && !esPregunta('parcial de álgebra el 24'), 'preguntas y pedidos van a Hubby; notas se guardan solas');
console.log(f ? `\n${f} fallaron` : '\nTodo bien'); process.exit(f ? 1 : 0);
