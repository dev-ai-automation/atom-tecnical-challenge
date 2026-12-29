import test from 'node:test';
import assert from 'node:assert/strict';
import { crearConversar, leerVersion } from './conversar.mjs';
import { crearServidor, seudonimo } from './servidor.mjs';

const v = (marca, modelo, carroceria, precio, hp) => ({ clave: `${marca}-${modelo}`, marca, modelo, referencia: 'Base', carroceria, precio_descuento: precio, precio_por_confirmar: false,
  transmision: 'CVT', combustible: 'Gasolina', hp, torque_nm: hp, color: 'Blanco', anio: 2025, anio_origen: 'Probado en ficha', ficha_url: 'https://x/f.pdf', imagen_url: 'https://x/f.jpg' });
const COPIA = {
  publicada: '2026-12-27T00:00:00Z', pesos: { version: 'v1', umbral_empate: 0.05, pesos: { Marca: 0.3, Presupuesto: 0.25, Uso: 0.2, Técnico: 0.1 } },
  marcas: ['Nissan', 'Mazda', 'BMW', 'Kia'],
  versiones: [v('Nissan', 'Magnite', 'SUV', 370000, 99), v('Mazda', 'CX-5', 'SUV', 579000, 188), v('BMW', 'Serie 3', 'Sedán', 1064000, 184), v('Kia', 'Sportage', 'SUV', 598000, 154)],
  senales: {
    marca_mencionada: { dimension: 'Marca', confianza: 1, pregunta: null, efecto: { tipo: 'igual', campo: 'marca', filtro: true } },
    modelo_mencionado: { dimension: 'Marca', confianza: 1, pregunta: null, efecto: { tipo: 'igual', campo: 'modelo', filtro: true } },
    marca_de_anuncio: { dimension: 'Marca', confianza: 0.5, pregunta: null, efecto: { tipo: 'igual', campo: 'marca', ajeno_al_cliente: true } },
    uso_familiar: { dimension: 'Uso', confianza: 0.6, pregunta: '¿Para qué lo usarías?', efecto: { tipo: 'tabla', campo: 'carroceria', valores: { SUV: 1, Sedán: 0.7 } } },
    transmision_deseada: { dimension: 'Técnico', confianza: 1, pregunta: null, efecto: { tipo: 'familia', campo: 'transmision', filtro: true, valores: { Automática: ['CVT'] } } },
    carroceria_deseada: { dimension: 'Carrocería', confianza: 1, pregunta: null, efecto: { tipo: 'familia', campo: 'carroceria', filtro: true, valores: { SUV: ['SUV'], Sedán: ['Sedán'] } } },
    presupuesto_maximo: { dimension: 'Presupuesto', confianza: 1, pregunta: '¿Cuál es tu presupuesto máximo?', efecto: { tipo: 'tope', campo: 'precio_descuento', holgura: 0.05, filtro: true } },
    potencia_alta: { dimension: 'Técnico', confianza: 1, pregunta: null, efecto: { tipo: 'mayor', campo: 'hp' } },
  },
  estrategias: [{ estrategia: 'Cortesía', marca: null, alcance: 'Ventas y postventa', mensaje: 'Diagnóstico sin costo', prioridad: 1, desde: '2026-12-26', hasta: '2027-01-31' }],
};
// Almacén en memoria con el mismo contrato que Firestore: guardar falla si otro escribió antes.
function memoria() {
  const docs = new Map(), decisiones = new Map();
  return {
    docs, decisiones, choques: 0,
    async copia() { return COPIA; },
    async leer(id) { return structuredClone(docs.get(id)) ?? { estado: null, version: null }; },
    async guardar(id, estado, version, decision) {
      if (this.choques > 0) { this.choques--; return false; }
      if ((docs.get(id)?.version ?? null) !== version) return false;
      docs.set(id, structuredClone({ estado, version: (version ?? 0) + 1 }));
      decisiones.set(decision.id, decision);
      return true;
    },
  };
}
const preparar = (reloj = () => new Date('2026-12-27T18:00:00Z')) => {
  const almacen = memoria(), conversar = crearConversar({ almacen, reloj });
  const decir = (mensaje, senales = [], extra = {}) => conversar({ senales, ...extra, _metadata: { conversationId: 'conv-1', messageId: mensaje } });
  return { almacen, conversar, decir };
};
const s = (senal, valor) => ({ senal, valor });

