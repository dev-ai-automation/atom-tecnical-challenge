// Prueba el taller contra el Firestore real, sin enviar correos y en colecciones propias que borra al terminar.
// No toca producción: ahí, el Gmail simulado daría por enviadas alertas reales.
// Uso: node infra/probar-taller.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crearTaller, normalizarPlaca } from '../motor/taller.mjs';

process.env.FIRESTORE_PREFIJO = `prueba_${randomUUID().slice(0, 8)}_`; // antes de cargar el almacén
const { crearAlmacenTaller, publicarTaller, vaciarPruebas } = await import('../motor/firestore.mjs');

const { vehiculos } = JSON.parse(readFileSync(new URL('../airtable/clientes.json', import.meta.url), 'utf8'));
const flota = vehiculos.filter((v) => v.cliente.startsWith('RSX')); // tres autos iguales del mismo RFC
const almacen = crearAlmacenTaller(), enviados = [], creados = [];
let gmail = false, desfase = 0;
const taller = crearTaller({ almacen, reloj: () => new Date(Date.now() + desfase), registrar: () => {}, alertas: { async enviar(c) { if (!gmail) throw new Error('simulado'); enviados.push(c.caso_id); } } });
const manana = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const pedir = async (v, cambios = {}) => {
  const r = await taller.atender({ rfc: v.cliente, placa: v.placa, razon: 'falla', situacion: 'Prueba automática', fecha_hora_deseada: `${manana}T12:00`, ...cambios });
  if (r.cuerpo.codigo === 'CASO_CREADO') creados.push(r.cuerpo.caso_id);
  return r;
};
try {
  await publicarTaller({
    vehiculos: flota.map((v) => ({ vehiculo_id: v.vehiculo_id, rfc: v.cliente, placa: normalizarPlaca(v.placa), plan: null })),
    asesores: [1, 2, 3].map((orden) => ({ asesor_id: `prueba-${orden}`, nombre: `Prueba ${orden}`, correo: 'nadie@example.com', orden, activo: true })),
  });
  assert.equal((await pedir(flota[0], { placa: 'OQI999A' })).http, 422);
  const r = await Promise.all([...flota, flota[0]].map((v) => pedir(v)));
  assert.deepEqual(r.map((x) => x.cuerpo.codigo).sort(), ['CASO_CREADO', 'CASO_CREADO', 'CASO_CREADO', 'CASO_EXISTENTE']);
  const casos = (await almacen.casos()).filter((c) => creados.includes(c.caso_id));
  assert.equal(new Set(casos.map((c) => c.asesor.asesor_id)).size, 3);
  assert.equal(new Set(casos.map((c) => c.vehiculo.vehiculo_id)).size, 3);
  gmail = true; desfase = 3 * 60_000;
  await Promise.all([taller.reintentarAlertas(), taller.reintentarAlertas()]);
  assert.deepEqual(creados.map((id) => enviados.filter((x) => x === id).length), [1, 1, 1]);
  assert.equal(await almacen.cerrarCaso(creados[0]), true);
  console.log('Prueba correcta: auto exacto, 422, simultaneidad, turno parejo, reintento sin duplicar y cierre');
} finally {
  console.log('Documentos de prueba borrados:', await vaciarPruebas());
}
