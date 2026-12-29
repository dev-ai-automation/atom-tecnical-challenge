// Una vez al día: publica el catálogo de Airtable para el motor y resume en la tabla Decisiones qué recomendó y en qué terminó.
import { armarPublicacion, TABLAS } from './publicacion.mjs';

const DIA_MS = 24 * 3_600_000;
const VENTANA_DIAS = 7; // una compra puede llegar días después
const INTENTOS = 2; // por día: cada uno gasta unas 11 de las 1,000 llamadas mensuales de Airtable
const FILAS_MAXIMAS = 400; // Airtable Free admite 1,000 registros en toda la base
const CAIDA_MAXIMA = 0.8; // si desaparece más de la quinta parte de las versiones, casi seguro es un error de captura
const DECISIONES = 'Decisiones';
const RESERVA_MS = 10 * 60_000; // la tarea dura dos minutos como máximo
const PRESUPUESTO_CREIBLE = 20_000_000; // una cifra mayor puede ser un teléfono

const diaMexico = (f) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(f));
const contenido = ({ publicada, ...resto }) => JSON.stringify(resto);
const momento = (f) => Date.parse(f);
const normal = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Lo que escribió el cliente puede traer su nombre o su correo: a Airtable solo pasan valores que existen en el catálogo.
function describir({ senal, valor }, copia) {
  if (valor === undefined) return senal;
  const e = copia.senales[senal]?.efecto;
  if (e?.tipo === 'tope') return `${senal} = ${valor > 0 && valor <= PRESUPUESTO_CREIBLE ? valor : 'otro'}`;
  const conocidos = !e ? [] : e.tipo === 'familia' ? [...Object.keys(e.valores), ...Object.keys(e.alias ?? {})] : [...(senal.startsWith('marca') ? copia.marcas : []), ...copia.versiones.map((v) => v[e.campo])];
  return `${senal} = ${conocidos.find((x) => normal(x) === normal(valor)) ?? 'otro'}`;
}

// Una fila por conversación y día: la última recomendación, o la última pregunta si no llegó a recomendar.
// datos: las tablas de Airtable. Se enlaza por id, para no crear filas si alguien cambia un nombre a la vez.
export function resumirDecisiones(decisiones, { ventas, copia, datos, ahora }) {
  const enlazar = (tabla, clave, valor) => datos[tabla].filter((r) => valor && r.fields[clave] === valor).slice(0, 1).map((r) => r.id);
  const charlas = new Map();
  for (const d of decisiones.toSorted((a, b) => momento(a.fecha) - momento(b.fecha))) {
    if (!d.conversacion) continue;
    const id = `${d.conversacion}-${diaMexico(d.fecha)}`;
    charlas.set(id, [...(charlas.get(id) ?? []), d]);
  }
  return [...charlas].map(([id, lista]) => {
    const inicio = momento(lista[0].fecha), ultima = lista.at(-1), d = lista.findLast((x) => x.marca) ?? ultima;
    // La compra cuenta para la charla en la que ocurrió, no para una anterior de la misma persona.
    const siguiente = Math.min(...[...charlas.values()].filter((l) => l[0].conversacion === d.conversacion).map((l) => momento(l[0].fecha)).filter((x) => x > inicio), Infinity);
    const compras = ventas.filter((v) => v.conversacion === d.conversacion && momento(v.creado) >= inicio && momento(v.creado) < siguiente);
    const resultado = compras.length ? (compras.some((v) => v.marca === d.marca) ? 'Aceptada' : 'Cambió de marca')
      : ultima.estado === 'asesor' ? 'Asesor' : ahora - momento(ultima.fecha) > DIA_MS ? 'Abandonó' : undefined;
    const version = d.marca ? d.versiones.flatMap((v) => enlazar('Versiones', 'clave', v)) : [];
    return {
      conversacion_id: id, perfil: d.perfil, senales_detectadas: d.senales.map((x) => describir(x, copia)).join('; '),
      ...(d.margen !== null && { margen: d.margen }), razones: d.razones.join('\n').replace(/\d{8,}/g, (n) => (Number(n) > PRESUPUESTO_CREIBLE ? 'otro' : n)), fecha: d.fecha, ...(resultado && { resultado }),
      marca_ganadora: enlazar('Marcas', 'marca', d.marca), version_recomendada: version,
      ficha_usada: [...new Set(version.flatMap((v) => datos.Versiones.find((r) => r.id === v).fields.ficha_actual ?? []))],
      pesos_usados: enlazar('Pesos', 'version', d.pesos_version), estrategia: (d.estrategias ?? []).flatMap((e) => enlazar('Estrategias GTM', 'estrategia', e)),
    };
  });
}

