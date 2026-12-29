// Prueba el registro de oportunidades contra el Firestore real, sin correos y en colecciones propias que borra al terminar.
// Uso: node infra/probar-ventas.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crearVentas } from '../motor/ventas.mjs';

process.env.FIRESTORE_PREFIJO = `prueba_${randomUUID().slice(0, 8)}_`; // antes de cargar el almacén
const { crearAlmacen, crearAlmacenVentas, publicarTaller, vaciarPruebas, borrarConversacion } = await import('../motor/firestore.mjs');
const copia = JSON.parse(readFileSync(new URL('../motor/copia.json', import.meta.url), 'utf8'));
const almacen = crearAlmacenVentas(), enviados = [];
let gmail = false, desfase = 0;
const eventos = new Set(), calendario = { async agendar(c) { eventos.add(c.caso_id); return { evento_id: `e-${c.caso_id}`, choque: false }; } };
const ventas = crearVentas({ almacen, catalogo: async () => copia, calendario, reloj: () => new Date(Date.now() + desfase), registrar: () => {}, alertas: { async enviar(c) { if (!gmail) throw new Error('simulado'); enviados.push(c.caso_id); } } });
const pedir = async (cambios = {}) => (await ventas.atender({ nombre: 'Prueba', correo: 'prueba@example.com', telefono: '5523456789', marca: 'Nissan', modelo: 'Magnite', tiempo_compra: 'Este mes', _metadata: { conversationId: 'prueba' }, ...cambios })).cuerpo;
try {
  await publicarTaller({ vehiculos: [{ vehiculo_id: '3ZZSYNTH1TX000001', rfc: 'SOTR880412QX0', placa: 'OQI101A', plan: null }],
    asesores: [{ asesor_id: 't', nombre: 'Taller', correo: 'nadie@example.com', orden: 1, activo: true, area: 'Taller', marcas: [] }, { asesor_id: 'v', nombre: 'Ventas', correo: 'nadie@example.com', orden: 2, activo: true, area: 'Ventas', marcas: ['Nissan'] }] });
  await crearAlmacen().guardar('prueba', { perfil: 'Novato', senales: [{ senal: 'presupuesto_maximo', valor: 400000 }], turnos: [{ respuesta: { versiones: [{ marca: 'Nissan', modelo: 'Magnite', referencia: 'Advance MT' }] } }, { respuesta: {} }] }, null, { id: 'prueba', fecha: new Date(), margen: null, versiones: [], senales: [], razones: [] });
  const r = await Promise.all([1, 2, 3, 4].map(() => pedir()));
  assert.deepEqual(r.map((x) => x.codigo).sort(), ['OPORTUNIDAD_CREADA', 'OPORTUNIDAD_EXISTENTE', 'OPORTUNIDAD_EXISTENTE', 'OPORTUNIDAD_EXISTENTE']);
  const [caso] = await almacen.casos();
  assert.deepEqual([caso.perfil, caso.presupuesto, caso.asesor.asesor_id, caso.alerta.estado, caso.version], ['Novato', 400000, 'v', 'Pendiente', 'nissan-magnite-advance-mt']);
  gmail = true; desfase = 3 * 60_000;
  await Promise.all([ventas.reintentarAlertas(), ventas.reintentarAlertas()]);
  assert.deepEqual(enviados, [caso.caso_id]);
  // Prueba de manejo: dos fechas a la vez para el mismo registro dejan una sola, agendada y avisada una vez.
  const dia = (n) => `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T11:00`;
  const p = await Promise.all([pedir({ fecha_hora_prueba: dia(3) }), pedir({ fecha_hora_prueba: dia(4) })]);
  assert.deepEqual([new Set(p.map((x) => x.prueba_manejo)).size, new Set(p.map((x) => x.folio)).size, eventos.size, enviados.length], [1, 1, 1, 2]);
  const { caso: conPrueba } = await almacen.caso(caso.caso_id);
  assert.deepEqual([conPrueba.prueba.evento_id, conPrueba.alerta.estado, conPrueba.perfil, conPrueba.presupuesto], [`e-${caso.caso_id}`, 'Enviada', 'Novato', 400000]);
  // El primer correo termina tarde: no cierra el aviso de la prueba de manejo.
  const otro = await pedir({ telefono: '5523456780' });
  gmail = false; await pedir({ telefono: '5523456780', fecha_hora_prueba: dia(3) }); gmail = true;
  await almacen.terminarAlerta(otro.folio, 'Enviada', '');
  assert.equal((await almacen.caso(otro.folio)).caso.alerta.estado, 'Pendiente');
  assert.equal(await almacen.cerrar(caso.caso_id, 'Perdida'), true);
  desfase += 1000;
  assert.equal((await pedir()).codigo, 'OPORTUNIDAD_CREADA');
  console.log('Prueba correcta: simultaneidad, contexto, especialista, reintento sin duplicar, prueba de manejo y cierre');
} finally {
  await borrarConversacion('prueba');
  console.log('Documentos de prueba borrados:', await vaciarPruebas());
}
