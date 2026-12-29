import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crearDiario, resumirDecisiones } from './diario.mjs';
import { armarPublicacion } from './publicacion.mjs';

const fila = (id, fields) => ({ id, fields });
const TABLAS = () => ({
  Marcas: [fila('m1', { marca: 'Nissan', activa: true }), fila('m2', { marca: 'Kia', activa: true })],
  Fichas: [fila('f1', { ficha_id: 'F1', estado: 'Vigente', anio_modelo: 2025, origen_anio: 'Probado en ficha', url: 'https://x/f.pdf' })],
  Versiones: [fila('v1', { clave: 'nissan-magnite', marca: ['m1'], ficha_actual: ['f1'], modelo: 'Magnite', referencia: 'Advance MT', precio_descuento: 318150, transmision: 'Manual 5v', combustible: 'Gasolina', carroceria: 'SUV' }), fila('v2', { clave: 'kia-rio', marca: ['m2'], ficha_actual: ['f1'], modelo: 'Rio', referencia: 'LX', precio_descuento: 300000, transmision: 'CVT', combustible: 'Gasolina', carroceria: 'Sedán' })],
  Señales: [fila('s1', { senal: 'marca_mencionada', dimension: 'Marca', confianza: 1, efecto: '{"tipo":"igual","campo":"marca"}', activa: true }), fila('s2', { senal: 'modelo_mencionado', dimension: 'Marca', confianza: 1, efecto: '{"tipo":"igual","campo":"modelo"}', activa: true }), fila('s3', { senal: 'presupuesto_maximo', dimension: 'Marca', confianza: 1, efecto: '{"tipo":"tope","campo":"precio_descuento"}', activa: true })],
  Pesos: [fila('p1', { version: 'v1', estado: 'Activa', umbral_empate: 0.05, pesos: '{"Marca":0.3}' })],
  'Estrategias GTM': [fila('e1', { estrategia: 'Cortesía', estado: 'Activa', alcance: 'Ventas', mensaje: 'x', prioridad: 1 })],
  Clientes: [fila('c1', { rfc: 'SOTR880412QX0', nombre: 'Rosa' })],
  'Vehículos de clientes': [fila('h1', { vehiculo_id: '3N1AB7AP0KY000001', cliente: ['c1'], version: ['v1'], placa: 'OQI-101-A' })],
  'Planes de servicio': [],
  Asesores: [fila('a1', { asesor_id: 'A1', nombre: 'M', correo: 'm@example.com', orden: 1, activo: true })],
  Decisiones: [],
});
const dec = (conversacion, fecha, extra = {}) => ({ conversacion, fecha, estado: 'recomendar', perfil: 'Tradicional', marca: 'Nissan', margen: 0.4, versiones: ['nissan-magnite'], senales: [{ senal: 'modelo_mencionado', valor: 'Magnite' }], razones: ['r1', 'r2'], estrategias: ['Cortesía'], pesos_version: 'v1', ...extra });

function preparar({ decisiones = [], ventas = [] } = {}) {
  const m = { tablas: TABLAS(), marca: null, copia: null, taller: 0, publicadas: 0, lecturas: 0, falla: null, ms: Date.parse('2026-12-29T15:00:00Z'), decisiones, ventas };
  m.correr = crearDiario({
    crm: {
      async registros(t) { m.lecturas++; if (m.falla === t) throw new Error('Airtable 503'); return structuredClone(m.tablas[t]); },
      async guardar(t, clave, filas) { for (const f of filas) { const p = m.tablas[t].find((x) => x.fields[clave] === f[clave]); if (p) Object.assign(p.fields, f); else m.tablas[t].push(fila(f[clave], { ...f })); } },
    },
    catalogo: { actual: async () => m.copia, publicarCopia: async (c) => { m.copia = c; m.publicadas++; }, publicarTaller: async () => { m.taller++; } },
    decisiones: async (desde) => m.decisiones.filter((d) => d.fecha >= desde), ventas: { casos: async () => m.ventas },
    marca: { cambiar: async (fn) => { const x = fn(m.marca); if (x) m.marca = x; return x; } }, reloj: () => new Date(m.ms),
  });
  return m;
}