test('acumula las señales entre mensajes sin que Cortex las repita', async () => {
  const { decir } = preparar();
  assert.equal((await decir('m1', [s('uso_familiar')])).estado, 'preguntar');
  const r = await decir('m2', [s('presupuesto_maximo', 400000)]);
  assert.deepEqual([r.estado, r.marca, r.perfil], ['recomendar', 'Nissan', 'Novato']);
});
test('un saludo no fija el perfil; el primer mensaje con intención sí', async () => {
  const { decir } = preparar();
  await decir('m1');
  assert.equal((await decir('m2', [s('marca_mencionada', 'Mazda')])).perfil, 'Tradicional');
  assert.equal((await decir('m3', [s('potencia_alta')])).perfil, 'Tradicional');
});
test('un reintento con el mismo messageId devuelve lo mismo y no gasta otra pregunta', async () => {
  const { decir, almacen } = preparar();
  const primero = await decir('m1', [s('uso_familiar')]);
  const antes = JSON.stringify(almacen.docs.get('conv-1'));
  assert.deepEqual(await decir('m1', [s('uso_familiar')]), primero);
  assert.equal(JSON.stringify(almacen.docs.get('conv-1')), antes);
  assert.equal(almacen.decisiones.size, 1);
  await decir('m1', []);
  assert.equal(almacen.docs.get('conv-1').estado.preguntas.length, 1);
});
test('hace como máximo 3 preguntas en toda la conversación', async () => {
  const { decir } = preparar();
  const estados = [];
  for (const m of ['m1', 'm2', 'm3', 'm4']) estados.push((await decir(m)).estado);
  assert.deepEqual(estados, ['preguntar', 'preguntar', 'preguntar', 'asesor']);
});
test('cambiar de marca reemplaza la marca y el modelo anteriores', async () => {
  const { decir } = preparar();
  await decir('m1', [s('marca_mencionada', 'Mazda'), s('modelo_mencionado', 'CX-5')]);
  assert.equal((await decir('m2', [s('marca_mencionada', 'Kia')])).marca, 'Kia');
});
test('una marca que no vendemos no bloquea los mensajes siguientes', async () => {
  const { decir } = preparar();
  const r = await decir('m1', [s('marca_mencionada', 'Honda')]);
  assert.deepEqual([r.estado, r.conflicto.buscado], ['conflicto', 'Honda']);
  assert.equal((await decir('m2', [s('presupuesto_maximo', 400000)])).marca, 'Nissan');
});
test('descartar quita una señal que el cliente ya no quiere', async () => {
  const { decir } = preparar();
  assert.equal((await decir('m1', [s('marca_mencionada', 'BMW'), s('presupuesto_maximo', 400000)])).estado, 'conflicto');
  assert.equal((await decir('m2', [], { descartar: ['marca_mencionada'] })).marca, 'Nissan');
});
test('acepta el presupuesto como texto e informa lo que no entiende', async () => {
  const { decir } = preparar();
  assert.equal((await decir('m1', [s('presupuesto_maximo', '$400,000')])).marca, 'Nissan');
  assert.deepEqual((await decir('m2', [s('presupuesto_maximo', 'poquito'), s('inventada', 1)])).ignoradas, ['presupuesto_maximo', 'inventada']);
  assert.equal((await decir('m3')).marca, 'Nissan');
});
test('si otra solicitud escribió antes, reintenta; si persiste, falla sin perder datos', async () => {
  const { decir, almacen } = preparar();
  almacen.choques = 2;
  assert.equal((await decir('m1', [s('marca_mencionada', 'Mazda')])).marca, 'Mazda');
  almacen.choques = 99;
  await assert.rejects(decir('m2', [s('marca_mencionada', 'Kia')]), /concurrencia/i);
  almacen.choques = 0;
  assert.equal((await decir('m3')).marca, 'Mazda');
});
test('mensajes simultáneos no se pierden', async () => {
  const { decir, almacen } = preparar();
  await Promise.all([decir('m1', [s('uso_familiar')]), decir('m2', [s('presupuesto_maximo', 400000)])]);
  assert.deepEqual(almacen.docs.get('conv-1').estado.senales.map((x) => x.senal).sort(), ['presupuesto_maximo', 'uso_familiar']);
});
test('entrega solo lo que el agente puede decir, con las promociones vigentes', async () => {
  const { decir } = preparar();
  const r = await decir('m1', [s('marca_mencionada', 'Mazda')]);
  assert.deepEqual(r.promociones, ['Diagnóstico sin costo']);
  assert.deepEqual(Object.keys(r.versiones[0]).sort(), ['anio', 'anio_por_confirmar', 'color', 'combustible', 'excede_presupuesto', 'ficha_url', 'hp', 'marca', 'modelo', 'motor', 'precio', 'precio_por_confirmar', 'referencia', 'torque_nm', 'transmision'].sort());
});
test('la vigencia usa la fecha de Ciudad de México', async () => {
  const promos = async (hora) => (await preparar(() => new Date(hora)).decir('m1', [s('marca_mencionada', 'Mazda')])).promociones.length;
  assert.equal(await promos('2027-02-01T05:59:00Z'), 1); // 31 de enero, 23:59 en CDMX
  assert.equal(await promos('2027-02-01T06:00:00Z'), 0);
});
test('sin conversationId responde sin memoria', async () => {
  const { conversar, almacen } = preparar();
  assert.equal((await conversar({ senales: [s('marca_mencionada', 'Mazda')] })).marca, 'Mazda');
  assert.equal(almacen.docs.size, 0);
});

