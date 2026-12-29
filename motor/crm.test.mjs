import test from 'node:test';
import assert from 'node:assert/strict';
import { crearCopiaCrm } from './crm.mjs';

const caso = (id, extra = {}) => ({ caso_id: `T-261227-${id}`, creado: '2026-12-27T09:10:00.000Z', estado: 'Abierto', razon: 'Mantenimiento', situacion: 'Servicio', fecha_hora_deseada: '2026-12-28T16:00:00.000Z', km: 41200,
  vehiculo: { vehiculo_id: 'NIV1', rfc: 'RFC1' }, asesor: { asesor_id: 'A2' }, garantia: { estado: 'Vencida', base: 'b' }, reporta: { nombre: 'Jorge', telefono: null, correo: null }, alerta: { estado: 'Enviada' }, ...extra });
const venta = (id, extra = {}) => ({ caso_id: `V-261227-${id}`, creado: '2026-12-27T09:08:00.000Z', estado: 'Nueva', asesor: null, contacto: { nombre: 'Luz', telefono: '+525500000123', correo: 'l@example.com' }, marca: 'Nissan', modelo: null, version: null, presupuesto: 350000, tiempo_compra: 'Este mes', perfil: 'Novato', conversacion: 'c', alerta: { estado: 'Sin asesor' }, ...extra });

function preparar({ casos = [caso('A')], ventas = [venta('B')] } = {}) {
  const m = { tablas: { 'Casos de taller': [], Citas: [], Contactos: [], 'Oportunidades de venta': [] }, llamadas: 0, marca: null, falla: null, ms: Date.parse('2026-12-27T12:00:00Z') };
  const crm = {
    async leer(t) { m.llamadas++; return structuredClone(m.tablas[t]); },
    async guardar(t, clave, filas) {
      if (!filas.length) return;
      m.llamadas++;
      if (m.falla === t) throw new Error('Airtable 503');
      for (const f of filas) { const previa = m.tablas[t].find((x) => x[clave] === f[clave]); if (previa) Object.assign(previa, f); else m.tablas[t].push({ ...f }); }
    },
  };
  const cola = (lista) => ({ casos: async () => structuredClone(lista) });
  const taller = { ...cola(casos), async cerrarCaso(id) { casos.find((c) => c.caso_id === id).estado = 'Cerrado'; return true; } };
  const v = { ...cola(ventas), async cerrar(id, estado) { ventas.find((c) => c.caso_id === id).estado = estado; return true; } };
  const copiar = crearCopiaCrm({ taller, ventas: v, crm, marca: { leer: async () => m.marca, guardar: async (x) => { m.marca = x; } }, reloj: () => new Date(m.ms) });
  return Object.assign(m, { copiar, casos, ventas });
}

test('copia el caso, su cita por confirmar y la oportunidad', async () => {
  const m = preparar();
  assert.deepEqual(await m.copiar(), { casos: 1, citas: 1, contactos: 1, oportunidades: 1, cerrados: 0 });
  assert.deepEqual(m.tablas.Citas, [{ cita_id: 'C-261227-A', caso: ['T-261227-A'], vehiculo: ['NIV1'], razon: 'Mantenimiento', fecha_hora: '2026-12-28T16:00:00.000Z', estado: 'Por confirmar', creada_en: '2026-12-27T09:10:00.000Z' }]);
  const [c] = m.tablas['Casos de taller'], [o] = m.tablas['Oportunidades de venta'];
  assert.deepEqual([c.cliente, c.asesor, c.garantia, c.estado, c.reporta], [['RFC1'], ['A2'], 'Vencida', 'Abierto', 'Jorge']);
  assert.deepEqual([o.folio, o.nombre, o.modelo, o.especialista, o.aviso, o.estado], ['V-261227-B', 'Luz', 'Por definir', [], 'Sin asesor', 'Nueva']);
});

