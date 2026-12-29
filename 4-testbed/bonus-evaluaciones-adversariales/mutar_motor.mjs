// Pruebas de mutación del motor: rompe una regla de negocio a la vez y revisa si las pruebas lo detectan.
// Trabaja en una copia temporal; nunca cambia motor/. Uso: node 4-testbed/bonus-evaluaciones-adversariales/mutar_motor.mjs
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MOTOR = fileURLToPath(new URL('../../motor/', import.meta.url));

// [regla que se rompe, archivo, texto original, texto cambiado]
const MUTANTES = [
  ['Permitir una cuarta pregunta', 'priorizar.mjs', 'const MAX_PREGUNTAS = 3;', 'const MAX_PREGUNTAS = 4;'],
  ['Recomendar autos fuera de los filtros del cliente', 'priorizar.mjs', 'copia.versiones.filter((v) => pasaFiltros(v, filtros));', 'copia.versiones;'],
  ['Poner primero la opción más cara en un empate', 'priorizar.mjs', 'a.precio_descuento - b.precio_descuento', 'b.precio_descuento - a.precio_descuento'],
  ['Tratar el regateo como presupuesto', 'conversar.mjs', 'return cifra.valor < desde && antes.valor >= desde ? utiles.filter((x) => x !== cifra) : utiles;', 'return utiles;'],
  ['Tratar "¿manual o automático?" como preferencia', 'conversar.mjs', "if (tipo === 'familia' && nombraVarias(valor, copia.senales[senal].efecto)) return { senal };", ''],
  ['Aceptar gmial.com como correo válido', 'contacto.mjs', "'gmial.com', ", ''],
  ['Guardar el teléfono sin +52', 'contacto.mjs', '`+52${mexicano}`', 'mexicano'],
  ['Registrar una venta sin los datos obligatorios', 'ventas.mjs', 'if (faltan.length) return', 'if (false) return'],
  ['Asignar un especialista de otra marca', 'ventas.mjs', ' && a.marcas?.includes(marca)', ''],
  ['Duplicar la oportunidad si el cliente repite', 'ventas.mjs', 'if (abierta) {', 'if (false) {'],
  ['Adivinar la versión cuando se ofrecieron varias', 'ventas.mjs', 'suyas.length === 1 ?', 'suyas.length ?'],
  ['Aceptar un RFC genérico en taller', 'taller.mjs', "if (GENERICOS.includes(rfc)) return { motivo: 'generico' };", ''],
  ['Dar por vigente una garantía pasada de kilometraje', 'taller.mjs', ' || (km !== null && km > plan.garantia_km)', ''],
  ['Dar por vigente una garantía sin conocer el kilometraje', 'taller.mjs', "km === null ? 'Por confirmar' : 'Vigente'", "'Vigente'"],
  ['Asignar siempre al mismo asesor de taller', 'taller.mjs', 'activos.find((a) => a.orden > ultimo) ?? activos[0]', 'activos[0]'],
];

const carpeta = mkdtempSync(join(tmpdir(), 'mutantes-'));
const probar = () => {
  const pruebas = readdirSync(carpeta).filter((f) => f.endsWith('.test.mjs'));
  const r = spawnSync(process.execPath, ['--test', '--test-timeout=8000', ...pruebas], { cwd: carpeta, encoding: 'utf8' });
  return { pasa: r.status === 0, fallas: Number(/fail (\d+)/.exec(r.stdout)?.[1] ?? 0) };
};

let vivos = 0;
try {
  cpSync(MOTOR, carpeta, { recursive: true });
  if (!probar().pasa) throw new Error('Las pruebas deben pasar antes de mutar');
  console.log('| # | Regla que se rompió | Resultado | Pruebas que fallaron |\n|---|---|---|---|');
  for (const [i, [regla, archivo, antes, despues]] of MUTANTES.entries()) {
    const ruta = join(carpeta, archivo), original = readFileSync(ruta, 'utf8');
    if (original.split(antes).length !== 2) throw new Error(`El texto a mutar debe aparecer una sola vez en ${archivo}: ${antes}`);
    writeFileSync(ruta, original.replace(antes, () => despues));
    const { pasa, fallas } = probar();
    writeFileSync(ruta, original);
    if (pasa) vivos++;
    console.log(`| ${i + 1} | ${regla} | ${pasa ? 'No detectada' : 'Detectada'} | ${fallas} |`);
  }
} finally { rmSync(carpeta, { recursive: true, force: true }); }
console.log(`\n${MUTANTES.length - vivos} de ${MUTANTES.length} mutaciones detectadas`);
process.exitCode = vivos ? 1 : 0;
