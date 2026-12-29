// Núcleo del motor de priorización por marca. Función pura: no lee red, archivos ni reloj.
// Entrada: { senales: [{ senal, valor?, confianza? }], preguntas_hechas, fecha: 'AAAA-MM-DD', perfil? }
//          perfil: el que salió en el primer mensaje; responder nuestras preguntas no lo cambia.
// Copia:   catálogo publicado { pesos, senales, versiones, marcas, estrategias } (ver publicar.mjs)
// Salida:  estado 'recomendar' | 'preguntar' | 'conflicto' | 'asesor', con marca, versiones, razones o pregunta.

const MAX_PREGUNTAS = 3;
const MAX_VERSIONES = 3;
const PERFILES = ['Novato', 'Tradicional', 'Técnico'];
const ORDEN_PREGUNTAS = ['Uso', 'Presupuesto', 'Carrocería', 'Técnico', 'Preferencia'];

const normal = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const redondear = (n) => Math.round(n * 1000) / 1000;
const buscarClave = (objeto, valor) => Object.keys(objeto ?? {}).find((k) => normal(k) === normal(valor));

export function esValida({ senal, valor }, diccionario) {
  if (!Object.hasOwn(diccionario, senal)) return false;
  const { tipo } = diccionario[senal].efecto;
  if (tipo === 'tope') return Number.isFinite(valor) && valor > 0;
  return ['igual', 'familia'].includes(tipo) ? normal(valor) !== '' : true;
}

function leerSenales(crudas, diccionario) {
  const validas = [], ignoradas = [];
  for (const cruda of crudas) {
    let { valor } = cruda;
    if (!esValida(cruda, diccionario)) { ignoradas.push(cruda.senal); continue; }
    const def = diccionario[cruda.senal];
    const alias = buscarClave(def.efecto.alias, valor);
    if (alias) valor = def.efecto.alias[alias];
    const confianza = cruda.confianza >= 0 && cruda.confianza <= 1 ? cruda.confianza : def.confianza;
    const senal = { nombre: cruda.senal, dimension: def.dimension, valor, confianza, ...def.efecto };
    // El cliente puede comparar marcas o modelos; en lo demás vale lo último que dijo.
    const previa = def.efecto.tipo === 'igual' ? -1 : validas.findIndex((x) => x.nombre === senal.nombre);
    if (previa >= 0) validas.splice(previa, 1);
    validas.push(senal);
  }
  return { validas, ignoradas };
}

// Qué tanto cumple una versión con una señal, de 0 a 1.
function cumple(senal, version, maximos) {
  const dato = version[senal.campo];
  switch (senal.tipo) {
    case 'igual': return normal(dato) === normal(senal.valor) ? 1 : 0;
    case 'familia': return (senal.valores[buscarClave(senal.valores, senal.valor)] ?? []).includes(dato) ? 1 : 0;
    case 'tabla': return senal.valores[dato] ?? 0;
    case 'tope': return dato <= senal.valor ? 1 : dato <= senal.valor * (1 + (senal.holgura ?? 0)) ? 0.5 : 0;
    case 'mayor': return maximos[senal.campo] ? dato / maximos[senal.campo] : 0;
    default: throw new Error(`Tipo de efecto desconocido: ${senal.tipo}`);
  }
}

// Varias menciones de la misma señal (dos marcas) son alternativas: basta cumplir una.
const pasaFiltros = (version, filtros) => [...new Set(filtros.map((f) => f.nombre))]
  .every((nombre) => filtros.filter((f) => f.nombre === nombre).some((f) => cumple(f, version, {}) > 0));

// ¿Alguna versión cumple a la vez con todas estas señales? Solo cuentan las que filtran.
export function enCatalogo(senales, copia) {
  const filtros = leerSenales(senales, copia.senales).validas.filter((x) => x.filtro && x.tipo !== 'tope');
  return copia.versiones.some((v) => pasaFiltros(v, filtros));
}

