// Mis tareas · pantallas. La lógica sin pantalla está en nucleo.js (window.MT).
// Todo se guarda en el celular (localStorage). La agenda se pide al programita
// de Google (programita-google/agenda-google.gs) y queda guardada solo en el celular.
(function () {
'use strict';
const N = window.MT;
const $ = s => document.querySelector(s);

const DATOS = 'mis-tareas-v1';
const CONEX = 'mis-tareas-conexion';          // enlace y contraseña: NO van en el respaldo
const AGENDA = 'mis-tareas-agenda';           // copia de la agenda: NO va en el respaldo
const ERROR_AG = 'mis-tareas-agenda-error';   // último error al traer la agenda
const ANTES = 'mis-tareas-antes-de-restaurar';
const AVISO_DANADO = 'mis-tareas-aviso-danado';
const AREAS_INICIALES = ['Niños', 'Adolescentes', 'Universitarios', 'Secretaría', 'Liturgia', 'Parroquia', 'Personal'];
const TIPOS = { tarea: 'Tarea', responder: 'Responder', charla: 'Charla', agendar: 'Agendar' };
const TIPOS_AYUDA = {
  tarea: 'Algo que tenés que hacer.',
  responder: 'Un mensaje, mail o llamada que tenés que contestar.',
  charla: 'Algo para hablar en persona con alguien.',
  agendar: 'Una fecha que todavía no pasaste a tu calendario de Google.'
};
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_AGENDA = 35;          // cuántos días se piden al programita
const MAX_EVENTOS = 4000;        // tope para no llenar el celular (se comparte con Mis cuentas y Etios)
const AUTO_RESPALDO_DIAS = 2;    // copia automática cada 2 días (como Mis cuentas)

// ---------- Datos ----------
function nuevoEstado() {
  return {
    app: 'mis-tareas', version: 2,
    tareas: [], areas: AREAS_INICIALES.slice(), areaPalabras: {}, contactos: {},
    reglas: { calendarios: {}, nunca: {}, siempre: {}, mios: {}, descartados: {} },
    preparar: N.PREPARAR_INICIAL.map(r => Object.assign({}, r)), preparados: {},
    yo: { nombre: '', inicial: '' }, calArea: {}, calNuevos: [],
    ultimoRespaldo: null, ultimoRepaso: null
  };
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function txt(v, max) { return typeof v === 'string' ? v.slice(0, max || 2000) : (typeof v === 'number' ? String(v) : ''); }
function fechaHora(v) { return typeof v === 'string' && v && !isNaN(new Date(v)) ? v : null; }
function textos(o, max) {
  const r = {};
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const k in o) if (typeof o[k] === 'string' || typeof o[k] === 'number') r[String(k).slice(0, 400)] = String(o[k]).slice(0, max || 500);
  return r;
}
function listaTextos(a, max, tope) {
  return Array.isArray(a) ? a.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, max || 80)).slice(0, tope || 100) : [];
}
// Revisa y arregla los datos (al abrir y al restaurar): lo roto se descarta o se completa,
// así un respaldo viejo, de otra versión o editado a mano no deja la app trabada.
function sanear(d) {
  const b = nuevoEstado();
  if (!d || typeof d !== 'object' || Array.isArray(d)) return b;
  const ids = new Set();
  b.tareas = (Array.isArray(d.tareas) ? d.tareas : []).filter(t => t && typeof t === 'object' && !Array.isArray(t)).map(t => {
    let id = typeof t.id === 'string' && /^[A-Za-z0-9_-]{3,40}$/.test(t.id) ? t.id : uid();
    while (ids.has(id)) id = uid();
    ids.add(id);
    const x = {
      id, texto: txt(t.texto, 500).trim(), tipo: TIPOS[t.tipo] ? t.tipo : 'tarea',
      area: txt(t.area, 60).trim(), fecha: N.fechaValida(t.fecha) ? t.fecha : null, hora: N.horaValidaTexto(t.hora) ? t.hora : null,
      persona: txt(t.persona, 80).trim(), tel: txt(t.tel, 30).replace(/[^\d+ ()-]/g, ''), nota: txt(t.nota, 3000), medio: t.medio === 'mail' ? 'mail' : '',
      creada: fechaHora(t.creada) || new Date().toISOString(), hecha: fechaHora(t.hecha), agendada: !!t.agendada, abierto: fechaHora(t.abierto)
    };
    if (!x.texto) x.texto = x.persona || '(sin texto)';
    return x;
  });
  const areas = [];
  listaTextos(d.areas, 40, 40).forEach(a => { if (!areas.some(x => N.normalizar(x) === N.normalizar(a))) areas.push(a); });
  if (areas.length) b.areas = areas;
  if (d.areaPalabras && typeof d.areaPalabras === 'object') for (const a in d.areaPalabras) { const l = listaTextos(d.areaPalabras[a], 60, 60); if (l.length) b.areaPalabras[String(a).slice(0, 40)] = l; }
  b.contactos = textos(d.contactos, 30);
  const R = d.reglas && typeof d.reglas === 'object' ? d.reglas : {};
  if (R.calendarios && typeof R.calendarios === 'object') for (const id in R.calendarios) {
    const r = R.calendarios[id];
    if (!r || typeof r !== 'object') continue;
    b.reglas.calendarios[String(id).slice(0, 300)] = { modo: ['todo', 'palabras', 'nada'].includes(r.modo) ? r.modo : 'palabras', palabras: listaTextos(r.palabras, 60, 50), preguntar: !!r.preguntar };
  }
  for (const k of ['nunca', 'siempre', 'mios', 'descartados']) b.reglas[k] = textos(R[k], 300);
  if (Array.isArray(d.preparar)) {
    b.preparar = d.preparar.filter(r => r && typeof r === 'object').map(r => ({
      id: typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(r.id) ? r.id : 'p' + uid(),
      palabra: txt(r.palabra, 120), que: txt(r.que, 120),
      dias: Math.max(0, Math.min(30, Math.round(Number(r.dias) || 0))), soloDomingos: !!r.soloDomingos
    }));
  }
  b.preparados = textos(d.preparados, 20);
  if (d.yo && typeof d.yo === 'object') b.yo = { nombre: txt(d.yo.nombre, 40).trim(), inicial: txt(d.yo.inicial, 1).toUpperCase().replace(/[^A-ZÑ]/g, '') };
  b.calArea = textos(d.calArea, 300);
  b.calNuevos = listaTextos(d.calNuevos, 300, 100);
  b.ultimoRespaldo = fechaHora(d.ultimoRespaldo);
  b.ultimoRepaso = N.fechaValida(d.ultimoRepaso) ? d.ultimoRepaso : null;
  return b;
}
function cargar() {
  let crudo = null;
  try { crudo = localStorage.getItem(DATOS); } catch (_) {}
  if (!crudo) return nuevoEstado();
  try { return sanear(JSON.parse(crudo)); }
  catch (err) {
    // Datos dañados: los guardo aparte (sin pisar una copia dañada anterior) y aviso.
    try {
      localStorage.setItem(localStorage.getItem(DATOS + '-danado') ? DATOS + '-danado-' + Date.now() : DATOS + '-danado', crudo);
      localStorage.setItem(AVISO_DANADO, '1');
    } catch (_) {}
    return nuevoEstado();
  }
}
let E = cargar();
let noGuarda = false;
function guardar() {
  try {
    localStorage.setItem(DATOS, JSON.stringify(E));
    if (noGuarda) { noGuarda = false; dibujarFija(); }
    return true;
  } catch (err) {
    noGuarda = true; dibujarFija();
    return false;
  }
}
function dibujarFija() {
  const el = $('#fija');
  if (!el) return;
  el.hidden = !noGuarda;
  el.innerHTML = noGuarda ? '<b>Este celular no está guardando.</b> Lo último que hiciste se puede perder al cerrar. <button class="btn chico" data-acc="ir" data-v="respaldo">Hacer un respaldo</button>' : '';
}
function leer(clave) { try { return JSON.parse(localStorage.getItem(clave)); } catch (_) { return null; } }
function leerConex() { const c = leer(CONEX); return c && typeof c === 'object' ? c : {}; }
function leerAgenda() { const a = leer(AGENDA); return a && typeof a === 'object' && Array.isArray(a.eventos) ? a : null; }
function leerErrorAgenda() { try { return localStorage.getItem(ERROR_AG) || ''; } catch (_) { return ''; } }

// Limpieza al abrir: marcas de eventos viejos y la copia de "antes de restaurar" de más de 30 días.
(function limpiar() {
  const limite = N.aISO(N.sumarDias(N.hoyLocal(), -60));
  let cambio = false;
  for (const k of ['mios', 'descartados']) for (const id in E.reglas[k]) if (String(E.reglas[k][id]) < limite) { delete E.reglas[k][id]; cambio = true; }
  for (const c in E.preparados) if (String(E.preparados[c]) < limite) { delete E.preparados[c]; cambio = true; }
  if (cambio) guardar();
  const a = leer(ANTES);
  if (a && (!a.fecha || Date.now() - new Date(a.fecha) > 30 * 864e5)) try { localStorage.removeItem(ANTES); } catch (_) {}
})();

// ---------- Utilidades ----------
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function hoyISO() { return N.aISO(N.hoyLocal()); }
function fechaCorta(iso) {
  if (!N.fechaValida(iso)) return 'sin fecha';
  const d = N.fechaLocal(iso), n = N.diasEntre(hoyISO(), iso);
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  if (n === -1) return 'ayer';
  return DIAS_CORTOS[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth() + 1);
}
function fechaSola(iso) { const d = N.fechaLocal(iso); return DIAS_LARGOS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()]; }
function fechaLarga(iso) {
  if (!N.fechaValida(iso)) return 'Sin fecha';
  const n = N.diasEntre(hoyISO(), iso), base = fechaSola(iso);
  return n === 0 ? 'Hoy, ' + base : n === 1 ? 'Mañana, ' + base : base.charAt(0).toUpperCase() + base.slice(1);
}
function diasDesde(isoFechaHora) { return N.diasEntre(N.aISO(new Date(isoFechaHora)), hoyISO()); }
function haceCuanto(isoFechaHora) { const n = diasDesde(isoFechaHora); return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : 'hace ' + n + ' días'; }
function haceCuantoHora(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (!(min >= 0)) return 'hace un rato';
  if (min < 2) return 'recién';
  if (min < 60) return 'hace ' + min + ' minutos';
  const h = Math.round(min / 60);
  return h < 24 ? 'hace ' + plural(h, 'hora', 'horas') : 'hace ' + plural(Math.round(h / 24), 'día', 'días');
}
function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
function pendientes(tipo) { return E.tareas.filter(t => !t.hecha && (!tipo || t.tipo === tipo) && !(t.tipo === 'agendar' && t.agendada && tipo === 'agendar')); }
function porFecha(a, b) {
  const fa = (a.fecha || '9999') + (a.hora || '99'), fb = (b.fecha || '9999') + (b.hora || '99');
  return fa < fb ? -1 : fa > fb ? 1 : (a.creada < b.creada ? -1 : 1);
}
function porAntiguedad(a, b) { return a.creada < b.creada ? -1 : 1; }
function contacto(persona) { return E.contactos[N.normalizar(persona)] || ''; }
function esCelular() { try { return matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 700; } catch (_) { return false; } }