const LLAVE = 'llave-de-prueba';
async function conServidor(fn, conversar = async () => ({ estado: 'ok' })) {
  const registros = [];
  const servidor = crearServidor({ conversar, salud: async () => ({ pesos: 'v1' }), llave: LLAVE, registrar: (x) => registros.push(x) });
  await new Promise((r) => servidor.listen(0, r));
  const url = `http://127.0.0.1:${servidor.address().port}`;
  const enviar = (cuerpo, cabeceras = { 'x-motor-key': LLAVE }) => fetch(`${url}/v1/priorizar`, { method: 'POST', headers: cabeceras, body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) });
  try { await fn({ url, enviar, registros }); } finally { servidor.closeAllConnections(); servidor.close(); }
}
test('rechaza sin llave o con llave equivocada, sin ejecutar nada', async () => {
  let llamadas = 0;
  await conServidor(async ({ enviar }) => {
    assert.equal((await enviar({}, {})).status, 401);
    assert.equal((await enviar({}, { 'x-motor-key': 'otra' })).status, 401);
    assert.equal(llamadas, 0);
    assert.equal((await enviar({ senales: [] })).status, 200);
    assert.equal(llamadas, 1);
  }, async () => { llamadas++; return {}; });
});
test('no arranca sin llave configurada', () => {
  assert.throws(() => crearServidor({ conversar: async () => ({}), salud: async () => ({}), llave: '' }), /llave/i);
});
test('rechaza cuerpos inválidos o demasiado grandes', async () => {
  await conServidor(async ({ enviar }) => {
    for (const malo of ['{', '[]', { senales: [1] }, { senales: [{}] }, { senales: 5 }, { descartar: {} }, { senales: Array(21).fill(s('a')) }, { _metadata: { conversationId: '../x' } }]) {
      assert.equal((await enviar(malo)).status, 400, JSON.stringify(malo));
    }
    assert.equal((await enviar('x'.repeat(40000))).status, 413);
  });
});
test('un fallo interno responde 500 sin filtrar el detalle', async () => {
  await conServidor(async ({ enviar, registros }) => {
    const r = await enviar({ senales: [] });
    assert.equal(r.status, 500);
    assert.doesNotMatch(await r.text(), /secreto/);
    assert.match(registros.at(-1).error, /secreto/);
  }, async () => { throw new Error('detalle secreto'); });
});
test('_metadata nulo se atiende sin memoria', async () => {
  await conServidor(async ({ enviar }) => assert.equal((await enviar({ senales: [], _metadata: null })).status, 200));
});
test('salud es pública y otra ruta da 404', async () => {
  await conServidor(async ({ url }) => {
    assert.deepEqual(await (await fetch(`${url}/salud`)).json(), { pesos: 'v1' });
    assert.equal((await fetch(`${url}/otra`)).status, 404);
  });
});
test('ignora el salto de línea que deja la terminal al guardar la llave', async () => {
  const servidor = crearServidor({ conversar: async () => ({}), salud: async () => ({}), llave: `${LLAVE}\r\n`, registrar: () => {} });
  await new Promise((r) => servidor.listen(0, r));
  const r = await fetch(`http://127.0.0.1:${servidor.address().port}/v1/priorizar`, { method: 'POST', headers: { 'x-motor-key': LLAVE }, body: '{}' });
  servidor.closeAllConnections(); servidor.close();
  assert.equal(r.status, 200);
  assert.throws(() => crearServidor({ conversar: async () => ({}), salud: async () => ({}), llave: '\r\n' }), /llave/i);
});

