#!/usr/bin/env node
/****************************************************************************
 * SIGEM · Auditoría de flujos y lógica (headless, jsdom).
 * --------------------------------------------------------------------------
 * Va más allá del smoke test: ejercita la LÓGICA DE NEGOCIO real (motor HHHA)
 * y hace un CLICK-CRAWLER de todos los botones en ambos modos de interfaz.
 *
 *   A) Lógica/flujos: causales MP→estado, NU/C1 (pendientes auto), matriz
 *      C6→C3 (corrige + revierte), ciclo abrir/cerrar, Envío→ST, anular con
 *      reversión, pendientes (tareas/seguimientos/cerrar/anular), gestión,
 *      baja, conciliación (resolver conflicto), invariantes, export/import.
 *   B) Crawler: pulsa TODOS los botones de cada vista (Simple y Avanzado),
 *      esperando 0 errores de runtime.
 *
 * Requisitos:  npm install --no-save jsdom   (ya es devDependency)
 * Uso:         npm run audit     (o)     node tools/audit.js
 ****************************************************************************/
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = require('jsdom')); }
catch (e) { console.error('Falta jsdom. Instala con:  npm install --no-save jsdom'); process.exit(2); }

const html = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
const vc = new VirtualConsole(); // descarta el ruido de jsdom (navigation/mailto); los errores reales llegan por window 'error'

let P = 0, F = 0; const fails = [];
function ok(label, cond, extra) { if (cond) P++; else { F++; fails.push(label + (extra ? ' — ' + extra : '')); } console.log((cond ? 'OK   ' : 'FAIL ') + label + (cond || !extra ? '' : '  [' + extra + ']')); }

function boot(mode) {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole: vc,
    beforeParse(w) {
      w.alert = () => {}; w.confirm = () => true; w.prompt = () => 'test';
      try { w.localStorage.setItem('sigem_ui_mode', mode); } catch (e) {}
      w.URL.createObjectURL = () => 'blob:test'; w.URL.revokeObjectURL = () => {};
      w.scrollTo = () => {}; if (!w.Element.prototype.scrollIntoView) w.Element.prototype.scrollIntoView = () => {};
    }
  });
  return dom.window;
}
const settle = (ms = 700) => new Promise(r => setTimeout(r, ms));