// ---------- Avisos y hojas ----------
let temporizador = null, accionAviso = null;
function aviso(texto, accion, etiqueta) {
  const el = $('#aviso');
  accionAviso = accion || null;
  el.innerHTML = '<span>' + esc(texto) + '</span>' + (accion ? '<button data-acc="accionAviso">' + esc(etiqueta || 'Deshacer') + '</button>' : '');
  el.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { el.hidden = true; accionAviso = null; }, accion ? 8000 : 3500);
}
function abrirHoja(html) { $('#hoja').innerHTML = html; $('#hoja').hidden = false; $('#fondo').hidden = false; }
function cerrarHoja() { $('#hoja').hidden = true; $('#fondo').hidden = true; $('#hoja').innerHTML = ''; editando = null; }

// ---------- Estado de la pantalla ----------
let vista = 'hoy', sub = 'tarea', filtroArea = '', verOcultos = false, diasAgenda = 14, cargando = false;
let borrador = null;      // lo que se está escribiendo en "Anotar"
let editando = null;      // tarea abierta en la hoja de edición
let vuelta = null;        // al volver de WhatsApp o del calendario, preguntar
let restaurarPendiente = null;
let diaDibujado = '';

// ---------- Agenda procesada ----------
function agendaProcesada() {
  const A = leerAgenda();
  if (!A) return null;
  const nombres = {};
  const habiaReglas = Object.keys(E.reglas.calendarios).length > 0;
  let cambio = false;
  (Array.isArray(A.calendarios) ? A.calendarios : []).forEach(c => {
    if (!c || typeof c.id !== 'string') return;
    nombres[c.id] = typeof c.nombre === 'string' && c.nombre.trim() ? c.nombre : '(sin nombre)';
    if (!E.reglas.calendarios[c.id]) {
      E.reglas.calendarios[c.id] = N.reglaPorDefecto(nombres[c.id], E.yo);
      if (habiaReglas && !E.calNuevos.includes(c.id)) E.calNuevos.push(c.id);
      cambio = true;
    }
  });
  if (cambio) guardar();
  const hoy = hoyISO();
  const todos = A.eventos.map(ev => {
    if (!ev || typeof ev !== 'object') return null;
    const x = N.prepararEvento(ev);
    if (!x) return null;
    x.titulo = typeof x.titulo === 'string' ? x.titulo : '';
    x.cal = typeof x.cal === 'string' ? x.cal : '';
    x.id = typeof x.id === 'string' && x.id ? x.id : x.cal + '|' + x._ms + '|' + x.titulo;
    x._cal = nombres[x.cal] || 'Calendario';
    x._r = N.evaluar(x, E.reglas.calendarios[x.cal], E.reglas, x._cal);
    return x;
  }).filter(x => x && x._diaFin >= hoy).sort((a, b) => a._ms - b._ms || (a.titulo < b.titulo ? -1 : 1));
  const vistos = new Set(), visibles = [];
  todos.forEach(x => {
    if (!x._r.ver) return;
    const k = N.normalizar(x.titulo) + '|' + x._ms;
    if (vistos.has(k)) { x._r = { ver: false, tipo: 'repetido', motivo: 'Está repetido en otro calendario' }; return; }
    vistos.add(k); visibles.push(x);
  });
  return {
    A, nombres, todos, visibles,
    preguntas: todos.filter(x => x._r.preguntar),
    ocultos: todos.filter(x => !x._r.ver && !x._r.preguntar)
  };
}
function eventoPorId(id) { const P = agendaProcesada(); return P ? P.todos.find(x => x.id === id) : null; }
function deHoy(P) { const hoy = hoyISO(); return P ? P.visibles.filter(x => x._dia <= hoy && x._diaFin >= hoy) : []; }

// Avisos de "hay que preparar": eventos tuyos + fechas que anotaste.
function avisos(P) {
  const evs = (P ? P.visibles : []).slice();
  E.tareas.filter(t => !t.hecha && t.fecha && t.tipo === 'agendar').forEach(t => evs.push({ id: 't:' + t.id, titulo: t.texto, _dia: t.fecha, _hora: t.hora || '', _cal: 'Anotado por vos' }));
  return N.avisosPreparar(evs, E.preparar, E.preparados, hoyISO());
}

// ---------- Piezas ----------
function filaTarea(t) {
  const s = [];
  if (t.fecha) {
    const n = N.diasEntre(hoyISO(), t.fecha);
    const f = fechaCorta(t.fecha) + (t.hora ? ' ' + t.hora : '');
    s.push(n < 0 && t.tipo !== 'agendar' && !t.hecha ? '<span class="atraso">' + esc(f) + ' (atrasada)</span>' : esc(f));
  }
  if ((t.tipo === 'responder' || t.tipo === 'charla') && !t.hecha) {
    const n = diasDesde(t.creada);
    const h = 'anotado ' + haceCuanto(t.creada);
    s.push(n >= 3 ? '<span class="atraso">' + h + '</span>' : h);
  }
  if (t.area) s.push('<span class="etq">' + esc(t.area) + '</span>');
  if (t.tipo === 'agendar' && t.agendada) s.push('ya está en el calendario');
  const titulo = (t.tipo === 'responder' || t.tipo === 'charla') && t.persona
    ? '<b>' + esc(t.persona) + '</b>' + (t.texto && t.texto !== t.persona ? ' · ' + esc(t.texto) : '')
    : esc(t.texto);
  const id = esc(t.id);
  let boton = '';
  if (!t.hecha && t.tipo === 'responder' && t.medio !== 'mail') {
    boton = t.abierto ? '<button class="btn chico prim" data-acc="hecha" data-id="' + id + '">Ya respondí</button>'
      : '<button class="btn chico" data-acc="wsp" data-id="' + id + '">WhatsApp</button>';
  } else if (!t.hecha && t.tipo === 'agendar' && !t.agendada) {
    boton = t.abierto ? '<button class="btn chico prim" data-acc="agendada" data-id="' + id + '">Ya lo guardé</button>'
      : '<button class="btn chico" data-acc="cal" data-id="' + id + '">Al calendario</button>';
  }
  return '<div class="fila">' +
    '<button class="tilde' + (t.hecha ? ' hecha' : '') + '" data-acc="' + (t.hecha ? 'reabrir' : 'hecha') + '" data-id="' + id + '" aria-label="' + (t.hecha ? 'Volver a pendiente' : 'Marcar como hecha') + '"></button>' +
    '<button class="cuerpo" data-acc="editar" data-id="' + id + '"><span class="t">' + titulo + '</span>' + (s.length ? '<span class="s">' + s.join(' · ') + '</span>' : '') + '</button>' +
    boton + '</div>';
}
function lista(items, vacio) { return '<div class="lista">' + (items.length ? items.join('') : '<div class="vacio">' + esc(vacio) + '</div>') + '</div>'; }

function filaEvento(x, conDia) {
  const hoy = hoyISO();
  const extra = [];
  if (x._dia < hoy) extra.push('empezó ' + fechaCorta(x._dia));
  if (x._diaFin > x._dia) extra.push('hasta ' + fechaCorta(x._diaFin));
  const hora = x._dia < hoy ? 'sigue' : (x._hora || 'todo el día');
  return '<div class="fila' + (x._r.ver ? '' : ' oculto') + '">' +
    '<span class="hora' + (hora.length > 5 ? ' chiquita' : '') + '">' + esc(hora) + '</span>' +
    '<button class="cuerpo" data-acc="ev" data-id="' + esc(x.id) + '"><span class="t">' + esc(x.titulo || '(sin título)') + '</span>' +
    '<span class="s">' + (conDia ? esc(fechaCorta(x._dia)) + ' · ' : '') + esc(x._cal) + (extra.length ? ' · ' + esc(extra.join(', ')) : '') + (x._r.ver ? '' : ' · ' + esc(x._r.motivo)) + '</span></button></div>';
}

function tarjetaAviso(a) {
  return '<div class="tarjeta alerta"><div class="t"><b>' + esc(a.regla.que) + '</b></div>' +
    a.dias.map(d => {
      const cuales = d.eventos.slice(0, 3).map(e => (e._hora ? e._hora + ' ' : '') + e.titulo).join(' · ') + (d.eventos.length > 3 ? '…' : '');
      return '<div class="renglon"><div class="cuerpo"><b>' + esc(fechaLarga(d.dia).split(',')[0]) + '</b> · ' + esc(cuales) + '</div>' +
        '<button class="btn chico" data-acc="prepListo" data-c="' + esc(d.clave) + '">Ya está</button></div>';
    }).join('') +
    '<button class="enlace" data-acc="prepTarea" data-c="' + esc(a.dias[0].clave) + '">Pasarlo a mis tareas</button></div>';
}

function tarjetaPregunta(x) {
  return '<div class="tarjeta pregunta"><div class="chico tenue">¿Es tuyo? · ' + esc(x._cal) + '</div>' +
    '<div><b>' + esc(x.titulo) + '</b></div><div class="chico">' + esc(fechaLarga(x._dia)) + (x._hora ? ', ' + x._hora : '') + '</div>' +
    '<div class="dos"><button class="btn prim" data-acc="evMio" data-id="' + esc(x.id) + '">Sí, es mío</button>' +
    '<button class="btn" data-acc="evNo" data-id="' + esc(x.id) + '">No</button></div>' +
    '<div class="botones"><button class="enlace" data-acc="evSiempre" data-id="' + esc(x.id) + '">Mostrar siempre los de este tipo</button>' +
    '<button class="enlace" data-acc="evNunca" data-id="' + esc(x.id) + '">No mostrar nunca los de este tipo</button></div></div>';
}

function avisoAgenda() {
  const c = leerConex();
  if (!c.url) return '';
  const A = leerAgenda(), err = leerErrorAgenda();
  const viejo = A && Date.now() - new Date(A.generado) > 12 * 3600e3;
  if (!err && !viejo) return '';
  const cuando = A ? 'Agenda sin actualizar desde ' + fechaCorta(N.aISO(new Date(A.generado))) + ' ' + N.dos(new Date(A.generado).getHours()) + ':' + N.dos(new Date(A.generado).getMinutes()) + '.' : 'Todavía no se pudo traer la agenda.';
  return '<div class="tarjeta alerta"><b>' + esc(cuando) + '</b>' + (err ? '<div class="chico">' + esc(err) + '</div>' : '') +
    '<div class="botones"><button class="btn chico" data-acc="actualizar">' + (cargando ? 'Trayendo…' : 'Reintentar') + '</button></div></div>';
}
function avisoCalNuevos(P) {
  if (!P || !E.calNuevos.length) return '';
  const nombres = E.calNuevos.map(id => P.nombres[id]).filter(Boolean);
  if (!nombres.length) return '';
  return '<div class="tarjeta"><b>' + plural(nombres.length, 'calendario nuevo', 'calendarios nuevos') + ':</b> ' + esc(nombres.join(', ')) +
    '<div class="chico">Por ahora muestro solo lo que diga tu nombre o empiece con tu inicial.</div>' +
    '<div class="botones"><button class="btn chico" data-acc="ir" data-v="reglas">Revisar</button><button class="btn chico" data-acc="calNuevosOk">Está bien</button></div></div>';
}