test('publica una vez al día y no gasta llamadas el resto', async () => {
  const m = preparar();
  assert.deepEqual(await m.correr(), { publicado: true, versiones: 2, decisiones: 0 });
  assert.deepEqual([m.publicadas, m.taller, m.copia.versiones.map((v) => v.clave)], [1, 1, ['kia-rio', 'nissan-magnite']]);
  const antes = m.lecturas;
  m.ms += 3_600_000;
  assert.equal(await m.correr(), null);
  assert.equal(m.lecturas, antes);
  m.ms += 24 * 3_600_000;
  assert.deepEqual(await m.correr(), { publicado: false, versiones: 2, decisiones: 0 }); // sin cambios en el catálogo no hay publicación nueva
  assert.equal(m.publicadas, 1);
});
test('un precio que cambió en Airtable llega al motor al día siguiente', async () => {
  const m = preparar();
  await m.correr();
  m.tablas.Versiones[0].fields.precio_descuento = 310000;
  m.ms += 24 * 3_600_000;
  assert.equal((await m.correr()).publicado, true);
  assert.equal(m.copia.versiones.find((v) => v.clave === 'nissan-magnite').precio_descuento, 310000);
});
test('un catálogo roto no se publica: sigue el anterior', async () => {
  const roto = [
    [(t) => { t.Versiones.pop(); }, /menos versiones/], [(t) => { t.Versiones[0].fields.precio_descuento = null; }, /Versiones v1/],
    [(t) => { t.Pesos[0].fields.estado = 'Retirada'; }, /Pesos/], [(t) => { t.Señales = []; }, /vacía/],
  ];
  for (const [romper, mensaje] of roto) {
    const m = preparar();
    await m.correr();
    const buena = structuredClone(m.copia);
    romper(m.tablas);
    m.ms += 24 * 3_600_000;
    await assert.rejects(m.correr(), mensaje);
    assert.deepEqual([m.copia, m.publicadas, m.taller], [buena, 1, 1]);
  }
});
test('si Airtable falla reintenta una vez ese día, no cada media hora', async () => {
  const m = preparar();
  m.falla = 'Marcas';
  await assert.rejects(m.correr(), /503/);
  m.ms += 30 * 60_000;
  await assert.rejects(m.correr(), /503/);
  m.ms += 30 * 60_000;
  const antes = m.lecturas;
  assert.equal(await m.correr(), null);
  assert.equal(m.lecturas, antes);
  m.falla = null; m.ms += 24 * 3_600_000;
  assert.equal((await m.correr()).publicado, true);
});
test('cada conversación deja una fila con la última recomendación del día y sus enlaces', async () => {
  const m = preparar({ decisiones: [dec('abc', '2026-12-29T14:00:00Z', { estado: 'preguntar', marca: null, margen: null, versiones: [] }), dec('abc', '2026-12-29T14:01:00Z'), dec('abc', '2026-12-29T14:02:00Z', { estado: 'preguntar', marca: null, margen: null, versiones: [] })] });
  assert.equal((await m.correr()).decisiones, 1);
  assert.deepEqual(m.tablas.Decisiones.map((r) => r.fields), [{ conversacion_id: 'abc-2026-12-29', perfil: 'Tradicional', senales_detectadas: 'modelo_mencionado = Magnite', margen: 0.4, razones: 'r1\nr2', fecha: '2026-12-29T14:01:00Z',
    marca_ganadora: ['m1'], version_recomendada: ['v1'], ficha_usada: ['f1'], pesos_usados: ['p1'], estrategia: ['e1'] }]);
});
test('el resultado sale de lo que pasó después', () => {
  const ahora = new Date('2026-12-31T00:00:00Z'), datos = TABLAS(), { copia } = armarPublicacion(datos, { ahora: '2026-12-29T15:00:00Z' });
  const resultado = (d, ventas = []) => resumirDecisiones(d, { ventas, copia, datos, ahora }).map((f) => f.resultado);
  const venta = (marca, creado = '2026-12-29T14:10:00Z', conversacion = 'abc') => ({ conversacion, marca, creado });
  const d = [dec('abc', '2026-12-29T14:00:00Z')];
  assert.deepEqual(resultado(d, [venta('Nissan')]), ['Aceptada']);
  assert.deepEqual(resultado(d, [venta('Kia')]), ['Cambió de marca']);
  assert.deepEqual(resultado(d, [venta('Nissan', '2026-12-29T13:00:00Z'), venta('Nissan', '2026-12-29T14:10:00Z', 'otra')]), ['Abandonó']);
  assert.deepEqual(resultado([...d, dec('abc', '2026-12-29T14:05:00Z', { estado: 'asesor', marca: null })]), ['Asesor']);
  assert.deepEqual(resultado([dec('abc', '2026-12-30T20:00:00Z')]), [undefined]); // menos de 24 h: todavía puede contestar
  assert.deepEqual(resultado([...d, dec('abc', '2026-12-30T14:00:00Z')], [venta('Nissan', '2026-12-30T14:10:00Z')]).sort(), ['Abandonó', undefined, 'Aceptada'].filter((x) => x).sort()); // la compra cuenta para la charla en que ocurrió
});
test('no crea marcas ni versiones que ya no están en el catálogo', () => {
  const [f] = resumirDecisiones([dec('abc', '2026-12-29T14:00:00Z', { marca: 'Fiat', versiones: ['fiat-uno'], pesos_version: 'v0', estrategias: ['Vieja'] })], { ventas: [], copia: armarPublicacion(TABLAS(), { ahora: '' }).copia, datos: TABLAS(), ahora: new Date('2026-12-29T15:00:00Z') });
  assert.deepEqual([f.marca_ganadora, f.version_recomendada, f.ficha_usada, f.pesos_usados, f.estrategia], [[], [], [], [], []]);
});
test('no reescribe lo que no cambió ni lo que corrigió una persona', async () => {
  const m = preparar({ decisiones: [dec('abc', '2026-12-29T14:00:00Z')] });
  await m.correr();
  m.tablas.Decisiones[0].fields.resultado = 'Asesor';
  m.ms += 26 * 3_600_000;
  assert.equal((await m.correr()).decisiones, 0);
  assert.equal(m.tablas.Decisiones[0].fields.resultado, 'Asesor');
  const n = preparar({ decisiones: [dec('abc', '2026-12-29T14:00:00Z')] });
  await n.correr(); n.ms += 26 * 3_600_000;
  assert.equal((await n.correr()).decisiones, 1); // sin respuesta en 24 h
  assert.equal(n.tablas.Decisiones[0].fields.resultado, 'Abandonó');
  n.ventas.push({ conversacion: 'abc', marca: 'Nissan', creado: '2026-12-31T10:00:00Z' }); n.ms += 24 * 3_600_000;
  assert.equal((await n.correr()).decisiones, 1); // volvió y compró
  assert.equal(n.tablas.Decisiones[0].fields.resultado, 'Aceptada');
});
test('la tabla no crece sin límite: Airtable Free admite 1,000 registros', async () => {
  const m = preparar({ decisiones: [dec('nueva', '2026-12-29T14:00:00Z'), dec('vieja', '2026-12-29T14:00:00Z')] });
  m.tablas.Decisiones = Array.from({ length: 399 }, (_, i) => fila(`r${i}`, { conversacion_id: `x${i}` })).concat(fila('r', { conversacion_id: 'vieja-2026-12-29' }));
  assert.equal((await m.correr()).decisiones, 1); // actualiza la que ya estaba; la nueva no cabe
  assert.equal(m.tablas.Decisiones.length, 400);
});
test('la publicación armada coincide con la copia que ya usa el motor', () => {
  const { copia } = armarPublicacion(TABLAS(), { ahora: '2026-12-29T15:00:00Z' });
  assert.deepEqual(Object.keys(copia), Object.keys(JSON.parse(readFileSync(new URL('./copia.json', import.meta.url)))));
});
test('dos ejecuciones a la vez publican una sola vez', async () => {
  const m = preparar();
  const r = await Promise.all([m.correr(), m.correr()]);
  assert.deepEqual([r.filter(Boolean).length, m.lecturas, m.publicadas], [1, 10, 1]);
});
test('una configuración que rompería el motor no se publica, y el error no cita la celda', async () => {
  for (const romper of [
    (t) => { t.Señales[0].fields.efecto = '{"tipo":"igula","campo":"marca"}'; }, (t) => { t.Señales[0].fields.efecto = '{"tipo":"igual","campo":"marcaa"}'; }, (t) => { t.Señales[0].fields.efecto = '{ana@example.org'; },
    (t) => { t.Señales[0].fields.efecto = '{"tipo":"familia","campo":"combustible","valores":{"Gasolina":["Gasolina"],"Diésel":1}}'; }, (t) => { t.Señales[0].fields.efecto = '{"tipo":"familia","campo":"combustible","valores":{"Gasolina":["Gasolina"]},"alias":null}'; },
    (t) => { t.Señales[0].fields.efecto = '{"tipo":"familia","campo":"combustible","valores":{"Gasolina":["Gasolina"]},"alias":{"Nafta":"Gas"}}'; }, (t) => { t.Señales[0].fields.efecto = '{"tipo":"tabla","campo":"carroceria","valores":{"SUV":"alto"}}'; },
    (t) => { Object.assign(t.Versiones[1].fields, { clave: 'ana@example.org', transmision: null }); }, (t) => { Object.assign(t['Vehículos de clientes'][0].fields, { vehiculo_id: 'ana@example.org', placa: '' }); },
    (t) => { t.Señales[0].fields.confianza = undefined; }, (t) => { t.Pesos[0].fields.pesos = 'null'; }, (t) => { t.Pesos[0].fields.pesos = '{"Marca":"x"}'; }, (t) => { delete t.Pesos[0].fields.umbral_empate; },
    (t) => { t.Versiones[1].fields.clave = 'nissan-magnite'; }, (t) => { delete t.Versiones[1].fields.transmision; }, (t) => { delete t.Versiones[1].fields.clave; },
  ]) {
    const m = preparar();
    romper(m.tablas);
    await assert.rejects(m.correr(), (e) => !/ana@|TypeError/.test(`${e.name} ${e.message}`), String(romper));
    assert.deepEqual([m.publicadas, m.taller], [0, 0], String(romper));
  }
});
test('un resultado puesto a mano se conserva, también si es "Abandonó"', async () => {
  const m = preparar({ decisiones: [dec('abc', '2026-12-29T14:00:00Z')] });
  await m.correr();
  m.tablas.Decisiones[0].fields.resultado = 'Abandonó';
  m.ventas.push({ conversacion: 'abc', marca: 'Nissan', creado: '2026-12-29T16:00:00Z' });
  m.ms += 24 * 3_600_000;
  await m.correr();
  assert.equal(m.tablas.Decisiones[0].fields.resultado, 'Abandonó');
});
test('el resultado que puso la tarea sí se actualiza', async () => {
  const m = preparar({ decisiones: [dec('abc', '2026-12-29T14:00:00Z', { estado: 'asesor', marca: null, versiones: [] })] });
  await m.correr();
  assert.equal(m.tablas.Decisiones[0].fields.resultado, 'Asesor');
  m.decisiones.push(dec('abc', '2026-12-29T16:00:00Z')); m.ventas.push({ conversacion: 'abc', marca: 'Nissan', creado: '2026-12-29T16:10:00Z' });
  m.ms += 24 * 3_600_000;
  await m.correr();
  assert.equal(m.tablas.Decisiones[0].fields.resultado, 'Aceptada');
});
test('a Airtable no llegan datos personales escritos como señal', async () => {
  const m = preparar({ decisiones: [dec('abc', '2026-12-29T14:00:00Z', { senales: [{ senal: 'modelo_mencionado', valor: 'Ana Perez 5512345678 ana@example.org' }, { senal: 'presupuesto_maximo', valor: 5512345678 }, { senal: 'marca_mencionada', valor: 'nissan' }, { senal: 'inventada', valor: 'Ana' }], razones: ['presupuesto_maximo = 5512345678: precio_descuento 318150'] })] });
  await m.correr();
  assert.equal(m.tablas.Decisiones[0].fields.razones, 'presupuesto_maximo = otro: precio_descuento 318150');
  assert.equal(m.tablas.Decisiones[0].fields.senales_detectadas, 'modelo_mencionado = otro; presupuesto_maximo = otro; marca_mencionada = Nissan; inventada = otro');
});
