// Convierte las tablas de Airtable en lo que consultan el motor y el taller. Función pura: no lee red ni archivos.
import { priorizar } from './priorizar.mjs';
import { normalizarPlaca, normalizarRfc } from './taller.mjs';

export const TABLAS = ['Marcas', 'Fichas', 'Versiones', 'Señales', 'Pesos', 'Estrategias GTM', 'Clientes', 'Vehículos de clientes', 'Planes de servicio', 'Asesores'];

const EFECTOS = ['igual', 'familia', 'tabla', 'tope', 'mayor'];
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const entreCeroYUno = (x) => Number.isFinite(x) && x >= 0 && x <= 1;
// Sin citar el texto: el error llega a los registros y la celda podría traer cualquier cosa.
function leerJson(texto, donde) {
  let x; try { x = JSON.parse(texto); } catch { /* se avisa abajo */ }
  if (!esObjeto(x)) throw new Error(`${donde}: no es un JSON válido`);
  return x;
}

// "familia" agrupa valores en listas y "tabla" les da un puntaje; un alias debe llevar a una familia que existe.
const valoresCorrectos = ({ tipo, valores, alias }) => (tipo === 'familia' ? esObjeto(valores) && Object.keys(valores).length > 0 && Object.values(valores).every(Array.isArray)
  && (alias === undefined || (esObjeto(alias) && Object.values(alias).every((x) => Object.hasOwn(valores, x))))
  : tipo !== 'tabla' || (esObjeto(valores) && Object.values(valores).every(Number.isFinite)));

// Todo lo que haría fallar al motor o cambiaría lo que ofrece sin avisar.
function revisar({ pesos, marcas, versiones, senales }, filaDe) {
  if (!versiones.length || !Object.keys(senales).length) throw new Error('La copia quedó vacía; no se publica');
  if (!entreCeroYUno(pesos.umbral_empate) || !Object.keys(pesos.pesos).length || !Object.values(pesos.pesos).every((x) => Number.isFinite(x) && x >= 0)) throw new Error(`Pesos ${pesos.version}: falta un peso o el umbral de empate`);
  if (new Set(marcas).size !== marcas.length) throw new Error('Hay una marca repetida');
  for (const v of versiones) {
    if (!v.clave || ['modelo', 'referencia', 'transmision', 'combustible', 'carroceria'].some((k) => !v[k]) || !(v.precio_descuento > 0)) throw new Error(`Fila de Versiones ${filaDe.get(v)}: falta un dato básico o un precio válido`);
  }
  if (new Set(versiones.map((v) => v.clave)).size !== versiones.length) throw new Error('Hay dos versiones con la misma clave');
  for (const [senal, { confianza, dimension, efecto: e }] of Object.entries(senales)) {
    if (!dimension || !entreCeroYUno(confianza) || !EFECTOS.includes(e.tipo) || !versiones.some((v) => v[e.campo] !== undefined && v[e.campo] !== null) || !valoresCorrectos(e)) throw new Error(`Señal ${senal}: configuración inválida`);
  }
  // Último filtro: el motor responde con cada señal antes de que llegue a un cliente.
  const copia = { pesos, marcas, versiones, senales, estrategias: [] };
  for (const [senal, { efecto: e }] of Object.entries(senales)) {
    const valor = e.tipo === 'tope' ? Math.max(...versiones.map((v) => v[e.campo])) : e.tipo === 'familia' ? Object.keys(e.valores)[0] : versiones[0][e.campo];
    try { priorizar({ senales: [{ senal, valor }], preguntas_hechas: 0, fecha: '2027-01-01' }, copia); } catch { throw new Error(`Señal ${senal}: el motor no puede usarla`); }
  }
}