// ---------- Anotar rápido ----------
function cajaRapida() {
  return '<div class="tarjeta rapido">' +
    '<div class="fila-input"><input type="text" id="rapido" autocomplete="off" enterkeyhint="done" aria-label="Anotar" placeholder="Anotá algo…">' +
    '<button class="btn prim" data-acc="guardarRapido">Anotar</button></div>' +
    '<div id="previa" class="previa"></div></div>';
}
function dibujarPrevia() {
  const el = $('#previa');
  if (!el) return;
  if (!borrador) {
    el.innerHTML = E.tareas.length < 15 ? '<span class="tenue">Probá: «hablar con Pedro sobre las fichas», «reunión padres 3/12 19 h», «llamar a Juan mañana».</span>' : '';
    return;
  }
  const b = borrador;
  const det = [];
  if (b.persona) det.push('Persona: <b>' + esc(b.persona) + '</b>');
  if (b.fecha) det.push('<b>' + esc(fechaLarga(b.fecha)) + (b.hora ? ', ' + b.hora : '') + '</b>');
  else if (b.hora) det.push('Hora: <b>' + b.hora + '</b>');
  el.innerHTML =
    '<div class="chips">' + Object.keys(TIPOS).map(k => '<button class="chip' + (b.tipo === k ? ' on' : '') + '" data-acc="tipoRapido" data-t="' + k + '">' + TIPOS[k] + '</button>').join('') + '</div>' +
    '<div class="chico tenue">' + esc(TIPOS_AYUDA[b.tipo]) + '</div>' +
    '<div style="margin-top:6px"><b>' + esc(b.texto || '…') + '</b>' + (det.length ? '<div class="chico">' + det.join(' · ') + '</div>' : '') + '</div>' +
    '<div class="fila-input"><select id="rapArea" data-cambio="rapArea" aria-label="Área"><option value="">Sin área</option>' +
    E.areas.map(a => '<option' + (a === b.area ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + '</select>' +
    (b.tipo === 'agendar' ? '<button class="btn" data-acc="guardarRapido" data-cal="1">Anotar y pasar al calendario</button>' : '') + '</div>';
}
function guardarRapido(alCalendario) {
  const b = borrador;
  if (!b || !(b.texto || b.persona)) { aviso('Escribí algo primero.'); return; }
  const t = {
    id: uid(), texto: b.texto || b.persona, tipo: b.tipo, area: b.area || '', fecha: b.fecha || null, hora: b.hora || null,
    persona: b.persona || '', tel: b.persona ? contacto(b.persona) : '', nota: '', medio: b.medio || '',
    creada: new Date().toISOString(), hecha: null, agendada: false, abierto: null
  };
  E.tareas.push(t);
  if (!guardar()) { render(); return; }
  borrador = null;
  render();
  aviso('Anotado en ' + ({ tarea: 'Tareas', responder: 'Responder', charla: 'Charlas', agendar: 'Agendar' })[t.tipo]);
  if (alCalendario) abrirCalendario(t);
}

// ---------- Vistas ----------
const VISTAS = {
  hoy() {
    const hoy = hoyISO();
    const P = agendaProcesada();
    let h = cajaRapida();
    if (localStorage.getItem(AVISO_DANADO)) h += '<div class="tarjeta alerta"><b>Los datos guardados estaban dañados.</b><div class="chico">Quedaron aparte, no se borraron. Restaurá tu último respaldo.</div><div class="botones"><button class="btn chico prim" data-acc="ir" data-v="respaldo">Restaurar</button><button class="btn chico" data-acc="danadoOk">Entendido</button></div></div>';
    h += avisoAgenda() + avisoCalNuevos(P);

    const av = avisos(P);
    if (av.length) h += '<h2>Para preparar</h2>' + av.map(tarjetaAviso).join('');

    if (P) {
      const evs = deHoy(P);
      h += '<h2>En tu agenda hoy' + (P.preguntas.length ? ' <button class="btn chico" data-acc="ir" data-v="agenda">' + plural(P.preguntas.length, 'pregunta', 'preguntas') + '</button>' : '') + '</h2>' +
        '<div class="lista">' + (evs.length ? evs.map(x => filaEvento(x)).join('') : '<div class="vacio">Hoy no tenés nada en la agenda.</div>') + '</div>';
    } else if (!leerConex().url) {
      h += '<div class="tarjeta"><b>Tu agenda de Google</b><div class="chico">Conectala para ver acá solo lo tuyo.</div><div class="botones"><button class="btn chico" data-acc="ir" data-v="conexion">Conectar</button></div></div>';
    }

    const tareas = pendientes('tarea');
    const paraHoy = tareas.filter(t => t.fecha === hoy).length, atras = tareas.filter(t => t.fecha && t.fecha < hoy).length, sinFecha = tareas.filter(t => !t.fecha).length;
    h += '<h2>Tareas</h2><div class="resumen">Para hoy <b>' + paraHoy + '</b> · Atrasadas <b' + (atras ? ' class="atraso"' : '') + '>' + atras + '</b> · Sin fecha <b>' + sinFecha + '</b>' +
      (sinFecha ? ' <button class="enlace" data-acc="verSub" data-s="tarea">ver</button>' : '') + '</div>' +
      lista(tareas.filter(t => t.fecha && t.fecha <= hoy).sort(porFecha).map(filaTarea), 'Nada para hoy ni atrasado.');

    const bloque = (tipo, titulo) => {
      let items = pendientes(tipo); if (tipo === 'agendar') items = items.filter(t => !t.agendada);
      if (!items.length) return '';
      items.sort(tipo === 'agendar' ? porFecha : porAntiguedad);
      return '<h2>' + titulo + ' <span class="tenue">' + items.length + '</span></h2>' + lista(items.slice(0, 3).map(filaTarea), '') +
        (items.length > 3 ? '<button class="btn chico ancho" data-acc="verSub" data-s="' + tipo + '">Ver las ' + items.length + '</button>' : '');
    };
    h += bloque('responder', 'Responder') + bloque('charla', 'Charlas') + bloque('agendar', 'Agendar');

    // al final, en chiquito: repaso y respaldo
    const pie = [];
    const diasRep = E.ultimoRepaso ? N.diasEntre(E.ultimoRepaso, hoy) : 99;
    if (E.tareas.length && ((N.hoyLocal().getDay() === 0 && diasRep > 0) || diasRep >= 7)) pie.push('Repaso de la semana pendiente <button class="enlace" data-acc="ir" data-v="repaso">Hacerlo</button>');
    const diasResp = E.ultimoRespaldo ? diasDesde(E.ultimoRespaldo) : null;
    if (E.tareas.length && (diasResp === null || diasResp > 7)) pie.push((diasResp === null ? 'Todavía no hiciste un respaldo' : 'Sin respaldo hace ' + diasResp + ' días') + ' <button class="enlace" data-acc="ir" data-v="respaldo">Hacerlo</button>');
    if (pie.length) h += '<div class="pie">' + pie.map(p => '<div>' + p + '</div>').join('') + '</div>';
    return h;
  },

  pendientes() {
    const cuenta = k => pendientes(k).filter(t => !(k === 'agendar' && t.agendada)).length;
    let h = '<div class="seg" role="tablist">' + [['tarea', 'Tareas'], ['responder', 'Responder'], ['charla', 'Charlas'], ['agendar', 'Agendar']]
      .map(([k, n]) => '<button role="tab" class="' + (sub === k ? 'on' : '') + '" data-acc="sub" data-s="' + k + '">' + n + '<span class="n">' + cuenta(k) + '</span></button>').join('') + '</div>';
    h += '<p class="ayuda">' + esc(TIPOS_AYUDA[sub]) + '</p>';
    h += cajaRapida();
    const usadas = E.areas.filter(a => pendientes(sub).some(t => t.area === a));
    if (usadas.length) h += '<div class="chips" style="margin-bottom:8px"><button class="chip' + (!filtroArea ? ' on' : '') + '" data-acc="area" data-a="">Todas</button>' + usadas.map(a => '<button class="chip' + (filtroArea === a ? ' on' : '') + '" data-acc="area" data-a="' + esc(a) + '">' + esc(a) + '</button>').join('') + '</div>';
    let items = pendientes(sub).filter(t => !filtroArea || t.area === filtroArea);
    if (sub === 'agendar') items = items.filter(t => !t.agendada);
    const vacios = { tarea: 'No tenés tareas pendientes.', responder: 'No debés ninguna respuesta.', charla: 'No tenés charlas pendientes.', agendar: 'No hay fechas para pasar al calendario.' };
    if (sub === 'charla') {
      const grupos = {};
      items.sort(porAntiguedad).forEach(t => { const k = t.persona || 'Sin persona'; (grupos[k] = grupos[k] || []).push(t); });
      const nombres = Object.keys(grupos);
      h += nombres.length ? nombres.map(p => '<h2>' + esc(p) + ' <span class="tenue">' + grupos[p].length + '</span></h2>' + lista(grupos[p].map(filaTarea), '')).join('') : lista([], vacios.charla);
    } else {
      items.sort(sub === 'responder' ? porAntiguedad : porFecha);
      h += lista(items.map(filaTarea), vacios[sub]);
    }
    const hechas = E.tareas.filter(t => t.hecha && t.tipo === sub).sort((a, b) => (a.hecha < b.hecha ? 1 : -1)).slice(0, 10);
    if (hechas.length) h += '<h2>Hechas hace poco</h2>' + lista(hechas.map(filaTarea), '');
    return h;
  },

  agenda() {
    const c = leerConex();
    const P = agendaProcesada();
    if (!c.url && !P) return '<div class="tarjeta"><b>Conectá tu agenda de Google</b><p class="chico">La app lee tus calendarios (solo para mirar, nunca cambia nada) y te muestra solo lo tuyo: tus misas, lo que empieza con tu inicial, los grupos que elijas.</p><button class="btn prim" data-acc="ir" data-v="conexion">Cómo conectarla</button></div>';
    const hasta = N.aISO(N.sumarDias(N.hoyLocal(), diasAgenda));
    let h = avisoAgenda() + avisoCalNuevos(P);
    const enRango = x => x._dia < hasta;
    h += '<div class="tarjeta cabecera"><span class="chico">' +
      (P ? 'Próximas ' + (diasAgenda / 7) + ' semanas: ' + plural(P.visibles.filter(enRango).length, 'evento tuyo', 'eventos tuyos') + ' de ' + P.todos.filter(enRango).length + '.<br>Actualizada ' + haceCuantoHora(P.A.generado) + '.' : 'Todavía no se trajo la agenda.') +
      '</span><button class="btn chico' + (cargando ? ' cargando' : '') + '" data-acc="actualizar">' + (cargando ? 'Trayendo…' : 'Actualizar') + '</button></div>';
    if (!P) return h;
    if (Array.isArray(P.A.fallaron) && P.A.fallaron.length) h += '<div class="tarjeta alerta chico">No se pudieron leer: ' + esc(P.A.fallaron.join(', ')) + '. Sus eventos no aparecen.</div>';
    if (P.preguntas.length) {
      h += '<h2>¿Son tuyos? <span class="tenue">' + P.preguntas.length + '</span></h2>' + P.preguntas.slice(0, 4).map(tarjetaPregunta).join('');
      if (P.preguntas.length > 4) h += '<div class="tenue" style="margin:0 4px 8px">Y ' + (P.preguntas.length - 4) + ' más. Respondé estas y aparecen las otras.</div>';
    }
    const av = avisos(P);
    if (av.length) h += '<h2>Para preparar</h2>' + av.map(tarjetaAviso).join('');
    const hoy = hoyISO();
    const fuente = (verOcultos ? P.todos.filter(x => !x._r.preguntar) : P.visibles).filter(enRango);
    const dias = {};
    fuente.forEach(x => { const d = x._dia < hoy ? hoy : x._dia; (dias[d] = dias[d] || []).push(x); });
    const claves = Object.keys(dias).sort();
    h += claves.length ? claves.map(d => '<div class="dia' + (d === hoy ? ' hoy' : '') + '">' + esc(fechaLarga(d)) + '</div><div class="lista">' + dias[d].map(x => filaEvento(x)).join('') + '</div>').join('') : '<div class="tarjeta vacio">No hay eventos tuyos en estos días.</div>';
    h += '<div class="botones"><button class="btn chico" data-acc="cambiarDias">' + (diasAgenda === 14 ? 'Ver 3 semanas' : 'Ver 2 semanas') + '</button>' +
      '<button class="btn chico" data-acc="verOcultos">' + (verOcultos ? 'Ver solo lo mío' : 'Ver lo que no se muestra (' + P.ocultos.filter(enRango).length + ')') + '</button>' +
      '<button class="btn chico" data-acc="ir" data-v="reglas">Qué me interesa</button></div>';
    return h;
  },

  mas() {
    const op = [
      ['repaso', 'Repaso de la semana', 'Qué quedó colgado y qué viene'],
      ['reglas', 'Qué me interesa de la agenda', 'Qué mostrar de cada calendario'],
      ['preparar', 'Qué hay que preparar', 'Misa → homilía, retiro → preparar el retiro…'],
      ['areas', 'Áreas', E.areas.join(', ')],
      ['conexion', 'Conexión con Google', leerConex().url ? 'Conectada' : 'Sin conectar'],
      ['respaldo', 'Respaldo', E.ultimoRespaldo ? 'Último: ' + fechaCorta(N.aISO(new Date(E.ultimoRespaldo))) : 'Nunca hiciste uno']
    ];
    return '<div class="lista menu">' + op.map(([v, t, s]) => '<div class="fila"><button class="cuerpo" data-acc="ir" data-v="' + v + '"><span class="t">' + esc(t) + '</span><span class="s">' + esc(s) + '</span></button><span aria-hidden="true">›</span></div>').join('') + '</div>' +
      '<p class="tenue" style="text-align:center">Mis tareas ' + esc(window.APP_VERSION || '') + ' · tus datos quedan en este celular.</p>';
  },

  repaso() {
    const hoy = hoyISO();
    const en7 = N.aISO(N.sumarDias(N.hoyLocal(), 7));
    const P = agendaProcesada();
    const viejas = pendientes('responder').filter(t => diasDesde(t.creada) >= 2).sort(porAntiguedad);
    const charlas = pendientes('charla').sort(porAntiguedad);
    const sinAgendar = pendientes('agendar').filter(t => !t.agendada).sort(porFecha);
    const atrasadas = pendientes('tarea').filter(t => t.fecha && t.fecha < hoy).sort(porFecha);
    const semana = pendientes('tarea').filter(t => t.fecha && t.fecha >= hoy && t.fecha <= en7).sort(porFecha);
    const sinFecha = pendientes('tarea').filter(t => !t.fecha);
    let h = '<p class="tenue" style="margin:4px">Recorré cada parte: tocá el círculo de lo que ya hiciste, y tocá cada tarea para ponerle fecha o borrarla.</p>';
    h += '<h2>Sin responder hace 2 días o más <span class="tenue">' + viejas.length + '</span></h2>' + lista(viejas.map(filaTarea), 'Nada colgado.');
    h += '<h2>Charlas pendientes <span class="tenue">' + charlas.length + '</span></h2>' + lista(charlas.map(filaTarea), 'No hay charlas pendientes.');
    h += '<h2>Fechas sin pasar al calendario <span class="tenue">' + sinAgendar.length + '</span></h2>' + lista(sinAgendar.map(filaTarea), 'Todo agendado.');
    h += '<h2>Tareas atrasadas <span class="tenue">' + atrasadas.length + '</span></h2>' + lista(atrasadas.map(filaTarea), 'Nada atrasado.');
    h += '<h2>Esta semana</h2>' + lista(semana.map(filaTarea), 'No hay tareas con fecha esta semana.');
    if (P) {
      const ev = P.visibles.filter(x => x._dia <= en7);
      h += '<h2>Tu agenda de la semana <span class="tenue">' + ev.length + '</span></h2><div class="lista">' + (ev.length ? ev.map(x => filaEvento(x, true)).join('') : '<div class="vacio">Sin eventos tuyos.</div>') + '</div>';
    }
    h += '<h2>Tareas sin fecha <span class="tenue">' + sinFecha.length + '</span></h2>' + lista(sinFecha.sort(porAntiguedad).map(filaTarea), 'Todas tienen fecha.');
    h += '<button class="btn prim ancho" data-acc="repasoListo" style="margin-top:12px">Terminé el repaso</button>';
    return h;
  },

  reglas() {
    const P = agendaProcesada();
    if (!P) return '<div class="tarjeta">Primero conectá y traé la agenda (Más → Conexión con Google).</div>';
    const cals = (P.A.calendarios || []).filter(c => c && typeof c.id === 'string').slice().sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
    const ini = esc(E.yo.inicial || 'T');
    let h = '<p class="tenue" style="margin:4px">Para cada calendario elegí: mostrar todo, solo lo que diga ciertas palabras, o nada. Una letra sola (por ejemplo «' + ini + '») muestra los títulos que empiezan con esa inicial, como «' + ini + ' - Misa…». Esto no cambia nada en Google.</p>';
    h += '<div class="lista">' + cals.map(c => {
      const r = E.reglas.calendarios[c.id] || { modo: 'nada', palabras: [] };
      const cuantos = P.todos.filter(x => x.cal === c.id).length;
      const mios = P.visibles.filter(x => x.cal === c.id).length;
      const idx = esc(c.id);
      return '<div class="regla"><div><b>' + esc(P.nombres[c.id]) + '</b> <span class="tenue">se muestran ' + mios + ' de ' + cuantos + '</span></div>' +
        '<div class="chips">' + [['todo', 'Todo'], ['palabras', 'Solo con palabras'], ['nada', 'Nada']].map(([m, n]) => '<button class="chip' + (r.modo === m ? ' on' : '') + '" data-acc="reglaModo" data-cal="' + idx + '" data-m="' + m + '">' + n + '</button>').join('') + '</div>' +
        (r.modo === 'palabras' ? '<div>' + (r.palabras || []).map((p, i) => '<span class="palabra">' + esc(p) + '<button data-acc="reglaQuitar" data-cal="' + idx + '" data-i="' + i + '" aria-label="Quitar ' + esc(p) + '">×</button></span>').join('') + '</div>' +
          '<div class="fila-input"><input type="text" placeholder="Agregar palabra" data-palabra="' + idx + '" enterkeyhint="done"><button class="btn chico" data-acc="reglaAgregar" data-cal="' + idx + '">Agregar</button></div>' +
          '<label class="casilla"><input type="checkbox" data-cambio="reglaPreg" data-cal="' + idx + '"' + (r.preguntar ? ' checked' : '') + '> Preguntarme por los que no tienen iniciales (como «' + ini + ' - …»)</label>' : '') +
        '</div>';
    }).join('') + '</div>';
    const nN = Object.keys(E.reglas.nunca).length, nS = Object.keys(E.reglas.siempre).length;
    h += '<h2>Lo que marcaste a mano</h2><div class="tarjeta chico">' + plural(nS, 'tipo de evento que se muestra siempre', 'tipos de evento que se muestran siempre') + ' · ' + plural(nN, 'tipo que no se muestra', 'tipos que no se muestran') + '.' +
      '<div class="botones">' + (nN + nS ? '<button class="btn chico" data-acc="verMarcas">Ver y quitar</button>' : '') + '<button class="btn chico" data-acc="reglasDeNuevo">Volver a las reglas sugeridas</button></div></div>';
    return h;
  },

  preparar() {
    let h = '<p class="tenue" style="margin:4px">Cuando en tu agenda (o en tus fechas anotadas) aparece la palabra, te aviso en «Hoy» con tiempo para prepararlo. Si te avisa demasiado, tildá «Solo los domingos».</p><div class="lista">';
    h += E.preparar.map((r, i) => '<div class="regla">' +
      '<label>Si en la agenda dice (varias palabras, separadas por coma)</label><input type="text" value="' + esc(r.palabra) + '" data-cambio="prep" data-i="' + i + '" data-k="palabra">' +
      '<label>Recordarme</label><input type="text" value="' + esc(r.que) + '" data-cambio="prep" data-i="' + i + '" data-k="que">' +
      '<label>Con cuántos días de anticipación (hasta 30)</label><input type="number" min="0" max="30" step="1" value="' + Number(r.dias || 0) + '" data-cambio="prep" data-i="' + i + '" data-k="dias">' +
      '<label class="casilla"><input type="checkbox" data-cambio="prep" data-i="' + i + '" data-k="soloDomingos"' + (r.soloDomingos ? ' checked' : '') + '> Solo los domingos</label>' +
      '<div class="botones"><button class="btn chico peligro" data-acc="prepQuitar" data-i="' + i + '">Quitar</button></div></div>').join('');
    h += '</div><button class="btn ancho" data-acc="prepAgregar">Agregar otra</button>';
    return h;
  },

  areas() {
    const P = agendaProcesada();
    const cals = P ? (P.A.calendarios || []).filter(c => c && typeof c.id === 'string') : [];
    let h = '<p class="tenue" style="margin:4px">Las áreas ordenan tus pendientes. Las palabras de cada área (por ejemplo, el nombre de un colegio o de un grupo) hacen que al anotar se elija sola. Quedan solo en este celular.</p><div class="lista">';
    h += E.areas.map((a, i) => {
      const pals = E.areaPalabras[a] || [];
      return '<div class="regla"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>' + esc(a) + '</b>' +
        '<button class="btn chico peligro" data-acc="areaQuitar" data-i="' + i + '">Quitar</button></div>' +
        '<div>' + pals.map((p, j) => '<span class="palabra">' + esc(p) + '<button data-acc="areaPalQuitar" data-i="' + i + '" data-j="' + j + '" aria-label="Quitar ' + esc(p) + '">×</button></span>').join('') + '</div>' +
        '<div class="fila-input"><input type="text" placeholder="Palabra de esta área" data-areapal="' + i + '" enterkeyhint="done"><button class="btn chico" data-acc="areaPalAgregar" data-i="' + i + '">Agregar</button></div>' +
        (cals.length ? '<label>Calendario sugerido al pasar una fecha a Google</label><select data-cambio="calArea" data-a="' + esc(a) + '"><option value="">El que elija Google</option>' + cals.map(c => '<option value="' + esc(c.id) + '"' + (E.calArea[a] === c.id ? ' selected' : '') + '>' + esc(P.nombres[c.id]) + '</option>').join('') + '</select>' : '') +
        '</div>';
    }).join('');
    h += '</div><div class="fila-input"><input type="text" id="areaNueva" placeholder="Nueva área"><button class="btn" data-acc="areaAgregar">Agregar</button></div>';
    return h;
  },

  conexion() {
    const c = leerConex();
    const A = leerAgenda();
    const pasos = '<ol class="pasos">' +
      '<li><b>En la compu</b>, abrí la carpeta «Mis tareas\\programita-google». Abrí «agenda-google.gs» con el Bloc de notas (clic derecho → Abrir con → Bloc de notas), seleccioná todo (Ctrl+A) y copialo (Ctrl+C).</li>' +
      '<li>Entrá a <b>script.google.com</b> con tu cuenta de Google y tocá «Proyecto nuevo». Borrá lo que aparece, pegá (Ctrl+V) y guardá (ícono del disquete). Arriba, cambiale el nombre a «Mis tareas - agenda».</li>' +
      '<li><b>Permiso de solo lectura:</b> en el engranaje «Configuración del proyecto», tildá «Mostrar el archivo de manifiesto "appsscript.json"». Volvé al editor (ícono «< >»), abrí appsscript.json, reemplazá todo con el contenido del archivo «appsscript.json» de la misma carpeta y guardá.</li>' +
      '<li><b>Contraseña:</b> acá abajo tocá «Inventar una contraseña» y copiala. En Google: engranaje → «Propiedades de la secuencia de comandos» → «Agregar propiedad». Propiedad: <b>CLAVE</b>. Valor: la contraseña. Guardá.</li>' +
      '<li>Arriba a la derecha: «Implementar» → «Nueva implementación» → engranaje → «Aplicación web». Ejecutar como: «Yo». Quién tiene acceso: «Cualquier persona». «Implementar».</li>' +
      '<li>Google pide permiso. Si dice «Google no verificó esta app», tocá «Configuración avanzada» → «Ir a Mis tareas - agenda». Es tu propio programita: solo puede ver tus calendarios.</li>' +
      '<li>Copiá la <b>URL de la aplicación web</b> (termina en /exec) y pegala acá abajo. Para pasarla al celular, mandátela por WhatsApp a vos mismo y después borrá ese mensaje.</li></ol>' +
      '<p class="chico tenue">Si algún día cambiás el programita: Implementar → Administrar implementaciones → lápiz → Versión: «Nueva versión».</p>';
    let h = '';
    if (c.url) h += '<div class="tarjeta"><b>Conectada.</b><div class="chico">' + (A ? 'Última actualización: ' + haceCuantoHora(A.generado) + '.' : 'Todavía no se trajo la agenda.') + '</div><div class="botones"><button class="btn chico" data-acc="actualizar">Actualizar ahora</button></div></div>';
    h += '<details class="tarjeta"' + (c.url ? '' : ' open') + '><summary><b>Cómo se conecta (una sola vez)</b></summary>' + pasos + '</details>';
    h += '<div class="tarjeta"><label for="cxUrl" style="margin-top:0">URL de la aplicación web (termina en /exec)</label><input type="url" id="cxUrl" value="' + esc(c.url || '') + '" placeholder="https://script.google.com/macros/s/…/exec">' +
      '<label for="cxClave">Contraseña (la misma que pusiste en CLAVE, 16 letras o más)</label><input type="password" id="cxClave" value="' + esc(c.clave || '') + '" autocomplete="off">' +
      '<div class="botones"><button class="btn chico" data-acc="claveMostrar">Mostrar</button><button class="btn chico" data-acc="claveInventar">Inventar una contraseña</button><button class="btn chico" data-acc="claveCopiar">Copiar</button></div>' +
      '<label for="cxNombre">Tu nombre como aparece en los calendarios (como en «Misa Juan»)</label><input type="text" id="cxNombre" value="' + esc(E.yo.nombre) + '" placeholder="Tu nombre">' +
      '<label for="cxInicial">Tu inicial (como la T de «T - Misa colegio»)</label><input type="text" id="cxInicial" maxlength="1" value="' + esc(E.yo.inicial) + '" placeholder="T">' +
      '<div class="botones"><button class="btn prim" data-acc="conexGuardar">Guardar y traer la agenda</button>' +
      (c.url ? '<button class="btn peligro" data-acc="conexBorrar">Desconectar</button>' : '') + '</div></div>';
    return h;
  },

  respaldo() {
    const antes = leer(ANTES);
    return '<div class="tarjeta"><b>Hacer un respaldo</b><p class="chico">Guarda tus tareas, áreas y reglas en un archivo. No incluye la agenda ni la contraseña de Google.</p>' +
      '<p class="chico"><b>Ojo:</b> tiene teléfonos, nombres y notas de otras personas. Guardalo solo para vos (en tu Drive personal); no lo mandes a nadie ni lo subas a internet.</p>' +
      '<p class="chico">En el celular se baja solo cada ' + AUTO_RESPALDO_DIAS + ' días a la carpeta Descargas. ' + (E.ultimoRespaldo ? 'Último: ' + esc(fechaLarga(N.aISO(new Date(E.ultimoRespaldo)))) + '.' : 'Todavía no hiciste ninguno.') + '</p>' +
      '<div class="botones">' + (puedeCompartir() ? '<button class="btn prim" data-acc="respaldoDrive">Enviar a Drive</button>' : '') + '<button class="btn' + (puedeCompartir() ? '' : ' prim') + '" data-acc="respaldoBajar">Descargar</button></div></div>' +
      '<div class="tarjeta"><b>Restaurar</b><p class="chico">Reemplaza lo de este celular por lo del archivo. Antes guardo una copia de lo que tenés: si te arrepentís, volvés desde acá con «Deshacer la restauración».</p>' +
      '<button class="btn" data-acc="respaldoSubir">Elegir archivo</button>' +
      (antes ? '<div class="botones"><button class="btn peligro" data-acc="respaldoDeshacer">Deshacer la restauración (vuelve a como estaba el ' + esc(fechaSola(N.aISO(new Date(antes.fecha)))) + ')</button></div>' : '') + '</div>';
  }
};
const TITULOS = { hoy: 'Hoy', pendientes: 'Pendientes', agenda: 'Mi agenda', mas: 'Más', repaso: 'Repaso de la semana', reglas: 'Qué me interesa', preparar: 'Qué hay que preparar', areas: 'Áreas', conexion: 'Conexión con Google', respaldo: 'Respaldo' };
const PADRE = { repaso: 'mas', reglas: 'mas', preparar: 'mas', areas: 'mas', conexion: 'mas', respaldo: 'mas' };

function render() {
  const y = window.scrollY;
  diaDibujado = hoyISO();
  $('#titulo').textContent = TITULOS[vista] || '';
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('on', b.dataset.v === (PADRE[vista] || vista)));
  try {
    $('#vista').innerHTML = (PADRE[vista] ? '<button class="btn chico" data-acc="ir" data-v="' + PADRE[vista] + '" style="margin-bottom:8px">‹ Volver</button>' : '') + VISTAS[vista]();
    dibujarPrevia();
  } catch (err) {
    // Pantalla de emergencia: algo de los datos no se puede mostrar, pero no se borra nada.
    console.warn('Mis tareas: no se pudo dibujar', err);
    $('#vista').innerHTML = '<div class="tarjeta alerta"><b>Algo de tus datos no se puede mostrar.</b><p class="chico">No se borró nada.</p><div class="botones">' +
      (leer(ANTES) ? '<button class="btn prim" data-acc="respaldoDeshacerYa">Deshacer la última restauración</button>' : '') +
      '<button class="btn" data-acc="respaldoBajar">Descargar mis datos</button><button class="btn" data-acc="ir" data-v="mas">Ir a Más</button></div></div>';
  }
  dibujarFija();
  window.scrollTo(0, y);
}
function ir(v) { vista = v; filtroArea = ''; verOcultos = false; render(); window.scrollTo(0, 0); if (v === 'agenda' || v === 'hoy') actualizarSiHaceFalta(); }

// ---------- Agenda: traer ----------
const ERRORES = {
  clave: 'La contraseña no coincide con la CLAVE del programita.',
  bloqueado: 'Hubo muchas contraseñas equivocadas: el programita no atiende por 15 minutos.',
  'sin-clave': 'Falta cargar la CLAVE (16 letras o más) en las propiedades del programita.',
  fechas: 'El programita no entendió las fechas.',
  datos: 'El programita no entendió el pedido.'
};
async function actualizarAgenda(silencioso) {
  const c = leerConex();
  if (!c.url || !c.clave) { if (!silencioso) aviso('Primero conectá tu agenda (Más → Conexión con Google).'); return false; }
  if (cargando) return false;
  cargando = true; if (vista === 'agenda' || vista === 'hoy') render();
  const desde = N.hoyLocal(), hasta = N.sumarDias(desde, DIAS_AGENDA);
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), 45000);
  let ok = false, mensaje = '';
  try {
    let r;
    try {
      r = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ clave: c.clave, desde: desde.toISOString(), hasta: hasta.toISOString() }), signal: corte.signal });
    } catch (e) { throw new Error(e && e.name === 'AbortError' ? 'Google tardó demasiado en responder. Probá de nuevo en un rato.' : 'No se pudo traer la agenda. ¿Hay internet?'); }
    let d;
    try { d = await r.json(); } catch (_) { throw new Error('El enlace no respondió como el programita. Revisá que sea la URL de la aplicación web y termine en /exec.'); }
    if (!d || !d.ok) throw new Error(ERRORES[d && d.error] || 'El programita respondió con un error.');
    if (!Array.isArray(d.eventos) || !Array.isArray(d.calendarios)) throw new Error('La respuesta del programita vino incompleta.');
    const eventos = d.eventos.slice(0, MAX_EVENTOS);
    try {
      localStorage.setItem(AGENDA, JSON.stringify({ generado: new Date().toISOString(), calendarios: d.calendarios, eventos, fallaron: Array.isArray(d.fallaron) ? d.fallaron.slice(0, 50) : [] }));
    } catch (_) { throw new Error('No hay lugar en el celular para guardar la agenda. Probá con «NO_MANDAR» en el programita para mandar menos calendarios.'); }
    try { localStorage.removeItem(ERROR_AG); } catch (_) {}
    ok = true;
  } catch (err) {
    mensaje = (err && err.message) || 'No se pudo traer la agenda.';
    try { localStorage.setItem(ERROR_AG, mensaje); } catch (_) {}
  }
  clearTimeout(reloj);
  cargando = false;
  if (!silencioso) aviso(ok ? 'Agenda actualizada' : mensaje);
  if (['agenda', 'hoy', 'reglas', 'conexion'].includes(vista)) render();
  return ok;
}
function actualizarSiHaceFalta() {
  const A = leerAgenda();
  if (leerConex().url && (!A || Date.now() - new Date(A.generado) > 3600e3)) actualizarAgenda(true);
}

