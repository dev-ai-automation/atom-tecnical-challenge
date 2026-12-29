import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularGarantia, crearTaller, llaveRfc, llaveVehiculo, normalizarRfc } from './taller.mjs';
import { crearCalendario } from './calendario.mjs';
import { construirCorreo, crearAlertas } from './gmail.mjs';
import { crearServidor } from './servidor.mjs';

const PLAN = { garantia_meses: 36, garantia_km: 60000, estado: 'Vigente' };
const auto = (placa, modelo, fecha_entrega, extra = {}) => ({
  vehiculo_id: `NIV-${placa}`, rfc: 'PEGL850101AB0', cliente: 'Laura Pérez', placa, marca: 'Mazda', modelo, anio: 2025,
  fecha_entrega, km_reportado: null, fecha_km: null, plan: PLAN, ...extra,
});
const AUTOS = [
  auto('ABC123A', 'Mazda 3', '2024-03-10'), auto('XYZ987B', 'CX-5', '2022-01-15'),
  ...Array.from({ length: 10 }, (_, i) => auto(`LOT00${i}C`, 'CX-5', '2025-01-01', { rfc: 'FLO010203XY0', cliente: 'Flotilla SA' })),
];
const ASESORES = [1, 2, 3].map((n) => ({ asesor_id: `A${n}`, nombre: `Asesor ${n}`, correo: `asesor${n}@prueba.mx`, orden: n, activo: true }));

// Mismo contrato que Firestore: cada escritura falla si alguien cambió antes lo que se leyó.
function memoria(asesores = ASESORES) {
  const autos = new Map(AUTOS.map((v) => [llaveVehiculo(v.rfc, v.placa), v]));
  const m = { asesores, casos: new Map(), turno: { ultimo: 0, version: 0 }, abiertos: new Map() };
  const abiertosDe = (id) => m.abiertos.get(id) ?? { lista: [], version: 0 };
  return Object.assign(m, {
    autos,
    async vehiculo(llave) { return autos.get(llave) ?? null; },
    async conocido(llave) { return [...autos.values()].some((v) => llaveRfc(v.rfc) === llave); },
    async paraCrear(id) { return structuredClone({ asesores: m.asesores, turno: m.turno, abiertos: { clave: id, ...abiertosDe(id) } }); },
    async crearCaso(caso, turno, abiertos, asignar) {
      if (m.turno.version !== turno.version || abiertosDe(abiertos.clave).version !== abiertos.version || m.casos.has(caso.caso_id) !== Boolean(asignar)) return false;
      if (turno.ultimo !== m.turno.ultimo) m.turno = { ultimo: turno.ultimo, version: turno.version + 1 };
      m.abiertos.set(abiertos.clave, { lista: abiertos.lista, version: abiertos.version + 1 });
      m.casos.set(caso.caso_id, structuredClone(caso));
      return true;
    },
    async caso(id) { return { caso: structuredClone(m.casos.get(id)), version: true }; },
    async anotarCita(id, cita) { m.casos.get(id).cita = cita; },
    async alertas(estado) { return [...m.casos.values()].filter((c) => c.alerta.estado === estado).map((c) => c.caso_id); },
    async tomarAlerta(id, ahora, hasta) {
      const c = m.casos.get(id);
      if (c.alerta.estado !== 'Pendiente' || c.alerta.hasta > ahora) return null;
      c.alerta = { ...c.alerta, intentos: c.alerta.intentos + 1, hasta };
      return structuredClone(c);
    },
    async terminarAlerta(id, estado, hasta) { const { alerta } = m.casos.get(id); if (estado === 'Enviada' || (alerta.estado === 'Pendiente' && alerta.hasta === hasta)) alerta.estado = estado; },
  });
}
function preparar({ asesores, falla = () => false, calendario } = {}) {
  let ms = Date.parse('2026-12-27T18:00:00Z');
  const almacen = memoria(asesores), enviados = [], registros = [];
  const taller = crearTaller({
    almacen: Object.create(almacen, { casos: { value: async () => structuredClone([...almacen.casos.values()]) } }), calendario, reloj: () => new Date(ms), registrar: (x) => registros.push(x),
    alertas: { async enviar(caso) { if (falla()) throw new Error('Gmail 503'); await 0; enviados.push(caso); } },
  });
  const pedir = (cambios = {}) => taller.atender({ rfc: 'PEGL850101AB0', placa: 'ABC123A', razon: 'Mantenimiento', situacion: 'Le toca servicio', fecha_hora_deseada: '2026-12-30T10:00', ...cambios });
  return { almacen, enviados, registros, taller, pedir, pasan: (min) => { ms += min * 60_000; } };
}

