// Comprueba que las cifras de 4-testbed/README.md salen de los JSON exportados por Atom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

test('los puntajes publicados coinciden con las conversaciones exportadas', () => {
  const raiz = new URL('./evaluaciones/', import.meta.url);
  const reporte = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
  const carpetas = readdirSync(raiz, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  let conversaciones = 0, perfectas = 0, conHallazgo = 0;
  assert.equal(carpetas.length, 16);
  for (const carpeta of carpetas) {
    const id = carpeta.split('-')[0];
    const fila = reporte.split('\n').find((l) => l.startsWith(`| [${id}]`));
    const puntajes = JSON.parse(readFileSync(new URL(`${carpeta}/evaluacion.json`, raiz), 'utf8')).conversations.map((c) => c.globalScore);
    conversaciones += puntajes.length;
    assert.equal(Number(fila.split('|')[3]), puntajes.reduce((a, b) => a + b, 0) / puntajes.length, id);
    if (puntajes.every((p) => p === 100)) { perfectas++; if (fila.includes('⚠')) conHallazgo++; }
  }
  assert.deepEqual([conversaciones, perfectas, conHallazgo], [90, 11, 8]);
});