// Hallazgos de la revisión independiente.
test('un reintento tardío no revierte lo que el cliente dijo después', async () => {
  const { decir } = preparar();
  await decir('1', [s('marca_mencionada', 'Kia')]);
  await decir('2', [s('marca_mencionada', 'BMW')]);
  for (const m of ['3', '4', '5', '6']) await decir(m);
  await decir('1', [s('marca_mencionada', 'Kia')]);
  await decir('1', [s('marca_mencionada', 'Nissan')]);
  assert.equal((await decir('7')).marca, 'BMW');
});
test('una segunda llamada del mismo mensaje no devuelve una pregunta gastada', async () => {
  const { decir } = preparar();
  for (const m of ['1', '2', '3']) await decir(m);
  await decir('3', [s('marca_mencionada', 'Kia')]);
  assert.notEqual((await decir('4', [], { descartar: ['marca_mencionada'] })).estado, 'preguntar');
});
test('retirar el modelo conserva la marca, y precisar el modelo también', async () => {
  const { decir } = preparar();
  await decir('1', [s('marca_mencionada', 'Mazda')]);
  await decir('2', [s('modelo_mencionado', 'cx5')]);
  const r = await decir('3', [s('presupuesto_maximo', 100000)], { descartar: ['modelo_mencionado'] });
  assert.deepEqual([r.estado, r.conflicto.buscado], ['conflicto', 'Mazda']);
});
test('pedir un modelo de otra marca reemplaza la marca', async () => {
  const { decir } = preparar();
  await decir('1', [s('marca_mencionada', 'Mazda')]);
  assert.equal((await decir('2', [s('modelo_mencionado', 'Sportage')])).marca, 'Kia');
});
test('algo que no vendemos no borra lo que el cliente ya había pedido', async () => {
  const { decir } = preparar();
  await decir('1', [s('marca_mencionada', 'Mazda'), s('presupuesto_maximo', 600000)]);
  const r = await decir('2', [s('marca_mencionada', 'Honda')]);
  assert.deepEqual([r.estado, r.conflicto.buscado, r.versiones.map((x) => x.marca)], ['conflicto', 'Honda', ['Mazda']]);
  assert.equal((await decir('3')).marca, 'Mazda');
});
test('marca y modelo que no coinciden se explican y no bloquean', async () => {
  const { decir } = preparar();
  const r = await decir('1', [s('marca_mencionada', 'Kia'), s('modelo_mencionado', 'Magnite'), s('presupuesto_maximo', 2000000)]);
  assert.deepEqual([r.estado, r.conflicto], ['conflicto', { buscado: 'Kia Magnite', causas: ['marca_y_modelo_no_coinciden'], precio_desde: null }]);
  assert.equal((await decir('2', [s('modelo_mencionado', 'Magnite')])).marca, 'Nissan');
});
test('un presupuesto ambiguo se ignora en lugar de inflarse', async () => {
  for (const malo of ['400000,00', '400.000', '4,00,000', '400 mil', '400', 400, '-400000', '1e6', true]) {
    const r = await preparar().decir('1', [s('marca_mencionada', 'Mazda'), s('presupuesto_maximo', malo)]);
    assert.deepEqual([r.ignoradas, r.versiones[0]?.excede_presupuesto], [['presupuesto_maximo'], false], String(malo));
  }
  for (const bueno of ['$600,000', '600000', '600,000.00', ' 600000 pesos', '600,000 MXN', 600000]) {
    assert.deepEqual((await preparar().decir('1', [s('presupuesto_maximo', bueno), s('marca_mencionada', 'Mazda')])).ignoradas, [], String(bueno));
  }
});
test('nombres de señal reservados por JavaScript se ignoran', async () => {
  const { decir } = preparar();
  const r = await decir('1', ['__proto__', 'constructor', 'toString'].map((n) => s(n, 'x')));
  assert.deepEqual([r.estado, r.ignoradas], ['preguntar', ['__proto__', 'constructor', 'toString']]);
});
test('no guarda valores que la señal no usa y rechaza valores enormes', async () => {
  const { decir, almacen } = preparar();
  await decir('1', [s('uso_familiar', 'texto que sobra')]);
  assert.deepEqual(almacen.docs.get('conv-1').estado.senales, [{ senal: 'uso_familiar' }]);
  await conServidor(async ({ enviar }) => {
    assert.equal((await enviar({ senales: [s('color_deseado', 'x'.repeat(121))] })).status, 400);
    assert.equal((await enviar({ senales: [s('x'.repeat(61))] })).status, 400);
    assert.equal((await enviar({ senales: [s('color_deseado', 'x'.repeat(120))] })).status, 200);
  });
});
test('los registros no copian la ruta que envía un desconocido', async () => {
  await conServidor(async ({ url, registros }) => {
    await fetch(`${url}/dato-privado?llave=dato-privado`);
    assert.doesNotMatch(JSON.stringify(registros), /dato-privado/);
  });
});
test('un reintento tardío no hace una pregunta que no se cuenta', async () => {
  const { decir } = preparar();
  await decir('1', [s('marca_mencionada', 'Kia')]);
  await decir('2', [], { descartar: ['marca_mencionada'] });
  assert.equal((await decir('3')).estado, 'preguntar');
  assert.notEqual((await decir('1', [s('marca_mencionada', 'BMW')])).estado, 'preguntar');
  assert.equal((await decir('4')).estado, 'preguntar');
});

