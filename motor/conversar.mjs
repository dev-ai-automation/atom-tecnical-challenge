// Caso de uso: recibe las señales de un mensaje, las suma a la memoria de la conversación y prioriza.
// Depende solo de dos puertos: almacen { copia(), leer(id), guardar(id, estado, version, decision) } y reloj().
import { createHash } from 'node:crypto';
import { enCatalogo, esValida, priorizar } from './priorizar.mjs';

const INTENTOS = 5;
const TURNOS_RECORDADOS = 5;
const MENSAJES_RECORDADOS = 500; // Cortex repite un turno en minutos; nadie escribe 500 mensajes en ese lapso
const PRESUPUESTO_MINIMO = 10_000; // "400" casi siempre quiso decir 400 mil: es mejor preguntar que adivinar
const REPETICION_MS = 60_000; // sin messageId, lo mismo dentro de un minuto es un reintento
const SESION_MS = 24 * 3_600_000; // la memoria se guarda por cliente; al día siguiente es otra conversación
const NUEVO = { senales: [], preguntas: [], perfil: null, turnos: [], vistos: [] };

const fechaMexico = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const huella = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const tipoDe = (senal, copia) => (Object.hasOwn(copia.senales, senal) ? copia.senales[senal].efecto.tipo : null);

// Acepta 400000, "$400,000" o "400,000.00". Un formato ambiguo ("400.000", "400000,00") da NaN y el motor lo ignora.
function leerDinero(valor) {
  if (!['string', 'number'].includes(typeof valor)) return NaN;
  const limpio = String(valor).trim().replace(/^\$\s*/, '').replace(/\s*(pesos|mxn)$/i, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(limpio)) return NaN;
  const numero = Number(limpio.replaceAll(',', ''));
  return numero >= PRESUPUESTO_MINIMO ? numero : NaN;
}

const palabras = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
const TRANSMISIONES = ['automatico', 'automatica', 'estandar'];

// "Nissan Magnite Advance" es el modelo Magnite: lo que sobra debe describir a ese modelo en el catálogo.
// Si sobra algo desconocido ("Magnite Rubicon", "CX-50") se deja tal cual y queda fuera de catálogo.
function leerModelo(valor, copia) {
  const dichas = palabras(valor);
  for (const modelo of new Set(copia.versiones.map((v) => v.modelo))) {
    const nombre = palabras(modelo).join('');
    const suyas = copia.versiones.filter((v) => v.modelo === modelo);
    const conocidas = new Set([...TRANSMISIONES, ...suyas.flatMap((v) => palabras([v.marca, v.modelo, v.referencia, v.anio, v.carroceria, v.transmision].join(' ')))]);
    for (let i = 0; i < dichas.length; i++) for (let j = i + 1; j <= dichas.length; j++) {
      if (dichas.slice(i, j).join('') === nombre && [...dichas.slice(0, i), ...dichas.slice(j)].every((p) => conocidas.has(p))) return modelo;
    }
  }
  return valor;
}

// "Magnite Advance" es Advance MT si es la única versión de ese modelo que cumple con lo dicho. Con duda, ninguna.
export function leerVersion(texto, modelo, versiones) {
  const suyas = versiones.filter((v) => v.modelo === modelo).map((v) => ({ v, partes: palabras(v.referencia) })), delModelo = palabras(modelo);
  const dichas = palabras(texto).filter((p) => !delModelo.includes(p) && suyas.some((x) => x.partes.includes(p)));
  const cumplen = dichas.length ? suyas.filter((x) => dichas.every((p) => x.partes.includes(p))) : [];
  return cumplen.length === 1 ? cumplen[0].v : null;
}

// "¿Es manual o automático?" es una pregunta, no una preferencia. Sin valor, la señal se ignora en vez de quedar fuera de catálogo.
function nombraVarias(valor, { valores, alias = {} }) {
  const frase = ` ${palabras(valor).join(' ')} `, dichas = (opciones) => opciones.filter((o) => frase.includes(` ${palabras(o).join(' ')} `));
  return new Set([...dichas(Object.keys(valores)), ...dichas(Object.keys(alias)).map((o) => alias[o])]).size > 1;
}

function limpiar({ senal, valor }, copia) {
  const tipo = tipoDe(senal, copia);
  if (tipo === 'familia' && nombraVarias(valor, copia.senales[senal].efecto)) return { senal };
  if (senal === 'modelo_mencionado') return { senal, valor: leerModelo(valor, copia) };
  if (tipo === 'tope') return { senal, valor: leerDinero(valor) };
  return ['igual', 'familia'].includes(tipo) ? { senal, valor } : { senal };
}

