// Prueba el servicio completo contra el Firestore real, por HTTP y con una llave desechable. Borra lo que crea.
// Uso: node motor/probar-firestore.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { crearConversar } from './conversar.mjs';
import { borrarConversacion, crearAlmacen } from './firestore.mjs';
import { crearServidor, seudonimo } from './servidor.mjs';

const id = `prueba-${randomUUID()}`, llave = randomUUID();
const servidor = crearServidor({ conversar: crearConversar({ almacen: crearAlmacen() }), salud: async () => ({}), llave, registrar: (x) => console.log(x.codigo, x.estado, x.marca, `${x.ms} ms`, x.error ?? '') });
await new Promise((ok) => servidor.listen(0, ok));
const decir = async (messageId, senales, extra = {}) => {
  const r = await fetch(`http://127.0.0.1:${servidor.address().port}/v1/priorizar`, {
    method: 'POST', headers: { 'x-motor-key': llave }, body: JSON.stringify({ senales, ...extra, _metadata: { conversationId: id, messageId } }),
  });
  assert.equal(r.status, 200);
  return r.json();
};
try {
  const primero = await decir('m1', [{ senal: 'uso_familiar', valor: '' }]);
  assert.deepEqual([primero.estado, primero.perfil], ['preguntar', 'Novato']);
  assert.deepEqual(await decir('m1', [{ senal: 'uso_familiar', valor: '' }]), primero);
  await Promise.all([decir('m2', [{ senal: 'presupuesto_maximo', valor: '$400,000' }]), decir('m3', [{ senal: 'transmision_deseada', valor: 'automático' }])]);
  const r = await decir('m4', [{ senal: 'marca_mencionada', valor: 'Nissan' }]);
  assert.deepEqual([r.estado, r.marca, r.perfil], ['recomendar', 'Nissan', 'Novato']);
  assert.ok(r.versiones.every((v) => v.precio <= 420000 && v.transmision !== 'Manual 5v'), 'recuerda presupuesto y transmisión simultáneos');
  assert.equal((await decir('m5', [{ senal: 'marca_mencionada', valor: 'BMW' }])).conflicto.precio_desde, 1064000);
  // Mismo cuerpo que arma la Petición HTTP de Atom (infra/cortex-herramienta.md).
  const atom = await fetch(`http://127.0.0.1:${servidor.address().port}/v1/priorizar`, {
    method: 'POST', headers: { 'X-Api-Key': llave }, body: JSON.stringify({ senales: 'marca_mencionada=BMW; presupuesto_maximo=400000', descartar: '', _metadata: { conversationId: `${id}-atom` } }),
  });
  assert.equal((await atom.json()).conflicto.precio_desde, 1064000);
  console.log('Prueba correcta: memoria, reintento, simultaneidad, conflicto y formato de Atom');
} finally {
  console.log('Documentos de prueba borrados:', await borrarConversacion(seudonimo(id, llave)) + await borrarConversacion(seudonimo(`${id}-atom`, llave)));
  servidor.closeAllConnections();
  servidor.close();
}