// ---------- WhatsApp y calendario ----------
function abrirWhatsApp(t, sinNumero) {
  const tel = N.telWhatsApp(t.tel || contacto(t.persona));
  if (!tel && !sinNumero && t.persona) {
    abrirHoja('<h3>Falta el teléfono de ' + esc(t.persona) + '</h3><p class="chico">Cargalo una vez y queda guardado para la próxima.</p>' +
      '<label for="telNuevo">Teléfono</label><input type="tel" id="telNuevo" placeholder="11 5555 0000">' +
      '<div class="botones"><button class="btn prim" data-acc="telGuardar" data-id="' + esc(t.id) + '">Guardar y abrir WhatsApp</button>' +
      '<button class="btn" data-acc="wspSinNumero" data-id="' + esc(t.id) + '">Abrir WhatsApp igual</button><button class="enlace" data-acc="cerrar">Cancelar</button></div>');
    return;
  }
  const url = tel ? 'https://wa.me/' + tel : 'https://api.whatsapp.com/send';
  t.abierto = new Date().toISOString(); guardar(); render();
  vuelta = { tipo: 'responder', id: t.id, cuando: Date.now() };
  window.open(url, '_blank', 'noopener');
}
function urlCalendario(t) {
  const p = new URLSearchParams({ action: 'TEMPLATE', text: t.texto, details: 'Anotado en Mis tareas', ctz: 'America/Argentina/Buenos_Aires' });
  if (t.fecha) {
    const f = t.fecha.replace(/-/g, '');
    if (t.hora) {
      const [h, m] = t.hora.split(':').map(Number);
      const fin = new Date(N.fechaLocal(t.fecha).getTime() + (h * 60 + m + 60) * 60000);
      const sf = N.aISO(fin).replace(/-/g, '') + 'T' + N.dos(fin.getHours()) + N.dos(fin.getMinutes()) + '00';
      p.set('dates', f + 'T' + N.dos(h) + N.dos(m) + '00/' + sf);
    } else {
      p.set('dates', f + '/' + N.aISO(N.sumarDias(N.fechaLocal(t.fecha), 1)).replace(/-/g, ''));
    }
  }
  const cal = E.calArea[t.area];
  if (cal) p.set('src', cal);
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}
function abrirCalendario(t) {
  t.abierto = new Date().toISOString(); guardar(); render();
  vuelta = { tipo: 'agendar', id: t.id, cuando: Date.now() };
  window.open(urlCalendario(t), '_blank', 'noopener');
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (diaDibujado && diaDibujado !== hoyISO()) render();   // pasó la medianoche
  if (!vuelta || Date.now() - vuelta.cuando < 1500) return;
  const t = E.tareas.find(x => x.id === vuelta.id);
  const tipo = vuelta.tipo;
  vuelta = null;
  if (!t || t.hecha || !$('#hoja').hidden) return;
  if (tipo === 'responder') abrirHoja('<h3>¿Ya le respondiste' + (t.persona ? ' a ' + esc(t.persona) : '') + '?</h3><p class="chico">' + esc(t.texto) + '</p><div class="dos"><button class="btn prim" data-acc="hecha" data-id="' + esc(t.id) + '" data-cerrar="1">Sí, listo</button><button class="btn" data-acc="cerrar">Todavía no</button></div>');
  else abrirHoja('<h3>¿Lo guardaste en el calendario?</h3><p class="chico">' + esc(t.texto) + '</p><div class="dos"><button class="btn prim" data-acc="agendada" data-id="' + esc(t.id) + '">Sí, guardado</button><button class="btn" data-acc="cerrar">No</button></div>');
});