const esDeMarca = (x) => x.senal === 'marca_mencionada' || x.senal === 'modelo_mencionado';

// Revisa cada dato nuevo por separado. Solo "utiles" llega a la memoria.
function clasificar(nuevas, copia) {
  const validas = nuevas.filter((x) => esValida(x, copia.senales));
  const existentes = validas.filter((x) => enCatalogo([x], copia));
  const noDisponibles = validas.filter((x) => !existentes.includes(x));
  // Kia y Versa existen por separado, pero no hay un Kia Versa.
  const deMarca = existentes.filter(esDeMarca);
  const incompatibles = enCatalogo(deMarca, copia) ? [] : deMarca;
  const utiles = existentes.filter((x) => !incompatibles.includes(x));
  // Si pidió "Honda o Kia", Kia responde: solo se detiene cuando no queda ninguna alternativa.
  const sinAlternativa = noDisponibles.filter((x) => !existentes.some((y) => y.senal === x.senal));
  const buscado = [sinAlternativa.map((x) => x.valor).join(' o '), incompatibles.map((x) => x.valor).join(' ')].filter(Boolean).join(', ');
  const causas = [sinAlternativa.length && 'fuera_de_catalogo', incompatibles.length && 'marca_y_modelo_no_coinciden'].filter(Boolean);
  return { utiles, noDisponibles, ignoradas: nuevas.filter((x) => !validas.includes(x)), conflicto: causas.length ? { buscado, causas, precio_desde: null } : null };
}

// "¿Me dejan el Magnite en 250 mil?" llega como modelo + presupuesto. Si su presupuesto ya cubría ese modelo y la cifra nueva no, está regateando.
// Si de verdad bajó su presupuesto, lo dirá sin nombrar el modelo y entonces sí cuenta.
function quitarRegateo(previas, utiles, copia) {
  const cifra = utiles.find((x) => x.senal === 'presupuesto_maximo'), antes = previas.find((x) => x.senal === 'presupuesto_maximo');
  const modelos = utiles.filter((x) => x.senal === 'modelo_mencionado');
  if (!cifra || !antes || !modelos.length) return utiles;
  const desde = Math.min(...copia.versiones.filter((v) => enCatalogo(modelos, { ...copia, versiones: [v] })).map((v) => v.precio_descuento));
  return cifra.valor < desde && antes.valor >= desde ? utiles.filter((x) => x !== cifra) : utiles;
}

// Lo nuevo reemplaza a lo anterior de la misma señal. Marca y modelo van juntos: si lo nuevo no es compatible, lo anterior se quita.
function acumular(previas, utiles, descartar, copia) {
  const fuera = new Set([...descartar, ...utiles.map((x) => x.senal)]);
  const quedan = previas.filter((x) => !fuera.has(x.senal) && esValida(x, copia.senales) && enCatalogo([x], copia)); // el catálogo pudo cambiar
  const compatibles = enCatalogo([...quedan, ...utiles].filter(esDeMarca), copia);
  return [...(compatibles ? quedan : quedan.filter((x) => !esDeMarca(x))), ...utiles];
}

const paraElAgente = (v) => ({
  marca: v.marca, modelo: v.modelo, referencia: v.referencia, anio: v.anio, anio_por_confirmar: v.anio_origen !== 'Probado en ficha',
  precio: v.precio_descuento, precio_por_confirmar: v.precio_por_confirmar, excede_presupuesto: v.excede_presupuesto,
  motor: v.motor ?? null, transmision: v.transmision, combustible: v.combustible, hp: v.hp, torque_nm: v.torque_nm, color: v.color,
  ficha_url: v.ficha_url, // la foto no se envía: Alex a veces la mandaba sola, sin que se lo pidieran
});