// Hallazgos de la segunda revisión.
test('varios datos imposibles juntos se informan todos y no borran lo anterior', async () => {
  const { decir, almacen } = preparar();
  await decir('1', [s('marca_mencionada', 'Nissan'), s('modelo_mencionado', 'Magnite')]);
  const antes = almacen.docs.get('conv-1').estado.senales;
  const r = await decir('2', [s('marca_mencionada', 'Kia'), s('modelo_mencionado', 'CX-5'), s('transmision_deseada', 'Automátca')]);
  assert.deepEqual([r.estado, r.conflicto.causas, r.conflicto.buscado], ['conflicto', ['fuera_de_catalogo', 'marca_y_modelo_no_coinciden'], 'Automátca, Kia CX-5']);
  assert.deepEqual(almacen.docs.get('conv-1').estado.senales, antes);
  assert.equal((await decir('3')).marca, 'Nissan');
});
test('de "Honda o Kia" recomienda Kia, avisa que no hay Honda y no la guarda', async () => {
  const { decir, almacen } = preparar();
  const r = await decir('1', [s('marca_mencionada', 'Honda'), s('marca_mencionada', 'Kia')]);
  assert.deepEqual([r.estado, r.marca, r.no_disponible], ['recomendar', 'Kia', ['Honda']]);
  assert.deepEqual(almacen.docs.get('conv-1').estado.senales, [s('marca_mencionada', 'Kia')]);
  assert.deepEqual((await decir('2')).no_disponible, []);
});
test('pedir algo que no vendemos también fija el perfil', async () => {
  const { decir } = preparar();
  assert.equal((await decir('1', [s('marca_mencionada', 'Honda')])).perfil, 'Tradicional');
  assert.equal((await decir('2', [s('potencia_alta')])).perfil, 'Tradicional');
});
test('un valor que no es texto ni número se rechaza con 400', async () => {
  await conServidor(async ({ enviar }) => {
    for (const valor of [{ toString: null }, {}, [], true]) assert.equal((await enviar({ senales: [s('marca_mencionada', valor)] })).status, 400);
    assert.equal((await enviar({ senales: [s('uso_familiar', null)] })).status, 200);
  });
});

// Petición HTTP de Atom: el agente llena variables de texto y Atom solo identifica al cliente, sin messageId.
const atom = (senales, descartar = '') => ({ senales, descartar, _metadata: { conversationId: 'cliente-1' } });
async function conAtom(fn, reloj) {
  const almacen = memoria();
  await conServidor(async ({ enviar }) => fn(async (...x) => {
    const r = await enviar(atom(...x), { 'x-api-key': LLAVE });
    assert.equal(r.status, 200);
    return r.json();
  }, almacen, enviar), crearConversar({ almacen, reloj }));
}
const relojDe = (inicio) => { let ms = Date.parse(inicio); const r = () => new Date(ms); r.pasan = (segundos) => { ms += segundos * 1000; }; return r; };

