import test from 'node:test';
import assert from 'node:assert/strict';

process.env.K_SERVICE = 'prueba';
const { crearAlmacen, crearAlmacenTaller, publicarTaller } = await import('./firestore.mjs');
const conRespuesta = (t, codigo, cuerpo) => t.mock.method(globalThis, 'fetch', async (url) => (String(url).includes('metadata.google') ? Response.json({ access_token: 'x', expires_in: 3600 }) : Response.json(cuerpo, { status: codigo })));
const DECISION = { id: 'd', conversacion: 'c', fecha: '2026-12-27T00:00:00Z', estado: 'preguntar', perfil: 'Novato', marca: null, margen: null, versiones: [], senales: [], razones: [], pesos_version: 'v1', copia: 'x' };

test('un error de Firestore no arrastra su texto a los registros', async (t) => {
  conRespuesta(t, 500, { error: { status: 'INTERNAL', message: 'dato-privado' } });
  await assert.rejects(crearAlmacen().leer('c'), (e) => /500 INTERNAL/.test(e.message) && !/dato-privado/.test(e.stack));
});
test('una escritura rechazada por versión devuelve false; otro error se propaga', async (t) => {
  conRespuesta(t, 400, { error: { status: 'FAILED_PRECONDITION' } });
  assert.equal(await crearAlmacen().guardar('c', {}, '2026-12-27T00:00:00Z', DECISION), false);
  t.mock.restoreAll();
  conRespuesta(t, 403, { error: { status: 'PERMISSION_DENIED' } });
  await assert.rejects(crearAlmacen().guardar('c', {}, null, DECISION), /PERMISSION_DENIED/);
});
test('publicar el directorio rechaza datos ambiguos y no pisa otra publicación simultánea', async (t) => {
  const v = (n) => ({ vehiculo_id: `3ZZSYNTH1TX00000${n}`, rfc: 'PEGL850101AB0', placa: `ABC12${n}A` });
  const a = (orden, correo = 'a@prueba.mx') => ({ asesor_id: `a${orden}`, orden, correo });
  const enviado = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    if (String(url).includes('metadata.google')) return Response.json({ access_token: 'x', expires_in: 3600 });
    if (String(url).includes('runQuery')) return Response.json([]);
    if (String(url).includes('commit')) { enviado.push(JSON.parse(o.body)); return Response.json({}); }
    return Response.json({ updateTime: '2026-12-27T00:00:00Z', fields: { json: { stringValue: '[]' } } });
  });
  for (const [vehiculos, asesores] of [[[], [a(1)]], [[v(1)], []], [[v(1), v(1)], [a(1)]], [[v(1), { ...v(2), vehiculo_id: v(1).vehiculo_id }], [a(1)]], [[{ ...v(1), vehiculo_id: 'NIV/01' }], [a(1)]], [[v(1)], [a(1), { ...a(1), asesor_id: 'b' }]], [[v(1)], [a(1, 'a@x.mx, b@x.mx')]], [[v(1)], [a(1), { ...a(2), orden: undefined }]], [[v(1)], [a(1), { ...a(2), asesor_id: 'a1' }]], [[v(1)], [{ ...a(1), asesor_id: '' }]]]) await assert.rejects(publicarTaller({ vehiculos, asesores }));
  assert.equal(enviado.length, 0);
  await publicarTaller({ vehiculos: [v(1), v(2)], asesores: [a(1), a(2)] });
  assert.deepEqual(enviado[0].writes[0].currentDocument, { updateTime: '2026-12-27T00:00:00Z' });
});
test('un caso cerrado sale de la fila de alertas y ya no se envía', async (t) => {
  const caso = { caso_id: 'T-1', estado: 'Abierto', vehiculo: { rfc: 'R', vehiculo_id: 'N' }, alerta: { estado: 'Pendiente', intentos: 1, hasta: '' } };
  let guardado = caso;
  const escrito = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    if (String(url).includes('metadata.google')) return Response.json({ access_token: 'x', expires_in: 3600 });
    if (String(url).includes('commit')) { escrito.push(...JSON.parse(o.body).writes); return Response.json({}); }
    return Response.json({ updateTime: '2026-12-27T00:00:00Z', fields: { json: { stringValue: JSON.stringify(String(url).includes('/casos/') ? guardado : []) } } });
  });
  const almacen = crearAlmacenTaller();
  assert.equal(await almacen.cerrarCaso('T-1'), true);
  const { fields } = escrito[0].update;
  assert.deepEqual([fields.estado.stringValue, fields.alerta.stringValue], ['Cerrado', 'Ninguna']);
  guardado = JSON.parse(fields.json.stringValue);
  assert.equal(await almacen.tomarAlerta('T-1', '2026-12-27T18:00:00Z', 'x'), null);
});
test('las pruebas en Firestore usan colecciones propias y nunca vacían las de producción', async (t) => {
  const pedidos = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    if (String(url).includes('metadata.google')) return Response.json({ access_token: 'x', expires_in: 3600 });
    pedidos.push(decodeURIComponent(String(url)) + (o?.body ?? ''));
    if (String(url).includes('runQuery')) return Response.json([]);
    return Response.json({ updateTime: '2026-12-27T00:00:00Z', fields: { json: { stringValue: '[]' } } });
  });
  const produccion = await import('./firestore.mjs?produccion');
  await assert.rejects(async () => produccion.vaciarPruebas(), /prefijo/i);
  assert.equal(pedidos.length, 0);
  process.env.FIRESTORE_PREFIJO = 'prueba_x_';
  t.after(() => { delete process.env.FIRESTORE_PREFIJO; });
  const aislado = await import('./firestore.mjs?aislado');
  const almacen = aislado.crearAlmacenTaller();
  await almacen.paraCrear('k');
  await almacen.vehiculo('v');
  await almacen.alertas('Pendiente', 5);
  await aislado.vaciarPruebas();
  assert.ok(pedidos.length >= 6);
  for (const p of pedidos) assert.match(p, /documents\/prueba_x_|"collectionId":"prueba_x_/);
});
