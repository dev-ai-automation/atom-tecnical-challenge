import test from 'node:test';
import assert from 'node:assert/strict';
import { crearCalendario } from './calendario.mjs';
import { construirCorreo } from './gmail.mjs';
import { crearServidor, seudonimo } from './servidor.mjs';
import { crearTaller, llaveRfc, llaveVehiculo } from './taller.mjs';
import { crearVentas } from './ventas.mjs';

const v = (marca, modelo, referencia) => ({ clave: `${marca}-${modelo}-${referencia}`, marca, modelo, referencia });
const COPIA = { senales: { marca_mencionada: { efecto: { alias: { Volkswagen: 'VW' } } } }, marcas: ['Kia', 'Nissan', 'VW'], versiones: [v('Kia', 'K3', 'Sedan MT'), v('Kia', 'K3 Cross', 'GT'), v('Nissan', 'Magnite', 'Advance MT'), v('Nissan', 'Magnite', 'Exclusive CVT'), v('VW', 'Taos', 'Trendline')] };
const persona = (n, area, marcas, activo = true) => ({ asesor_id: `A${n}`, nombre: `Persona ${n}`, correo: `a${n}@prueba.mx`, orden: n, activo, area, marcas });
const ASESORES = [persona(1, 'Taller', []), persona(4, 'Ventas', ['Kia']), persona(5, 'Ventas', ['Nissan'])];

// Mismo contrato que Firestore: el índice del interesado solo se crea si nadie lo creó antes.
function memoria(asesores = ASESORES) {
  const m = { asesores, casos: new Map(), abiertas: new Map() };
  return Object.assign(m, {
    async contexto(id) { return id ? { perfil: 'Tradicional', presupuesto: 450000 } : { perfil: null, presupuesto: null }; },
    async paraCrear(clave) { const abierta = m.casos.get(m.abiertas.get(clave)) ?? null; return structuredClone({ asesores: m.asesores, abierta, version: abierta && JSON.stringify(abierta) }); },
    async crear(caso, clave) { if (m.abiertas.has(clave)) return false; m.abiertas.set(clave, caso.caso_id); m.casos.set(caso.caso_id, structuredClone(caso)); return true; },
    async asignar(caso, version) { if (typeof version === 'string' && version !== JSON.stringify(m.casos.get(caso.caso_id))) return false; m.casos.set(caso.caso_id, structuredClone(caso)); return true; },
    async caso(id) { return { caso: structuredClone(m.casos.get(id)), version: 1 }; },
    async alertas(estado) { return [...m.casos.values()].filter((c) => c.alerta.estado === estado).map((c) => c.caso_id); },
    async tomarAlerta(id, ahora, hasta) { const c = m.casos.get(id); if (c.alerta.estado !== 'Pendiente' || c.alerta.hasta > ahora) return null; c.alerta = { ...c.alerta, intentos: c.alerta.intentos + 1, hasta }; return structuredClone(c); },
    async anotarPrueba(id, cita) { Object.assign(m.casos.get(id).prueba, cita); },
    async terminarAlerta(id, estado, hasta, ronda) { const { alerta } = m.casos.get(id); if (alerta.ronda === ronda) alerta.estado = estado; },
  });
}
function preparar({ asesores, falla = () => false, calendario, dichas, ofrecidas } = {}) {
  let ms = Date.parse('2026-12-27T18:00:00Z');
  const almacen = memoria(asesores), enviados = [];
  if (dichas || ofrecidas) almacen.contexto = async () => ({ perfil: 'Tradicional', presupuesto: 450000, versiones: dichas ?? [], ofrecidas });
  const ventas = crearVentas({ almacen: Object.create(almacen, { casos: { value: async () => structuredClone([...almacen.casos.values()]) } }), catalogo: async () => COPIA, calendario, reloj: () => new Date(ms), registrar: () => {}, alertas: { async enviar(c) { if (falla()) throw new Error('Gmail 503'); enviados.push(structuredClone(c)); } } });
  const pedir = async (cambios = {}) => (await ventas.atender({ nombre: 'Luz Vega', correo: 'luz@example.com', telefono: '55 2345 6789', marca: 'Nissan', modelo: 'Magnite Advance MT', tiempo_compra: 'Este mes', _metadata: { conversationId: 'c1' }, ...cambios })).cuerpo;
  return { almacen, enviados, ventas, pedir, pasan: (min) => { ms += min * 60_000; } };
}