test('el RFC se normaliza, distingue persona física y moral y rechaza genéricos', () => {
  assert.deepEqual(normalizarRfc(' pegl-850101 ab0 '), { rfc: 'PEGL850101AB0', tipo: 'Persona física' });
  assert.deepEqual(normalizarRfc('Ñ&A010203XY0'), { rfc: 'Ñ&A010203XY0', tipo: 'Persona moral' });
  for (const g of ['XAXX010101000', 'xexx-010101-000']) assert.deepEqual(normalizarRfc(g), { motivo: 'generico' });
  for (const malo of ['PEGL851301AB0', 'PEGL850230AB0', 'PEGL850101', '5512345678', 'PEGL850101AB01']) assert.deepEqual(normalizarRfc(malo), { motivo: 'formato' }, malo);
  assert.equal(normalizarRfc('PEGL000229AB0').rfc, 'PEGL000229AB0'); // 2000 fue bisiesto
});
test('dos autos del mismo RFC: la placa decide cuál y cada garantía es la suya', async () => {
  const { almacen, pedir } = preparar();
  const uno = await pedir({ km: '35 mil' });
  const dos = await pedir({ placa: 'xyz-987-b', km: '35,000 km' });
  assert.deepEqual([uno.cuerpo.vehiculo.modelo, dos.cuerpo.vehiculo.modelo], ['Mazda 3', 'CX-5']);
  assert.deepEqual([uno, dos].map((r) => almacen.casos.get(r.cuerpo.caso_id).garantia.estado), ['Vigente', 'Vencida']);
});
test('sin registro: código 422, idéntico si falla el RFC o la placa, sin caso ni turno', async () => {
  const { almacen, enviados, pedir } = preparar();
  const placaAjena = await pedir({ placa: 'LOT001C' });
  const desconocido = await pedir({ rfc: 'ZZZZ900101AA0' });
  assert.deepEqual([placaAjena.http, placaAjena.cuerpo.codigo], [422, 'SIN_REGISTRO']);
  assert.equal(JSON.stringify(placaAjena), JSON.stringify(desconocido));
  assert.doesNotMatch(placaAjena.cuerpo.mensaje, /garant|compr/i);
  assert.equal((await pedir({ placa: 'LOT001C', razon: '', situacion: '' })).http, 422);
  assert.deepEqual([almacen.casos.size, almacen.turno.ultimo, enviados.length], [0, 0, 0]);
});
test('pide lo que falta, en orden, y rechaza RFC genérico sin buscar', async () => {
  const { pedir } = preparar();
  const faltan = async (c) => { const r = await pedir(c); return [r.http, r.cuerpo.codigo, r.cuerpo.faltan]; };
  assert.deepEqual(await faltan({ rfc: '', placa: '', razon: '', situacion: '', fecha_hora_deseada: '' }), [200, 'FALTAN_DATOS', ['rfc', 'placa', 'razon', 'situacion', 'fecha_hora_deseada']]);
  assert.deepEqual(await faltan({ razon: 'comprar' }), [200, 'FALTAN_DATOS', ['razon']]);
  for (const f of ['mañana', '2026-12-26T10:00', '2026-02-30T10:00', '2026-12-30']) assert.deepEqual((await faltan({ fecha_hora_deseada: f }))[2], ['fecha_hora_deseada'], f);
  const g = await pedir({ rfc: 'XAXX010101000' });
  assert.deepEqual([g.http, g.cuerpo.codigo, g.cuerpo.motivo], [200, 'RFC_INVALIDO', 'generico']);
});
test('la razón acepta sinónimos y queda en términos mexicanos', async () => {
  for (const [dicho, razon] of [['latonería', 'Hojalatería y pintura'], ['hojalateria', 'Hojalatería y pintura'], ['falla mecanica', 'Falla mecánica'], ['SERVICIO', 'Mantenimiento']]) {
    assert.equal((await preparar().pedir({ razon: dicho })).cuerpo.razon, razon);
  }
});
test('límites de la garantía: plazo, kilometraje y datos que faltan', () => {
  const estado = (hoy, km, plan = PLAN, entrega = '2024-01-31') => calcularGarantia({ fecha_entrega: entrega, plan }, hoy, km).estado;
  assert.deepEqual([estado('2027-01-30', 100), estado('2027-01-31', 100)], ['Vigente', 'Vencida']);
  assert.deepEqual([estado('2026-01-01', 60000), estado('2026-01-01', 60001)], ['Vigente', 'Vencida']);
  assert.deepEqual([estado('2026-01-01', null), estado('2027-02-01', null)], ['Por confirmar', 'Vencida']);
  assert.equal(estado('2026-01-01', 100, { ...PLAN, estado: 'Por validar' }), 'Por confirmar');
  assert.equal(estado('2026-01-01', 100, null), 'Por confirmar');
  assert.equal(estado('2024-02-28', 1, { ...PLAN, garantia_meses: 1 }), 'Vigente');
  assert.equal(estado('2024-02-29', 1, { ...PLAN, garantia_meses: 1 }), 'Vencida'); // 31 de enero + 1 mes
});
test('un kilometraje menor al ya registrado no rejuvenece la garantía', async () => {
  const { almacen, taller } = preparar();
  almacen.vehiculo = async () => auto('ABC123A', 'Mazda 3', '2025-01-01', { km_reportado: 70000 });
  const r = await taller.atender({ rfc: 'PEGL850101AB0', placa: 'ABC123A', razon: 'servicio', situacion: 'x', fecha_hora_deseada: '2026-12-30T10:00', km: '20000' });
  assert.equal(almacen.casos.get(r.cuerpo.caso_id).garantia.estado, 'Vencida');
});
test('el bot no recibe garantía, RFC, placa ni nombre del dueño', async () => {
  const { cuerpo } = await preparar().pedir({ km: '100' });
  assert.deepEqual(Object.keys(cuerpo).sort(), ['asesor', 'caso_id', 'codigo', 'fecha_hora_deseada', 'mensaje', 'razon', 'vehiculo']);
  assert.doesNotMatch(JSON.stringify(cuerpo), /PEGL|ABC123A|Laura|garant/i);
});
test('turno 1-2-3-1, salta inactivos y conserva al asesor de un auto con caso abierto', async () => {
  const flota = (i, c) => ({ rfc: 'FLO010203XY0', placa: `LOT00${i}C`, ...c });
  const a = preparar();
  const quien = [];
  for (const i of [0, 1, 2, 3]) quien.push((await a.pedir(flota(i))).cuerpo.asesor);
  assert.deepEqual(quien, ['Asesor 1', 'Asesor 2', 'Asesor 3', 'Asesor 1']);
  assert.equal((await a.pedir(flota(1, { razon: 'Falla mecánica' }))).cuerpo.asesor, 'Asesor 2');
  assert.equal((await a.pedir(flota(4))).cuerpo.asesor, 'Asesor 2');
  const b = preparar({ asesores: ASESORES.map((x) => ({ ...x, activo: x.orden !== 2 })) });
  assert.deepEqual([(await b.pedir(flota(0))).cuerpo.asesor, (await b.pedir(flota(1))).cuerpo.asesor], ['Asesor 1', 'Asesor 3']);
});
test('diez casos simultáneos: ninguno se pierde y el reparto es parejo', async () => {
  const { almacen, enviados, pedir } = preparar();
  const r = await Promise.all(Array.from({ length: 10 }, (_, i) => pedir({ rfc: 'FLO010203XY0', placa: `LOT00${i}C` })));
  assert.equal(new Set(r.map((x) => x.cuerpo.caso_id)).size, 10);
  const por = Object.groupBy([...almacen.casos.values()], (c) => c.asesor.asesor_id);
  assert.deepEqual(['A1', 'A2', 'A3'].map((x) => por[x].length), [4, 3, 3]);
  assert.equal(enviados.length, 10);
});
test('repetir la solicitud, incluso a la vez, da un caso, un turno y una alerta', async () => {
  const { almacen, enviados, pedir } = preparar();
  const r = await Promise.all([pedir(), pedir(), pedir()]);
  assert.deepEqual(r.map((x) => x.cuerpo.codigo).sort(), ['CASO_CREADO', 'CASO_EXISTENTE', 'CASO_EXISTENTE']);
  assert.equal(new Set(r.map((x) => x.cuerpo.caso_id)).size, 1);
  assert.deepEqual([almacen.casos.size, almacen.turno.ultimo, enviados.length], [1, 1, 1]);
});
test('sin asesores activos el caso se guarda y queda registrado el error', async () => {
  const { almacen, registros, enviados, taller, pedir } = preparar({ asesores: [] });
  const r = await pedir();
  assert.deepEqual([r.cuerpo.codigo, r.cuerpo.asesor, almacen.casos.size, enviados.length], ['CASO_CREADO', null, 1, 0]);
  assert.ok(registros.some((x) => x.severity === 'ERROR'));
  assert.deepEqual(await almacen.alertas('Pendiente'), []);
  assert.doesNotMatch(r.cuerpo.mensaje, /avis/);
  assert.doesNotMatch((await pedir()).cuerpo.mensaje, /tu asesor/);
  almacen.asesores = ASESORES;
  await taller.reintentarAlertas();
  assert.deepEqual([enviados.length, (await pedir()).cuerpo.asesor, almacen.turno.ultimo], [1, 'Asesor 1', 1]);
});
test('si Gmail falla el cliente igual tiene su caso y la alerta sale después, una sola vez', async () => {
  let caido = true;
  const { almacen, enviados, registros, taller, pedir, pasan } = preparar({ falla: () => caido });
  const { cuerpo } = await pedir();
  assert.equal(cuerpo.codigo, 'CASO_CREADO');
  assert.equal(almacen.casos.get(cuerpo.caso_id).alerta.estado, 'Pendiente');
  caido = false;
  assert.equal((await taller.reintentarAlertas()).enviadas, 0); // todavía dentro de los 2 minutos del primer intento
  pasan(3);
  await Promise.all([taller.reintentarAlertas(), taller.reintentarAlertas()]);
  assert.deepEqual([enviados.length, almacen.casos.get(cuerpo.caso_id).alerta.estado], [1, 'Enviada']);
  assert.doesNotMatch(JSON.stringify(registros), /PEGL|ABC123A|Laura|Le toca/);
});
test('la alerta se reintenta durante un día antes de quedar Fallida', async () => {
  const { almacen, taller, pedir, pasan } = preparar({ falla: () => true });
  const { cuerpo } = await pedir();
  for (let i = 0; i < 50; i++) { pasan(3); await taller.reintentarAlertas(); }
  assert.deepEqual(almacen.casos.get(cuerpo.caso_id).alerta.estado, 'Fallida');
  assert.equal(almacen.casos.get(cuerpo.caso_id).alerta.intentos, 48);
});