// Lo que ya está solo cambia si hubo otra recomendación o si cambió el resultado.
// escritos: el último resultado que puso esta tarea. Si en Airtable hay otro, lo cambió una persona y se respeta.
function soloCambios(filas, registros, escritos) {
  const previas = new Map(registros.map((r) => [r.fields.conversacion_id, r.fields]));
  let libres = FILAS_MAXIMAS - registros.length;
  return filas.toSorted((a, b) => momento(b.fecha) - momento(a.fecha)).flatMap(({ resultado, ...f }) => {
    const previa = previas.get(f.conversacion_id);
    if (!previa) return libres-- > 0 ? [{ ...f, ...(resultado && { resultado }) }] : [];
    const propio = (previa.resultado ?? null) === (escritos[f.conversacion_id] ?? null);
    const nuevo = propio && (resultado ?? null) !== (previa.resultado ?? null) ? { resultado: resultado ?? null } : {};
    if (momento(previa.fecha) !== momento(f.fecha)) return [{ ...f, ...nuevo }];
    return 'resultado' in nuevo ? [{ conversacion_id: f.conversacion_id, ...nuevo }] : [];
  });
}

// marca.cambiar(fn): lee, aplica fn y guarda solo si nadie escribió antes. Devuelve lo guardado, o null si no hubo nada que hacer.
export function crearDiario({ crm, catalogo, decisiones, ventas, marca, reloj = () => new Date() }) {
  return async function diario() {
    const ahora = reloj(), dia = diaMexico(ahora);
    // Se aparta el turno antes de llamar: dos ejecuciones a la vez no publican dos veces, y una falla no se repite cada 30 minutos.
    const turno = await marca.cambiar((previa) => {
      const hoy = previa?.dia === dia ? previa : { intentos: 0 };
      if (hoy.terminado || hoy.intentos >= INTENTOS || (previa?.terminado === false && ahora - momento(previa.inicio) < RESERVA_MS)) return null;
      return { dia, intentos: hoy.intentos + 1, inicio: ahora.toISOString(), terminado: false, escritos: previa?.escritos ?? {} };
    });
    if (!turno) return null;

    const datos = {};
    for (const t of TABLAS) datos[t] = await crm.registros(t);
    const { copia, vehiculos, asesores } = armarPublicacion(datos, { ahora: ahora.toISOString() });
    const actual = await catalogo.actual();
    if (actual && copia.versiones.length < actual.versiones.length * CAIDA_MAXIMA) throw new Error(`Hay muchas menos versiones (${copia.versiones.length} de ${actual.versiones.length}); no se publica. Si es correcto: node motor/publicar.mjs`);
    const publicado = !actual || contenido(copia) !== contenido(actual);
    if (vehiculos.length) await catalogo.publicarTaller({ vehiculos, asesores });
    if (publicado) await catalogo.publicarCopia(copia);

    const desde = new Date(ahora - VENTANA_DIAS * DIA_MS).toISOString();
    const filas = resumirDecisiones(await decisiones(desde), { ventas: await ventas.casos(), copia, datos, ahora });
    const cambios = filas.length ? soloCambios(filas, await crm.registros(DECISIONES), turno.escritos) : [];
    await crm.guardar(DECISIONES, 'conversacion_id', cambios, { typecast: false });
    // Solo se recuerdan las conversaciones que todavía pueden cambiar.
    const vigentes = new Set(filas.map((f) => f.conversacion_id));
    const escritos = Object.fromEntries(Object.entries({ ...turno.escritos, ...Object.fromEntries(cambios.filter((f) => 'resultado' in f).map((f) => [f.conversacion_id, f.resultado])) }).filter(([id, r]) => r && vigentes.has(id)));
    await marca.cambiar((m) => (m?.inicio === turno.inicio ? { ...turno, terminado: true, escritos } : null));
    return { publicado, versiones: copia.versiones.length, decisiones: cambios.length };
  };
}