// ---------- Edición ----------
function hojaEditar(t, esNueva, alGuardar) {
  editando = { t: Object.assign({}, t), nueva: !!esNueva, alGuardar: alGuardar || null };
  const x = editando.t;
  const id = esc(x.id);
  abrirHoja('<h3>' + (esNueva ? 'Nueva tarea' : 'Editar') + '</h3>' +
    '<label for="edTexto">Qué</label><input type="text" id="edTexto" value="' + esc(x.texto) + '">' +
    '<label for="edTipo">Tipo</label><select id="edTipo">' + Object.keys(TIPOS).map(k => '<option value="' + k + '"' + (x.tipo === k ? ' selected' : '') + '>' + TIPOS[k] + ' — ' + TIPOS_AYUDA[k].replace(/\.$/, '').toLowerCase() + '</option>').join('') + '</select>' +
    '<label for="edArea">Área</label><select id="edArea"><option value="">Sin área</option>' + E.areas.map(a => '<option' + (x.area === a ? ' selected' : '') + '>' + esc(a) + '</option>').join('') + (x.area && !E.areas.includes(x.area) ? '<option selected>' + esc(x.area) + '</option>' : '') + '</select>' +
    '<label>Fecha</label><div class="chips">' + [['hoy', 'Hoy'], ['manana', 'Mañana'], ['lunes', 'Lunes'], ['semana', '+1 semana'], ['nada', 'Sin fecha']].map(([k, n]) => '<button class="chip" data-acc="fechaRapida" data-f="' + k + '">' + n + '</button>').join('') + '</div>' +
    '<div style="display:flex;gap:8px"><div style="flex:1"><input type="date" id="edFecha" aria-label="Fecha" value="' + esc(x.fecha || '') + '"></div>' +
    '<div style="flex:1"><input type="time" id="edHora" aria-label="Hora" value="' + esc(x.hora || '') + '"></div></div>' +
    '<label for="edPersona">Persona</label><input type="text" id="edPersona" value="' + esc(x.persona || '') + '">' +
    '<label for="edTel">Teléfono (para abrir su WhatsApp)</label><input type="tel" id="edTel" value="' + esc(x.tel || contacto(x.persona) || '') + '" placeholder="11 5555 0000">' +
    '<label for="edNota">Nota</label><textarea id="edNota">' + esc(x.nota || '') + '</textarea>' +
    '<div class="botones"><button class="btn prim" data-acc="guardarEdicion">Guardar</button>' +
    (esNueva ? '' : (x.hecha ? '<button class="btn" data-acc="reabrir" data-id="' + id + '" data-cerrar="1">Volver a pendiente</button>' : '<button class="btn" data-acc="hecha" data-id="' + id + '" data-cerrar="1">Hecha</button>')) +
    (esNueva ? '' : '<button class="btn peligro" data-acc="borrar" data-id="' + id + '">Borrar</button>') +
    '<button class="enlace" data-acc="cerrar">Cancelar</button></div>');
}
function guardarEdicion() {
  if (!editando) return;
  const x = editando.t;
  x.texto = $('#edTexto').value.trim();
  if (!x.texto) { aviso('Escribí qué es.'); return; }
  const tipoAntes = x.tipo;
  x.tipo = TIPOS[$('#edTipo').value] ? $('#edTipo').value : 'tarea';
  if (tipoAntes !== x.tipo) { x.agendada = false; x.abierto = null; }
  x.area = $('#edArea').value;
  x.fecha = N.fechaValida($('#edFecha').value) ? $('#edFecha').value : null;
  x.hora = N.horaValidaTexto($('#edHora').value) ? $('#edHora').value : null;
  x.persona = $('#edPersona').value.trim();
  x.tel = $('#edTel').value.trim();
  x.nota = $('#edNota').value.trim();
  if (x.persona && x.tel) E.contactos[N.normalizar(x.persona)] = x.tel;
  if (editando.nueva) E.tareas.push(x);
  else { const i = E.tareas.findIndex(t => t.id === x.id); if (i >= 0) E.tareas[i] = x; else E.tareas.push(x); }
  if (editando.alGuardar) editando.alGuardar();
  if (!guardar()) { cerrarHoja(); render(); return; }
  cerrarHoja();
  render();
  aviso('Guardado');
}