export function crearConversar({ almacen, reloj = () => new Date() }) {
  return async function conversar({ senales = [], descartar = [], _metadata = {} }) {
    const { conversationId: conversacion, messageId: mensaje } = _metadata;
    const copia = await almacen.copia();
    const nuevas = senales.map((x) => limpiar(x, copia));
    const revision = clasificar(nuevas, copia);
    // El motor prioriza por modelo; la versión que dijo se recuerda aparte, para registrarla si compra.
    const dichas = senales.filter((x) => x.senal === 'modelo_mencionado').map((x) => leerVersion(x.valor, leerModelo(x.valor, copia), copia.versiones)?.clave).filter(Boolean);
    const pedido = huella([senales, descartar]);
    const sello = mensaje && huella(mensaje);

    for (let intento = 1; intento <= INTENTOS; intento++) {
      const { estado: guardado, version } = conversacion ? await almacen.leer(conversacion) : { estado: null, version: null };
      const ahora = reloj();
      const estado = guardado && ahora - Date.parse(guardado.ultima) < SESION_MS ? guardado : NUEVO;
      const ultimo = estado.turnos.at(-1);
      const repetido = mensaje ? estado.turnos.find((t) => t.mensaje === mensaje && t.pedido === pedido)
        : ultimo?.pedido === pedido && ahora - Date.parse(estado.ultima) < REPETICION_MS && ultimo;
      if (repetido) return repetido.respuesta;
      // Un mensaje viejo que Cortex repite se responde, pero ya no puede cambiar la conversación.
      const tardio = mensaje && estado.vistos.includes(sello) && estado.vistos.at(-1) !== sello;

      const decidir = (lista, preguntas_hechas) => priorizar({ senales: lista, preguntas_hechas, fecha: fechaMexico(ahora), perfil: estado.perfil ?? undefined }, copia);
      const vigentes = tardio ? estado.senales : acumular(estado.senales, quitarRegateo(estado.senales, revision.utiles, copia), descartar, copia);
      // Si Cortex repite el turno, la pregunta de este mismo mensaje no cuenta en su contra, pero sigue gastada.
      const previas = estado.preguntas.filter((m) => m !== sello);
      const sinPreguntar = revision.conflicto || (tardio && !estado.preguntas.includes(sello));
      const r = decidir(vigentes, sinPreguntar ? Infinity : previas.length);
      if (revision.conflicto) {
        // Se explica lo que no existe y se ofrece lo mejor de lo que ya había pedido.
        const { perfil } = decidir([...vigentes, ...nuevas], Infinity);
        Object.assign(r, { estado: 'conflicto', perfil, marca: null, margen: null, empatadas: [], razones: [], conflicto: revision.conflicto });
      }

      const respuesta = {
        estado: r.estado, perfil: r.perfil, marca: r.marca, pregunta: r.pregunta, versiones: r.versiones.map(paraElAgente),
        empata_con: r.empatadas, razones: r.razones,
        conflicto: r.conflicto && { buscado: r.conflicto.buscado, causas: r.conflicto.causas, precio_desde: r.conflicto.precio_desde },
        promociones: copia.estrategias.filter((e) => r.estrategias.includes(e.estrategia) && e.alcance !== 'Postventa').map((e) => e.mensaje),
        ignoradas: revision.ignoradas.map((x) => x.senal), no_disponible: revision.noDisponibles.map((x) => x.valor),
      };
      if (!conversacion || tardio) return respuesta;

      const conIntencion = [...vigentes, ...nuevas].some((x) => esValida(x, copia.senales) && !copia.senales[x.senal].efecto.ajeno_al_cliente);
      const siguiente = {
        ultima: ahora.toISOString(),
        senales: vigentes,
        versiones_dichas: [...new Set([...(estado.versiones_dichas ?? []), ...dichas])],
        preguntas: r.estado === 'preguntar' ? [...new Set([...estado.preguntas, sello ?? `sin-id-${estado.preguntas.length}`])] : estado.preguntas,
        perfil: estado.perfil ?? (conIntencion ? r.perfil : null),
        turnos: [...estado.turnos, { mensaje: mensaje ?? null, pedido, respuesta }].slice(-TURNOS_RECORDADOS),
        vistos: [...estado.vistos.filter((x) => x !== sello), ...(mensaje ? [sello] : [])].slice(-MENSAJES_RECORDADOS),
      };
      const decision = {
        id: `${conversacion}_${huella([mensaje ?? ahora.toISOString(), pedido])}`, conversacion, fecha: ahora.toISOString(), estado: r.estado, perfil: r.perfil, marca: r.marca,
        margen: r.margen, estrategias: r.estrategias, versiones: r.versiones.map((x) => x.clave), senales: [...vigentes, ...revision.noDisponibles], razones: r.razones, pesos_version: r.pesos_version, copia: copia.publicada,
      };
      if (await almacen.guardar(conversacion, siguiente, version, decision)) return respuesta;
      await new Promise((ok) => setTimeout(ok, 20 * intento * (1 + Math.random())));
    }
    throw new Error('Concurrencia: no se pudo guardar la conversación');
  };
}