const CASO = async (cambios) => { const p = preparar(); const { cuerpo } = await p.pedir({ km: '35000', ...cambios }); return p.almacen.casos.get(cuerpo.caso_id); };
const leerPartes = (mime) => {
  const [cabeza, ...resto] = mime.split('\r\n\r\n');
  const partes = resto.join('\r\n\r\n').split(/--[\w-]+/).filter((x) => x.includes('base64')).map((x) => Buffer.from(x.split('\r\n\r\n')[1], 'base64').toString('utf8'));
  return { cabeza, asunto: Buffer.from(/=\?UTF-8\?B\?(.*?)\?=/.exec(cabeza)[1], 'base64').toString('utf8'), partes };
};
test('el correo dice quién, qué auto y qué reporta, sin dejar inyectar cabeceras ni HTML', async () => {
  const caso = await CASO({ situacion: 'Se jalonea <script>alert(1)</script>', razon: 'falla', nombre: 'Ana\r\nBcc: otro@x.mx', telefono: '5512345678' });
  const { cabeza, asunto, partes } = leerPartes(construirCorreo(caso, 'dev@prueba.mx'));
  assert.equal(asunto, `[${caso.caso_id}] Mazda 3 2025: Falla mecánica`);
  assert.match(cabeza, /^To: asesor1@prueba\.mx$/m);
  assert.doesNotMatch(cabeza, /Bcc/);
  for (const p of partes) for (const dato of ['Laura Pérez', 'ABC123A', 'Se jalonea', 'Vigente', '35,000', '5512345678', 'AB0']) assert.ok(p.includes(dato), dato);
  assert.ok(partes.every((p) => !p.includes('PEGL850101')));
  assert.ok(partes[1].includes('&lt;script&gt;') && !partes[1].includes('<script>'));
});
test('Gmail se autoriza sin llaves guardadas, reutiliza el permiso y no filtra errores', async () => {
  const llamadas = [];
  let codigo = 200;
  const red = async (url, o) => {
    llamadas.push(url);
    if (url.includes(':signJwt')) { const p = JSON.parse(JSON.parse(o.body).payload); assert.deepEqual([p.sub, p.scope], ['dev@prueba.mx', 'https://www.googleapis.com/auth/gmail.send']); return Response.json({ signedJwt: 'j' }); }
    if (url.includes('oauth2')) return Response.json({ access_token: 't', expires_in: 3600 });
    return Response.json({ error: { message: 'dato-privado' } }, { status: codigo });
  };
  const alertas = crearAlertas({ remitente: 'dev@prueba.mx', cuentaServicio: 'sa@p.iam', credencial: async () => 'x', red });
  const caso = await CASO();
  await alertas.enviar(caso); await alertas.enviar(caso);
  assert.equal(llamadas.length, 4);
  codigo = 403;
  await assert.rejects(alertas.enviar(caso), (e) => /403/.test(e.message) && !/dato-privado/.test(e.stack));
});