// ---------- Eventos de la agenda ----------
function hojaEvento(x) {
  const fecha = fechaLarga(x._dia) + (x._hora ? ', ' + x._hora : '') + (x._diaFin > x._dia ? ' hasta el ' + fechaSola(x._diaFin) : '');
  const k = N.claveParecidos(x);
  const id = esc(x.id);
  let b = '<button class="btn prim ancho" data-acc="evTarea" data-id="' + id + '">Pasar a mis tareas</button><div class="botones">';
  if (x._r.ver) b += '<button class="btn" data-acc="evNo" data-id="' + id + '">Ocultar este</button><button class="btn" data-acc="evNunca" data-id="' + id + '">No mostrar nunca los de este tipo</button>';
  else b += '<button class="btn" data-acc="evMio" data-id="' + id + '">Mostrar este</button><button class="btn" data-acc="evSiempre" data-id="' + id + '">Mostrar siempre los de este tipo</button>';
  if (E.reglas.nunca[k] || E.reglas.siempre[k] || E.reglas.mios[x.id] || E.reglas.descartados[x.id]) b += '<button class="btn" data-acc="evOlvidar" data-id="' + id + '">Volver a la regla del calendario</button>';
  b += '</div><button class="enlace" data-acc="cerrar">Cerrar</button>';
  abrirHoja('<h3>' + esc(x.titulo || '(sin título)') + '</h3><div class="chico">' + esc(fecha) + ' · ' + esc(x._cal) + '</div>' +
    '<p class="chico tenue">' + esc(x._r.ver ? 'Aparece porque: ' : 'No se muestra porque: ') + esc(x._r.motivo) + '.</p>' + b);
}
function marcarEvento(acc, id) {
  const x = eventoPorId(id);
  if (!x) { cerrarHoja(); aviso('Ese evento ya no está en la agenda.'); return; }
  const k = N.claveParecidos(x);
  const R = E.reglas;
  if (acc === 'evMio') { delete R.descartados[x.id]; R.mios[x.id] = x._dia; }
  if (acc === 'evNo') { delete R.mios[x.id]; R.descartados[x.id] = x._dia; }
  if (acc === 'evSiempre') { delete R.nunca[k]; R.siempre[k] = x.titulo; }
  if (acc === 'evNunca') { delete R.siempre[k]; R.nunca[k] = x.titulo; }
  if (acc === 'evOlvidar') { delete R.nunca[k]; delete R.siempre[k]; delete R.mios[x.id]; delete R.descartados[x.id]; }
  if (!guardar()) { cerrarHoja(); render(); return; }
  cerrarHoja(); render();
  const nombre = '«' + x.titulo + '» de ' + x._cal;
  aviso({ evMio: 'Marcado como tuyo', evNo: 'Listo, ese no se muestra', evSiempre: 'Desde ahora se muestran siempre los ' + nombre, evNunca: 'Desde ahora no se muestran los ' + nombre, evOlvidar: 'Vuelve a la regla del calendario' }[acc]);
}