test('acepta las señales como texto y la llave en X-Api-Key', async () => {
  const reloj = relojDe('2026-12-27T18:00:00Z');
  await conAtom(async (decir, almacen) => {
    const r = await decir('marca_mencionada=Kia; marca_mencionada = "Mazda" ;presupuesto_maximo: $590,000, uso_familiar\npotencia_alta=');
    assert.deepEqual([r.estado, r.marca, r.ignoradas], ['recomendar', 'Mazda', []]);
    assert.deepEqual(almacen.docs.get(seudonimo('cliente-1', LLAVE)).estado.senales.map((x) => x.senal), ['marca_mencionada', 'marca_mencionada', 'presupuesto_maximo', 'uso_familiar', 'potencia_alta']);
    reloj.pasan(90);
    assert.equal((await decir('', 'marca_mencionada, presupuesto_maximo')).perfil, r.perfil);
    assert.deepEqual(almacen.docs.get(seudonimo('cliente-1', LLAVE)).estado.senales.map((x) => x.senal), ['uso_familiar', 'potencia_alta']);
  }, reloj);
});
test('entiende los nombres cortos que manda el agente y no inventa los demás', async () => {
  await conAtom(async (decir, almacen) => {
    const r = await decir('tipo=SUV; marca=Mazda; presupuesto=600000; quiere_estrenar; uso=seguro y confiable');
    assert.deepEqual(r.ignoradas, ['quiere_estrenar', 'uso']);
    assert.deepEqual(almacen.docs.get(seudonimo('cliente-1', LLAVE)).estado.senales, [{ senal: 'carroceria_deseada', valor: 'SUV' }, { senal: 'marca_mencionada', valor: 'Mazda' }, { senal: 'presupuesto_maximo', valor: 600000 }]);
    await decir('Carrocería: Sedán', 'marca, presupuesto');
    assert.deepEqual(almacen.docs.get(seudonimo('cliente-1', LLAVE)).estado.senales, [{ senal: 'carroceria_deseada', valor: 'Sedán' }]);
  });
});
test('entiende uso=familia como uso_familiar y valores sin acento, y solo con un uso conocido', async () => {
  await conAtom(async (decir, almacen) => {
    const guardadas = () => almacen.docs.get(seudonimo('cliente-1', LLAVE)).estado.senales;
    assert.deepEqual((await decir('uso=familia; tipo=sedan; transmision=automatica')).ignoradas, []);
    assert.deepEqual(guardadas().map((x) => x.senal), ['uso_familiar', 'carroceria_deseada', 'transmision_deseada']);
    for (const nombre of ['tipo_auto', 'tipo_de_auto', 'tipo de carro', 'Tipo_Vehículo']) {
      assert.deepEqual((await decir(`${nombre}=SUV`)).ignoradas, [], nombre);
      assert.equal(guardadas().find((x) => x.senal === 'carroceria_deseada').valor, 'SUV', nombre);
      await decir('tipo=sedan');
    }
    assert.deepEqual((await decir('uso=elegante')).ignoradas, ['uso']);
    await decir('', 'uso_familiar, tipo, transmision');
    assert.deepEqual(guardadas(), []);
  });
});
test('una variable vacía o sin llenar equivale a no traer señales', async () => {
  for (const vacio of ['', '  ', 'null', 'ninguna', 'Ninguno', '{{senales}}', '[]']) {
    await conAtom(async (decir) => {
      const r = await decir(vacio, vacio);
      assert.deepEqual([r.estado, r.ignoradas], ['preguntar', []], vacio);
    });
  }
});
test('acepta la lista JSON dentro del texto y rechaza demasiadas señales', async () => {
  await conAtom(async (decir, _, enviar) => {
    assert.equal((await decir('[{"senal":"marca_mencionada","valor":"Mazda"}]')).marca, 'Mazda');
    assert.equal((await enviar(atom(Array(21).fill('uso_familiar').join(';')))).status, 400);
    assert.equal((await enviar(atom(`color_deseado=${'x'.repeat(121)}`))).status, 400);
    assert.equal((await enviar({ senales: '', _metadata: { conversationId: '/{phone}' } })).status, 400);
  });
});
test('el teléfono identifica la conversación sin guardarse ni registrarse', async () => {
  const almacen = memoria();
  await conServidor(async ({ enviar, registros }) => {
    const decir = async (conversationId, senales) => (await enviar({ senales, _metadata: { conversationId } }));
    await decir('+52 55 1234 5678', 'marca_mencionada=Mazda');
    assert.equal((await (await decir('+52 (55) 12345678', 'uso_familiar')).json()).marca, 'Mazda'); // mismo número, otro formato
    assert.notEqual((await (await decir('+52 55 1234 5679', 'uso_familiar')).json()).marca, 'Mazda');
    assert.equal(almacen.docs.size, 2);
    for (const vacio of ['', '  ', 'null']) assert.equal((await decir(vacio, 'uso_familiar')).status, 200); // chat sin teléfono: responde sin memoria
    assert.equal(almacen.docs.size, 2);
    assert.match(registros.at(-1).aviso, /sin memoria/);
    assert.doesNotMatch(JSON.stringify([...almacen.docs]) + JSON.stringify(registros), /1234\s?567/);
  }, crearConversar({ almacen }));
  assert.notEqual(seudonimo('+525512345678', 'a'), seudonimo('+525512345678', 'b')); // sin la llave no se puede reconstruir
});
test('sin messageId, la misma solicitud repetida en un minuto no gasta otra pregunta', async () => {
  const reloj = relojDe('2026-12-27T18:00:00Z');
  await conAtom(async (decir, almacen) => {
    const primera = await decir('uso_familiar');
    reloj.pasan(59);
    assert.deepEqual(await decir('uso_familiar'), primera);
    assert.equal(almacen.docs.get(seudonimo('cliente-1', LLAVE)).estado.preguntas.length, 1);
    reloj.pasan(2);
    await decir('uso_familiar');
    assert.equal(almacen.docs.get(seudonimo('cliente-1', LLAVE)).estado.preguntas.length, 2);
  }, reloj);
});
test('tras 24 horas sin actividad la conversación empieza de cero', async () => {
  const reloj = relojDe('2026-12-27T18:00:00Z');
  await conAtom(async (decir) => {
    await decir('marca_mencionada=Mazda');
    reloj.pasan(86_399);
    assert.equal((await decir('')).marca, 'Mazda');
    reloj.pasan(86_400);
    const r = await decir('');
    assert.deepEqual([r.estado, r.marca, r.perfil], ['preguntar', null, 'Novato']);
  }, reloj);
});

