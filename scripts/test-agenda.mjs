/* Pruebas del armado de avisos (api/_agenda.js). Correr: npm run test-agenda
   No toca la base ni manda nada: arma los textos con datos de ejemplo. */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { armarAviso, agendaDelDia, proximasFechas } = require('../api/_agenda.js');

const HOY = '2026-09-17';      /* jueves */
const MANANA = '2026-09-18';   /* viernes */
let fallas = 0;
const ok = (desc, cond, extra = '') => { if (!cond) fallas++; console.log(`${cond ? '✓' : '✗'} ${desc}${extra ? '  → ' + extra : ''}`); };

const datos = {
  tasksDom: { tasks: [
    { id: 'g1', t: 'Llevar el apunte a fotocopiar', dueDate: MANANA, franja: 10, done: false },
    { id: 'g2', t: 'Ya hecha', dueDate: MANANA, done: true },
    { id: 'g3', t: 'Tarea suelta sin fecha', dueDate: '', done: false },
    { id: 'g4', t: 'Quedó de hoy', dueDate: HOY, done: false },
  ] },
  calendarDom: {
    events: [
      { id: 'e1', title: 'Parcial de Física', date: '2026-09-20', kind: 'parcial', important: true },
      { id: 'e2', title: 'Cumple de Juli', date: MANANA, time: '21:00', kind: 'evento' },
    ],
    recurringEvents: [{ id: 'r1', title: 'Gimnasio', dows: [5], from: '2026-09-01', until: '2026-12-01', time: '08:00', kind: 'evento' }],
  },
  subjectsDom: { subjects: [
    { id: 's1', name: 'Análisis II', schedule: [{ day: 'vie', from: '18:00', to: '20:00' }],
      studyPlan: [{ id: 'p1', temaId: 't1', date: MANANA, franja: 15 }],
      lists: { temas: [{ id: 't1', t: 'Derivadas' }], tareas: [{ id: 'm1', t: 'Guía 3 de ejercicios', dueDate: MANANA, done: false }],
               fechas: [{ id: 'f1', t: 'Primer parcial', date: '2026-09-22', important: true }, { id: 'f2', t: 'Parcial de Física', date: '2026-09-20', eventId: 'e1' }] } },
    { id: 's2', name: 'Física I (aprobada)', schedule: [{ day: 'vie', from: '10:00' }], grades: { p1: 8, p2: 8, final: 9 }, lists: {} },
  ] },
};

const ag = agendaDelDia(MANANA, datos);
const titulos = ag.map(a => a.titulo);
ok('ve la tarea general con hora', titulos.includes('Llevar el apunte a fotocopiar'));
ok('ve la tarea de ADENTRO de la materia (antes no)', titulos.includes('Guía 3 de ejercicios'));
ok('no incluye tareas hechas', !titulos.includes('Ya hecha'));
ok('ve la clase del horario (antes no)', titulos.includes('Clase de Análisis II'));
ok('NO avisa clase de una materia aprobada', !titulos.some(t => t.includes('Física I')));
ok('ve el bloque de estudio del planificador (antes no)', titulos.includes('Estudiar Derivadas'));
ok('ve el evento que se repite (antes no)', titulos.includes('Gimnasio'));
ok('ordena por hora', ag.map(a => a.hora || '99').join(',') === [...ag.map(a => a.hora || '99')].sort().join(','), ag.map(a => a.hora || '-').join(' '));

const prox = proximasFechas(HOY, 7, datos);
ok('parciales que se vienen, sin duplicar el que tiene evento', prox.length === 2, prox.map(p => `${p.titulo} (${p.dias}d)`).join(' · '));
ok('arma el nombre con la materia', prox.some(p => p.titulo === 'Primer parcial de Análisis II'));

const noche = armarAviso('noche', datos, HOY);
console.log('\n--- aviso de la noche ---\n' + noche.title + '\n' + noche.body + '\n→ ' + noche.url + '\n');
ok('noche: cuenta lo de mañana', /Mañana: \d+ cosas/.test(noche.title));
ok('noche: pide ubicar las tareas sin hora', noche.body.includes('sin hora'));
ok('noche: lleva a planear mañana', noche.url === '/?section=manana');

const vacio = { tasksDom: { tasks: [{ id: 'x', t: 'Quedó de hoy', dueDate: HOY, done: false }] }, calendarDom: { events: [], recurringEvents: [] }, subjectsDom: { subjects: [] } };
const nocheVacia = armarAviso('noche', vacio, HOY);
console.log('--- noche, sin nada cargado ---\n' + nocheVacia.title + '\n' + nocheVacia.body + '\n');
ok('noche vacía: avisa que no cargó nada', nocheVacia.body.startsWith('No tenés nada cargado para mañana'));
ok('noche vacía: ofrece pasar lo que quedó de hoy', nocheVacia.body.includes('Te quedó 1 cosa de hoy: ¿la pasás a mañana?'));

const man = armarAviso('manana', datos, MANANA);
console.log('--- aviso de la mañana (viernes) ---\n' + man.title + '\n' + man.body + '\n→ ' + man.url + '\n');
ok('mañana: muestra horarios del día', /\d\d:\d\d/.test(man.body));
ok('mañana: pide poner horario a lo que no tiene', man.body.includes('sin horario'));
ok('mañana: recuerda el parcial que se viene', man.body.includes('Parcial de Física'));
ok('mañana: lleva a acomodar el día de hoy', man.url === '/?section=manana&dia=hoy');
const manVacia = armarAviso('manana', { tasksDom: { tasks: [] }, calendarDom: {}, subjectsDom: {} }, HOY);
ok('mañana sin nada: igual invita a armar el día', manVacia.body.includes('Armá tu día'), manVacia.body);

console.log(fallas ? `\n${fallas} FALLA(S)` : '\nTodo OK');
process.exit(fallas ? 1 : 0);
