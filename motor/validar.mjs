// Intenta refutar el motor con el catálogo publicado (motor/copia.json).
// Uso: node motor/validar.mjs
import { readFileSync } from 'node:fs';
import { crearConversar } from './conversar.mjs';
import { priorizar } from './priorizar.mjs';

const copia = JSON.parse(readFileSync(new URL('./copia.json', import.meta.url), 'utf8'));
const FECHA = '2026-12-27';
const correr = (senales, preguntas_hechas = 0, c = copia, perfil) => priorizar({ senales, preguntas_hechas, fecha: FECHA, perfil }, c);
const s = (senal, valor) => ({ senal, valor });

const CASOS = [
  ['Novato 1: "hola, quiero un carro"', [], 0],
  ['Novato 2: "un auto familiar"', [s('uso_familiar')], 1],
  ['Novato 3: "+ hasta 400 mil"', [s('uso_familiar'), s('presupuesto_maximo', 400000)], 2],
  ['Novato 4: "+ automático"', [s('uso_familiar'), s('presupuesto_maximo', 400000), s('transmision_deseada', 'automático')], 3],
  ['Tradicional: "un Mazda de máximo 400 mil"', [s('marca_mencionada', 'Mazda'), s('presupuesto_maximo', 400000)], 0],
  ['Tradicional: "Versa 2026"', [s('modelo_mencionado', 'versa'), s('anio_deseado', 2026)], 0],
  ['Técnico: "SUV automática, buen torque, 600 mil"', [s('carroceria_deseada', 'SUV'), s('transmision_deseada', 'Automática'), s('torque_alto'), s('presupuesto_maximo', 600000)], 0],
  ['Técnico: "pick-up diésel para la obra"', [s('carroceria_deseada', 'pick-up'), s('combustible_deseado', 'diesel'), s('uso_trabajo')], 0],
  ['Conflicto: "BMW de 300 mil"', [s('marca_mencionada', 'BMW'), s('presupuesto_maximo', 300000)], 0],
  ['Conflicto: "un Honda"', [s('marca_mencionada', 'Honda')], 0],
  ['Anuncio de Kia + "familiar"', [s('marca_de_anuncio', 'Kia'), s('uso_familiar')], 0],
];
for (const [nombre, senales, n] of CASOS) {
  const r = correr(senales, n, copia, nombre.split(/[ :]/)[0]);
  const autos = r.versiones.map((v) => `${v.marca} ${v.modelo} ${v.referencia} ${v.anio} $${v.precio_descuento.toLocaleString('en-US')}${v.precio_por_confirmar ? '*' : ''}${v.excede_presupuesto ? ' EXCEDE' : ''} (${v.puntaje})`).join(' / ');
  console.log(`${nombre}\n   ${r.perfil} -> ${r.estado.toUpperCase()} ${r.marca ?? ''} margen ${r.margen ?? '-'} ${r.pregunta ?? ''}${r.conflicto ? JSON.stringify(r.conflicto) : ''}${r.empatadas.length ? ` empata con ${r.empatadas.join(', ')}` : ''}${autos ? `\n   ${autos}` : ''}`);
}

// Generador repetible, para que una falla se pueda reproducir.
let semilla = 20261227;
const azar = () => { semilla = (semilla * 1664525 + 1013904223) % 4294967296; return semilla / 4294967296; };
const uno = (a) => a[Math.floor(azar() * a.length)];
const valores = {
  marca_mencionada: () => uno(copia.marcas), marca_de_anuncio: () => uno(copia.marcas), modelo_mencionado: () => uno(copia.versiones).modelo,
  presupuesto_maximo: () => Math.round(200000 + azar() * 1300000), carroceria_deseada: () => uno(Object.keys(copia.senales.carroceria_deseada.efecto.valores)),
  transmision_deseada: () => uno(['Manual', 'Automática']), combustible_deseado: () => uno(['Gasolina', 'Diésel', 'Híbrido']),
  color_deseado: () => uno(copia.versiones).color, anio_deseado: () => uno([2024, 2025, 2026]),
};
const azarosas = () => Object.keys(copia.senales).filter(() => azar() < 0.22).map((n) => s(n, valores[n]?.()));
const fallas = {}, estados = {};
const exigir = (regla, ok, detalle) => { if (!ok) (fallas[regla] ??= []).push(JSON.stringify(detalle)); };
const TOTAL = 20000;
for (let i = 0; i < TOTAL; i++) {
  const senales = azarosas(), n = Math.floor(azar() * 4);
  const valor = (nombre) => senales.find((x) => x.senal === nombre)?.valor;
  const campana = { estrategia: 'X', marca: uno(copia.marcas), prioridad: 1, desde: '2026-12-01', hasta: '2026-12-31' };
  const r = correr(senales, n), conCampana = correr(senales, n, { ...copia, estrategias: [campana] });
  estados[r.estado] = (estados[r.estado] ?? 0) + 1;
  exigir('máximo 3 versiones', r.versiones.length <= 3, senales);
  exigir('nunca supera el presupuesto en más de 5%', r.versiones.every((v) => !valor('presupuesto_maximo') || v.precio_descuento <= valor('presupuesto_maximo') * 1.05), senales);
  exigir('avisa si supera el presupuesto', r.versiones.every((v) => v.excede_presupuesto === (valor('presupuesto_maximo') < v.precio_descuento)), senales);
  exigir('no pregunta después de 3', n < 3 || r.estado !== 'preguntar', senales);
  exigir('solo autos del catálogo', r.versiones.every((v) => copia.versiones.some((c) => c.clave === v.clave && c.precio_descuento === v.precio_descuento)), senales);
  if (r.estado === 'recomendar') {
    exigir('una sola marca por recomendación', r.versiones.length > 0 && r.versiones.every((v) => v.marca === r.marca), senales);
    exigir('respeta la marca pedida', !valor('marca_mencionada') || r.marca === valor('marca_mencionada'), senales);
    exigir('respeta la transmisión pedida', r.versiones.every((v) => !valor('transmision_deseada') || v.transmision.startsWith('Manual') === (valor('transmision_deseada') === 'Manual')), senales);
    exigir('una campaña no vence a una marca mejor', r.margen < copia.pesos.umbral_empate || conCampana.marca === r.marca, { senales, campana });
  }
}
console.log(`\n${TOTAL} conversaciones aleatorias: ${JSON.stringify(estados)}`);
console.log(Object.keys(fallas).length ? Object.entries(fallas).map(([k, v]) => `REFUTADA "${k}": ${v.length} casos, ej. ${v[0]}`).join('\n') : 'Ninguna regla refutada');