test('el modelo puede venir con su marca, versión o transmisión; lo que no existe sigue fuera de catálogo', async () => {
  for (const valor of ['Magnite Base', 'Nissan Magnite', 'magnite base automático', 'Magnite 2025', 'CX5 Base', 'BMW Serie 3 sedán']) {
    const r = await preparar().decir('1', [s('modelo_mencionado', valor)]);
    assert.deepEqual([r.estado, r.conflicto, r.no_disponible], ['recomendar', null, []], valor);
  }
  for (const valor of ['Magnite Rubicon', 'CX-50', 'Kia Magnite', 'Serie 5', 'Magnite 2019']) {
    const r = await preparar().decir('1', [s('modelo_mencionado', valor)]);
    assert.deepEqual([r.estado, r.conflicto.causas, r.no_disponible], ['conflicto', ['fuera_de_catalogo'], [valor]], valor);
  }
});

test('la versión enviada aparte se une a su modelo', async () => {
  const servidor = crearServidor({ conversar: crearConversar({ almacen: memoria() }), salud: async () => ({}), llave: 'k', registrar: () => {} });
  await new Promise((ok) => servidor.listen(0, ok));
  const pedir = async (senales) => (await fetch(`http://127.0.0.1:${servidor.address().port}/v1/priorizar`, { method: 'POST', headers: { 'X-Api-Key': 'k' }, body: JSON.stringify({ senales }) })).json();
  try {
    for (const nombre of ['referencia', 'version', 'versión']) {
      const r = await pedir(`marca=Nissan; modelo=Magnite; ${nombre}=Base`);
      assert.deepEqual([r.estado, r.ignoradas, r.versiones[0].modelo], ['recomendar', [], 'Magnite'], nombre);
    }
    assert.deepEqual((await pedir('modelo=Magnite; referencia=Rubicon')).no_disponible, ['Magnite Rubicon']);
    assert.deepEqual((await pedir('referencia=Base')).ignoradas, ['referencia']);
  } finally { servidor.closeAllConnections(); servidor.close(); }
});

test('el precio que el cliente pide que le respeten no es su presupuesto: no filtra, no se recuerda y no pide aclaración', async () => {
  const almacen = memoria(), servidor = crearServidor({ conversar: crearConversar({ almacen }), salud: async () => ({}), llave: 'k', registrar: () => {} });
  await new Promise((ok) => servidor.listen(0, ok));
  const pedir = async (senales) => (await fetch(`http://127.0.0.1:${servidor.address().port}/v1/priorizar`, { method: 'POST', headers: { 'X-Api-Key': 'k' }, body: JSON.stringify({ senales, _metadata: { conversationId: 'c' } }) })).json();
  try {
    await pedir('marca=Nissan; presupuesto=450000');
    for (const senales of ['modelo=Magnite Base; precio_pedido=250000', 'precio_pedido=$250,000', 'precio pedido: 250 mil', 'modelo=Magnite Base; quiere_prueba_manejo=true', 'prueba_de_manejo=sí', 'test drive: sí']) {
      const r = await pedir(senales);
      assert.deepEqual([r.estado, r.conflicto, r.ignoradas, r.versiones.map((x) => x.modelo)], ['recomendar', null, [], ['Magnite']], senales);
    }
    const [{ estado }] = almacen.docs.values();
    assert.deepEqual(estado.senales.map((x) => [x.senal, x.valor]), [['marca_mencionada', 'Nissan'], ['presupuesto_maximo', 450000], ['modelo_mencionado', 'Magnite']]);
    assert.equal((await pedir('presupuesto=250000')).conflicto.causas[0], 'presupuesto_maximo'); // si de verdad baja su presupuesto, sí cuenta
  } finally { servidor.closeAllConnections(); servidor.close(); }
});

test('una cifra menor junto a un modelo que sí podía pagar es regateo, no un presupuesto nuevo', async () => {
  const { almacen, decir } = preparar();
  const presupuesto = () => almacen.docs.get('conv-1').estado.senales.find((x) => x.senal === 'presupuesto_maximo')?.valor;
  await decir('1', [s('marca_mencionada', 'Nissan'), s('presupuesto_maximo', '450000')]);
  let r = await decir('2', [s('marca_mencionada', 'Nissan'), s('modelo_mencionado', 'Magnite Base'), s('presupuesto_maximo', '250000')]);
  assert.deepEqual([r.estado, r.conflicto, r.versiones[0].modelo, r.versiones[0].excede_presupuesto, presupuesto()], ['recomendar', null, 'Magnite', false, 450000]);
  r = await decir('3', []);
  assert.deepEqual([r.estado, presupuesto()], ['recomendar', 450000]);
  r = await decir('4', [s('presupuesto_maximo', '250000')]); // "solo tengo 250 mil"
  assert.deepEqual([r.estado, r.conflicto.causas, presupuesto()], ['conflicto', ['presupuesto_maximo'], 250000]);
});
test('la cifra junto al modelo sí es presupuesto si es la primera, si sube, si alcanza o si antes tampoco alcanzaba', async () => {
  for (const [antes, ahora] of [[null, 250000], [450000, 500000], [450000, 380000], [300000, 250000]]) {
    const { almacen, decir } = preparar();
    if (antes) await decir('1', [s('presupuesto_maximo', antes)]);
    await decir('2', [s('modelo_mencionado', 'Magnite'), s('presupuesto_maximo', ahora)]);
    assert.equal(almacen.docs.get('conv-1').estado.senales.find((x) => x.senal === 'presupuesto_maximo').valor, ahora, `${antes} -> ${ahora}`);
  }
});

