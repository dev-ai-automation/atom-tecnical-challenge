// Publica ahora la copia que lee el motor, sin esperar a la tarea diaria.
// Uso: node motor/publicar.mjs              (exige una versión de Pesos en estado Activa)
//      node motor/publicar.mjs --propuesta  (solo para probar: usa la versión en estado Propuesta)
import { writeFileSync } from 'node:fs';
import { leer, leerTablas, uso } from './airtable.mjs';
import { publicarCopia, publicarTaller } from './firestore.mjs';
import { armarPublicacion, TABLAS } from './publicacion.mjs';

const estadoPesos = process.argv.includes('--propuesta') ? 'Propuesta' : 'Activa';
const tablas = await leerTablas();
const datos = {};
for (const n of TABLAS) datos[n] = await leer(tablas[n]);
const { copia, vehiculos, asesores } = armarPublicacion(datos, { ahora: new Date().toISOString(), estadoPesos });

writeFileSync(new URL('./copia.json', import.meta.url), JSON.stringify(copia, null, 1));
// La versión propuesta solo se guarda en esta máquina; a producción llega únicamente la Activa.
if (estadoPesos === 'Activa') await publicarCopia(copia);
const sinEspecialista = copia.marcas.filter((m) => !asesores.some((a) => a.activo && a.area === 'Ventas' && a.marcas.includes(m)));
if (sinEspecialista.length) console.log(`AVISO: sin especialista de venta activo: ${sinEspecialista.join(', ')}`);
if (estadoPesos === 'Activa' && vehiculos.length) {
  await publicarTaller({ vehiculos, asesores });
  console.log(`Taller publicado: ${vehiculos.length} autos, ${asesores.length} asesores`);
}
console.log(`Copia publicada: ${copia.marcas.length} marcas, ${copia.versiones.length} versiones, ${Object.keys(copia.senales).length} señales, ${copia.estrategias.length} estrategias, pesos ${copia.pesos.version} (${estadoPesos}). Llamadas API: ${uso.llamadas}`);