async function crawl(w, label, routes) {
  const d = w.document; const errs = [];
  w.addEventListener('error', e => errs.push(e.message || String(e.error)));
  const nav = r => { w.location.hash = '#' + r; w.dispatchEvent(new w.Event('hashchange')); };
  const esc = () => { try { d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (e) {} };
  let clicks = 0;
  for (const r of routes) {
    nav(r); await settle(40);
    const sel = '#view button, #view .link, #view .seg button, #view .s-tile, #view .s-stat, #view .alert-card, #view .tabs button, .topbar button, .s-top button, header .s-nav-item';
    for (const b of [...d.querySelectorAll(sel)]) {
      try { b.click(); clicks++; } catch (e) { errs.push('click@' + r + ':' + (e.message || e)); }
      await settle(4); esc(); await settle(2);
    }
  }
  esc();
  ok(`[${label}] crawler sin errores de runtime (${clicks} clics)`, errs.length === 0, errs.slice(0, 4).join(' | '));
}

(async () => {
  // ====================== A. LÓGICA / FLUJOS (motor HHHA) ==================
  console.log('\n===== A. LÓGICA / FLUJOS (motor) =====');
  const w = boot('simple'); await settle(800);
  const H = w.HHHA; const S = H.getState();
  const hoy = H.hoyLocal(); const Y = new Date(hoy).getFullYear(), Mo = new Date(hoy).getMonth();
  const eqs = S.equipos; let i = 0; const nextEq = () => eqs[i++];
  const mp = (eq, resultado, estadoSi) => H.registrarMP({ inv: eq.inv, fecha: hoy, resultado, ejecutor: 'Marco Ulloa', estadoSi, forzarSinProg: true });
  let eq, r;

  eq = nextEq(); r = mp(eq, 'Si', 'operativo'); ok('MP Si → operativo', r.ok && H.findEquipo(eq.inv).estado === 'operativo', H.findEquipo(eq.inv).estado);
  eq = nextEq(); mp(eq, 'C2'); ok('MP C2 → en_servicio_tecnico', H.findEquipo(eq.inv).estado === 'en_servicio_tecnico', H.findEquipo(eq.inv).estado);
  eq = nextEq(); mp(eq, 'C3'); ok('MP C3 → no_operativo', H.findEquipo(eq.inv).estado === 'no_operativo', H.findEquipo(eq.inv).estado);
  eq = nextEq(); mp(eq, 'FS'); ok('MP FS → no_operativo', H.findEquipo(eq.inv).estado === 'no_operativo', H.findEquipo(eq.inv).estado);
  eq = nextEq(); mp(eq, 'Baja'); ok('MP Baja → baja', H.findEquipo(eq.inv).estado === 'baja', H.findEquipo(eq.inv).estado);

  eq = nextEq(); const pa0 = H.pendientesDe(eq.inv).length; mp(eq, 'NU');
  ok('MP NU → no_operativo', H.findEquipo(eq.inv).estado === 'no_operativo', H.findEquipo(eq.inv).estado);
  ok('MP NU → crea pendiente de localización', H.pendientesDe(eq.inv).length > pa0 && H.pendientesDe(eq.inv).some(p => p.tipo === 'gestion_general'));

  eq = nextEq(); mp(eq, 'C1');
  const prep = H.pendientesDe(eq.inv).find(p => p.tipo === 'reprogramacion' && p.origen === 'auto_mp_causal');
  ok('MP C1 → pendiente de reprogramación', !!prep);
  ok('MP C1 → compromiso a +30 días', prep && prep.fechaComp === H.addDias(hoy, 30), prep && prep.fechaComp);

  eq = nextEq(); mp(eq, 'C6');
  const ev6 = H.eventoMPMes(eq.inv, Y, Mo);
  const prep6 = H.pendientesDe(eq.inv).find(p => p.tipo === 'reprogramacion' && p.eventoOrigen === (ev6 && ev6.id));
  ok('MP C6 → registrada + pendiente reprog', !!ev6 && ev6.resultado === 'C6' && !!prep6);
  const rc = H.corregirMP(ev6, { resultado: 'C3', fecha: hoy, ejecutor: 'Marco Ulloa' });
  ok('Corregir C6 → C3 (ok)', rc.ok && rc.evento.resultado === 'C3');
  ok('Corregir C6 → C3 recalcula a no_operativo', H.findEquipo(eq.inv).estado === 'no_operativo', H.findEquipo(eq.inv).estado);
  const prep6b = H.getState().pendientes.find(p => p.id === (prep6 && prep6.id));
  ok('Corregir C6 → C3 anula el pendiente de reprogramación previo', !prep6 || (prep6b && prep6b.anulado));

  eq = nextEq();
  let cr = H.crearEvento({ inv: eq.inv, tipo: 'Solicitud de trabajo', fecha: hoy, ejecutor: 'Marco Ulloa', folio: 'TST-1', oficial: 'Sí' });
  ok('Solicitud de trabajo → abre ciclo', cr.ok && H.ciclosAbiertosDe(eq.inv).length === 1);
  ok('Solicitud de trabajo → equipo no_operativo', H.findEquipo(eq.inv).estado === 'no_operativo', H.findEquipo(eq.inv).estado);
  cr = H.crearEvento({ inv: eq.inv, tipo: 'Reparación', fecha: hoy, estado: 'operativo', folio: 'TST-1', oficial: 'Sí' });
  ok('Reparación operativo → cierra ciclo', cr.ok && H.ciclosAbiertosDe(eq.inv).length === 0);
  ok('Reparación operativo → equipo operativo', H.findEquipo(eq.inv).estado === 'operativo', H.findEquipo(eq.inv).estado);

  eq = nextEq();
  cr = H.crearEvento({ inv: eq.inv, tipo: 'Envío a servicio técnico', fecha: hoy, empresa: 'ACME', nEnvio: 'E-9', estado: 'en servicio técnico', oficial: 'Sí' });
  ok('Envío a servicio técnico → en_servicio_tecnico', cr.ok && H.findEquipo(eq.inv).estado === 'en_servicio_tecnico', H.findEquipo(eq.inv).estado);

  eq = nextEq();
  cr = H.crearEvento({ inv: eq.inv, tipo: 'Solicitud de trabajo', fecha: hoy, folio: 'TST-2', oficial: 'Sí' });
  const an = H.anularEvento(cr.evento, 'Mal ingresado');
  ok('Anular Solicitud → revierte (ok)', an.ok);
  ok('Anular Solicitud → cierra/anula el ciclo', H.ciclosAbiertosDe(eq.inv).length === 0);
  ok('Anular Solicitud → estado recalculado (≠ no_operativo)', H.findEquipo(eq.inv).estado !== 'no_operativo', H.findEquipo(eq.inv).estado);

  eq = nextEq(); mp(eq, 'C1');
  const ev1 = H.eventoMPMes(eq.inv, Y, Mo);
  const prepA = H.pendientesDe(eq.inv).find(p => p.tipo === 'reprogramacion' && p.eventoOrigen === ev1.id);
  H.anularEvento(ev1, 'Resultado equivocado');
  ok('Anular MP causal → anula su pendiente automático', H.getState().pendientes.find(p => p.id === prepA.id).anulado === true);

  eq = nextEq();
  const cp = H.crearPendiente({ inv: eq.inv, tipo: 'gestion_general', desc: 'Prueba', ejecutor: 'Marco Ulloa', fechaComp: hoy });
  ok('crearPendiente', cp.ok && cp.pendiente.estado === 'no_iniciado'); const p = cp.pendiente;
  H.cambiarEstadoPend(p, 'en_proceso'); ok('cambiarEstadoPend → en_proceso', H.getState().pendientes.find(x => x.id === p.id).estado === 'en_proceso');
  const t = H.agregarTareaPendiente(p, 'tarea 1'); ok('agregarTareaPendiente', t.ok && t.tarea);
  const tg = H.toggleTarea(t.tarea, true); ok('toggleTarea (cierra) → todasCerradas', tg.ok && tg.todasCerradas === true);
  H.agregarSeguimiento(p, 'seguimiento 1'); ok('agregarSeguimiento', (H.getState().pendientes.find(x => x.id === p.id).seguimientos || []).length >= 1);
  H.cerrarPendiente(p, 'listo'); ok('cerrarPendiente → cerrado', H.getState().pendientes.find(x => x.id === p.id).estado === 'cerrado');
  const cp2 = H.crearPendiente({ inv: eq.inv, tipo: 'gestion_general', desc: 'Anular', fechaComp: hoy });
  H.anularPendiente(cp2.pendiente); ok('anularPendiente', H.getState().pendientes.find(x => x.id === cp2.pendiente.id).anulado === true);

  eq = nextEq();
  const rg = H.registrarGestionEquipo({ inv: eq.inv, contacto: 'Marco Ulloa', estadoReportado: 'En reparación', texto: 'llamé al ST', proxRecord: H.addDias(hoy, 7) });
  ok('registrarGestionEquipo (ok + recordatorio)', rg.ok && rg.pendiente && rg.pendiente.proxRecord === H.addDias(hoy, 7));

  eq = nextEq(); H.crearPendiente({ inv: eq.inv, tipo: 'gestion_general', desc: 'p-activo' });
  const db = H.darDeBaja(eq, 'obsoleto');
  ok('darDeBaja → estado baja', db.ok && H.findEquipo(eq.inv).estado === 'baja', H.findEquipo(eq.inv).estado);
  ok('darDeBaja → cierra/anula pendientes activos', H.pendientesDe(eq.inv).every(x => x.estado === 'cerrado' || x.anulado));

  eq = nextEq();
  const conf = { id: 99001, tipo: 'mp_diferencia', inv: eq.inv, equipo: eq.equipo, hoja: 'PMP', mes: 'Mar', campo: 'P', year: Y, valorPrograma: '', valorMaestro: 'X', estado: 'pendiente', fechaDeteccion: hoy };
  H.getState().conflictos.push(conf); H.resolverConflicto(conf, 'aceptar_maestro');
  ok('resolverConflicto(aceptar_maestro) → resuelto', String(conf.estado).indexOf('resuelto') === 0, conf.estado);
  ok('resolverConflicto → escribe prog[Mar]=X', (H.findEquipo(eq.inv).prog || {}).Mar === 'X', (H.findEquipo(eq.inv).prog || {}).Mar);

  const st = H.getState(); const ESTADOS = ['desconocido', 'operativo', 'no_operativo', 'en_servicio_tecnico', 'baja'];
  ok('Invariante: estados válidos', st.equipos.every(e => ESTADOS.includes(e.estado)));
  let drift = 0; st.equipos.forEach(e => { const prev = e.estado; H.recalcEstadoEquipo(e); if (e.estado !== prev) drift++; });
  ok('Invariante: estado == recalculado (idempotente)', drift === 0, drift + ' equipos cambiaron');
  const uniq = (arr, key) => { const s = new Set(); return arr.every(x => { if (s.has(x[key])) return false; s.add(x[key]); return true; }); };
  ok('Invariante: IDs únicos (eventos)', uniq(st.eventos, 'id'));
  ok('Invariante: IDs únicos (pendientes)', uniq(st.pendientes, 'id'));
  ok('Invariante: IDs únicos (tareas)', uniq(st.tareas, 'id'));
  ok('Invariante: IDs únicos (ciclos)', uniq(st.ciclos, 'id'));
  ok('Invariante: ciclos abiertos referencian equipo existente', st.ciclos.filter(c => c.estado === 'abierto').every(c => H.findEquipo(c.inv)));

  const cntE = st.equipos.length, cntV = st.eventos.length;
  const imp = H.importarBackup(JSON.parse(H.exportarBackupJSON()));
  ok('exportarBackupJSON + importarBackup (round-trip)', imp.ok && H.getState().equipos.length === cntE && H.getState().eventos.length === cntV);

  const d = w.document; const ferr = []; w.addEventListener('error', e => ferr.push(e.message));
  w.location.hash = '#inicio'; w.dispatchEvent(new w.Event('hashchange')); await settle(60);
  const regBtns = [...d.querySelectorAll('#view .s-reg')];
  ok('Hoy: botones Registrar (7 tipos + maestro)', regBtns.length >= 8, regBtns.length + ' botones');
  let formsOK = 0;
  for (const b of regBtns) { const e0 = ferr.length; b.click(); await settle(20); const body = d.querySelector('.drawer .d-bd'); if (body && body.children.length > 0 && ferr.length === e0) formsOK++; d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await settle(8); }
  ok('Formularios Registrar abren sin error', formsOK === regBtns.length, formsOK + '/' + regBtns.length);
  w.close();

  // ====================== B. CLICK-CRAWLER (ambos modos) ===================
  console.log('\n===== B. CLICK-CRAWLER (todas las vistas) =====');
  const ws = boot('simple'); await settle(800);
  await crawl(ws, 'SIMPLE', ['inicio', 'equipos', 'pendientes', 'reportes', 'eventos', 'ciclos', 'asignaciones', 'cumplimiento', 'tablero', 'panel', 'configuracion', 'equipo/' + encodeURIComponent(ws.HHHA.getState().equipos[0].inv)]);
  ws.close();
  const wa = boot('avanzada'); await settle(800);
  await crawl(wa, 'AVANZADO', ['inicio', 'panel', 'equipos', 'pendientes', 'eventos', 'ciclos', 'asignaciones', 'cumplimiento', 'tablero', 'configuracion', 'equipo/' + encodeURIComponent(wa.HHHA.getState().equipos[0].inv)]);
  wa.close();

  console.log(`\n*** AUDITORÍA: ${P} OK · ${F} FAIL ***`);
  if (F) { console.log('\nFALLOS:'); fails.forEach(x => console.log('  ✗ ' + x)); }
  process.exit(F ? 1 : 0);
})().catch(e => { console.error('EXCEPCIÓN EN LA AUDITORÍA:', e); process.exit(2); });