function puntuar(version, senales, pesos, maximos) {
  const dimensiones = {};
  for (const x of senales) (dimensiones[x.dimension] ??= []).push(x);
  let suma = 0, total = 0;
  for (const [dimension, grupo] of Object.entries(dimensiones)) {
    const confianza = grupo.reduce((a, x) => a + x.confianza, 0) / grupo.length;
    const logro = grupo.reduce((a, x) => a + x.confianza * cumple(x, version, maximos), 0) / (confianza * grupo.length || 1);
    const peso = (pesos[dimension] ?? 0) * confianza;
    suma += peso * logro;
    total += peso;
  }
  return total ? suma / total : 0;
}

function ordenar(versiones, senales, pesos) {
  const maximos = {};
  for (const x of senales) if (x.tipo === 'mayor') maximos[x.campo] = Math.max(0, ...versiones.map((v) => v[x.campo]));
  return versiones.map((v) => ({ ...v, puntaje: redondear(puntuar(v, senales, pesos, maximos)) }))
    .sort((a, b) => b.puntaje - a.puntaje || a.precio_descuento - b.precio_descuento || a.clave.localeCompare(b.clave));
}

// La mejor pregunta es la que más divide a las versiones empatadas (entropía).
function elegirPregunta(versiones, senales, diccionario) {
  const resueltas = new Set(senales.filter((x) => !x.ajeno_al_cliente).map((x) => x.dimension));
  let mejor = null;
  for (const dimension of ORDEN_PREGUNTAS) {
    if (resueltas.has(dimension)) continue;
    const def = Object.values(diccionario).find((d) => d.dimension === dimension && d.pregunta);
    if (!def) continue;
    const { tipo, campo, valores } = def.efecto;
    const grupos = {};
    for (const v of versiones) {
      const g = tipo === 'tope' ? Math.floor(v[campo] / 100000) : tipo === 'familia' ? Object.keys(valores).find((k) => valores[k].includes(v[campo])) : v[campo];
      grupos[g] = (grupos[g] ?? 0) + 1;
    }
    const valor = -Object.values(grupos).reduce((a, n) => a + (n / versiones.length) * Math.log2(n / versiones.length), 0);
    if (valor > (mejor?.valor ?? 0) + 1e-9) mejor = { valor, pregunta: def.pregunta };
  }
  return mejor?.pregunta ?? null;
}

const describir = (x, version) => `${x.nombre}${x.valor === undefined ? '' : ` = ${x.valor}`}: ${x.campo} ${version[x.campo]}`;