test('registra la oportunidad completa y avisa al especialista de la marca', async () => {
  const { almacen, enviados, pedir } = preparar();
  const r = await pedir();
  assert.match(r.folio, /^V-261227-[0-9A-F]{6}$/);
  assert.deepEqual(r, { codigo: 'OPORTUNIDAD_CREADA', mensaje: 'Listo, ya registré tu interés y le avisé a Persona 5, especialista de Nissan.', folio: r.folio, especialista: 'Persona 5', marca: 'Nissan', modelo: 'Magnite' });
  const { alerta, ...caso } = almacen.casos.get(r.folio);
  assert.equal(alerta.estado, 'Enviada');
  assert.deepEqual(caso, {
    caso_id: r.folio, tipo: 'venta', creado: '2026-12-27T18:00:00.000Z', estado: 'Nueva', asesor: ASESORES[2], contacto: { nombre: 'Luz Vega', telefono: '+525523456789', correo: 'luz@example.com' },
    marca: 'Nissan', modelo: 'Magnite', version: 'Nissan-Magnite-Advance MT', tiempo_compra: 'Este mes', perfil: 'Tradicional', presupuesto: 450000, conversacion: 'c1',
  });
  assert.equal(enviados.length, 1);
});
test('pide solo lo que falta y no guarda nada incompleto', async () => {
  const { almacen, enviados, pedir } = preparar();
  assert.deepEqual((await pedir({ nombre: '', correo: '', telefono: '', marca: '', modelo: '', tiempo_compra: '' })).faltan, ['nombre', 'correo', 'telefono', 'marca', 'modelo', 'tiempo_compra']);
  assert.deepEqual([(await pedir({ tiempo_compra: 'algún día' })).codigo, (await pedir({ tiempo_compra: 'algún día' })).faltan], ['FALTAN_DATOS', ['tiempo_compra']]);
  assert.deepEqual([almacen.casos.size, enviados.length], [0, 0]);
});
test('usa el teléfono del chat solo si el cliente no dio otro', async () => {
  const { almacen, pedir } = preparar();
  const chat = await pedir({ telefono: '', telefono_chat: '5215511112222' });
  const dicho = await pedir({ telefono: '33 1234 5678', telefono_chat: '5215511112222' });
  const extranjero = await pedir({ telefono: '', telefono_chat: '573001234567' });
  assert.deepEqual([chat, dicho, extranjero].map((r) => almacen.casos.get(r.folio).contacto.telefono), ['+525511112222', '+523312345678', '+573001234567']);
});
test('valida teléfono y correo, sugiere el dominio y no corrige por su cuenta', async () => {
  const { almacen, pedir } = preparar();
  for (const telefono of ['12345', '0123456789', '5555555555', '55 2345 678a']) {
    const r = await pedir({ telefono });
    assert.deepEqual([r.codigo, r.campo], ['DATO_INVALIDO', 'telefono'], telefono);
  }
  for (const correo of ['luz', 'luz@', 'luz@example', 'luz @example.com', 'a@b.com\r\nBcc: x@y.com']) assert.deepEqual([(await pedir({ correo })).codigo, (await pedir({ correo })).campo], ['DATO_INVALIDO', 'correo'], correo);
  for (const [correo, sugerencia] of [['Luz@gmial.com', 'luz@gmail.com'], ['luz@hotmail.con', 'luz@hotmail.com']]) assert.equal((await pedir({ correo })).sugerencia, sugerencia);
  assert.equal(almacen.casos.size, 0);
  for (const telefono of ['+52 55 2345 6789', '52 1 55 2345 6789', '(55) 2345-6789']) assert.notEqual((await pedir({ telefono })).codigo, 'DATO_INVALIDO', telefono);
});
test('marca y modelo salen del catálogo; "por definir" es válido', async () => {
  const { almacen, pedir } = preparar();
  assert.deepEqual([(await pedir({ marca: 'Honda' })).campo, (await pedir({ marca: 'Honda' })).opciones], ['marca', COPIA.marcas]);
  const cruzado = await pedir({ marca: 'Kia', modelo: 'Magnite' });
  assert.deepEqual([cruzado.codigo, cruzado.campo, cruzado.opciones], ['DATO_INVALIDO', 'modelo', ['K3', 'K3 Cross']]);
  const casos = [];
  for (const [i, x] of [{ marca: 'kia', modelo: 'k3 cross' }, { marca: 'Volkswagen', modelo: 'Aún no decide' }, { modelo: 'por definir' }].entries()) casos.push(almacen.casos.get((await pedir({ ...x, telefono: `552345678${i}` })).folio));
  assert.deepEqual(casos.map((c) => [c.marca, c.modelo, c.version]), [['Kia', 'K3 Cross', null], ['VW', null, null], ['Nissan', null, null]]);
});
test('el mismo interesado en la misma marca no se duplica, ni a la vez', async () => {
  const { almacen, enviados, pedir } = preparar();
  const r = await Promise.all([pedir(), pedir({ correo: 'otro@example.com' }), pedir({ modelo: 'Magnite' })]);
  assert.deepEqual(r.map((x) => x.codigo).sort(), ['OPORTUNIDAD_CREADA', 'OPORTUNIDAD_EXISTENTE', 'OPORTUNIDAD_EXISTENTE']);
  assert.equal(new Set(r.map((x) => x.folio)).size, 1);
  assert.equal((await pedir({ marca: 'Kia', modelo: 'K3' })).codigo, 'OPORTUNIDAD_CREADA');
  assert.deepEqual([almacen.casos.size, enviados.length], [2, 2]);
});
test('solo dice que avisó si el correo salió; después se reintenta', async () => {
  let falla = true;
  const { almacen, enviados, ventas, pedir, pasan } = preparar({ falla: () => falla });
  const r = await pedir();
  assert.deepEqual([r.codigo, r.mensaje], ['OPORTUNIDAD_CREADA', 'Listo, ya registré tu interés y quedó asignado a Persona 5, especialista de Nissan.']);
  falla = false; pasan(3);
  assert.deepEqual(await ventas.reintentarAlertas(), { revisadas: 1, enviadas: 1 });
  assert.deepEqual([almacen.casos.get(r.folio).alerta.estado, enviados.length], ['Enviada', 1]);
});
test('sin especialista activo de la marca se guarda, lo dice y se asigna después', async () => {
  const { almacen, enviados, ventas, pedir, pasan } = preparar({ asesores: [persona(1, 'Taller', []), persona(4, 'Ventas', ['Kia']), persona(5, 'Ventas', ['Nissan'], false)] });
  const r = await pedir();
  assert.deepEqual([r.especialista, r.mensaje], [null, 'Listo, ya registré tu interés. Todavía no tiene un especialista asignado.']);
  almacen.asesores = ASESORES; pasan(3);
  await ventas.reintentarAlertas();
  assert.deepEqual([almacen.casos.get(r.folio).asesor.asesor_id, enviados.length], ['A5', 1]);
});
test('un especialista de ventas nunca entra al turno del taller', async () => {
  const auto = { rfc: 'PEGL850101AB0', placa: 'ABC123A', vehiculo_id: 'N1', marca: 'Kia', modelo: 'K3', anio: 2025, plan: null };
  let creado;
  const taller = crearTaller({ registrar: () => {}, reloj: () => new Date('2026-12-27T18:00:00Z'), alertas: { enviar: async () => {} }, almacen: {
    vehiculo: async (l) => (l === llaveVehiculo(auto.rfc, auto.placa) ? auto : null), conocido: async (l) => l === llaveRfc(auto.rfc),
    paraCrear: async (clave) => ({ asesores: [persona(1, 'Ventas', ['Kia']), persona(2, 'Taller', []), { ...persona(3), area: undefined }], turno: { ultimo: 3 }, abiertos: { clave, lista: [] } }),
    crearCaso: async (c) => { creado = c; return true; }, terminarAlerta: async () => {},
  } });
  await taller.atender({ rfc: auto.rfc, placa: auto.placa, razon: 'falla', situacion: 'x', fecha_hora_deseada: '2026-12-30T10:00' });
  assert.equal(creado.asesor.asesor_id, 'A2');
});
test('el correo de venta lleva el contacto y el interés, sin permitir HTML ni saltos', async () => {
  const { almacen, pedir } = preparar();
  const caso = almacen.casos.get((await pedir({ nombre: '<b>Luz</b>\r\nBcc: x@y.com' })).folio);
  const correo = construirCorreo(caso, 'dev@prueba.mx');
  const [, asunto] = /Subject: =\?UTF-8\?B\?(.*)\?=/.exec(correo);
  assert.equal(Buffer.from(asunto, 'base64').toString(), `[${caso.caso_id}] Nissan Magnite: Este mes`);
  const cuerpo = correo.split('base64\r\n\r\n').slice(1).map((p) => Buffer.from(p.split('\r\n--')[0], 'base64').toString());
  for (const dato of ['+525523456789', 'luz@example.com', 'Tradicional', '$450,000', 'Persona 5']) assert.ok(cuerpo[0].includes(dato), dato);
  assert.ok(cuerpo[1].includes('&lt;b&gt;Luz') && !cuerpo[1].includes('<b>Luz') && !/^Bcc:/m.test(correo));
  assert.throws(() => construirCorreo({ ...caso, asesor: { ...caso.asesor, correo: 'a@otro.mx' } }, 'dev@prueba.mx'), /buzón/);
});
test('por HTTP: exige llave, oculta el teléfono en el registro y limpia lo que Atom no llenó', async () => {
  const LLAVE = 'x'.repeat(40), registros = [], { almacen, ventas } = preparar();
  const servidor = crearServidor({ conversar: async () => ({}), ventas, salud: async () => ({}), llave: LLAVE, registrar: (x) => registros.push(x) });
  await new Promise((ok) => servidor.listen(0, ok));
  const enviar = (cuerpo, llave = LLAVE) => fetch(`http://localhost:${servidor.address().port}/v1/oportunidad`, { method: 'POST', headers: { 'x-api-key': llave }, body: JSON.stringify(cuerpo) });
  const cuerpo = { nombre: 'Luz Vega', correo: 'luz@example.com', telefono: '{{telefono}}', telefono_chat: '+525523456789', marca: 'Nissan', modelo: 'Magnite', tiempo_compra: 'Este mes', _metadata: { conversationId: '+525523456789' } };
  try {
    assert.equal((await enviar(cuerpo, 'mala')).status, 401);
    const r = await (await enviar(cuerpo)).json();
    assert.equal(r.codigo, 'OPORTUNIDAD_CREADA');
    assert.equal(almacen.casos.get(r.folio).conversacion, seudonimo('+525523456789', LLAVE));
    await enviar({ ...cuerpo, tiempo_compra: 'luego' }); await enviar({ ...cuerpo, correo: 'luz' });
    assert.deepEqual(registros.slice(-2).map((x) => x.campos), ['tiempo_compra', 'correo']); // qué dato no sirvió, nunca su valor
    assert.doesNotMatch(JSON.stringify(registros), /23456789|Luz|example|luego/);
    assert.equal((await enviar({ ...cuerpo, nombre: 7 })).status, 400);
    assert.equal((await enviar({ ...cuerpo, telefono_chat: '/{phone}', _metadata: {} })).status, 200);
  } finally { servidor.close(); }
});