async function conServidor(fn, opciones = {}) {
  const registros = [];
  const servidor = crearServidor({ conversar: async () => ({}), salud: async () => ({}), llave: 'k', registrar: (x) => registros.push(x), ...opciones });
  await new Promise((r) => servidor.listen(0, r));
  const enviar = (ruta, cuerpo, llave = 'k') => fetch(`http://127.0.0.1:${servidor.address().port}${ruta}`, { method: 'POST', headers: { 'x-api-key': llave }, body: JSON.stringify(cuerpo) });
  try { await fn(enviar, registros); } finally { servidor.closeAllConnections(); servidor.close(); }
}
test('por HTTP: llave, 422, variables sin llenar, tamaños y registros sin datos personales', async () => {
  const { taller } = preparar();
  const base = { rfc: 'PEGL850101AB0', placa: 'ABC123A', razon: 'falla', situacion: 'Se jalonea', fecha_hora_deseada: '2026-12-30T10:00', nombre: 'Ana' };
  await conServidor(async (enviar, registros) => {
    assert.equal((await enviar('/v1/taller', base, 'mala')).status, 401);
    assert.equal((await (await enviar('/v1/taller', base)).json()).codigo, 'CASO_CREADO');
    assert.equal((await enviar('/v1/taller', { ...base, placa: 'NOEXIST' })).status, 422);
    assert.deepEqual((await (await enviar('/v1/taller', { ...base, situacion: '{{situacion}}', razon: 'null' })).json()).faltan, ['razon', 'situacion']);
    for (const malo of [{ ...base, rfc: 5 }, { ...base, placa: 'x'.repeat(121) }, { ...base, situacion: 'x'.repeat(1001) }, []]) assert.equal((await enviar('/v1/taller', malo)).status, 400);
    assert.doesNotMatch(JSON.stringify(registros), /PEGL|ABC123A|Ana|jalonea/);
  }, { taller });
  await conServidor(async (enviar) => assert.equal((await enviar('/v1/taller', base)).status, 404));
});