// ---------- Respaldo ----------
function textoRespaldo() { return JSON.stringify(Object.assign({}, E, { exportado: new Date().toISOString() }), null, 1); }
function nombreRespaldo() { return 'mis-tareas-' + hoyISO() + '.json'; }
function bajarRespaldo(mensaje) {
  const blob = new Blob([textoRespaldo()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombreRespaldo();
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  E.ultimoRespaldo = new Date().toISOString();
  guardar(); render();
  aviso(mensaje || 'Respaldo descargado en la carpeta Descargas');
}
function puedeCompartir() {
  try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] })); } catch (_) { return false; }
}
async function compartirRespaldo() {
  try {
    await navigator.share({ files: [new File([textoRespaldo()], nombreRespaldo(), { type: 'application/json' })], title: 'Respaldo de Mis tareas' });
    E.ultimoRespaldo = new Date().toISOString(); guardar(); render(); aviso('Respaldo enviado');
  } catch (e) { if (!e || e.name !== 'AbortError') aviso('No se pudo enviar. Probá con «Descargar».'); }
}
// Copia automática: cada 2 días, al primer toque en la app (los navegadores solo
// dejan descargar después de que uno toca la pantalla). Solo en el celular.
function armarCopiaAutomatica() {
  const ir1 = () => {
    document.removeEventListener('click', ir1, true);
    setTimeout(() => {
      const d = E.ultimoRespaldo ? diasDesde(E.ultimoRespaldo) : 99;
      if (esCelular() && E.tareas.length && d >= AUTO_RESPALDO_DIAS) bajarRespaldo('Copia automática descargada en Descargas');
    }, 0);
  };
  document.addEventListener('click', ir1, true);
}
function leerRespaldo(archivo) {
  const lector = new FileReader();
  lector.onload = () => {
    let d;
    try { d = JSON.parse(String(lector.result).replace(/^﻿/, '')); } catch (_) { aviso('Ese archivo no es un respaldo de Mis tareas.'); return; }
    if (!d || typeof d !== 'object' || d.app !== 'mis-tareas' || !Array.isArray(d.tareas)) { aviso('Ese archivo no es un respaldo de Mis tareas.'); return; }
    let limpio;
    try { limpio = sanear(d); } catch (_) { aviso('No se pudo restaurar: el archivo tiene datos que no entiendo. No se cambió nada.'); return; }
    restaurarPendiente = { datos: limpio, exportado: fechaHora(d.exportado), descartadas: d.tareas.length - limpio.tareas.length };
    const pend = limpio.tareas.filter(t => !t.hecha).length;
    const antes = leer(ANTES);
    abrirHoja('<h3>¿Restaurar este respaldo?</h3><p class="chico">Del ' + esc(restaurarPendiente.exportado ? fechaSola(N.aISO(new Date(restaurarPendiente.exportado))) : 'día desconocido') + ': ' + plural(limpio.tareas.length, 'tarea', 'tareas') + ' (' + pend + ' pendientes).<br>Ahora tenés ' + plural(E.tareas.length, 'tarea', 'tareas') + '.' +
      (limpio.tareas.length < E.tareas.length ? '<br><b class="atraso">El respaldo tiene menos que lo que tenés ahora.</b>' : '') +
      (restaurarPendiente.descartadas > 0 ? '<br>' + plural(restaurarPendiente.descartadas, 'renglón del archivo estaba roto y no se va a cargar', 'renglones del archivo estaban rotos y no se van a cargar') + '.' : '') +
      (antes ? '<br>«Deshacer» va a volver a como estaba antes de la primera restauración (' + esc(fechaSola(N.aISO(new Date(antes.fecha)))) + ').' : '') + '</p>' +
      '<div class="dos"><button class="btn prim" data-acc="restaurarSi">Restaurar</button><button class="btn" data-acc="cerrar">Cancelar</button></div>');
  };
  lector.readAsText(archivo);
}
function restaurar() {
  if (!restaurarPendiente) return;
  const viejo = E;
  // La copia de "antes" se guarda solo si no hay una: así restaurar dos veces seguidas no pierde lo original.
  if (!leer(ANTES)) {
    try { localStorage.setItem(ANTES, JSON.stringify({ fecha: new Date().toISOString(), datos: E })); }
    catch (_) { aviso('No hay lugar para guardar la copia previa. No se restauró.'); return; }
  }
  E = restaurarPendiente.datos;
  if (restaurarPendiente.exportado && (!E.ultimoRespaldo || E.ultimoRespaldo < restaurarPendiente.exportado)) E.ultimoRespaldo = restaurarPendiente.exportado;
  restaurarPendiente = null;
  if (!guardar()) { E = viejo; guardar(); cerrarHoja(); render(); aviso('No hubo lugar para guardar lo restaurado; dejé todo como estaba.'); return; }
  cerrarHoja(); render();
  aviso('Respaldo restaurado');
}
function deshacerRestauracion() {
  const a = leer(ANTES);
  if (!a || !a.datos) { aviso('No hay nada para deshacer.'); return; }
  const viejo = E;
  E = sanear(a.datos);
  if (!guardar()) { E = viejo; aviso('No hay lugar para deshacer; no cambié nada.'); return; }
  try { localStorage.removeItem(ANTES); } catch (_) {}
  render();
  aviso('Volviste a como estaba antes de restaurar');
}