test('sin cambios no llama a Airtable; al día siguiente vuelve a revisar', async () => {
  const m = preparar();
  await m.copiar();
  const antes = m.llamadas;
  m.ms += 23 * 3_600_000;
  assert.equal(await m.copiar(), null);
  assert.equal(m.llamadas, antes);
  m.ms += 2 * 3_600_000;
  assert.deepEqual(await m.copiar(), { casos: 0, citas: 0, contactos: 0, oportunidades: 0, cerrados: 0 });
  assert.equal(m.llamadas, antes + 4);
});

test('no pisa lo que el asesor cambió en Airtable', async () => {
  const m = preparar();
  await m.copiar();
  Object.assign(m.tablas.Citas[0], { estado: 'Agendada', fecha_hora: '2026-12-29T17:00:00.000Z' });
  m.tablas['Casos de taller'][0].estado = 'En atención';
  m.casos[0].alerta.estado = 'Fallida';
  assert.equal((await m.copiar()).casos, 1);
  assert.deepEqual([m.tablas.Citas[0].estado, m.tablas.Citas[0].fecha_hora], ['Agendada', '2026-12-29T17:00:00.000Z']);
  assert.deepEqual([m.tablas['Casos de taller'][0].estado, m.tablas['Casos de taller'][0].alerta_estado], ['En atención', 'Fallida']);
});

test('si el evento de Calendar llega después, solo se anota su id en la cita', async () => {
  const m = preparar();
  await m.copiar();
  Object.assign(m.tablas.Citas[0], { estado: 'Agendada' });
  m.casos[0].cita = { evento_id: 't261227a', choque: false };
  assert.equal((await m.copiar()).citas, 1);
  assert.deepEqual([m.tablas.Citas[0].evento_calendar_id, m.tablas.Citas[0].estado, m.tablas.Citas.length], ['t261227a', 'Agendada', 1]);
  assert.equal(await m.copiar(), null);
});

test('lo que se cierra en Airtable se cierra en el servicio, sin otra vuelta de más', async () => {
  const m = preparar();
  await m.copiar();
  m.tablas['Casos de taller'][0].estado = 'Cerrado';
  m.tablas['Oportunidades de venta'][0].estado = 'Ganada';
  assert.equal((await m.copiar({ forzar: true })).cerrados, 2);
  assert.deepEqual([m.casos[0].estado, m.ventas[0].estado], ['Cerrado', 'Ganada']);
  assert.equal(await m.copiar(), null);
});

test('si Airtable falla, la siguiente vuelta lo intenta otra vez sin duplicar', async () => {
  const m = preparar();
  m.falla = 'Citas';
  await assert.rejects(m.copiar(), /503/);
  assert.equal(m.marca, null);
  m.falla = null;
  assert.equal((await m.copiar()).citas, 1);
  assert.deepEqual(Object.values(m.tablas).map((t) => t.length), [1, 1, 1, 1]);
});

test('una persona interesada en dos marcas es un solo contacto con dos oportunidades', async () => {
  const nueva = venta('C', { creado: '2026-12-28T10:00:00.000Z', marca: 'Kia', contacto: { nombre: 'Luz Vega', telefono: '+525500000123', correo: 'luz@example.com' } });
  const m = preparar({ ventas: [nueva, venta('B')] }); // el almacén no promete orden
  assert.equal((await m.copiar()).contactos, 1);
  assert.deepEqual(m.tablas.Contactos, [{ telefono: '+525500000123', nombre: 'Luz Vega', correo: 'luz@example.com', primer_contacto: '2026-12-27T09:08:00.000Z', ultimo_contacto: '2026-12-28T10:00:00.000Z' }]);
  assert.deepEqual(m.tablas['Oportunidades de venta'].map((o) => o.contacto), [['+525500000123'], ['+525500000123']]);
});