// datos: { tabla: [{ id, fields }] }. estadoPesos: 'Propuesta' solo se usa para probar en local.
export function armarPublicacion(datos, { ahora, estadoPesos = 'Activa' }) {
  const porId = Object.fromEntries(TABLAS.flatMap((t) => datos[t]).map((r) => [r.id, r.fields]));

  const pesos = datos.Pesos.filter((r) => r.fields.estado === estadoPesos);
  if (pesos.length !== 1) throw new Error(`Debe haber exactamente una versión de Pesos en estado ${estadoPesos}; hay ${pesos.length}`);
  const p = pesos[0].fields;

  const marcas = datos.Marcas.filter((r) => r.fields.activa).map((r) => r.fields.marca);
  const filaDe = new Map(); // para señalar la fila sin citar lo que alguien escribió en ella
  const versiones = datos.Versiones.flatMap(({ id, fields: v }) => {
    const marca = porId[v.marca?.[0]]?.marca;
    const ficha = porId[v.ficha_actual?.[0]];
    if (!marcas.includes(marca) || ficha?.estado !== 'Vigente') return [];
    const version = {
      clave: v.clave, marca, modelo: v.modelo, referencia: v.referencia, anio: ficha.anio_modelo, anio_origen: ficha.origen_anio,
      precio_descuento: v.precio_descuento, precio_lista: v.precio_lista, precio_por_confirmar: Boolean(v.precio_por_confirmar),
      motor: v.motor, transmision: v.transmision, combustible: v.combustible, carroceria: v.carroceria, hp: v.hp, torque_nm: v.torque_nm,
      color: v.color, imagen_url: v.imagen_url, ficha: ficha.ficha_id, ficha_url: ficha.url,
    };
    filaDe.set(version, id);
    return [version];
  }).sort((a, b) => String(a.clave).localeCompare(String(b.clave)));
  const senales = Object.fromEntries(datos.Señales.filter((r) => r.fields.activa).sort((a, b) => a.fields.senal.localeCompare(b.fields.senal)).map(({ fields: s }) => [s.senal, {
    dimension: s.dimension, confianza: s.confianza, pregunta: s.pregunta ?? null, efecto: leerJson(s.efecto, `Señal ${s.senal}`),
  }]));
  const estrategias = datos['Estrategias GTM'].filter((r) => r.fields.estado === 'Activa').map(({ fields: e }) => ({
    estrategia: e.estrategia, marca: porId[e.marca?.[0]]?.marca ?? null, alcance: e.alcance, mensaje: e.mensaje, prioridad: e.prioridad, desde: e.desde, hasta: e.hasta,
  }));
  const copia = { publicada: ahora, pesos: { version: p.version, umbral_empate: p.umbral_empate, pesos: leerJson(p.pesos, `Pesos ${p.version}`) }, marcas, versiones, senales, estrategias };
  revisar(copia, filaDe);

  // Directorio de taller: cada auto con su dueño actual y el plan de su marca.
  const vehiculos = datos['Vehículos de clientes'].map(({ id, fields: v }) => {
    const cliente = porId[v.cliente?.[0]], version = porId[v.version?.[0]], plan = porId[v.plan?.[0]];
    const { rfc, motivo } = normalizarRfc(cliente?.rfc);
    if (motivo || !normalizarPlaca(v.placa) || !version) throw new Error(`Fila de Vehículos de clientes ${id}: falta placa, versión o un RFC válido del dueño`);
    return {
      vehiculo_id: v.vehiculo_id, rfc, cliente: cliente.nombre, placa: normalizarPlaca(v.placa), marca: porId[version.marca?.[0]]?.marca, modelo: version.modelo,
      anio: porId[version.ficha_actual?.[0]]?.anio_modelo ?? null, fecha_entrega: v.fecha_entrega ?? null, km_reportado: v.km_reportado ?? null, fecha_km: v.fecha_km ?? null,
      plan: plan ? { garantia_meses: plan.garantia_meses ?? null, garantia_km: plan.garantia_km ?? null, estado: plan.estado, regla: plan.regla } : null,
    };
  });
  const asesores = datos.Asesores.map(({ fields: a }) => ({ asesor_id: a.asesor_id, nombre: a.nombre, correo: a.correo, orden: a.orden, activo: Boolean(a.activo),
    area: a.area ?? 'Taller', marcas: (a.marcas ?? []).map((id) => porId[id]?.marca).filter(Boolean) }));
  return { copia, vehiculos, asesores };
}