// Conversaciones completas con memoria: el cliente cambia de opinión, dice cosas inválidas y Cortex repite mensajes viejos.
// "pedido" es el registro independiente de lo último que el cliente pidió y que sí existe en el catálogo.
const CHARLAS = 3000;
let turnos = 0;
for (let i = 0; i < CHARLAS; i++) {
  const docs = new Map();
  const almacen = {
    copia: async () => copia,
    leer: async (id) => structuredClone(docs.get(id)) ?? { estado: null, version: null },
    guardar: async (id, estado, version) => { docs.set(id, structuredClone({ estado, version: (version ?? 0) + 1 })); return true; },
  };
  const conversar = crearConversar({ almacen, reloj: () => new Date(`${FECHA}T18:00:00Z`) });
  const pedido = {}, enviados = [];
  const preguntas = new Set();
  for (let t = 0; t < 10; t++, turnos++) {
    const viejo = enviados.length > 1 && azar() < 0.2 ? uno(enviados.slice(0, -1)) : null;
    const cuerpo = viejo ?? { senales: [], descartar: [], _metadata: { conversationId: 'c', messageId: `m${t}` } };
    if (!viejo) {
      for (const nombre of ['marca_mencionada', 'presupuesto_maximo', 'transmision_deseada', 'carroceria_deseada', 'uso_familiar', 'potencia_alta'].filter(() => azar() < 0.3)) {
        const malo = azar() < 0.2, retira = !malo && azar() < 0.15;
        if (retira) { cuerpo.descartar.push(nombre); delete pedido[nombre]; continue; }
        const valor = malo ? uno(['Honda', 'Automátca', '400000,00', '']) : valores[nombre]?.();
        cuerpo.senales.push(s(nombre, valor));
        if (malo && azar() < 0.5 && nombre === 'marca_mencionada') { pedido[nombre] = uno(copia.marcas); cuerpo.senales.push(s(nombre, pedido[nombre])); }
        if (!malo) pedido[nombre] = valor;
      }
      enviados.push(cuerpo);
    }
    const r = await conversar(cuerpo);
    if (r.estado === 'preguntar') preguntas.add(cuerpo._metadata.messageId);
    if (viejo) continue;
    exigir('charla: máximo 3 preguntas', preguntas.size <= 3, enviados);
    exigir('charla: siempre hay respuesta útil', r.estado !== 'conflicto' || Boolean(r.conflicto.buscado || r.conflicto.causas.length), enviados);
    if (r.estado !== 'recomendar') continue;
    exigir('charla: respeta la última marca', !pedido.marca_mencionada || r.marca === pedido.marca_mencionada, enviados);
    exigir('charla: respeta el último presupuesto', !pedido.presupuesto_maximo || r.versiones.every((v) => v.precio <= pedido.presupuesto_maximo * 1.05), enviados);
    exigir('charla: respeta la última transmisión', !pedido.transmision_deseada || r.versiones.every((v) => v.transmision.startsWith('Manual') === (pedido.transmision_deseada === 'Manual')), enviados);
  }
}
const fallasCharla = Object.entries(fallas).filter(([k]) => k.startsWith('charla'));
console.log(`${CHARLAS} charlas con memoria (${turnos} turnos): ${fallasCharla.length ? fallasCharla.map(([k, v]) => `REFUTADA "${k}": ${v.length} casos, ej. ${v[0]}`).join('\n') : 'ninguna regla refutada'}`);

// Sensibilidad: cuánto cambia la marca si los pesos estuvieran mal hasta en 50%.
let cambios = 0, comparadas = 0;
for (let i = 0; i < 5000; i++) {
  const senales = azarosas(), base = correr(senales, 3);
  if (base.estado !== 'recomendar') continue;
  const pesos = Object.fromEntries(Object.entries(copia.pesos.pesos).map(([k, v]) => [k, v * (0.5 + azar())]));
  comparadas++;
  if (correr(senales, 3, { ...copia, pesos: { ...copia.pesos, pesos } }).marca !== base.marca) cambios++;
}
console.log(`Sensibilidad: con pesos alterados hasta 50%, la marca cambia en ${(100 * cambios / comparadas).toFixed(1)}% de ${comparadas} casos`);
process.exitCode = Object.keys(fallas).length ? 1 : 0;
