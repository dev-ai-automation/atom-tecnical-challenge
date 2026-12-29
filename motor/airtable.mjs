// Acceso a Airtable. El token llega en AIRTABLE_PAT (variable de usuario aquí, Secret Manager en Cloud Run) y nunca se imprime.
import { execFileSync } from 'node:child_process';

const variable = (nombre) => process.env[nombre]?.trim() || (process.platform === 'win32'
  ? execFileSync('powershell', ['-NoProfile', '-Command', `[Environment]::GetEnvironmentVariable('${nombre}','User')`]).toString().trim() : '');
const TOKEN = variable('AIRTABLE_PAT');
export const BASE = variable('AIRTABLE_BASE_ID');
if (!TOKEN || !BASE) throw new Error('Faltan AIRTABLE_PAT o AIRTABLE_BASE_ID');

export const uso = { llamadas: 0 };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
export async function api(metodo, ruta, cuerpo, intento = 1) {
  await pausa(230); // límite: 5 solicitudes por segundo por base
  uso.llamadas++;
  const r = await fetch(`https://api.airtable.com/v0/${ruta}`, {
    method: metodo, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000),
  });
  if (r.status === 429 && intento < 3) { await pausa(31000); return api(metodo, ruta, cuerpo, intento + 1); }
  const datos = await r.json();
  if (!r.ok) throw new Error(`${metodo} ${ruta} -> ${r.status} ${JSON.stringify(datos.error ?? datos)}`);
  return datos;
}

export const leerTablas = async () => Object.fromEntries((await api('GET', `meta/bases/${BASE}/tables`)).tables.map((t) => [t.name, t]));

export async function leer(tabla) {
  const filas = [];
  let offset = '';
  do {
    const r = await api('GET', `${BASE}/${tabla.id}?pageSize=100${offset && `&offset=${offset}`}`);
    filas.push(...r.records);
    offset = r.offset ?? '';
  } while (offset);
  return filas;
}

// Tablas del CRM por su nombre: así el token de Cloud Run no necesita permiso para ver el esquema.
const porNombre = (tabla) => ({ id: encodeURIComponent(tabla) });
export const crm = {
  registros: (tabla) => leer(porNombre(tabla)), // con su id, para seguir los enlaces
  leer: async (tabla) => (await leer(porNombre(tabla))).map((r) => r.fields),
  async guardar(tabla, clave, filas, { typecast = true } = {}) {
    for (let i = 0; i < filas.length; i += 10) {
      await api('PATCH', `${BASE}/${porNombre(tabla).id}`, { performUpsert: { fieldsToMergeOn: [clave] }, typecast, records: filas.slice(i, i + 10).map((fields) => ({ fields })) });
    }
  },
};
