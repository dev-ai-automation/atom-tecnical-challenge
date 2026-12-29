import test from 'node:test';
import assert from 'node:assert/strict';
import { priorizar } from './priorizar.mjs';

const v = (marca, modelo, carroceria, precio, transmision, hp, extra = {}) => ({
  clave: `${marca}-${modelo}-${precio}`.toLowerCase(), marca, modelo, referencia: 'Base', carroceria, precio_descuento: precio,
  precio_por_confirmar: false, transmision, combustible: 'Gasolina', hp, torque_nm: hp, color: 'Blanco', anio: 2025, ...extra,
});
const uso = (valores) => ({ dimension: 'Uso', confianza: 0.6, pregunta: '¿Para qué lo usarías?', efecto: { tipo: 'tabla', campo: 'carroceria', valores } });
const copia = (cambios = {}) => ({
  pesos: { version: 'v1', umbral_empate: 0.05, pesos: { Marca: 0.3, Presupuesto: 0.25, Uso: 0.2, Carrocería: 0.1, Técnico: 0.1, Preferencia: 0.05 } },
  marcas: ['Nissan', 'Chevrolet', 'Mazda', 'BMW', 'VW'],
  versiones: [
    v('Nissan', 'Magnite', 'SUV', 370000, 'CVT', 99), v('Nissan', 'Versa', 'Sedán', 328000, 'Manual 5v', 118),
    v('Chevrolet', 'Tracker', 'SUV', 383000, 'Automática 6v', 130), v('Chevrolet', 'Onix', 'Sedán', 320000, 'Manual 5v', 101),
    v('Mazda', 'Mazda 3', 'Sedán', 379000, 'Automática 6v', 186, { precio_por_confirmar: true }), v('BMW', 'Serie 3', 'Sedán', 1064000, 'Auto 8v', 184),
    v('VW', 'Taos', 'SUV', 512000, 'Tiptronic 8v', 150),
  ],
  senales: {
    marca_mencionada: { dimension: 'Marca', confianza: 1, efecto: { tipo: 'igual', campo: 'marca', filtro: true, alias: { volkswagen: 'VW' } } },
    marca_de_anuncio: { dimension: 'Marca', confianza: 0.5, efecto: { tipo: 'igual', campo: 'marca', ajeno_al_cliente: true } },
    modelo_mencionado: { dimension: 'Marca', confianza: 1, efecto: { tipo: 'igual', campo: 'modelo', filtro: true } },
    uso_familiar: uso({ SUV: 1, Sedán: 0.7 }), uso_trabajo: uso({ 'Pick-up': 1 }),
    presupuesto_maximo: { dimension: 'Presupuesto', confianza: 1, pregunta: '¿Cuál es tu presupuesto máximo?', efecto: { tipo: 'tope', campo: 'precio_descuento', holgura: 0.05, filtro: true } },
    transmision_deseada: { dimension: 'Técnico', confianza: 1, pregunta: '¿Manual o automático?', efecto: { tipo: 'familia', campo: 'transmision', filtro: true, valores: { Manual: ['Manual 5v'], Automática: ['CVT', 'Automática 6v', 'Auto 8v', 'Tiptronic 8v'] } } },
    potencia_alta: { dimension: 'Técnico', confianza: 1, efecto: { tipo: 'mayor', campo: 'hp' } },
  },
  estrategias: [], ...cambios,
});
const s = (senal, valor, confianza) => ({ senal, valor, confianza });
const pedir = (senales, extra = {}) => ({ senales, preguntas_hechas: 0, fecha: '2026-12-27', ...extra });