// Prueba de manejo. Calendario de mentira con las mismas reglas del real: un evento por folio y aviso si el especialista ya tiene otro a esa hora.
const FECHA = '2026-12-30T11:00', FECHA_UTC = '2026-12-30T17:00:00.000Z';
function agenda(falla = () => false) {
  const eventos = new Map();
  return { eventos, async agendar(c) {
    if (falla()) throw new Error('Calendar 503');
    eventos.set(c.caso_id, structuredClone(c));
    return { evento_id: `e-${c.caso_id}`, choque: [...eventos.values()].some((x) => x.caso_id !== c.caso_id && x.asesor.asesor_id === c.asesor.asesor_id && x.prueba.fecha_hora === c.prueba.fecha_hora) };
  } };
}
test('con fecha, la prueba de manejo se guarda, se agenda una vez y se avisa en el mismo correo', async () => {
  const calendario = agenda(), { almacen, enviados, pedir } = preparar({ calendario });
  const r = await pedir({ fecha_hora_prueba: FECHA });
  assert.equal(r.codigo, 'OPORTUNIDAD_CREADA');
  assert.match(r.mensaje, /^Listo, ya registré tu interés y le avisé a Persona 5, especialista de Nissan\. Anoté tu prueba de manejo de Nissan Magnite para el miércoles, 30 de diciembre de 2026.*11:00.*, por confirmar\.$/);
  assert.equal(r.prueba_manejo, FECHA);
  assert.deepEqual(almacen.casos.get(r.folio).prueba, { modelo: 'Magnite', version: 'Nissan-Magnite-Advance MT', fecha_hora: FECHA_UTC, evento_id: `e-${r.folio}`, choque: false });
  assert.deepEqual([[...calendario.eventos.keys()], enviados.length, enviados[0].prueba.evento_id], [[r.folio], 1, `e-${r.folio}`]);
  assert.doesNotMatch(JSON.stringify(r), /evento|choque/);
});
test('sin fecha no agenda nada ni cambia la respuesta', async () => {
  const calendario = agenda(), { almacen, pedir } = preparar({ calendario });
  const r = await pedir({ fecha_hora_prueba: '' });
  assert.deepEqual(Object.keys(r), ['codigo', 'mensaje', 'folio', 'especialista', 'marca', 'modelo']);
  assert.deepEqual([calendario.eventos.size, 'prueba' in almacen.casos.get(r.folio)], [0, false]);
});
test('una fecha pasada, incompleta o imposible, o un modelo sin definir, se preguntan antes de guardar', async () => {
  const calendario = agenda(), { almacen, enviados, pedir } = preparar({ calendario });
  for (const fecha_hora_prueba of ['2026-12-26T11:00', '2026-12-30', '2026-02-30T11:00', 'mañana a las 11']) {
    const r = await pedir({ fecha_hora_prueba });
    assert.deepEqual([r.codigo, r.campo], ['DATO_INVALIDO', 'fecha_hora_prueba'], fecha_hora_prueba);
  }
  const r = await pedir({ fecha_hora_prueba: FECHA, modelo: 'por definir' });
  assert.deepEqual([r.codigo, r.campo, r.opciones], ['DATO_INVALIDO', 'modelo', ['Magnite']]);
  assert.deepEqual([almacen.casos.size, enviados.length, calendario.eventos.size], [0, 0, 0]);
});
test('quien ya estaba registrado agrega su prueba al mismo folio y se avisa otra vez', async () => {
  const calendario = agenda(), { almacen, enviados, pedir } = preparar({ calendario });
  const antes = await pedir(), r = await pedir({ fecha_hora_prueba: FECHA, modelo: 'Magnite Exclusive CVT' });
  assert.deepEqual([r.codigo, r.folio, r.prueba_manejo], ['OPORTUNIDAD_EXISTENTE', antes.folio, FECHA]);
  assert.match(r.mensaje, /^Ya tenía registrado tu interés en Nissan con Persona 5\. Anoté tu prueba de manejo de Nissan Magnite para el /);
  const caso = almacen.casos.get(r.folio);
  assert.deepEqual([caso.version, caso.prueba.version, caso.alerta.estado], ['Nissan-Magnite-Advance MT', 'Nissan-Magnite-Exclusive CVT', 'Enviada']);
  assert.deepEqual([almacen.casos.size, enviados.length, calendario.eventos.size], [1, 2, 1]);
});
test('una sola prueba por oportunidad: otra fecha no la mueve y lo dice; a la vez tampoco se duplica', async () => {
  const calendario = agenda(), { almacen, enviados, pedir } = preparar({ calendario });
  await pedir();
  const dos = await Promise.all([pedir({ fecha_hora_prueba: FECHA }), pedir({ fecha_hora_prueba: '2026-12-31T12:00' })]);
  assert.equal(new Set(dos.map((x) => x.prueba_manejo)).size, 1);
  const [{ prueba }] = almacen.casos.values(), r = await pedir({ fecha_hora_prueba: '2027-01-05T09:00' });
  assert.deepEqual([...almacen.casos.values()][0].prueba, prueba);
  assert.match(r.mensaje, /Ya tenías una prueba de manejo de Nissan Magnite para el .+\. Para cambiarla, acuérdalo con Persona 5\.$/);
  assert.match((await pedir({ fecha_hora_prueba: r.prueba_manejo })).mensaje, /Tu prueba de manejo de Nissan Magnite para el .+ ya estaba anotada, por confirmar\.$/);
  assert.deepEqual([enviados.length, calendario.eventos.size], [2, 1]);
});
test('si Calendar falla, el registro y el correo salen igual y la tarea la agenda después', async () => {
  let caido = true;
  const calendario = agenda(() => caido), { almacen, enviados, ventas, pedir } = preparar({ calendario });
  const r = await pedir({ fecha_hora_prueba: FECHA });
  assert.deepEqual([r.codigo, enviados.length, almacen.casos.get(r.folio).prueba.evento_id], ['OPORTUNIDAD_CREADA', 1, undefined]);
  caido = false;
  assert.equal((await ventas.reintentarAlertas()).pruebas, 1);
  assert.equal((await ventas.reintentarAlertas()).pruebas, 0);
  assert.equal(almacen.casos.get(r.folio).prueba.evento_id, `e-${r.folio}`);
});
test('la tarea no agenda pruebas pasadas ni de oportunidades cerradas', async () => {
  for (const cambiar of [(m, c) => { c.estado = 'Perdida'; }, (m) => m.pasan(4 * 24 * 60)]) {
    let caido = true;
    const calendario = agenda(() => caido), m = preparar({ calendario });
    cambiar(m, m.almacen.casos.get((await m.pedir({ fecha_hora_prueba: FECHA })).folio));
    caido = false;
    assert.equal((await m.ventas.reintentarAlertas()).pruebas, 0);
  }
});
test('sin especialista, la prueba se guarda y se agenda cuando haya uno', async () => {
  const calendario = agenda(), { almacen, enviados, ventas, pedir, pasan } = preparar({ calendario, asesores: [persona(1, 'Taller', ['Nissan'])] });
  const r = await pedir({ fecha_hora_prueba: FECHA });
  assert.match(r.mensaje, /Todavía no tiene un especialista asignado\. Anoté tu prueba de manejo/);
  assert.equal(calendario.eventos.size, 0);
  almacen.asesores = ASESORES; pasan(3);
  await ventas.reintentarAlertas();
  assert.deepEqual([calendario.eventos.size, enviados.length, enviados[0].prueba.evento_id], [1, 1, `e-${r.folio}`]);
});
test('el correo dice la prueba en hora de México y advierte si se empalma', async () => {
  const { enviados, pedir } = preparar({ calendario: agenda() });
  await pedir({ fecha_hora_prueba: FECHA }); await pedir({ fecha_hora_prueba: FECHA, telefono: '5523456780' });
  const [uno, dos] = enviados.map((c) => { const t = construirCorreo(c, 'dev@prueba.mx'); return [Buffer.from(/B\?(.*)\?=/.exec(t)[1], 'base64').toString(), Buffer.from(t.split('base64\r\n\r\n')[1].split('\r\n--')[0], 'base64').toString()]; });
  assert.equal(uno[0], `[${enviados[0].caso_id}] Prueba de manejo: Nissan Magnite`);
  assert.match(uno[1], /Prueba de manejo: Nissan Magnite, miércoles, 30 de diciembre de 2026.*11:00.*\(centro de México\), por confirmar/);
  assert.deepEqual([/Ya tienes otra/.test(uno[1]), /Ya tienes otra prueba de manejo a esa hora/.test(dos[1])], [false, true]);
});
test('Calendar: la prueba nace por confirmar, dura una hora y va al calendario de ventas', async () => {
  const pedidos = [];
  const red = async (url, o = {}) => { pedidos.push({ url: String(url), ...o }); return Response.json(/signJwt/.test(url) ? { signedJwt: 'j' } : /oauth2/.test(url) ? { access_token: 't', expires_in: 3600 } : {}); };
  const calendario = crearCalendario({ calendario: 'pruebas@group.calendar.google.com', remitente: 'dev@prueba.mx', cuentaServicio: 'sa@p.iam', credencial: async () => 'c', red });
  const { almacen, pedir } = preparar({ calendario });
  const { folio } = await pedir({ fecha_hora_prueba: FECHA, nombre: '<b>Luz</b>' });
  const alta = pedidos.find((p) => p.url.endsWith('/events') && p.method === 'POST'), e = JSON.parse(alta.body);
  assert.ok(alta.url.includes('pruebas%40group.calendar.google.com'));
  assert.deepEqual([e.id, e.status, e.start.dateTime, e.end.dateTime], [folio.toLowerCase().replaceAll('-', ''), 'tentative', FECHA_UTC, '2026-12-30T18:00:00.000Z']);
  assert.equal(e.summary, 'Por confirmar · Prueba de manejo · Nissan Magnite · <b>Luz</b>');
  assert.match(e.description, /Fecha pedida:<\/b> miércoles, 30 de diciembre.*centro de México.*Persona 5.*&lt;b&gt;Luz.*\+525523456789/);
  assert.doesNotMatch(e.description, /450|Tradicional|luz@example/);
  assert.equal(almacen.casos.get(folio).prueba.evento_id, e.id);
});
test('si el primer correo termina tarde, no da por avisada la prueba de manejo', async () => {
  let falla = false, primero = true, seguir;
  const m = preparar({ calendario: agenda(), falla: () => falla }), terminar = m.almacen.terminarAlerta, espera = new Promise((ok) => { seguir = ok; });
  let empezo; const inicio = new Promise((ok) => { empezo = ok; });
  m.almacen.terminarAlerta = async (...x) => { if (primero) { primero = false; empezo(); await espera; } return terminar(...x); };
  const original = m.pedir();
  await inicio;
  falla = true;
  const { folio } = await m.pedir({ fecha_hora_prueba: FECHA });
  seguir(); await original;
  assert.equal(m.almacen.casos.get(folio).alerta.estado, 'Pendiente');
  falla = false; m.pasan(30);
  await m.ventas.reintentarAlertas();
  assert.deepEqual([m.enviados.filter((c) => c.prueba).length, m.almacen.casos.get(folio).alerta.estado], [1, 'Enviada']);
});
test('quien ya tiene prueba y vuelve a escribir sin fecha recibe la que está anotada', async () => {
  const { enviados, pedir } = preparar({ calendario: agenda() });
  await pedir({ fecha_hora_prueba: FECHA });
  const r = await pedir();
  assert.match(r.mensaje, /Tu prueba de manejo de Nissan Magnite para el .+ ya estaba anotada, por confirmar\.$/);
  assert.deepEqual([r.prueba_manejo, enviados.length], [FECHA, 1]);
});
test('entiende para cuándo piensa comprar como lo dice la gente, y si no, da las opciones', async () => {
  const { almacen, pedir } = preparar();
  const casos = { '2 meses': 'De 1 a 3 meses', 'dos meses': 'De 1 a 3 meses', 'en unos dos meses': 'De 1 a 3 meses', '1 mes': 'De 1 a 3 meses', 'próximo mes': 'De 1 a 3 meses', '3 meses': 'De 1 a 3 meses', 'de 2 a 4 meses': 'De 3 a 6 meses', 'más de 3 meses': 'De 3 a 6 meses',
    'medio año': 'De 3 a 6 meses', '6 meses': 'De 3 a 6 meses', '8 meses': 'Más de 6 meses', 'un año': 'Más de 6 meses', 'más de 6 meses': 'Más de 6 meses', 'esta semana': 'Este mes', '15 días': 'Este mes', '3 semanas': 'Este mes', 'menos de un mes': 'Este mes', 'este mes': 'Este mes', '1 a 3 meses': 'De 1 a 3 meses', 'solo se informa': 'Solo se informa' };
  for (const [i, [dicho, guardado]] of Object.entries(casos).entries()) assert.equal(almacen.casos.get((await pedir({ tiempo_compra: dicho, telefono: `55234567${10 + i}` })).folio)?.tiempo_compra, guardado, dicho);
  for (const dicho of ['luego', 'en 2027', 'cuando pueda', '5']) {
    const r = await pedir({ tiempo_compra: dicho });
    assert.deepEqual([r.codigo, r.faltan, r.opciones], ['FALTAN_DATOS', ['tiempo_compra'], ['Este mes', 'De 1 a 3 meses', 'De 3 a 6 meses', 'Más de 6 meses', 'Solo se informa']], dicho);
  }
  assert.equal('opciones' in await pedir({ tiempo_compra: '' }), false);
});
test('reconoce la versión sin su nombre completo y la toma de la conversación solo si no hay duda', async () => {
  const version = async (modelo, dichas, telefono) => { const { almacen, pedir } = preparar({ dichas }); return almacen.casos.get((await pedir({ modelo })).folio).version; };
  const A = 'Nissan-Magnite-Advance MT', E = 'Nissan-Magnite-Exclusive CVT';
  assert.deepEqual([await version('Magnite Advance'), await version('magnite exclusive 2025'), await version('Magnite')], [A, E, null]);
  assert.equal(await version('Magnite', [A]), A);
  assert.equal(await version('Magnite Exclusive', [A]), E); // manda lo que se registra
  assert.equal(await version('Magnite', [A, E]), null); // preguntó por las dos
  assert.equal(await version('Magnite', ['Kia-K3-Sedan MT']), null);
  assert.equal(await version('por definir', [A]), null);
});

test('si solo llega el modelo, usa la única versión de ese modelo que se le ofreció', async () => {
  const advance = v('Nissan', 'Magnite', 'Advance MT'), exclusive = v('Nissan', 'Magnite', 'Exclusive CVT'), k3 = v('Kia', 'K3', 'Sedan MT');
  const version = async (modelo, ofrecidas, dichas) => { const { almacen, pedir } = preparar({ dichas, ofrecidas }); return almacen.casos.get((await pedir({ modelo })).folio).version; };
  assert.equal(await version('Magnite', [k3, advance, advance]), advance.clave);
  assert.equal(await version('Magnite', [advance, exclusive]), null, 'con dos ofrecidas no se adivina');
  assert.equal(await version('Magnite', [k3]), null);
  assert.equal(await version('Magnite', [advance], [exclusive.clave]), exclusive.clave, 'manda la que preguntó');
  assert.equal(await version('Magnite', [advance], [advance.clave, exclusive.clave]), null, 'si preguntó por dos, no se adivina');
  assert.equal(await version('Magnite Exclusive CVT', [advance]), exclusive.clave, 'manda la que eligió');
});
