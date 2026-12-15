// Prueba de la conversión plan → mapa de correlatividades. Uso: npm run test-planes
import fs from 'node:fs';
import { planAModelo, planesOfrecibles, norm, proximasACursar, paraRendir, seTraban } from '../src/app/planes.js';
import { deriveCourseStatus } from '../src/app/store-plan-test.mjs';
let f = 0; const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) f++; };
const plan = JSON.parse(fs.readFileSync(new URL('../public/planes/ucse-ingenieria-en-informatica.json', import.meta.url), 'utf8'));
const M = planAModelo(plan, { [norm('Álgebra')]: 'aprobada', [norm('Cálculo I')]: 'aprobada', [norm('Cálculo II')]: 'cursando', [norm('Álgebra Lineal')]: 'regular' });
const by = (id) => M.find((x) => x.id === id);
ok(M.length === 47, '47 materias convertidas');
ok(M.every((m) => m.correlativas.cursar.every((c) => by(c.id))), 'ninguna correlativa apunta a una materia que no existe');
ok(by('ALGL').base === 'regularizada' && by('ALG').base === 'aprobada' && by('CAL2').base === 'cursando' && by('ED').base === 'no_cursada', 'el estado sale de Facultad por nombre (sin tildes)');
ok(JSON.stringify(by('MD').correlativas.cursar) === JSON.stringify([{ id: 'ALGL', req: 'regular', tipo: 'fuerte' }, { id: 'CAL2', req: 'regular', tipo: 'fuerte' }, { id: 'CAL1', req: 'final', tipo: 'fuerte' }, { id: 'ALG', req: 'final', tipo: 'fuerte' }]), 'Matemática Discreta: débiles regulares + fuertes aprobadas');
ok(by('MD').correlativas.final.length === 4 && by('MD').correlativas.final.filter((c) => c.req === 'regular').length === 2, 'para rendir: 2 débiles regulares y 2 fuertes aprobadas');
ok(by('FIS1').semester === '1' && by('FIL').semester === 'anual' && by('CAL2').semester === '2', 'cuatrimestres bien');
// con el estado de arriba: Matemática Discreta necesita Cálculo II regular (está cursando → todavía no)
const st = deriveCourseStatus(by('MD'), M);
ok(st.status === 'bloqueada' && /Cálculo II/.test(st.reason), 'Matemática Discreta bloqueada porque Cálculo II recién se está cursando');
const st2 = deriveCourseStatus(by('AUD'), M);
ok(st2.status === 'bloqueada', 'Auditoría y Peritaje bloqueada');
ok(planesOfrecibles([{ estado: 'borrador' }, { estado: 'cargado' }, { estado: 'verificado' }]).length === 2, 'los borradores no se ofrecen');
// resumen: qué podés cursar, rendir y qué se traba
const prox = proximasACursar(M);
const de = (id) => prox.find((x) => x.id === id);
ok(!prox.some((x) => ['ALG', 'CAL1', 'CAL2', 'ALGL'].includes(x.id)), 'no ofrece cursar lo que ya cursaste o cursás');
ok(de('MD').estado === 'regularizando' && de('MD').falta.map((x) => x.id).join() === 'CAL2', 'Matemática Discreta: se habilita al regularizar Cálculo II');
ok(prox.findIndex((x) => x.estado === 'ya') === 0 && prox.at(-1).estado === 'lejos', 'primero lo que ya podés');
const rend = paraRendir(M);
ok(rend.length === 1 && rend[0].id === 'ALGL', 'para rendir solo aparecen las regulares');
const tr = seTraban(M, 'CAL2');
ok(tr.some((x) => x.id === 'MD' && x.nivel === 1) && tr.some((x) => x.nivel > 1), 'Cálculo II traba materias directas y encadenadas');
ok(new Set(tr.map((x) => x.id)).size === tr.length && !tr.some((x) => x.id === 'CAL2'), 'sin repetidas');
console.log(f ? `\n${f} fallaron` : '\nTodo bien'); process.exit(f ? 1 : 0);