test('sin señales pregunta por el uso y clasifica Novato', () => {
  const r = priorizar(pedir([]), copia());
  assert.deepEqual([r.estado, r.perfil, r.pregunta, r.marca], ['preguntar', 'Novato', '¿Para qué lo usarías?', null]);
});
test('"familiar" empata marcas: pregunta en lugar de recomendar', () => {
  const r = priorizar(pedir([s('uso_familiar')]), copia());
  assert.equal(r.estado, 'preguntar');
  assert.equal(r.margen, 0);
  assert.ok(['¿Cuál es tu presupuesto máximo?', '¿Manual o automático?'].includes(r.pregunta));
});
test('tras 3 preguntas recomienda aunque haya empate, con máximo 3 versiones', () => {
  const r = priorizar(pedir([s('uso_familiar')], { preguntas_hechas: 3 }), copia());
  assert.equal(r.estado, 'recomendar');
  assert.ok(r.marca && r.versiones.length >= 1 && r.versiones.length <= 3);
});
test('marca y presupuesto: perfil Tradicional y gana la marca pedida', () => {
  const r = priorizar(pedir([s('marca_mencionada', 'mazda'), s('presupuesto_maximo', 400000)]), copia());
  assert.deepEqual([r.estado, r.perfil, r.marca], ['recomendar', 'Tradicional', 'Mazda']);
  assert.equal(r.versiones[0].precio_por_confirmar, true);
});
test('un dato técnico clasifica Técnico y la transmisión filtra', () => {
  const senales = [s('transmision_deseada', 'automatica'), s('potencia_alta')];
  assert.equal(priorizar(pedir(senales), copia()).estado, 'preguntar'); // 186 hp contra 184 hp: empate
  const r = priorizar(pedir(senales, { preguntas_hechas: 3 }), copia());
  assert.equal(r.perfil, 'Técnico');
  assert.equal(r.marca, 'Mazda');
  assert.ok(r.versiones.every((x) => x.transmision !== 'Manual 5v'));
});
test('presupuesto: acepta hasta 5% arriba y excluye lo que lo supera', () => {
  const claves = (tope) => priorizar(pedir([s('marca_mencionada', 'Mazda'), s('presupuesto_maximo', tope)]), copia());
  assert.equal(claves(379000 / 1.05).estado, 'recomendar');
  assert.equal(claves(379000 / 1.05 - 1).estado, 'conflicto');
});
test('BMW con 300 mil: explica el conflicto con el precio más bajo', () => {
  const r = priorizar(pedir([s('marca_mencionada', 'BMW'), s('presupuesto_maximo', 310000)]), copia());
  assert.equal(r.estado, 'conflicto');
  assert.deepEqual([r.conflicto.buscado, r.conflicto.causas, r.conflicto.precio_desde], ['BMW', ['presupuesto_maximo'], 1064000]);
  assert.equal(r.marca, null);
  assert.ok(r.versiones.length > 0 && r.versiones.every((x) => x.marca !== 'BMW'));
});
test('marca fuera del catálogo: conflicto sin inventar datos', () => {
  const r = priorizar(pedir([s('marca_mencionada', 'Honda')]), copia());
  assert.deepEqual([r.estado, r.conflicto.buscado, r.conflicto.causas, r.conflicto.precio_desde], ['conflicto', 'Honda', ['fuera_de_catalogo'], null]);
});
test('reconoce alias y variantes de escritura', () => {
  assert.equal(priorizar(pedir([s('marca_mencionada', 'Volkswagen')]), copia()).marca, 'VW');
  assert.equal(priorizar(pedir([s('modelo_mencionado', 'mazda3')]), copia()).marca, 'Mazda');
});
const campana = (c) => ({ estrategia: 'Campaña', marca: 'Chevrolet', mensaje: 'm', prioridad: 1, desde: '2026-12-01', hasta: '2026-12-31', ...c });
test('una campaña desempata, pero nunca supera a una marca mejor', () => {
  const conCampana = copia({ estrategias: [campana()] });
  assert.equal(priorizar(pedir([s('uso_familiar')], { preguntas_hechas: 3 }), conCampana).marca, 'Chevrolet');
  assert.equal(priorizar(pedir([s('marca_mencionada', 'Mazda')]), conCampana).marca, 'Mazda');
});
test('una campaña vencida no cuenta y el último día sí', () => {
  const marca = (fecha) => priorizar(pedir([s('uso_familiar')], { preguntas_hechas: 3, fecha }), copia({ estrategias: [campana({ marca: 'VW' })] }));
  assert.equal(marca('2026-12-31').marca, 'VW');
  assert.notEqual(marca('2027-01-01').marca, 'VW');
  assert.deepEqual(marca('2027-01-01').estrategias, []);
});
test('una estrategia para todas las marcas informa sin alterar el orden', () => {
  const entrada = pedir([s('uso_familiar')], { preguntas_hechas: 3 });
  const r = priorizar(entrada, copia({ estrategias: [campana({ marca: null, mensaje: 'Cortesía' })] }));
  assert.equal(r.marca, priorizar(entrada, copia()).marca);
  assert.deepEqual(r.estrategias, ['Campaña']);
});
test('ignora señales desconocidas o inválidas y lo informa', () => {
  const r = priorizar(pedir([s('inventada', 1), s('presupuesto_maximo', 'mucho'), s('presupuesto_maximo', -5), s('marca_mencionada', 'Mazda')]), copia());
  assert.deepEqual(r.ignoradas, ['inventada', 'presupuesto_maximo', 'presupuesto_maximo']);
  assert.equal(r.marca, 'Mazda');
});
test('tener más versiones no da ventaja a una marca', () => {
  const c = copia();
  c.versiones.push(v('Nissan', 'Kicks', 'SUV', 375000, 'CVT', 118), v('Nissan', 'Otra', 'SUV', 376000, 'CVT', 118));
  const r = priorizar(pedir([s('uso_familiar'), s('transmision_deseada', 'Automática')]), c);
  assert.equal(r.margen, 0);
});
test('es determinista y no modifica sus entradas', () => {
  const entrada = pedir([s('uso_familiar'), s('presupuesto_maximo', 400000)]), c = copia();
  const antes = JSON.stringify([entrada, c]);
  assert.deepEqual(priorizar(entrada, c), priorizar(entrada, c));
  assert.equal(JSON.stringify([entrada, c]), antes);
});
test('la marca del anuncio suma puntos sin cambiar el perfil ni excluir otras', () => {
  const r = priorizar(pedir([s('uso_familiar'), s('marca_de_anuncio', 'Chevrolet')]), copia());
  assert.deepEqual([r.estado, r.perfil, r.marca], ['recomendar', 'Novato', 'Chevrolet']);
  assert.ok(r.margen < 1);
});
test('la marca que pide el cliente manda sobre cualquier otra señal', () => {
  const r = priorizar(pedir([s('marca_mencionada', 'Chevrolet'), s('uso_familiar'), s('potencia_alta'), s('marca_de_anuncio', 'Mazda')]), copia());
  assert.equal(r.marca, 'Chevrolet');
});
test('compara dos marcas mencionadas', () => {
  const r = priorizar(pedir([s('marca_mencionada', 'Nissan'), s('marca_mencionada', 'Mazda'), s('potencia_alta')]), copia());
  assert.equal(r.marca, 'Mazda');
});
test('si el cliente corrige su presupuesto vale el último', () => {
  const r = priorizar(pedir([s('marca_mencionada', 'BMW'), s('presupuesto_maximo', 300000), s('presupuesto_maximo', 1200000)]), copia());
  assert.equal(r.marca, 'BMW');
});
test('algo que no vendemos es un conflicto, no una recomendación', () => {
  const r = priorizar(pedir([s('transmision_deseada', 'secuencial')]), copia());
  assert.deepEqual([r.estado, r.conflicto.buscado, r.conflicto.causas], ['conflicto', 'secuencial', ['fuera_de_catalogo']]);
});
test('sin ninguna señal tras 3 preguntas pasa a un asesor', () => {
  assert.equal(priorizar(pedir([], { preguntas_hechas: 3 }), copia()).estado, 'asesor');
});
test('conserva el perfil inicial cuando el cliente responde nuestras preguntas', () => {
  const senales = [s('uso_familiar'), s('transmision_deseada', 'Automática')];
  assert.equal(priorizar(pedir(senales), copia()).perfil, 'Técnico');
  assert.equal(priorizar(pedir(senales, { perfil: 'Novato' }), copia()).perfil, 'Novato');
  assert.equal(priorizar(pedir([], { perfil: 'Otro' }), copia()).perfil, 'Novato');
});
test('si resuelve un empate por precio, lo explica y nombra a las otras marcas', () => {
  const r = priorizar(pedir([s('uso_familiar')], { preguntas_hechas: 3 }), copia());
  assert.equal(r.marca, 'Nissan');
  assert.deepEqual(r.empatadas, ['Chevrolet', 'VW']);
  assert.ok(r.razones.includes('Desempate por menor precio'));
  assert.deepEqual(priorizar(pedir([s('marca_mencionada', 'Mazda')]), copia()).empatadas, []);
});
test('marca las versiones que superan el presupuesto', () => {
  const excede = (tope) => priorizar(pedir([s('marca_mencionada', 'Mazda'), s('presupuesto_maximo', tope)]), copia()).versiones[0].excede_presupuesto;
  assert.deepEqual([excede(379000), excede(378999)], [false, true]);
});