test('recuerda las versiones por las que preguntó, sin cambiar lo que recomienda', async () => {
  const { readFileSync } = await import('node:fs');
  const copia = JSON.parse(readFileSync(new URL('./copia.json', import.meta.url), 'utf8')), guardados = new Map();
  const almacen = { copia: async () => copia, leer: async (id) => guardados.get(id) ?? { estado: null, version: null }, guardar: async (id, estado) => { guardados.set(id, { estado: structuredClone(estado), version: '1' }); return true; } };
  const decir = (...valores) => crearConversar({ almacen })({ senales: valores.map((valor) => ({ senal: 'modelo_mencionado', valor })), _metadata: { conversationId: 'c' } });
  const dichas = () => guardados.get('c').estado.versiones_dichas.map((k) => { const v = copia.versiones.find((x) => x.clave === k); return `${v.modelo} ${v.referencia}`; });
  await decir('Magnite Advance'); assert.deepEqual(dichas(), ['Magnite Advance MT']);
  await decir('Magnite'); assert.deepEqual(dichas(), ['Magnite Advance MT']);
  await decir('Magnite Exclusive'); assert.deepEqual(dichas(), ['Magnite Advance MT', 'Magnite Exclusive CVT']);
  for (const v of copia.versiones) assert.equal(leerVersion(`${v.marca} ${v.modelo} ${v.referencia}`, v.modelo, copia.versiones.filter((x) => x.marca === v.marca))?.clave, v.clave, v.clave);
});
// Con el catálogo publicado: el Magnite viene en manual (Advance MT) y automático (Exclusive CVT).
const conCatalogo = async () => {
  const { readFileSync } = await import('node:fs');
  const x = preparar(), copia = JSON.parse(readFileSync(new URL('./copia.json', import.meta.url), 'utf8'));
  x.almacen.copia = async () => copia;
  return x;
};
test('una pregunta que nombra varias opciones no es una preferencia ni un conflicto', async () => {
  const { decir, almacen } = await conCatalogo();
  await decir('m1', [s('modelo_mencionado', 'Magnite Advance')]);
  for (const [i, valor] of ['manual o automatico', '¿Manual o automática?', 'Estándar/Automático'].entries()) {
    const r = await decir(`p${i}`, [s('transmision_deseada', valor)]);
    assert.deepEqual([r.estado, r.conflicto, r.ignoradas, r.no_disponible, r.versiones.map((x) => x.referencia)], ['recomendar', null, ['transmision_deseada'], [], ['Advance MT', 'Exclusive CVT']], valor);
  }
  assert.deepEqual(almacen.docs.get('conv-1').estado.senales.map((x) => x.senal), ['modelo_mencionado']);
  const c = await (await conCatalogo()).decir('m1', [s('carroceria_deseada', 'SUV o sedán')]);
  assert.deepEqual([c.estado, c.ignoradas], ['preguntar', ['carroceria_deseada']]);
});
test('la pregunta no borra la preferencia que ya había dicho', async () => {
  const { decir } = await conCatalogo();
  await decir('m1', [s('modelo_mencionado', 'Magnite'), s('transmision_deseada', 'Automático')]);
  const r = await decir('m2', [s('transmision_deseada', 'manual o automatico')]);
  assert.deepEqual(r.versiones.map((x) => x.referencia), ['Exclusive CVT']);
});
test('una sola opción sigue filtrando y una desconocida sigue fuera de catálogo', async () => {
  for (const valor of ['Manual', 'Estándar']) {
    const r = await (await conCatalogo()).decir('m1', [s('modelo_mencionado', 'Magnite'), s('transmision_deseada', valor)]);
    assert.deepEqual([r.ignoradas, r.versiones.map((x) => x.referencia)], [[], ['Advance MT']], valor);
  }
  assert.equal((await (await conCatalogo()).decir('m1', [s('transmision_deseada', 'Automátca')])).estado, 'conflicto');
});
