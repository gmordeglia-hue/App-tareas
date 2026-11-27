// Mis tareas · núcleo (sin pantalla).
// Entiende la línea rápida ("responder a Ana por el retiro"), decide qué eventos
// de la agenda son tuyos y arma los avisos de "hay que preparar". No toca la
// pantalla: se prueba solo con tests/probar.py.
(function (g) {
'use strict';

// ---------- Fechas ----------
function dos(n) { return String(n).padStart(2, '0'); }
function aISO(d) { return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate()); }
function fechaLocal(iso) { const [a, m, d] = String(iso).split('-').map(Number); return new Date(a, m - 1, d); }
function sumarDias(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
function hoyLocal() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function diasEntre(isoA, isoB) { return Math.round((fechaLocal(isoB) - fechaLocal(isoA)) / 864e5); }
function existeFecha(a, m, d) { const x = new Date(a, m - 1, d); return x.getFullYear() === a && x.getMonth() === m - 1 && x.getDate() === d; }
function fechaValida(iso) { return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && aISO(fechaLocal(iso)) === iso; }
function horaValidaTexto(h) { return typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h); }

// ---------- Texto ----------
// Saca tildes y pasa a minúsculas SIN cambiar el largo (letra por letra),
// así las posiciones coinciden con el texto original.
function plegar(s) { return Array.from(String(s || '')).map(c => (c.normalize('NFD')[0] || c).toLowerCase()).join(''); }
function normalizar(s) { return plegar(s).replace(/\s+/g, ' ').trim(); }
function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function mayuscula(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const RE_MES = '(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*';
const FRANJA = '(?:\\s+(?:de|a|por) la (manana|tarde|noche))';

// Palabras GENÉRICAS que sugieren un área. Las propias (colegios, grupos, lugares)
// se agregan desde la app (Más → Áreas) y quedan solo en el celular.
const AREAS_PALABRAS = {
  'Niños': ['nino', 'ninos', 'primera comunion', 'catequesis', 'misa de ninos', 'misa ninos'],
  'Adolescentes': ['adolescentes', 'secundarios', 'confirmacion', 'confirmaciones', 'colegio'],
  'Universitarios': ['universitarios', 'universitaria', 'universidad', 'mision'],
  'Secretaría': ['secretaria', 'bautismo', 'bautismos', 'casamiento', 'casamientos', 'certificado', 'certificados', 'partida', 'partidas', 'intenciones', 'prebautismales', 'cinerario'],
  'Liturgia': ['homilia', 'liturgia', 'lecturas', 'misal'],
  'Personal': ['medico', 'dentista', 'banco']
};
const PALABRAS_EVENTO = /\b(reunion|misa|retiro|encuentro|charla|cena|almuerzo|turno|cumple\w*|bautismos?|casamientos?|boda|convivencia|jornada|acto|fiesta|pena|consejo|visita|entrevista|clase|confesiones|peregrinacion)\b/;
const VERBO_TAREA = /^\s*(preparar|comprar|llamar|imprimir|buscar|hacer|armar|revisar|pedir|enviar|mandar|averiguar|firmar|pagar|terminar|leer|escribir|subir|llevar|traer|conseguir|confirmar|ver|organizar|coordinar|chequear|controlar|reservar|pasar|cambiar|arreglar|limpiar|ordenar|completar|cargar|sacar|devolver)\b/;
const CORTE_PERSONA = new Set(['por', 'sobre', 'que', 'para', 'con', 'si', 'el', 'la', 'los', 'las', 'lo', 'del', 'al', 'hoy', 'manana', 'pasado', 'a', 'en', 'de'].concat(DIAS));
// Abreviaturas que llevan punto y siguen el nombre: "el P. Juan", "Mons. García".
const ABREV = /^(p|pbro|mons|dr|dra|sr|sra|srta|hna|hno|fr|lic|prof|ing|arq)\.$/i;
const NO_ES_PERSONA = /^(agendar|responder|contestar|llamar|hablar|comprar|preparar|ojo|importante|urgente|nota|recordar|pendiente|tarea|ver|hoy|manana)$/;

function areaPorNombre(nombre, areas) {
  const n = normalizar(nombre);
  if (!n) return '';
  return (areas || []).find(a => normalizar(a) === n) || (areas || []).find(a => normalizar(a).startsWith(n)) || '';
}
function contienePalabra(textoPlegado, palabra) {
  const p = normalizar(palabra);
  return !!p && new RegExp('(^|[^a-z0-9])' + escRe(p) + '($|[^a-z0-9])').test(textoPlegado);
}
// extra = { 'Adolescentes': ['Colegio Norte', ...] } (palabras propias, primero)
function areaPorPalabras(textoPlegado, areas, extra) {
  for (const area in (extra || {})) {
    if (areas && !areas.includes(area)) continue;
    if ((extra[area] || []).some(p => contienePalabra(textoPlegado, p))) return area;
  }
  for (const area in AREAS_PALABRAS) {
    if (areas && !areas.includes(area)) continue;
    if (AREAS_PALABRAS[area].some(p => contienePalabra(textoPlegado, p))) return area;
  }
  return '';
}

function horaCon(h, m, franja) {
  if ((franja === 'tarde' || franja === 'noche') && h < 12) h += 12;
  if (franja === 'noche' && h === 24) h = 0;
  if (franja === 'manana' && h === 12) h = 12;
  return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? dos(h) + ':' + dos(m) : null;
}

// ---------- Anotar rápido ----------
// Devuelve { texto, tipo: 'tarea'|'responder'|'charla'|'agendar', persona, area, fecha, hora, medio }.
function interpretar(entrada, hoy, areas, extra) {
  hoy = hoy ? new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) : hoyLocal();
  let t = ' ' + String(entrada || '').replace(/\s+/g, ' ').trim() + ' ';
  let f = plegar(t);
  const original = f;
  const r = { texto: '', tipo: 'tarea', persona: '', area: '', fecha: null, hora: null, medio: '' };
  let m;

  function borrar(a, b) {
    t = t.slice(0, a) + ' '.repeat(b - a) + t.slice(b);
    f = f.slice(0, a) + ' '.repeat(b - a) + f.slice(b);
  }
  function buscar(re) { re.lastIndex = 0; return re.exec(f); }

  // 1) Área marcada a mano: "#niños"
  if ((m = buscar(/\s#(\S+)/))) { r.area = areaPorNombre(m[1], areas); borrar(m.index, m.index + m[0].length); }

  // 2) Tipo según cómo empieza
  let desdePersona = -1, quitarPersona = true, conConector = false;
  const terminaEnConector = s => /\b(?:a|al|con|de|del)\s*$/.test(s);
  const dosPuntos = /^\s*([A-ZÁÉÍÓÚÑ][^\s:]*(?: [A-ZÁÉÍÓÚÑ][^\s:]*)?):\s+/.exec(t);
  if (dosPuntos && !NO_ES_PERSONA.test(plegar(dosPuntos[1]))) {
    // "Ana: ¿tenés las llaves?" → mensaje para responder
    r.tipo = 'responder'; r.persona = dosPuntos[1]; borrar(dosPuntos.index, dosPuntos.index + dosPuntos[0].length);
  } else if ((m = buscar(/^\s*(?:responder(?:le)?|contestar(?:le)?|devolver(?:le)?(?: el)? (?:mensaje|llamado|audio|whatsapp|mail)|mandar(?:le)?(?: un)? (?:mensaje|whatsapp|wsp|audio|mail|correo))(?: (?:el |un |al )?(mail|correo|mensaje|whatsapp|wsp|audio))?(?: (?:a|al|de|del)\b)?\s*/))) {
    r.tipo = 'responder';
    if (/\b(mail|correo)\b/.test(m[0])) r.medio = 'mail';
    borrar(m.index, m.index + m[0].length); desdePersona = m.index + m[0].length; conConector = terminaEnConector(m[0]);
  } else if ((m = buscar(/^\s*(?:hablar|charlar|conversar|reunirme|juntarme)(?:le)? con\s+/))) {
    r.tipo = 'charla'; borrar(m.index, m.index + m[0].length); desdePersona = m.index + m[0].length; conConector = true;
  } else if ((m = buscar(/^\s*((?:decir|preguntar|comentar|contar|avisar|pedir|recordar|proponer)(?:le|les))(?: (?:a|al)\b)?\s+/)) ||
             (m = buscar(/^\s*((?:decir|preguntar|comentar|contar|avisar|pedir|recordar|proponer))(?: (?:a|al)\b)\s+/))) {
    // "preguntarle a Juan si viene": el verbo queda en el texto, se saca la "a" y la persona
    r.tipo = 'charla'; desdePersona = m.index + m[0].length; conConector = terminaEnConector(m[0]);
    const verbo = m[1], inicio = m.index + m[0].indexOf(verbo);
    borrar(m.index, m.index + m[0].length);
    t = t.slice(0, inicio) + verbo + t.slice(inicio + verbo.length);
    f = f.slice(0, inicio) + verbo + f.slice(inicio + verbo.length);
  } else if ((m = buscar(/^\s*(?:agendar|anotar en (?:el )?calendario|poner en (?:el )?calendario|pasar (?:al|a) calendario)\s+/))) {
    r.tipo = 'agendar'; borrar(m.index, m.index + m[0].length);
  } else if ((m = buscar(/^\s*llamar(?:le)?(?: (?:a|al))?\s+/))) {
    desdePersona = m.index + m[0].length; quitarPersona = false; conConector = terminaEnConector(m[0]);
  }

  // 3) Fecha
  let usada = false;
  const ponerFecha = (d) => { r.fecha = aISO(d); usada = true; };
  // primero las fechas escritas con número (3/12, 3 de diciembre)
  if ((m = buscar(/\b(?:el |del |para el )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) {
    const d = Number(m[1]), mes = Number(m[2]);
    let a = m[3] ? Number(m[3]) : hoy.getFullYear();
    if (a < 100) a += 2000;
    if (!m[3] && existeFecha(a, mes, d) && new Date(a, mes - 1, d) < sumarDias(hoy, -7)) a += 1;
    if (existeFecha(a, mes, d)) { ponerFecha(new Date(a, mes - 1, d)); borrar(m.index, m.index + m[0].length); }
  }
  if (!usada && (m = buscar(new RegExp('\\b(?:el |del |para el )?(\\d{1,2}) de ' + RE_MES + '\\b(?: de (\\d{4}))?')))) {
    const d = Number(m[1]), mes = MESES[m[2]];
    let a = m[3] ? Number(m[3]) : hoy.getFullYear();
    if (!m[3] && existeFecha(a, mes, d) && new Date(a, mes - 1, d) < sumarDias(hoy, -7)) a += 1;
    if (existeFecha(a, mes, d)) { ponerFecha(new Date(a, mes - 1, d)); borrar(m.index, m.index + m[0].length); }
  }
  // si había fecha con número, el día de la semana que la acompaña sobra ("jueves 3/12")
  if (usada && (m = buscar(/\b(?:el |del |este )?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/))) borrar(m.index, m.index + m[0].length);
  if (!usada && (m = buscar(/\bpasado manana\b/))) { ponerFecha(sumarDias(hoy, 2)); borrar(m.index, m.index + m[0].length); }
  // "mañana" es el día siguiente, pero "a la mañana" / "de la mañana" es un horario
  if (!usada && (m = buscar(/(?<!\bla )\b(?:para )?manana\b/))) { ponerFecha(sumarDias(hoy, 1)); borrar(m.index, m.index + m[0].length); }
  if (!usada && (m = buscar(/\b(?:para )?hoy\b/))) { ponerFecha(hoy); borrar(m.index, m.index + m[0].length); }
  if (!usada && (m = buscar(new RegExp('\\b(el |este |del |de |para el |el proximo |proximo |para el proximo )?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)( que viene| proximo)?\\b(?:\\s+(\\d{1,2})(?![\\/\\d:.])(?!\\s*de\\s+' + RE_MES + ')(?!\\s*(?:de|a|por) la )(\\s*(?:h|hs|hrs|horas)\\b)?)?')))) {
    const dia = DIAS.indexOf(m[2]);
    let n = (dia - hoy.getDay() + 7) % 7;
    if (n === 0 && ((m[1] || '').includes('proximo') || m[3])) n = 7;
    let fecha = sumarDias(hoy, n);
    let fin = m.index + m[0].length;
    if (m[4]) {
      const num = Number(m[4]);
      let esDia = false;
      if (!m[5]) {
        // "jueves 10": si algún jueves de las próximas 5 semanas cae 10, es la fecha
        for (let k = 0; k <= 5; k++) { const d = sumarDias(fecha, 7 * k); if (d.getDate() === num) { fecha = d; esDia = true; break; } }
      }
      if (!esDia) { let h = num; if (!m[5] && h >= 1 && h <= 6) h += 12; r.hora = horaCon(h, 0); }
      if (!esDia && !r.hora) fin = m.index + m[0].length - m[4].length - (m[5] || '').length;
    }
    ponerFecha(fecha);
    borrar(m.index, fin);
  }
  if (!usada && (m = buscar(/\bel (\d{1,2})\b(?![\/:.\d])(?!\s*(?:h|hs|hrs|horas|am|pm)\b)(?!\s*(?:de|a|por) la )/))) {
    const d = Number(m[1]);
    for (let k = 0; k <= 2; k++) {
      const a = new Date(hoy.getFullYear(), hoy.getMonth() + k, 1);
      if (existeFecha(a.getFullYear(), a.getMonth() + 1, d)) {
        const fe = new Date(a.getFullYear(), a.getMonth(), d);
        if (fe >= hoy) { ponerFecha(fe); borrar(m.index, m.index + m[0].length); break; }
      }
    }
  }

  // 4) Hora
  const PRE = '(?:a las |a la |tipo |desde las )?';
  if (!r.hora && (m = buscar(new RegExp('\\b' + PRE + '(\\d{1,2})[:.](\\d{2})\\s*(?:h|hs|hrs|horas)?\\b' + FRANJA + '?')))) {
    r.hora = horaCon(Number(m[1]), Number(m[2]), m[3]); if (r.hora) borrar(m.index, m.index + m[0].length);
  }
  if (!r.hora && (m = buscar(new RegExp('\\b' + PRE + '(\\d{1,2})\\s*(am|pm)\\b')))) {
    let h = Number(m[1]) % 12; if (m[2] === 'pm') h += 12;
    r.hora = horaCon(h, 0); if (r.hora) borrar(m.index, m.index + m[0].length);
  }
  if (!r.hora && (m = buscar(new RegExp('\\b' + PRE + '(\\d{1,2})\\s*(?:h|hs|hrs|horas)\\b' + FRANJA + '?')))) {
    r.hora = horaCon(Number(m[1]), 0, m[2]); if (r.hora) borrar(m.index, m.index + m[0].length);
  }
  if (!r.hora && (m = buscar(new RegExp('\\b' + PRE + '(\\d{1,2})(?: y (media|cuarto))?' + FRANJA)))) {
    r.hora = horaCon(Number(m[1]), m[2] === 'media' ? 30 : m[2] === 'cuarto' ? 15 : 0, m[3]); if (r.hora) borrar(m.index, m.index + m[0].length);
  }
  if (!r.hora && (m = buscar(/\ba las (\d{1,2})(?: y (media|cuarto))?\b/))) {
    let h = Number(m[1]); if (h >= 1 && h <= 6) h += 12;
    r.hora = horaCon(h, m[2] === 'media' ? 30 : m[2] === 'cuarto' ? 15 : 0);
    if (r.hora) borrar(m.index, m.index + m[0].length);
  }

  // 5) Persona (después de "responder a", "hablar con", "llamar a"...)
  if (desdePersona >= 0) {
    const re = /\S+/g; re.lastIndex = desdePersona;
    const palabras = []; let ini = -1, fin = -1, w;
    while ((w = re.exec(t)) && palabras.length < 5) {
      const crudo = w[0];
      const esAbrev = ABREV.test(crudo);
      const limpia = esAbrev ? crudo : crudo.replace(/[,:;.!?]+$/, '');
      const fl = plegar(limpia);
      // "a la mamá de Tomás": el artículo del principio sí va
      const articulo = conConector && palabras.length === 0 && /^(la|el)$/.test(fl);
      // "de" sigue la persona solo si viene un nombre propio
      const deNombre = (fl === 'de' || fl === 'del') && palabras.length > 0 && /^\s*[A-ZÁÉÍÓÚÑ]/.test(t.slice(re.lastIndex));
      if (!esAbrev && !articulo && !deNombre && (!limpia || CORTE_PERSONA.has(fl) || /\d/.test(limpia) || limpia.startsWith('#'))) break;
      if (ini < 0) ini = w.index;
      fin = w.index + limpia.length;
      palabras.push(limpia);
      if (!esAbrev && limpia !== crudo) break;   // terminaba en coma o dos puntos
    }
    if (palabras.length && !(palabras.length === 1 && /^(la|el)$/i.test(palabras[0]))) {
      r.persona = palabras.join(' ');
      if (quitarPersona) borrar(ini, fin);
    }
  }

  // 6) Área por palabras, si no se marcó
  if (!r.area) r.area = areaPorPalabras(original, areas, extra);

  // 7) ¿Es una fecha para agendar?
  if (r.tipo === 'tarea' && r.fecha && PALABRAS_EVENTO.test(f) && !VERBO_TAREA.test(f)) r.tipo = 'agendar';

  // 8) Texto limpio
  let x = t.replace(/\s+/g, ' ').trim().replace(/^[,:;\-–]+\s*/, '').replace(/\s*[,:;\-–]+$/, '');
  for (let i = 0; i < 3; i++) x = x.replace(/\s+(a|el|la|de|del|para|para el|a las|y|este|con)$/i, '');
  if (r.tipo === 'responder' || r.tipo === 'charla') x = x.replace(/^(por|sobre|de|lo de|lo del|que|:)\s+/i, '');
  r.texto = mayuscula(x.trim());
  if (!r.texto && r.persona) r.texto = r.tipo === 'responder' ? (r.medio === 'mail' ? 'Mail' : 'Mensaje') : r.tipo === 'charla' ? 'Hablar' : r.persona;
  return r;
}

// ---------- Agenda: qué es tuyo ----------
// Iniciales al principio del título: "G - Misa" / "G. Misa" / "(G) Misa" / "G-Misa" → [G];
// "E y G Pesebre" → [E, G]. Al final: "Misa 19 h - G" → [G].
// Una sola letra cuenta solo con signo o paréntesis ("A las 10" no cuenta).
function iniciales(titulo) {
  const s = String(titulo || '').trim();
  let m = s.match(/^(\()?([A-ZÑ](?:\s*(?:,|y|\/|&)\s*[A-ZÑ])*)(\))?(\s*[-–:.]\s*|\s+)(?=\S)/);
  if (m) {
    const letras = m[2].match(/[A-ZÑ]/g);
    const conSigno = /[-–:.]/.test(m[4]) || (m[1] && m[3]);
    if (letras.length > 1 || conSigno) return letras;
  }
  m = s.match(/\s[-–]\s*([A-ZÑ](?:\s*(?:,|y|\/|&)\s*[A-ZÑ])*)\s*$/);
  if (m) return m[1].match(/[A-ZÑ]/g);
  return [];
}

function palabraCoincide(titulo, palabra) {
  const p = String(palabra || '').trim();
  if (!p) return false;
  if (p.length === 1) return iniciales(titulo).includes(p.toUpperCase());
  return new RegExp('(^|[^a-z0-9])' + escRe(normalizar(p)) + 's?($|[^a-z0-9])').test(normalizar(titulo));
}

// "Parecidos" = mismo calendario y mismo título (sin contar números).
function claveParecidos(ev) { return ev.cal + '|' + normalizar(ev.titulo).replace(/\d+/g, '#'); }

// Regla sugerida para un calendario según su nombre. Después se cambia en la app.
// Lo que no se reconoce arranca mostrando lo que lleve tu nombre o tu inicial.
function reglaPorDefecto(nombre, yo) {
  yo = yo || {};
  const n = normalizar(nombre);
  const yoN = normalizar(yo.nombre || '');
  const mias = [yo.inicial, yo.nombre].filter(Boolean);
  const r = (modo, palabras, preguntar) => ({ modo, palabras, preguntar: !!preguntar });
  if ((n.match(/\bp\./g) || []).length >= 2) return r('palabras', mias.slice(), true);
  if (n === 'personal' || n.startsWith('feriados') || (yoN && n.includes(yoN))) return r('todo', [], false);
  if (n.startsWith('cumpleanos')) return r('nada', [], false);
  if (n === 'eventos parroquiales') return r('palabras', mias.concat(['Primera Comunión']), false);
  if (n.includes('salon')) return r('palabras', mias.concat(['Prebautismales']), false);
  return r('palabras', mias.slice(), false);
}

function listaPalabras(ps) {
  const pal = ps.filter(p => p.length > 1).map(p => '«' + p + '»');
  const ini = ps.filter(p => p.length === 1).map(p => '«' + p + ' - …»');
  return pal.concat(ini.length ? ['empieza con ' + ini.join(' ni ')] : []).join(' ni ');
}

// Decide si un evento se muestra. reglas = { nunca, siempre, mios, descartados }.
function evaluar(ev, regla, reglas, nombreCal) {
  reglas = reglas || {};
  const cal = '«' + (nombreCal || 'ese calendario') + '»';
  const k = claveParecidos(ev);
  if ((reglas.descartados || {})[ev.id]) return { ver: false, tipo: 'descartado', motivo: 'Marcaste que este no es tuyo' };
  if ((reglas.mios || {})[ev.id]) return { ver: true, tipo: 'mio', motivo: 'Lo marcaste como tuyo' };
  if ((reglas.nunca || {})[k]) return { ver: false, tipo: 'nunca', motivo: 'Elegiste no mostrar nunca los de este tipo' };
  if ((reglas.siempre || {})[k]) return { ver: true, tipo: 'siempre', motivo: 'Elegiste mostrar siempre los de este tipo' };
  if (!regla || typeof regla !== 'object' || regla.modo === 'nada') return { ver: false, tipo: 'cal', motivo: 'De ' + cal + ' elegiste no mostrar nada' };
  if (regla.modo === 'todo') return { ver: true, tipo: 'cal', motivo: 'De ' + cal + ' se muestra todo' };
  const palabras = Array.isArray(regla.palabras) ? regla.palabras.filter(p => typeof p === 'string' && p.trim()) : [];
  const p = palabras.find(x => palabraCoincide(ev.titulo, x));
  if (p) return { ver: true, tipo: 'palabra', motivo: p.length === 1 ? 'Empieza con tu inicial «' + p + '»' : 'Dice «' + p + '»' };
  if (regla.preguntar && iniciales(ev.titulo).length === 0) return { ver: false, preguntar: true, tipo: 'pregunta', motivo: 'No se sabe si es tuyo' };
  return { ver: false, tipo: 'palabra', motivo: palabras.length ? 'No dice ' + listaPalabras(palabras) : 'De ' + cal + ' no elegiste ninguna palabra' };
}

// Agrega día, último día, hora y orden a un evento del programita de Google.
// Devuelve null si el evento no trae una fecha que se entienda.
function prepararEvento(ev) {
  const x = Object.assign({}, ev);
  if (ev.todoElDia) {
    x._dia = fechaValida(ev.dia) ? ev.dia : (ev.inicio && !isNaN(new Date(ev.inicio)) ? aISO(new Date(ev.inicio)) : null);
    if (!x._dia) return null;
    const ult = fechaValida(ev.diaFin) ? aISO(sumarDias(fechaLocal(ev.diaFin), -1)) : x._dia;
    x._diaFin = ult < x._dia ? x._dia : ult;
    x._hora = '';
    x._ms = fechaLocal(x._dia).getTime();
  } else {
    const d = new Date(ev.inicio);
    if (isNaN(d)) return null;
    x._dia = aISO(d);
    const f = ev.fin && !isNaN(new Date(ev.fin)) ? new Date(ev.fin) : d;
    const ult = aISO(new Date(Math.max(d.getTime(), f.getTime() - 1)));
    x._diaFin = ult < x._dia ? x._dia : ult;
    x._hora = dos(d.getHours()) + ':' + dos(d.getMinutes());
    x._ms = d.getTime();
  }
  return x;
}

// ---------- Para preparar ----------
const PREPARAR_INICIAL = [
  { id: 'p1', palabra: 'Misa', que: 'Preparar la homilía', dias: 1, soloDomingos: false },
  { id: 'p2', palabra: 'Casamiento, Boda', que: 'Preparar la homilía del casamiento', dias: 3, soloDomingos: false },
  { id: 'p3', palabra: 'Retiro', que: 'Preparar el retiro', dias: 7, soloDomingos: false },
  { id: 'p4', palabra: 'Charla', que: 'Preparar la charla', dias: 3, soloDomingos: false }
];

// eventos: [{ titulo, _dia, _hora }] (los de tu agenda y tus fechas anotadas).
// Devuelve una tarjeta por regla, con un renglón por día:
// [{ regla, dias: [{ clave, dia, eventos }] }]
function avisosPreparar(eventos, reglasPrep, hechos, hoyISO) {
  const porRegla = new Map();
  for (const ev of eventos || []) {
    if (!ev || !ev._dia || typeof ev.titulo !== 'string') continue;
    for (const r of reglasPrep || []) {
      if (!r || !r.que || !r.palabra) continue;
      const pals = String(r.palabra).split(',').map(s => s.trim()).filter(Boolean);
      if (!pals.some(p => palabraCoincide(ev.titulo, p))) continue;
      if (r.soloDomingos && fechaLocal(ev._dia).getDay() !== 0) continue;
      const desde = aISO(sumarDias(fechaLocal(ev._dia), -(Number(r.dias) || 0)));
      if (hoyISO < desde || hoyISO > ev._dia) continue;
      const clave = r.id + '|' + ev._dia;
      if ((hechos || {})[clave]) continue;
      let gr = porRegla.get(r.id);
      if (!gr) { gr = { regla: r, dias: {} }; porRegla.set(r.id, gr); }
      const d = gr.dias[ev._dia] || (gr.dias[ev._dia] = { clave, dia: ev._dia, eventos: [], _vistos: new Set() });
      const k = normalizar(ev.titulo) + '|' + (ev._hora || '');
      if (d._vistos.has(k)) continue;
      d._vistos.add(k); d.eventos.push(ev);
    }
  }
  return Array.from(porRegla.values()).map(gr => ({
    regla: gr.regla,
    dias: Object.values(gr.dias).sort((a, b) => (a.dia < b.dia ? -1 : 1)).map(d => ({ clave: d.clave, dia: d.dia, eventos: d.eventos }))
  }));
}

// ---------- WhatsApp ----------
// Pasa un teléfono argentino al formato de wa.me: 549 + característica + número (sin 0 ni 15).
function telWhatsApp(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('54')) {
    d = d.slice(2);
    if (d.startsWith('9')) return '54' + d;
  }
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) {
    // característica de 2, 3 o 4 cifras + 15 + número
    for (const a of [2, 3, 4]) if (d.substr(a, 2) === '15') { d = d.slice(0, a) + d.slice(a + 2); break; }
  }
  if (d.length === 10 && d.startsWith('15')) return '54911' + d.slice(2);
  if (d.length === 10) return '549' + d;
  if (d.length === 8) return '54911' + d;
  return d;
}

g.MT = {
  dos, aISO, fechaLocal, sumarDias, hoyLocal, diasEntre, fechaValida, horaValidaTexto, plegar, normalizar,
  interpretar, areaPorPalabras, iniciales, palabraCoincide, claveParecidos, reglaPorDefecto, evaluar,
  prepararEvento, PREPARAR_INICIAL, avisosPreparar, telWhatsApp, DIAS
};
})(typeof window !== 'undefined' ? window : globalThis);
