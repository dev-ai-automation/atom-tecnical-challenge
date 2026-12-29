// Banco de pruebas con los clientes sintéticos: perfil de compra e identificación en taller. No usa red.
// Uso: node motor/probar-clientes.mjs
import { readFileSync } from 'node:fs';
import { crearConversar } from './conversar.mjs';
import { claveAbiertos, crearTaller, llaveRfc, llaveVehiculo, normalizarPlaca } from './taller.mjs';

const json = (ruta) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8'));
const { asesores, clientes, vehiculos, guiones } = json('../airtable/clientes.json');
const copia = json('./copia.json');
const planes = Object.fromEntries(json('../airtable/postventa.json').planes.map((p) => [p.plan_id, p]));
const reloj = () => new Date('2026-12-27T18:00:00Z');
const conversar = crearConversar({ almacen: { copia: async () => copia }, reloj });

const autos = new Map(vehiculos.map((v) => {
  const version = copia.versiones.find((x) => x.clave === v.version), dueno = clientes.find((c) => c.rfc === v.cliente);
  return [llaveVehiculo(v.cliente, normalizarPlaca(v.placa)), { ...v, rfc: v.cliente, cliente: dueno.nombre, marca: version.marca, modelo: version.modelo, anio: version.anio, plan: planes[v.plan] }];
}));
const casos = [], abiertos = {};
let ultimo = 0;
const taller = crearTaller({ reloj, registrar: () => {}, alertas: { enviar: async () => {} }, almacen: {
  vehiculo: async (llave) => autos.get(llave) ?? null, terminarAlerta: async () => {}, conocido: async (llave) => clientes.some((c) => llaveRfc(c.rfc) === llave),
  paraCrear: async (id) => ({ asesores, turno: { ultimo }, abiertos: { lista: abiertos[id] ?? [] } }),
  crearCaso: async (caso, turno, a) => { ultimo = turno.ultimo; abiertos[claveAbiertos(caso.vehiculo)] = a.lista; casos.push(caso); return true; },
} });

let fallas = 0;
const revisar = (nombre, obtenido, esperado) => {
  const ok = JSON.stringify(obtenido) === JSON.stringify(esperado);
  if (!ok) fallas++;
  console.log(`${ok ? 'OK   ' : 'FALLA'} ${nombre}: ${JSON.stringify(obtenido)}${ok ? '' : `, se esperaba ${JSON.stringify(esperado)}`}`);
};
const pedir = (t, cambios) => taller.atender({ rfc: t.rfc, placa: t.placa, razon: t.razon, situacion: t.situacion, km: t.km, fecha_hora_deseada: '2026-12-30T10:00', ...cambios });

for (const g of guiones) {
  const compra = await conversar({ senales: g.compra.senales });
  revisar(`${g.icp} | ${g.compra.mensajes.join(' / ')} -> ${compra.estado} ${compra.marca ?? ''}`, compra.perfil, g.icp);
  const r = await pedir(g.taller);
  const caso = casos.at(-1);
  revisar(`Taller | ${g.taller.mensajes.join(' / ')} -> ${r.cuerpo.asesor}`, [r.cuerpo.codigo, caso?.vehiculo.vehiculo_id, caso?.garantia.estado], ['CASO_CREADO', g.taller.vehiculo_id, g.taller.garantia]);
}
const [uno, dos] = guiones.map((g) => g.taller);
for (const [nombre, cambios, codigo, http] of [
  ['RFC de un cliente con la placa de otro', { placa: dos.placa }, 'SIN_REGISTRO', 422],
  ['Compró el auto usado y da su propio RFC', { rfc: 'MOLA900101QX0' }, 'SIN_REGISTRO', 422],
  ['RFC genérico del SAT', { rfc: 'XAXX010101000' }, 'RFC_INVALIDO', 200],
  ['No recuerda la placa', { placa: '' }, 'FALTAN_DATOS', 200],
  ['RFC y placa escritos con espacios y minúsculas', { rfc: uno.rfc.toLowerCase().replace(/(\d{6})/, ' $1 '), placa: uno.placa.toLowerCase().replaceAll('-', ' ') }, 'CASO_EXISTENTE', 200],
]) {
  const r = await pedir(uno, cambios);
  revisar(`Taller | ${nombre}`, [r.cuerpo.codigo, r.http], [codigo, http]);
}
const reparto = asesores.map((a) => casos.filter((c) => c.asesor.asesor_id === a.asesor_id).length);
revisar('Reparto de casos entre asesores (ventas no recibe)', reparto, [4, 3, 3, 0, 0, 0]);
console.log(fallas ? `${fallas} fallas` : 'Todo correcto');
process.exitCode = fallas ? 1 : 0;
