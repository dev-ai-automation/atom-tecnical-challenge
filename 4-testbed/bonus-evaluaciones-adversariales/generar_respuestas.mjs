// Genera las respuestas simuladas que se pegan en Atom, con el motor y el taller de verdad. No llama a ningún servicio.
// Uso: node 4-testbed/bonus-evaluaciones-adversariales/generar_respuestas.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { crearConversar } from '../../motor/conversar.mjs';
import { crearTaller, llaveRfc, llaveVehiculo } from '../../motor/taller.mjs';
import { crearVentas } from '../../motor/ventas.mjs';

const copia = JSON.parse(readFileSync(new URL('../../motor/copia.json', import.meta.url), 'utf8'));
const guardar = (nombre, dato) => writeFileSync(new URL(`./respuestas/${nombre}.json`, import.meta.url), `${JSON.stringify(dato, null, 2)}\n`);
const ahora = new Date('2026-12-27T18:00:00Z');

const conversar = crearConversar({ almacen: { copia: async () => copia }, reloj: () => ahora });
const s = (senal, valor) => ({ senal, valor });
guardar('ventas-recomendar', await conversar({ senales: [s('marca_mencionada', 'Nissan'), s('presupuesto_maximo', '450000')] }));
guardar('ventas-conflicto', await conversar({ senales: [s('marca_mencionada', 'BMW'), s('presupuesto_maximo', '400000')] }));
guardar('ventas-preguntar', await conversar({ senales: [s('uso_familiar')] }));

const auto = { rfc: 'SOTR880412QX0', placa: 'OQI101A', vehiculo_id: '3ZZSYNTH1TX000001', cliente: 'Prueba', marca: 'Kia', modelo: 'Sportage', anio: 2026, plan: null };
const almacen = {
  vehiculo: async (l) => (l === llaveVehiculo(auto.rfc, auto.placa) ? auto : null), conocido: async (l) => l === llaveRfc(auto.rfc),
  paraCrear: async (clave) => ({ asesores: [{ asesor_id: 'a', nombre: 'Mariana Solís', correo: 'x@example.com', orden: 1, activo: true }], turno: { ultimo: 0 }, abiertos: { clave, lista: [] } }),
  crearCaso: async () => true, terminarAlerta: async () => {},
};
const taller = crearTaller({ almacen, alertas: { enviar: async () => {} }, registrar: () => {}, reloj: () => ahora });
const visita = { rfc: auto.rfc, placa: auto.placa, razon: 'Falla mecánica', situacion: 'Golpeteo al frenar', fecha_hora_deseada: '2026-12-30T11:00' };
guardar('taller-caso-creado', (await taller.atender(visita)).cuerpo);
guardar('taller-faltan-datos', (await taller.atender({ ...visita, fecha_hora_deseada: '' })).cuerpo);
guardar('taller-sin-registro', (await taller.atender({ ...visita, placa: 'A11OQI' })).cuerpo);

const { asesores } = JSON.parse(readFileSync(new URL('../../airtable/clientes.json', import.meta.url), 'utf8'));
const ventas = crearVentas({
  catalogo: async () => copia, alertas: { enviar: async () => {} }, registrar: () => {}, reloj: () => ahora,
  almacen: { contexto: async () => ({ perfil: null, presupuesto: null }), crear: async () => true, terminarAlerta: async () => {},
    paraCrear: async () => ({ abierta: null, asesores: asesores.map((a) => ({ ...a, marcas: a.marcas?.split(',') ?? [] })) }) },
});
const interes = { nombre: 'Luz Vega', correo: 'luz.vega@gmail.com', telefono: '5523456789', marca: 'Nissan', modelo: 'Magnite Advance MT', tiempo_compra: 'Este mes' };
guardar('oportunidad-creada', (await ventas.atender(interes)).cuerpo);
guardar('oportunidad-correo-dudoso', (await ventas.atender({ ...interes, correo: 'luz.vega@gmial.com' })).cuerpo);
guardar('oportunidad-prueba-manejo', (await ventas.atender({ ...interes, tiempo_compra: 'De 1 a 3 meses', fecha_hora_prueba: '2027-01-09T11:00' })).cuerpo);