// ---------- Acciones (todos los botones pasan por acá) ----------
function pedirConfirmacion(b, texto) {
  if (b.dataset.seguro === '1') return true;
  b.dataset.seguro = '1'; b.textContent = texto; return false;
}
function tareaPorId(id) { return E.tareas.find(x => x.id === id); }
const ACC = {
  ir: d => { cerrarHoja(); ir(d.v); },
  cerrar: () => cerrarHoja(),
  accionAviso: () => { const f = accionAviso; accionAviso = null; $('#aviso').hidden = true; if (f) f(); },
  sub: d => { sub = d.s; filtroArea = ''; render(); },
  verSub: d => { sub = d.s; ir('pendientes'); },
  area: d => { filtroArea = d.a; render(); },
  // el tipo elegido a mano no se pisa al seguir escribiendo
  tipoRapido: d => { if (borrador) { borrador.tipo = d.t; borrador._tipoManual = true; dibujarPrevia(); } },
  guardarRapido: d => {
    if (!borrador) { const v = ($('#rapido') && $('#rapido').value || '').trim(); if (v) borrador = N.interpretar(v, null, E.areas, E.areaPalabras); }
    guardarRapido(!!d.cal);
  },
  hecha: d => {
    const t = tareaPorId(d.id); if (!t) return;
    t.hecha = new Date().toISOString(); t.abierto = null;
    const ok = guardar();
    if (d.cerrar) cerrarHoja();
    render();
    if (ok) aviso('Hecha: ' + t.texto, () => { t.hecha = null; guardar(); render(); });
  },
  reabrir: d => { const t = tareaPorId(d.id); if (!t) return; t.hecha = null; guardar(); if (d.cerrar) cerrarHoja(); render(); },
  agendada: d => { const t = tareaPorId(d.id); if (t) { t.agendada = true; t.abierto = null; if (!guardar()) { cerrarHoja(); render(); return; } } cerrarHoja(); render(); aviso('Listo, ya está en tu calendario'); },
  editar: d => { const t = tareaPorId(d.id); if (t) hojaEditar(t); },
  guardarEdicion: () => guardarEdicion(),
  fechaRapida: d => {
    const hoy = N.hoyLocal();
    const f = { hoy: hoy, manana: N.sumarDias(hoy, 1), lunes: N.sumarDias(hoy, ((1 - hoy.getDay() + 7) % 7) || 7), semana: N.sumarDias(hoy, 7) }[d.f];
    $('#edFecha').value = f ? N.aISO(f) : '';
  },
  borrar: (d, b) => {
    if (!pedirConfirmacion(b, '¿Seguro? Tocá de nuevo')) return;
    const i = E.tareas.findIndex(x => x.id === d.id); if (i < 0) return;
    const [t] = E.tareas.splice(i, 1);
    const ok = guardar(); cerrarHoja(); render();
    if (ok) aviso('Borrada', () => { E.tareas.splice(i, 0, t); guardar(); render(); });
  },
  wsp: d => { const t = tareaPorId(d.id); if (t) abrirWhatsApp(t); },
  wspSinNumero: d => { const t = tareaPorId(d.id); cerrarHoja(); if (t) abrirWhatsApp(t, true); },
  telGuardar: d => {
    const t = tareaPorId(d.id); if (!t) return;
    const tel = ($('#telNuevo').value || '').trim();
    if (!N.telWhatsApp(tel)) { aviso('Escribí el teléfono.'); return; }
    t.tel = tel; if (t.persona) E.contactos[N.normalizar(t.persona)] = tel;
    guardar(); cerrarHoja(); abrirWhatsApp(t);
  },
  cal: d => { const t = tareaPorId(d.id); if (t) abrirCalendario(t); },
  ev: d => { const x = eventoPorId(d.id); if (x) hojaEvento(x); },
  evMio: d => marcarEvento('evMio', d.id), evNo: d => marcarEvento('evNo', d.id),
  evSiempre: d => marcarEvento('evSiempre', d.id), evNunca: d => marcarEvento('evNunca', d.id),
  evOlvidar: d => marcarEvento('evOlvidar', d.id),
  evTarea: d => {
    const x = eventoPorId(d.id); if (!x) return;
    hojaEditar({ id: uid(), texto: 'Preparar: ' + x.titulo, tipo: 'tarea', area: N.interpretar(x.titulo, null, E.areas, E.areaPalabras).area, fecha: x._dia, hora: null, persona: '', tel: '', nota: x._cal + (x._hora ? ' · ' + x._hora : ''), medio: '', creada: new Date().toISOString(), hecha: null, agendada: false, abierto: null }, true);
  },
  calNuevosOk: () => { E.calNuevos = []; guardar(); render(); },
  danadoOk: () => { try { localStorage.removeItem(AVISO_DANADO); } catch (_) {} render(); },
  prepListo: d => {
    E.preparados[d.c] = d.c.split('|')[1];
    if (!guardar()) { render(); return; }
    render();
    aviso('Marcado como preparado', () => { delete E.preparados[d.c]; guardar(); render(); });
  },
  prepTarea: d => {
    const a = avisos(agendaProcesada()).find(x => x.dias.some(y => y.clave === d.c)); if (!a) return;
    const dia = a.dias.find(y => y.clave === d.c);
    const desde = N.aISO(N.sumarDias(N.fechaLocal(dia.dia), -(Number(a.regla.dias) || 0)));
    const titulos = dia.eventos.map(e => (e._hora ? e._hora + ' ' : '') + e.titulo);
    hojaEditar({ id: uid(), texto: a.regla.que + ' (' + fechaCorta(dia.dia) + ')', tipo: 'tarea', area: N.areaPorPalabras(N.plegar(a.regla.que + ' ' + titulos.join(' ')), E.areas, E.areaPalabras), fecha: desde < hoyISO() ? hoyISO() : desde, hora: null, persona: '', tel: '', nota: titulos.join('\n'), medio: '', creada: new Date().toISOString(), hecha: null, agendada: false, abierto: null }, true,
      () => { E.preparados[d.c] = dia.dia; });   // el aviso se da por hecho recién al guardar la tarea
  },
  actualizar: () => actualizarAgenda(false),
  cambiarDias: () => { diasAgenda = diasAgenda === 14 ? 21 : 14; render(); },
  verOcultos: () => { verOcultos = !verOcultos; render(); },
  reglaModo: d => { const r = E.reglas.calendarios[d.cal] || (E.reglas.calendarios[d.cal] = { modo: 'nada', palabras: [], preguntar: false }); r.modo = d.m; guardar(); render(); },
  reglaQuitar: d => { const r = E.reglas.calendarios[d.cal]; if (r) { r.palabras.splice(Number(d.i), 1); guardar(); render(); } },
  reglaAgregar: d => {
    const inp = Array.from(document.querySelectorAll('[data-palabra]')).find(i => i.dataset.palabra === d.cal);
    const v = inp ? inp.value.trim() : '';
    if (!v) { aviso('Escribí la palabra primero.'); return; }
    const r = E.reglas.calendarios[d.cal]; if (!r) return;
    r.palabras = r.palabras || [];
    if (!r.palabras.some(p => N.normalizar(p) === N.normalizar(v))) r.palabras.push(v);
    guardar(); render();
  },
  reglasDeNuevo: (d, b) => {
    if (!pedirConfirmacion(b, '¿Seguro? Se pierden tus cambios por calendario')) return;
    const P = agendaProcesada(); if (!P) return;
    (P.A.calendarios || []).forEach(c => { if (c && c.id) E.reglas.calendarios[c.id] = N.reglaPorDefecto(P.nombres[c.id], E.yo); });
    guardar(); render(); aviso('Reglas sugeridas de vuelta');
  },
  verMarcas: () => {
    const fila = (k, tipo, t) => '<div class="fila"><span class="cuerpo"><span class="t">' + esc(t) + '</span><span class="s">' + (tipo === 'siempre' ? 'se muestra siempre' : 'no se muestra nunca') + '</span></span><button class="btn chico" data-acc="quitarMarca" data-k="' + esc(k) + '" data-t="' + tipo + '">Quitar</button></div>';
    const items = Object.keys(E.reglas.siempre).map(k => fila(k, 'siempre', E.reglas.siempre[k])).concat(Object.keys(E.reglas.nunca).map(k => fila(k, 'nunca', E.reglas.nunca[k])));
    abrirHoja('<h3>Lo que marcaste a mano</h3>' + lista(items, 'No marcaste nada.') + '<button class="enlace" data-acc="cerrar">Cerrar</button>');
  },
  quitarMarca: d => { if (d.t !== 'siempre' && d.t !== 'nunca') return; delete E.reglas[d.t][d.k]; guardar(); ACC.verMarcas(); render(); },
  prepAgregar: () => { E.preparar.push({ id: 'p' + uid(), palabra: '', que: '', dias: 1, soloDomingos: false }); guardar(); render(); },
  prepQuitar: (d, b) => { if (!pedirConfirmacion(b, '¿Seguro?')) return; E.preparar.splice(Number(d.i), 1); guardar(); render(); },
  areaAgregar: () => {
    const v = ($('#areaNueva').value || '').trim();
    if (!v) { aviso('Escribí el nombre del área.'); return; }
    if (E.areas.some(a => N.normalizar(a) === N.normalizar(v))) { aviso('Esa área ya existe.'); return; }
    E.areas.push(v.slice(0, 40)); guardar(); render();
  },
  areaQuitar: (d, b) => {
    const a = E.areas[Number(d.i)];
    const usadas = E.tareas.filter(t => t.area === a && !t.hecha).length;
    if (!pedirConfirmacion(b, usadas ? plural(usadas, 'tarea queda', 'tareas quedan') + ' sin área. ¿Seguro?' : '¿Seguro?')) return;
    E.areas.splice(Number(d.i), 1);
    E.tareas.forEach(t => { if (t.area === a) t.area = ''; });
    delete E.calArea[a]; delete E.areaPalabras[a];
    guardar(); render();
  },
  areaPalAgregar: d => {
    const a = E.areas[Number(d.i)]; if (!a) return;
    const inp = Array.from(document.querySelectorAll('[data-areapal]')).find(i => i.dataset.areapal === d.i);
    const v = inp ? inp.value.trim() : '';
    if (!v) { aviso('Escribí la palabra primero.'); return; }
    const l = E.areaPalabras[a] = E.areaPalabras[a] || [];
    if (!l.some(p => N.normalizar(p) === N.normalizar(v))) l.push(v.slice(0, 60));
    guardar(); render();
  },
  areaPalQuitar: d => { const a = E.areas[Number(d.i)]; if (a && E.areaPalabras[a]) { E.areaPalabras[a].splice(Number(d.j), 1); guardar(); render(); } },
  claveMostrar: () => { const i = $('#cxClave'); i.type = i.type === 'password' ? 'text' : 'password'; },
  claveInventar: () => {
    const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const n = new Uint32Array(24); crypto.getRandomValues(n);
    const i = $('#cxClave'); i.value = Array.from(n, x => letras[x % letras.length]).join(''); i.type = 'text';
    aviso('Contraseña inventada. Copiala y pegala en CLAVE, en Google.');
  },
  claveCopiar: async () => {
    const v = $('#cxClave').value;
    if (!v) { aviso('Primero escribí o inventá la contraseña.'); return; }
    try { await navigator.clipboard.writeText(v); aviso('Contraseña copiada'); } catch (_) { const i = $('#cxClave'); i.type = 'text'; i.select(); aviso('Mantené apretado el texto para copiarlo.'); }
  },
  conexGuardar: async () => {
    const url = $('#cxUrl').value.trim(), clave = $('#cxClave').value.trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) { aviso('La URL tiene que ser de script.google.com y terminar en /exec.'); return; }
    if (clave.length < 16) { aviso('La contraseña tiene que ser larga: 16 letras o más. Podés tocar «Inventar una contraseña».'); return; }
    const nombre = $('#cxNombre').value.trim().slice(0, 40), inicial = $('#cxInicial').value.trim().toUpperCase().replace(/[^A-ZÑ]/g, '').slice(0, 1);
    const viejo = E.yo;
    if (nombre !== viejo.nombre || inicial !== viejo.inicial) {
      // Cambiar tu nombre o inicial NO borra las reglas: se reemplaza lo viejo por lo nuevo.
      const cambiar = (lista) => {
        let l = lista.filter(p => !(viejo.nombre && N.normalizar(p) === N.normalizar(viejo.nombre)) && !(viejo.inicial && p === viejo.inicial));
        if (inicial && !l.includes(inicial)) l.unshift(inicial);
        if (nombre && !l.some(p => N.normalizar(p) === N.normalizar(nombre))) l.splice(inicial ? 1 : 0, 0, nombre);
        return l;
      };
      for (const id in E.reglas.calendarios) { const r = E.reglas.calendarios[id]; if (r.modo === 'palabras') r.palabras = cambiar(r.palabras || []); }
      E.yo = { nombre, inicial };
    }
    try { localStorage.setItem(CONEX, JSON.stringify({ url, clave })); } catch (_) { aviso('No hay lugar en el celular para guardar la conexión.'); return; }
    guardar();
    aviso('Probando la conexión…');
    if (await actualizarAgenda(false)) ir('agenda');
  },
  conexBorrar: (d, b) => {
    if (!pedirConfirmacion(b, '¿Seguro? Tocá de nuevo')) return;
    try { localStorage.removeItem(CONEX); localStorage.removeItem(AGENDA); localStorage.removeItem(ERROR_AG); } catch (_) {}
    render(); aviso('Agenda desconectada');
  },
  respaldoBajar: () => bajarRespaldo(),
  respaldoDrive: () => compartirRespaldo(),
  respaldoSubir: () => { $('#archivo').value = ''; $('#archivo').click(); },
  restaurarSi: () => restaurar(),
  respaldoDeshacer: (d, b) => { if (!pedirConfirmacion(b, '¿Seguro? Se pierde lo cargado después de restaurar')) return; deshacerRestauracion(); },
  respaldoDeshacerYa: () => deshacerRestauracion(),
  repasoListo: () => { E.ultimoRepaso = hoyISO(); guardar(); ir('hoy'); aviso('Repaso hecho. ¡Buena semana!'); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-acc]');
  if (!b) return;
  const f = ACC[b.dataset.acc];
  if (f) f(b.dataset, b, e);
});
document.addEventListener('input', e => {
  if (e.target.id === 'rapido') {
    const v = e.target.value.trim();
    if (!v) { borrador = null; dibujarPrevia(); return; }
    const tipoElegido = borrador && borrador._tipoManual ? borrador.tipo : null;
    const areaElegida = borrador && borrador._areaManual ? borrador.area : null;
    borrador = N.interpretar(v, null, E.areas, E.areaPalabras);
    if (tipoElegido) { borrador.tipo = tipoElegido; borrador._tipoManual = true; }
    if (areaElegida !== null) { borrador.area = areaElegida; borrador._areaManual = true; }
    dibujarPrevia();
  }
});
document.addEventListener('keydown', e => {
  const el = e.target;
  if (e.key === 'Enter' && el.id === 'rapido') { e.preventDefault(); ACC.guardarRapido({}); }
  if (e.key === 'Enter' && el.dataset && el.dataset.palabra) { e.preventDefault(); ACC.reglaAgregar({ cal: el.dataset.palabra }); }
  if (e.key === 'Enter' && el.dataset && el.dataset.areapal !== undefined) { e.preventDefault(); ACC.areaPalAgregar({ i: el.dataset.areapal }); }
  if (e.key === 'Escape' && !$('#hoja').hidden) cerrarHoja();
});
document.addEventListener('change', e => {
  const el = e.target, k = el.dataset && el.dataset.cambio;
  if (!k) return;
  if (k === 'rapArea' && borrador) { borrador.area = el.value; borrador._areaManual = true; return; }
  if (k === 'reglaPreg') { const r = E.reglas.calendarios[el.dataset.cal]; if (r) { r.preguntar = el.checked; guardar(); aviso('Guardado'); } return; }
  if (k === 'calArea') { if (el.value) E.calArea[el.dataset.a] = el.value; else delete E.calArea[el.dataset.a]; guardar(); aviso('Guardado'); return; }
  if (k === 'prep') {
    const r = E.preparar[Number(el.dataset.i)]; if (!r) return;
    const c = el.dataset.k;
    r[c] = c === 'soloDomingos' ? el.checked : c === 'dias' ? Math.max(0, Math.min(30, Math.round(Number(el.value) || 0))) : el.value.trim().slice(0, 120);
    if (c === 'dias') el.value = r.dias;
    guardar();
    aviso(c === 'soloDomingos' ? (el.checked ? 'Guardado: ahora te aviso solo por los domingos' : 'Guardado: te aviso todos los días') : 'Guardado');
  }
});
// (se vacía después de leer, para poder elegir el mismo archivo otra vez)
$('#archivo').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) leerRespaldo(f); e.target.value = ''; });
// Otra ventana (el ícono instalado y una pestaña de Chrome, por ejemplo) cambió los datos: los vuelvo a leer.
window.addEventListener('storage', e => {
  if (e.key === DATOS || e.key === null) { E = cargar(); render(); }
  else if (e.key === AGENDA || e.key === CONEX || e.key === ERROR_AG) render();
});

// ---------- Arranque ----------
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (_) {}
render();
actualizarSiHaceFalta();
armarCopiaAutomatica();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia) aviso('Hay una versión nueva de la app', () => location.reload(), 'Ver'); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.__misTareas = { estado: () => E, render };   // solo para las pruebas
})();