// Hallazgos de la revisión independiente.
test('al cambiar de dueño, el nuevo no ve el caso del anterior', async () => {
  const { almacen, pedir } = preparar();
  const antes = await pedir();
  const v = almacen.autos.get(llaveVehiculo('PEGL850101AB0', 'ABC123A'));
  almacen.autos.set(llaveVehiculo('ABCD900220XY0', 'DEF456A'), { ...v, rfc: 'ABCD900220XY0', placa: 'DEF456A' });
  const r = await pedir({ rfc: 'ABCD900220XY0', placa: 'DEF456A', fecha_hora_deseada: '2027-01-10T10:00' });
  assert.equal(r.cuerpo.codigo, 'CASO_CREADO');
  assert.notEqual(r.cuerpo.caso_id, antes.cuerpo.caso_id);
});
test('si su asesor deja de estar activo, el sustituto se queda con todos los casos del auto', async () => {
  const p = preparar({ asesores: structuredClone(ASESORES) });
  await p.pedir();
  p.almacen.asesores[0].activo = false;
  assert.deepEqual([(await p.pedir({ razon: 'falla' })).cuerpo.asesor, (await p.pedir({ razon: 'pintura' })).cuerpo.asesor], ['Asesor 2', 'Asesor 2']);
});
test('no dice que avisó al asesor si el correo no salió', async () => {
  assert.doesNotMatch((await preparar({ falla: () => true }).pedir()).cuerpo.mensaje, /avis/);
  assert.match((await preparar().pedir()).cuerpo.mensaje, /avis/);
});
test('un kilometraje explícito se entiende o se pregunta, nunca se ignora', async () => {
  const conKm = async (km) => { const p = preparar(); const { cuerpo } = await p.pedir({ km }); return cuerpo.faltan ?? p.almacen.casos.get(cuerpo.caso_id).km; };
  for (const [dicho, km] of [['60.5 mil', 60500], ['60 001', 60001], ['35,000 km', 35000], ['35000.7', 35001], ['60,000.5 km', 60001], ['35 mil kms', 35000], ['no sé', null], ['', null]]) assert.deepEqual(await conKm(dicho), km, dicho);
  for (const malo of ['35,00', '35.000', '3 5000', 'como 35 mil o 40 mil', '-5', 'sesenta y cinco mil', 'cien mil']) assert.deepEqual(await conKm(malo), ['km'], malo);
});
test('letras parecidas, propiedades de JavaScript y horas a medias no pasan', async () => {
  assert.equal(normalizarRfc('N\u0303&A000229XY0').rfc, 'Ñ&A000229XY0');
  assert.deepEqual(normalizarRfc('\u017FOTR880412QX0'), { motivo: 'formato' });
  assert.deepEqual((await preparar().pedir({ placa: 'ABCÑ123A' })).cuerpo.faltan, ['placa']);
  for (const razon of ['constructor', '__proto__']) assert.deepEqual((await preparar().pedir({ razon })).cuerpo.faltan, ['razon']);
  for (const f of ['2026-12-30T10:00 pm', '2026-12-30T10:00:99']) assert.deepEqual((await preparar().pedir({ fecha_hora_deseada: f })).cuerpo.faltan, ['fecha_hora_deseada'], f);
});
test('el registro interno distingue por qué no hubo coincidencia, sin datos personales', async () => {
  const { pedir, registros } = preparar();
  await pedir({ rfc: 'ZZZZ900101AA0' });
  await pedir({ placa: 'LOT001C' });
  assert.deepEqual(registros.map((x) => x.motivo), ['RFC desconocido', 'La placa no corresponde al RFC']);
  assert.doesNotMatch(JSON.stringify(registros), /ZZZZ|PEGL|LOT001C/);
});
test('un intento lento que falla no borra que otro ya envió la alerta', async () => {
  let soltar;
  const p = preparar();
  const taller = crearTaller({ almacen: p.almacen, reloj: () => new Date('2026-12-27T18:00:00Z'), registrar: () => {}, alertas: { enviar: () => new Promise((_, no) => { soltar = no; }) } });
  const lento = taller.atender({ rfc: 'PEGL850101AB0', placa: 'ABC123A', razon: 'falla', situacion: 'x', fecha_hora_deseada: '2026-12-30T10:00' });
  while (!soltar) await new Promise((ok) => setTimeout(ok, 1));
  const [caso] = p.almacen.casos.values();
  Object.assign(caso.alerta, { estado: 'Enviada', intentos: 48 });
  soltar(new Error('lento'));
  await lento;
  assert.equal(caso.alerta.estado, 'Enviada');
});
test('Gmail: lo enviado no se repite por una respuesta ilegible, y solo escribe a un buzón del dominio', async () => {
  const red = async (url) => (url.includes(':signJwt') ? Response.json({ signedJwt: 'j' }) : url.includes('oauth2') ? Response.json({ access_token: 't', expires_in: 3600 }) : new Response('demo_privado{'));
  const alertas = crearAlertas({ remitente: 'dev@prueba.mx', cuentaServicio: 'sa', credencial: async () => 'x', red });
  const caso = await CASO();
  await alertas.enviar(caso);
  for (const correo of ['a@prueba.mx, otro@example.com', 'otro@example.com', 'a@prueba.mx\r\nBcc: x@prueba.mx', '']) await assert.rejects(alertas.enviar({ ...caso, asesor: { ...caso.asesor, correo } }), /buzón/);
  const roto = crearAlertas({ remitente: 'dev@prueba.mx', cuentaServicio: 'sa', credencial: async () => 'x', red: async () => new Response('demo_privado{') });
  await assert.rejects(roto.enviar(caso), (e) => !/demo_priv/.test(e.stack));
});
test('si el último intento se quedó a medias, no se envía uno más: queda Fallida', async () => {
  const { almacen, enviados, taller, pedir, pasan } = preparar({ falla: () => true });
  const { cuerpo } = await pedir();
  almacen.casos.get(cuerpo.caso_id).alerta.intentos = 48;
  pasan(3);
  const otro = crearTaller({ almacen, reloj: () => new Date('2026-12-27T19:00:00Z'), registrar: () => {}, alertas: { enviar: async (c) => { enviados.push(c); } } });
  await otro.reintentarAlertas();
  assert.deepEqual([enviados.length, almacen.casos.get(cuerpo.caso_id).alerta.estado], [0, 'Fallida']);
});
test('el mensaje no asume si el asesor es hombre o mujer', async () => {
  assert.doesNotMatch((await preparar().pedir()).cuerpo.mensaje, /(^|\W)[ÉéE]l te/);
});