export function priorizar(entrada, copia) {
  const { pesos, umbral_empate: umbral, version: pesosVersion } = copia.pesos;
  const { validas, ignoradas } = leerSenales(entrada.senales, copia.senales);
  const propias = validas.filter((x) => !x.ajeno_al_cliente);
  const dimensiones = new Set(propias.map((x) => x.dimension));
  const perfil = PERFILES.includes(entrada.perfil) ? entrada.perfil : dimensiones.has('Técnico') ? 'Técnico'
    : ['Marca', 'Presupuesto', 'Carrocería', 'Preferencia'].some((d) => dimensiones.has(d)) ? 'Tradicional' : 'Novato';
  const vigentes = copia.estrategias.filter((e) => (!e.desde || e.desde <= entrada.fecha) && (!e.hasta || entrada.fecha <= e.hasta));
  const puedePreguntar = (entrada.preguntas_hechas ?? 0) < MAX_PREGUNTAS;

  const tope = validas.find((x) => x.tipo === 'tope');
  const salida = (estado, { versiones = [], ...extra }) => ({
    estado, perfil, marca: null, margen: null, empatadas: [], razones: [], pregunta: null, conflicto: null,
    versiones: versiones.map((v) => ({ ...v, excede_presupuesto: Boolean(tope && v[tope.campo] > tope.valor) })),
    estrategias: vigentes.filter((e) => !e.marca || e.marca === extra.marca).map((e) => e.estrategia), ignoradas, pesos_version: pesosVersion, ...extra,
  });

  if (!validas.length) {
    const pregunta = puedePreguntar ? Object.values(copia.senales).find((d) => d.dimension === 'Uso' && d.pregunta)?.pregunta : null;
    return salida(pregunta ? 'preguntar' : 'asesor', { pregunta });
  }

  const filtros = validas.filter((x) => x.filtro);
  const candidatas = copia.versiones.filter((v) => pasaFiltros(v, filtros));
  if (!candidatas.length) return salida('conflicto', explicarConflicto(copia.versiones, validas, filtros, pesos));

  const lista = ordenar(candidatas, validas, pesos);
  const marcas = [...new Set(lista.map((v) => v.marca))].map((marca) => ({ marca, mejor: lista.find((v) => v.marca === marca) }));
  const margen = marcas.length > 1 ? redondear(marcas[0].mejor.puntaje - marcas[1].mejor.puntaje) : 1;
  const empatadas = marcas.filter((m) => redondear(marcas[0].mejor.puntaje - m.mejor.puntaje) < umbral);

  if (empatadas.length > 1 && puedePreguntar) {
    const nombres = empatadas.map((m) => m.marca);
    const pregunta = elegirPregunta(lista.filter((v) => nombres.includes(v.marca)), validas, copia.senales);
    if (pregunta) return salida('preguntar', { pregunta, margen });
  }

  // Las campañas solo desempatan: nunca entran al puntaje.
  const prioridad = (m) => Math.min(Infinity, ...vigentes.filter((e) => e.marca === m.marca).map((e) => e.prioridad ?? 99));
  const ganadora = empatadas.reduce((a, b) => (prioridad(b) < prioridad(a) ? b : a));
  const versiones = lista.filter((v) => v.marca === ganadora.marca).slice(0, MAX_VERSIONES);
  const razones = validas.filter((x) => cumple(x, versiones[0], { [x.campo]: versiones[0][x.campo] }) > 0).map((x) => describir(x, versiones[0]));
  const otras = empatadas.filter((m) => m !== ganadora).map((m) => m.marca);
  if (otras.length) {
    if (prioridad(ganadora) < Infinity) razones.push('Desempate por campaña vigente');
    else if (margen === 0) razones.push('Desempate por menor precio');
  }
  return salida('recomendar', { marca: ganadora.marca, margen, empatadas: otras, versiones, razones });
}

function explicarConflicto(todas, senales, filtros, pesos) {
  const nombres = [...new Set(filtros.map((f) => f.nombre))];
  const de = (nombre) => filtros.filter((f) => f.nombre === nombre);
  const inexistentes = nombres.filter((n) => filtros.find((f) => f.nombre === n).tipo !== 'tope' && !todas.some((v) => pasaFiltros(v, de(n))));
  const deMarca = nombres.filter((n) => de(n)[0].dimension === 'Marca');
  // Existen por separado, pero ninguna versión es de esa marca y ese modelo a la vez.
  const incompatibles = !inexistentes.length && deMarca.length > 1 && !todas.some((v) => pasaFiltros(v, deMarca.flatMap(de)));
  const objetivo = inexistentes.length ? inexistentes : deMarca;
  const versiones = inexistentes.length ? [] : todas.filter((v) => pasaFiltros(v, deMarca.flatMap(de)));
  const resto = nombres.filter((n) => !objetivo.includes(n));
  const culpables = resto.filter((n) => !versiones.some((v) => pasaFiltros(v, de(n))));
  const conservadas = senales.filter((x) => !objetivo.includes(x.nombre));
  const alternativas = conservadas.length ? ordenar(todas.filter((v) => pasaFiltros(v, conservadas.filter((x) => x.filtro))), conservadas, pesos) : [];
  return {
    conflicto: {
      buscado: objetivo.flatMap(de).map((f) => f.valor).join(incompatibles ? ' ' : ' o ') || null,
      causas: inexistentes.length ? ['fuera_de_catalogo'] : incompatibles ? ['marca_y_modelo_no_coinciden'] : culpables.length ? culpables : resto,
      senales: objetivo,
      precio_desde: versiones.length ? Math.min(...versiones.map((v) => v.precio_descuento)) : null,
    },
    versiones: alternativas.slice(0, MAX_VERSIONES),
  };
}
