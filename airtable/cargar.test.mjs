// Corre cargar.mjs completo en una copia temporal, contra un Airtable falso en memoria. No usa red ni la cuenta real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const FALSO = `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const espera = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => espera(f, 0, ...a);
const archivo = process.env.BASE_FALSA;
const b = existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : { tablas: [], filas: {}, escrituras: 0, n: 0 };
const id = (p) => p + ++b.n;
globalThis.fetch = async (url, { method, body }) => {
  const [, meta, , t, , campos] = /\\/v0\\/(meta\\/bases)?\\/?([^/]+)\\/([^/?]+)(\\/([^/?]+)\\/fields)?/.exec(url), datos = body && JSON.parse(body);
  let r;
  if (method !== 'GET') b.escrituras++;
  if (method === 'PATCH' && process.env.FALLA) return { ok: false, status: 422, json: async () => ({ error: { message: 'No se acepta ' + process.env.FALLA } }) };
  if (method === 'GET') r = meta ? { tables: b.tablas } : { records: b.filas[t] ?? [] };
  else if (method === 'PATCH') {
    const llave = datos.performUpsert.fieldsToMergeOn[0], filas = (b.filas[t] ??= []);
    r = { records: datos.records.map(({ fields }) => {
      let f = filas.find((x) => x.fields[llave] === fields[llave]);
      if (!f) filas.push(f = { id: id('rec'), fields: {} });
      Object.assign(f.fields, fields);
      return f;
    }) };
  } else if (campos) b.tablas.find((x) => x.id === campos).fields.push(r = { id: id('fld'), ...datos });
  else b.tablas.push(r = { id: id('tbl'), name: datos.name, fields: datos.fields });
  writeFileSync(archivo, JSON.stringify(b));
  return { ok: true, status: 200, json: async () => structuredClone(r) };
};`;

function preparar(t) {
  const dir = mkdtempSync(join(tmpdir(), 'cargar-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const c of ['airtable', 'motor']) cpSync(join(raiz, c), join(dir, c), { recursive: true, filter: (o) => !/node_modules/.test(o) });
  mkdirSync(join(dir, 'infra'));
  writeFileSync(join(dir, 'falso.mjs'), FALSO);
  const archivo = join(dir, 'base.json');
  return {
    cuenta: (texto) => (texto === null ? rmSync(join(dir, 'infra/entorno.sh'), { force: true }) : writeFileSync(join(dir, 'infra/entorno.sh'), texto)),
    base: () => (existsSync(archivo) ? JSON.parse(readFileSync(archivo, 'utf8')) : null),
    guardar: (b) => writeFileSync(archivo, JSON.stringify(b)),
    correr: (args = [], env = {}) => {
      const r = spawnSync(process.execPath, ['--import', pathToFileURL(join(dir, 'falso.mjs')).href, 'airtable/cargar.mjs', ...args],
        { cwd: dir, encoding: 'utf8', timeout: 30000, env: { ...process.env, AIRTABLE_PAT: 'falso', AIRTABLE_BASE_ID: 'appFalsa', BASE_FALSA: archivo, ...env } });
      return { codigo: r.status, salida: r.stdout, error: r.stderr };
    },
  };
}
const asesores = (b) => b.filas[b.tablas.find((x) => x.name === 'Asesores').id];

test('sin una cuenta válida no llama a Airtable', (t) => {
  const p = preparar(t);
  const invalidas = [null, '', 'CUENTA=', 'CUENTA=sinarroba', 'CUENTA=a@example.com', 'CUENTA=a@EXAMPLE.COM', 'CUENTA=a@sub.Example.com', 'CUENTA=a..b@dominio.mx',
    'CUENTA=a@-dominio.mx', 'CUENTA="a@dominio.mx', 'CUENTA=a@dominio.mx basura', 'CUENTA=a@dominio.mx\nCUENTA=', 'CUENTA=a@dominio.mx\nreadonly CUENTA=',
    'CUENTA=a@dominio.invalid', `CUENTA=a@${'d'.repeat(64)}.mx`];
  for (const c of invalidas) {
    p.cuenta(c);
    const r = p.correr();
    assert.equal(r.codigo, 1, c);
    assert.equal(r.salida, '', c);
    assert.match(r.error, /CUENTA/.test(c) ? /^No es válida la CUENTA en infra\/entorno\.sh .*no se escribió nada/ : /^Falta CUENTA en infra\/entorno\.sh .*no se escribió nada/, c);
    assert.equal(p.base(), null, c);
  }
});

test('con una cuenta válida escribe un alias por asesor, y repetir no escribe nada', (t) => {
  for (const c of ['CUENTA=yo.mero@example.com.mx', 'CUENTA="yo.mero@example.com.mx"', "CUENTA='yo.mero@example.com.mx' # nota", 'PRUEBAS=x\r\nCUENTA=yo.mero@example.com.mx\r\n']) {
    const p = preparar(t);
    p.cuenta(c);
    const r = p.correr();
    assert.equal(r.codigo, 0, c + r.salida + r.error);
    assert.deepEqual(asesores(p.base()).map((f) => f.fields.correo).sort(), ['asesor1', 'asesor2', 'asesor3', 'ventas1', 'ventas2', 'ventas3'].map((n) => `yo.mero+${n}@example.com.mx`));
    const b = p.base(), fichas = b.filas[b.tablas.find((x) => x.name === 'Fichas').id], nueva = fichas.find((f) => f.fields.ficha_id === 'vw-virtus@2130b05a');
    assert.deepEqual(nueva.fields.reemplaza_a, [fichas.find((f) => f.fields.ficha_id === 'vw-virtus@5f72c8c8').id]);
    const { escrituras } = b;
    assert.equal(p.correr().codigo, 0);
    assert.equal(p.base().escrituras, escrituras);
  }
});

test('--verificar funciona sin cuenta, no escribe y no muestra correos', (t) => {
  const p = preparar(t);
  p.cuenta('CUENTA=yo.mero@dominio.mx');
  p.correr();
  const antes = p.base();
  p.cuenta(null);
  const r = p.correr(['--verificar']);
  assert.equal(r.codigo, 1);
  assert.match(r.salida, /DIFERENCIAS \(6\)/);
  assert.doesNotMatch(r.salida + r.error, /@/);
  assert.deepEqual(p.base(), antes);
});

test('ni los conflictos ni los errores de la API muestran correos', (t) => {
  const p = preparar(t);
  p.cuenta('CUENTA=yo.mero@dominio.mx');
  p.correr();
  const b = p.base();
  Object.assign(asesores(b)[0].fields, { correo: 'editado@dominio.mx', nombre: 'Ana ana@dominio.mx' });
  p.guardar(b);
  const conflicto = p.correr();
  assert.equal(conflicto.codigo, 1);
  assert.match(conflicto.salida, /EDITADOS A MANO, no se tocaron \(2\)/);
  assert.doesNotMatch(conflicto.salida + conflicto.error, /@/);
  assert.deepEqual(p.base(), b);
  // Un correo mal escrito tampoco se muestra, y el folio de una ficha sí se puede leer.
  const ficha = b.filas[b.tablas.find((x) => x.name === 'Fichas').id].find((f) => f.fields.ficha_id === 'vw-virtus@2130b05a');
  for (const correo of ['ana@empresa', 'ana@empresa,mx', 'info@пример.рф']) {
    asesores(b)[0].fields.correo = correo;
    ficha.fields.estado = 'Editado';
    p.guardar(b);
    for (const args of [[], ['--verificar']]) {
      const r = p.correr(args);
      assert.ok(!r.salida.includes(correo), correo);
      assert.match(r.salida, /Fichas\.vw-virtus@2130b05a\.estado: .*"Editado"/);
    }
  }
  delete asesores(b)[1].fields.correo;
  p.guardar(b);
  const falla = p.correr([], { FALLA: 'yo.mero+asesor2@dominio.mx' });
  assert.equal(falla.codigo, 1);
  assert.match(falla.error, /^No se completó: PATCH .*422.*\(correo oculto\)/);
  assert.doesNotMatch(falla.salida + falla.error, /@/);
});