test('el contacto corregido a mano solo se actualiza con un interés nuevo; su primera fecha y su cliente se conservan', async () => {
  const m = preparar();
  await m.copiar();
  Object.assign(m.tablas.Contactos[0], { nombre: 'Luz María', cliente: ['recCliente'] });
  m.ventas[0].alerta.estado = 'Enviada';
  assert.equal((await m.copiar()).contactos, 0);
  assert.equal(m.tablas.Contactos[0].nombre, 'Luz María');
  m.ventas.push(venta('C', { creado: '2026-12-28T10:00:00.000Z', marca: 'Kia', contacto: { nombre: 'Luz Vega', telefono: '+525500000123', correo: 'luz@example.com' } }));
  assert.equal((await m.copiar()).contactos, 1);
  assert.deepEqual(m.tablas.Contactos, [{ telefono: '+525500000123', nombre: 'Luz Vega', correo: 'luz@example.com', cliente: ['recCliente'], primer_contacto: '2026-12-27T09:08:00.000Z', ultimo_contacto: '2026-12-28T10:00:00.000Z' }]);
});

test('una oportunidad anterior a Contactos solo recibe su enlace', async () => {
  const m = preparar();
  await m.copiar();
  delete m.tablas['Oportunidades de venta'][0].contacto;
  Object.assign(m.tablas['Oportunidades de venta'][0], { modelo: 'Versa', estado: 'Contactada' });
  assert.equal((await m.copiar({ forzar: true })).oportunidades, 1);
  const [o] = m.tablas['Oportunidades de venta'];
  assert.deepEqual([o.contacto, o.modelo, o.estado], [['+525500000123'], 'Versa', 'Contactada']);
});

test('la prueba de manejo se copia a su oportunidad y no pisa lo que cambió el especialista', async () => {
  const m = preparar();
  await m.copiar();
  m.ventas[0].prueba = { modelo: 'Versa', version: null, fecha_hora: '2026-12-30T17:00:00.000Z' };
  assert.deepEqual(await m.copiar(), { casos: 0, citas: 0, contactos: 0, oportunidades: 1, cerrados: 0 });
  const [o] = m.tablas['Oportunidades de venta'];
  assert.deepEqual([o.prueba_fecha_hora, o.prueba_estado, o.prueba_evento_id, o.modelo], ['2026-12-30T17:00:00.000Z', 'Por confirmar', undefined, 'Por definir']);
  Object.assign(o, { prueba_estado: 'Agendada', prueba_fecha_hora: '2026-12-31T17:00:00.000Z', estado: 'Contactada' });
  m.ventas[0].prueba.evento_id = 'v261227b';
  m.ventas[0].alerta.estado = 'Enviada';
  await m.copiar();
  assert.deepEqual([o.prueba_estado, o.prueba_fecha_hora, o.prueba_evento_id, o.estado, o.aviso], ['Agendada', '2026-12-31T17:00:00.000Z', 'v261227b', 'Contactada', 'Enviada']);
  assert.equal(await m.copiar(), null);
  assert.equal(m.tablas.Citas.length, 1); // la agenda del taller no cambia
});
test('sin prueba de manejo, la fila de ventas no lleva esos campos', async () => {
  const m = preparar();
  await m.copiar();
  assert.doesNotMatch(JSON.stringify(m.tablas), /prueba_/);
});
test('no repone la fecha ni el estado que el especialista borró', async () => {
  const m = preparar();
  m.ventas[0].prueba = { modelo: 'Versa', version: null, fecha_hora: '2026-12-30T17:00:00.000Z', evento_id: 'v261227b' };
  await m.copiar();
  const [o] = m.tablas['Oportunidades de venta'];
  assert.equal(o.prueba_estado, 'Por confirmar');
  delete o.prueba_fecha_hora; delete o.prueba_estado;
  await m.copiar({ forzar: true });
  assert.deepEqual([o.prueba_fecha_hora, o.prueba_estado], [undefined, undefined]);
});