test('la respuesta trae la fecha en hora del centro, no en UTC, al crear y al repetir', async () => {
  const { pedir } = preparar();
  for (const codigo of ['CASO_CREADO', 'CASO_EXISTENTE']) {
    const { cuerpo } = await pedir({ fecha_hora_deseada: '2026-12-30T19:00' }); // en UTC ya es día 31
    assert.deepEqual([cuerpo.codigo, cuerpo.fecha_hora_deseada], [codigo, '2026-12-30T19:00']);
  }
});

// Calendario de mentira con las mismas reglas: un evento por caso y avisa si el asesor ya tiene otro a esa hora.
function agenda({ falla = () => false } = {}) {
  const eventos = new Map();
  return { eventos, async agendar(c) {
    if (falla()) throw new Error('Calendar 503');
    eventos.set(c.caso_id, c);
    return { evento_id: `e-${c.caso_id}`, choque: [...eventos.values()].some((x) => x !== c && x.caso_id !== c.caso_id && x.asesor.asesor_id === c.asesor.asesor_id && x.fecha_hora_deseada === c.fecha_hora_deseada) };
  } };
}
test('cada caso queda en el calendario una vez y repetir la solicitud no agenda otra cita', async () => {
  const calendario = agenda(), { almacen, enviados, pedir } = preparar({ calendario });
  const { cuerpo } = await pedir();
  await pedir();
  assert.deepEqual([...calendario.eventos.keys()], [cuerpo.caso_id]);
  assert.deepEqual(almacen.casos.get(cuerpo.caso_id).cita, { evento_id: `e-${cuerpo.caso_id}`, choque: false });
  assert.equal(enviados.length, 1);
  assert.equal(/calendar|evento|choque/i.test(JSON.stringify(cuerpo)), false);
});
test('si Calendar falla, el caso y el correo salen igual y la tarea agenda después', async () => {
  let caido = true;
  const calendario = agenda({ falla: () => caido }), { almacen, enviados, registros, taller, pedir } = preparar({ calendario });
  const { cuerpo } = await pedir();
  assert.deepEqual([cuerpo.codigo, enviados.length, almacen.casos.get(cuerpo.caso_id).cita], ['CASO_CREADO', 1, undefined]);
  assert.ok(registros.some((x) => x.aviso === 'Cita sin agendar' && x.caso === cuerpo.caso_id));
  caido = false;
  assert.equal((await taller.reintentarAlertas()).citas, 1);
  assert.equal((await taller.reintentarAlertas()).citas, 0);
  assert.equal(almacen.casos.get(cuerpo.caso_id).cita.evento_id, `e-${cuerpo.caso_id}`);
  assert.equal(enviados.length, 1);
});
test('no agenda casos cerrados, sin asesor ni con la fecha ya pasada', async () => {
  let caido = true;
  const calendario = agenda({ falla: () => caido }), { almacen, taller, pedir, pasan } = preparar({ calendario });
  const uno = await pedir(), dos = await pedir({ placa: 'XYZ987B' });
  almacen.casos.get(uno.cuerpo.caso_id).estado = 'Cerrado';
  caido = false; pasan(4 * 24 * 60);
  await taller.reintentarAlertas();
  assert.equal(calendario.eventos.size, 0);
  const sin = preparar({ asesores: [], calendario });
  await sin.pedir();
  assert.equal(calendario.eventos.size, 0);
  assert.ok(dos.cuerpo.caso_id);
});
test('el correo advierte si el asesor ya tiene otra cita a esa hora', async () => {
  const calendario = agenda(), { enviados, pedir } = preparar({ calendario, asesores: ASESORES.slice(0, 1) });
  await pedir(); await pedir({ placa: 'XYZ987B' });
  const texto = enviados.map((c) => { const p = construirCorreo(c, 'dev@prueba.mx').split('base64\r\n\r\n')[1].split('--caso')[0]; return Buffer.from(p, 'base64').toString('utf8'); });
  assert.deepEqual(texto.map((t) => t.includes('Ya tienes otra cita a esa hora')), [false, true]);
});
test('Calendar: evento por confirmar de una hora, sin RFC ni garantía, y un reintento no lo duplica', async () => {
  const { enviados, pedir } = preparar();
  await pedir({ situacion: 'Ruido <b>raro</b>', nombre: 'Laura', telefono: '+525500000001' });
  const caso = { ...enviados[0], caso_id: 'T-261227-F6BC84' }, llamadas = [], firmas = [];
  let repetido = false;
  const red = async (url, o = {}) => {
    llamadas.push({ url: String(url), metodo: o.method ?? 'GET', cuerpo: typeof o.body === 'string' ? JSON.parse(o.body) : null });
    if (url.includes(':signJwt')) { firmas.push(JSON.parse(JSON.parse(o.body).payload)); return Response.json({ signedJwt: 'f' }); }
    if (url.includes('oauth2')) return Response.json({ access_token: 't', expires_in: 3600 });
    if (o.method === 'POST') return repetido ? Response.json({}, { status: 409 }) : Response.json({ id: 'x' });
    return Response.json({ items: [{ id: 't261227f6bc84' }, { id: 'viejo', status: 'cancelled' }, ...(repetido ? [{ id: 't261227aaaaaa', status: 'tentative' }] : [])] });
  };
  const c = crearCalendario({ calendario: 'citas@group.calendar.google.com', remitente: 'dev@prueba.mx', cuentaServicio: 'sa@p.iam', credencial: async () => 'c', red });
  assert.deepEqual(await c.agendar(caso), { evento_id: 't261227f6bc84', choque: false });
  const alta = llamadas.find((x) => x.metodo === 'POST' && x.url.includes('/events'));
  assert.ok(alta.url.includes('citas%40group.calendar.google.com'));
  assert.equal(alta.cuerpo.summary, 'Por confirmar · Mantenimiento · Mazda 3 2025 · Laura');
  assert.match(alta.cuerpo.description, /Fecha pedida:<\/b> miércoles, 30 de diciembre de 2026.*10:00.*centro de México/);
  assert.deepEqual([alta.cuerpo.id, alta.cuerpo.status, alta.cuerpo.start.dateTime, alta.cuerpo.end.dateTime], ['t261227f6bc84', 'tentative', '2026-12-30T16:00:00.000Z', '2026-12-30T17:00:00.000Z']);
  const todo = JSON.stringify(alta.cuerpo);
  assert.ok(todo.includes('T-261227-F6BC84') && todo.includes('ABC123A') && todo.includes('Asesor 1') && todo.includes('+525500000001') && todo.includes('&lt;b&gt;'));
  assert.equal(/PEGL|garant|NIV|attendees/i.test(todo), false);
  repetido = true;
  assert.deepEqual(await c.agendar(caso), { evento_id: 't261227f6bc84', choque: true });
  assert.deepEqual(firmas.map((f) => [f.sub, f.scope]), [['dev@prueba.mx', 'https://www.googleapis.com/auth/calendar.events.owned']]); // un solo permiso, y se reutiliza
  const roto = crearCalendario({ calendario: 'c', cuentaServicio: 's', credencial: async () => 'c', red: async () => new Response('dato-privado', { status: 403 }) });
  await assert.rejects(roto.agendar(caso), (e) => /403/.test(e.message) && !/dato-privado/.test(e.stack));
  const negado = crearCalendario({ calendario: 'c', cuentaServicio: 's', credencial: async () => 'c', red: async () => Response.json({ error: { message: 'dato-privado', errors: [{ reason: 'requiredAccessLevel' }] } }, { status: 403 }) });
  await assert.rejects(negado.agendar(caso), (e) => /403 requiredAccessLevel$/.test(e.message) && !/dato-privado/.test(e.stack));
});

test('el teléfono de quien escribe se guarda con +52; si no se entiende, se conserva como llegó y el caso no se pierde', async () => {
  for (const [telefono, guardado] of [['55 1234 5678', '+525512345678'], ['5215512345678', '+525512345678'], ['573001234567', '+573001234567'], ['ext. 12', 'ext. 12'], ['', null]]) {
    const { almacen, pedir } = preparar();
    const r = await pedir({ telefono });
    assert.equal(almacen.casos.get(r.cuerpo.caso_id).reporta.telefono, guardado, telefono);
  }
});
