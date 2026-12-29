// Crea el esquema del motor en Airtable y carga el catálogo. Se puede repetir sin duplicar:
// solo escribe un dato si Airtable aún tiene el valor original, así no pisa lo editado a mano.
// catalogo.json es el Excel tal cual; ajustes.json guarda cada corrección con su evidencia.
// Uso: node airtable/cargar.mjs            (esquema + catálogo; pide la cuenta de infra/entorno.sh)
//      node airtable/cargar.mjs --verificar (solo lectura: compara Airtable con catalogo.json)
// El token se lee de la variable de usuario AIRTABLE_PAT y nunca se imprime.
import { existsSync, readFileSync } from 'node:fs';
import { BASE, api, leer, leerTablas, uso } from '../motor/airtable.mjs';

const texto = { type: 'singleLineText' }, largo = { type: 'multilineText' }, url = { type: 'url' };
const casilla = { type: 'checkbox', options: { icon: 'check', color: 'greenBright' } };
const numero = (precision = 0) => ({ type: 'number', options: { precision } });
const moneda = { type: 'currency', options: { precision: 2, symbol: '$' } };
const porcentaje = { type: 'percent', options: { precision: 0 } };
const fecha = { type: 'date', options: { dateFormat: { name: 'iso' } } };
const fechaHora = { type: 'dateTime', options: { timeZone: 'America/Mexico_City', dateFormat: { name: 'iso' }, timeFormat: { name: '24hour' } } };
const opcion = (...nombres) => ({ type: 'singleSelect', options: { choices: nombres.map((name) => ({ name })) } });
const enlace = (tabla) => ({ enlaceA: tabla });

// El primer campo de cada tabla es su llave.
const ESQUEMA = {
  Marcas: { marca: texto, playbook: largo, activa: casilla },
  Fichas: {
    ficha_id: texto, url, sha256: texto, anio_modelo: numero(), evidencia_anio: largo, origen_anio: opcion('Probado en ficha', 'Supuesto 2025'),
    estado: opcion('Por validar', 'Vigente', 'Deprecada'), vigente_desde: fecha, vigente_hasta: fecha, reemplaza_a: enlace('Fichas'),
  },
  Versiones: {
    clave: texto, marca: enlace('Marcas'), ficha_actual: enlace('Fichas'), modelo: texto, referencia: texto,
    precio_lista: moneda, precio_descuento: moneda, precio_por_confirmar: casilla, motor: texto,
    transmision: opcion('Manual 5v', 'Manual 6v', 'Automática 4v', 'Automática 6v', 'Automática 8v', 'Automática 10v', 'Auto 8v', 'Tiptronic 6v', 'Tiptronic 8v', 'CVT', 'CVT (Engranaje)'),
    combustible: opcion('Gasolina', 'Diesel', 'Híbrido', 'Híbrido P.'),
    carroceria: opcion('Sedán', 'Hatchback', 'Crossover', 'SUV', 'SUV 4x4', 'Pick-up'),
    hp: numero(), torque_nm: numero(), color: texto, origen: texto, imagen_url: url, anio_excel: numero(), observacion: largo,
  },
  Señales: {
    senal: texto, dimension: opcion('Marca', 'Uso', 'Presupuesto', 'Carrocería', 'Técnico', 'Preferencia'), ejemplos: largo,
    efecto: largo, confianza: porcentaje, pregunta: largo, activa: casilla,
  },
  Pesos: { version: texto, pesos: largo, umbral_empate: numero(3), estado: opcion('Propuesta', 'Activa', 'Retirada'), motivo: largo },
  'Estrategias GTM': {
    estrategia: texto, marca: enlace('Marcas'), mensaje: largo, prioridad: numero(), desde: fecha, hasta: fecha,
    estado: opcion('Borrador', 'Activa', 'Finalizada'), alcance: opcion('Ventas', 'Postventa', 'Ventas y postventa'), notas: largo,
  },
  Decisiones: {
    conversacion_id: texto, perfil: opcion('Novato', 'Tradicional', 'Técnico'), senales_detectadas: largo,
    marca_ganadora: enlace('Marcas'), version_recomendada: enlace('Versiones'), ficha_usada: enlace('Fichas'),
    pesos_usados: enlace('Pesos'), estrategia: enlace('Estrategias GTM'), margen: numero(3), razones: largo,
    resultado: opcion('Aceptada', 'Cambió de marca', 'Abandonó', 'Asesor'), fecha: fechaHora,
  },
  Ajustes: {
    ajuste_id: texto, ficha: enlace('Fichas'), version: enlace('Versiones'), campo: texto, valor_anterior: texto, valor_nuevo: texto,
    tipo: opcion('Año probado', 'Año supuesto', 'Dato de ficha'), hipotesis: largo, evidencia: largo,
    resultado: opcion('Confirmada', 'Refutada', 'No concluyente'), decidido_por: texto, fecha,
  },
};

Object.assign(ESQUEMA, {
  'Planes de servicio': {
    plan_id: texto, marca: enlace('Marcas'), garantia_meses: numero(), garantia_km: numero(), primer_servicio_meses: numero(),
    primer_servicio_km: numero(), intervalo_meses: numero(), intervalo_km: numero(), regla: opcion('Lo que ocurra primero', 'Por condición'),
    tolerancia_meses: numero(), tolerancia_km: numero(), incluido_sin_costo: largo, fuente_url: url, tipo_fuente: opcion('Oficial', 'Distribuidor'),
    estado: opcion('Por validar', 'Vigente', 'Deprecada'), aplica_desde: fecha, aplica_hasta: fecha, notas: largo,
  },
  'Vehículos de clientes': {
    vehiculo_id: texto, placa: texto, version: enlace('Versiones'), plan: enlace('Planes de servicio'), fecha_entrega: fecha,
    km_reportado: numero(), fecha_km: fecha, km_por_mes: numero(), acepta_mensajes: casilla, fecha_consentimiento: fecha,
  },
  Seguimientos: {
    seguimiento_id: texto, vehiculo: enlace('Vehículos de clientes'), estrategia: enlace('Estrategias GTM'), servicio_num: numero(),
    canal: opcion('WhatsApp', 'Correo'), plantilla: texto, intento: numero(), fecha_estimada: fecha, motivo: opcion('Tiempo', 'Kilometraje'),
    estado: opcion('Programado', 'Enviado', 'Entregado', 'Respondido', 'Cita', 'Pospuesto', 'Fallido', 'Baja'),
    respuesta: opcion('Aún no llega', 'Está cerca', 'Ya lo pasó'), km_respuesta: numero(),
    enviado_en: fechaHora, entregado_en: fechaHora, respondido_en: fechaHora,
  },
  Citas: {
    cita_id: texto, vehiculo: enlace('Vehículos de clientes'), seguimiento: enlace('Seguimientos'),
    razon: opcion('Mantenimiento', 'Falla mecánica', 'Hojalatería y pintura'), fecha_hora: fechaHora,
    estado: opcion('Por confirmar', 'Agendada', 'Asistió', 'No asistió', 'Cancelada'), evento_calendar_id: texto, creada_en: fechaHora,
  },
});

// Taller: el RFC identifica al dueño, el NIV al auto. Teléfono y correo son solo contacto.
const telefono = { type: 'phoneNumber' }, correo = { type: 'email' };
Object.assign(ESQUEMA, {
  Clientes: {
    rfc: texto, tipo: opcion('Persona física', 'Persona moral'), nombre: texto, telefono, correo, aviso_privacidad: fecha,
    icp: opcion('Novato', 'Tradicional', 'Técnico'), sintetico: casilla, notas: largo,
  },
  // Ventas no entra al turno del taller. "marcas" solo aplica a ventas: cada marca tiene su especialista.
  Asesores: { asesor_id: texto, nombre: texto, correo, orden: numero(), activo: casilla, area: opcion('Taller', 'Ventas'), marcas: enlace('Marcas') },
  'Casos de taller': {
    caso_id: texto, cliente: enlace('Clientes'), vehiculo: enlace('Vehículos de clientes'), asesor: enlace('Asesores'),
    razon: opcion('Mantenimiento', 'Falla mecánica', 'Hojalatería y pintura'), situacion: largo, fecha_hora_deseada: fechaHora, km: numero(),
    garantia: opcion('Vigente', 'Vencida', 'Por confirmar'), garantia_base: largo, reporta: texto,
    alerta_estado: opcion('Pendiente', 'Enviada', 'Fallida', 'Sin asesor'), estado: opcion('Abierto', 'En atención', 'Cerrado'), creado: fechaHora,
  },
});
// Quien pregunta por comprar. El teléfono lo identifica; "cliente" lo enlaza una persona cuando compra.
// Es texto y no phoneNumber porque Airtable no permite ese tipo como llave para actualizar sin duplicar.
ESQUEMA.Contactos = { telefono: texto, nombre: texto, correo, primer_contacto: fechaHora, ultimo_contacto: fechaHora, cliente: enlace('Clientes') };
ESQUEMA['Oportunidades de venta'] = {
  folio: texto, contacto: enlace('Contactos'), nombre: texto, telefono, correo, marca: enlace('Marcas'), modelo: texto, version: enlace('Versiones'), presupuesto: numero(),
  tiempo_compra: opcion('Este mes', 'De 1 a 3 meses', 'De 3 a 6 meses', 'Más de 6 meses', 'Solo se informa'), perfil: opcion('Novato', 'Tradicional', 'Técnico'),
  conversacion: texto, especialista: enlace('Asesores'), estado: opcion('Nueva', 'Contactada', 'Cita', 'Ganada', 'Perdida'),
  aviso: opcion('Pendiente', 'Enviada', 'Fallida', 'Sin asesor'), creado: fechaHora,
  prueba_fecha_hora: fechaHora, prueba_estado: opcion('Por confirmar', 'Agendada', 'Asistió', 'No asistió', 'Cancelada'), prueba_evento_id: texto,
};
ESQUEMA['Vehículos de clientes'].cliente = enlace('Clientes');
ESQUEMA.Citas.caso = enlace('Casos de taller');

async function crearEsquema() {
  const tablas = await leerTablas();
  for (const [nombre, campos] of Object.entries(ESQUEMA)) {
    if (tablas[nombre]) continue;
    const fields = Object.entries(campos).filter(([, c]) => !c.enlaceA).map(([name, c]) => ({ name, ...c }));
    tablas[nombre] = await api('POST', `meta/bases/${BASE}/tables`, { name: nombre, fields });
    console.log(`+ tabla ${nombre}`);
  }
  for (const [nombre, campos] of Object.entries(ESQUEMA)) {
    for (const [name, c] of Object.entries(campos)) {
      if (tablas[nombre].fields.some((f) => f.name === name)) continue;
      const definicion = c.enlaceA ? { type: 'multipleRecordLinks', options: { linkedTableId: tablas[c.enlaceA].id } } : c;
      await api('POST', `meta/bases/${BASE}/tables/${tablas[nombre].id}/fields`, { name, ...definicion });
      console.log(`+ campo ${nombre}.${name}`);
    }
  }
  return leerTablas();
}

const LLAVE = Object.fromEntries(Object.entries(ESQUEMA).map(([nombre, campos]) => [nombre, Object.keys(campos)[0]]));
const vacio = (v) => (v === undefined || v === '' || v === false ? null : v);
const igual = (a, b) => vacio(a) === vacio(b);
// Ningún mensaje muestra correos: el campo correo se oculta siempre y en lo demás se busca el patrón. Los folios (ficha@huella) quedan legibles.
const ocultar = (t) => String(t).replace(/[^\s"'<>@:]+@[^\s"'<>@]+\.\p{L}{2,}/gu, '(correo oculto)');
const mostrarDato = (campo, v) => (campo === 'correo' && vacio(v) !== null ? '(correo oculto)' : ocultar(v));

// En el repositorio los asesores usan example.com. Con infra/entorno.sh, cada uno es un alias del buzón real: cuenta+asesor1@dominio.
const entorno = new URL('../infra/entorno.sh', import.meta.url);
// Solo se acepta una línea CUENTA= completa y con un dominio real; cualquier otra cosa cuenta como no configurada.
const leerCuenta = (contenido) => {
  const lineas = contenido.split(/\r?\n/).filter((l) => /^[^#]*\bCUENTA\+?=/.test(l));
  const correo = lineas.length === 1 && /^CUENTA=(["']?)([\w+-]+(?:\.[\w+-]+)*@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63})\1(?:\s+#.*)?\s*$/i.exec(lineas[0])?.[2];
  return correo && !/[@.](example\.(com|org|net)|example|invalid|test|localhost)$/i.test(correo) ? correo : null;
};
const cuenta = existsSync(entorno) ? leerCuenta(readFileSync(entorno, 'utf8')) : null;
const buzon = (correo) => (cuenta ? cuenta.replace('@', `+${correo.split('@')[0]}@`) : correo);

// Estado deseado = Excel (original) + ajustes registrados.
function combinar(catalogo, ajustes, postventa, motor, taller) {
  const original = { Marcas: catalogo.marcas, Fichas: catalogo.fichas, Versiones: catalogo.versiones };
  const final = structuredClone(original);
  const buscar = (tabla, llave) => final[tabla].find((f) => f[LLAVE[tabla]] === llave);
  for (const f of final.Fichas) f.origen_anio = f.anio_modelo ? 'Probado en ficha' : null;
  for (const nueva of ajustes.fichas_nuevas) {
    Object.assign(buscar('Fichas', nueva.reemplaza_a), { estado: 'Deprecada', vigente_hasta: ajustes.fecha });
    for (const v of final.Versiones) if (v.ficha_actual === nueva.reemplaza_a) v.ficha_actual = nueva.ficha_id;
    final.Fichas.push({ ...nueva });
  }
  for (const a of ajustes.ajustes) {
    const fila = buscar(a.tabla, a.registro);
    if (!fila) throw new Error(`Ajuste sin registro: ${a.ajuste_id}`);
    fila[a.campo] = a.valor_nuevo;
    if (a.tipo === 'Año supuesto') Object.assign(fila, { origen_anio: 'Supuesto 2025', estado: 'Vigente', vigente_desde: ajustes.fecha, evidencia_anio: a.evidencia });
  }
  for (const [clave, texto_] of Object.entries(ajustes.observaciones)) buscar('Versiones', clave).observacion = texto_;
  const mostrar = (v) => (v === null ? '(vacío)' : v === true ? 'Sí' : v === false ? 'No' : String(v));
  final.Ajustes = ajustes.ajustes.map((a) => ({
    ajuste_id: a.ajuste_id, [a.tabla === 'Fichas' ? 'ficha' : 'version']: a.registro, campo: a.campo,
    valor_anterior: mostrar(a.valor_anterior), valor_nuevo: mostrar(a.valor_nuevo), tipo: a.tipo, hipotesis: a.hipotesis,
    evidencia: a.evidencia, resultado: a.resultado, decidido_por: ajustes.decidido_por, fecha: ajustes.fecha,
  }));
  final['Planes de servicio'] = postventa.planes;
  final['Estrategias GTM'] = postventa.estrategias;
  final.Señales = motor.senales;
  final.Pesos = motor.pesos;
  final.Asesores = taller.asesores.map((a) => ({ ...a, correo: buzon(a.correo) }));
  final.Clientes = taller.clientes;
  final['Vehículos de clientes'] = taller.vehiculos;
  return { original, final };
}

// Lee las tablas con los enlaces resueltos a la llave del registro enlazado.
async function leerPlano(tablas, nombres) {
  const crudo = {}, llaveDe = {}, idDe = {};
  for (const n of nombres) {
    crudo[n] = await leer(tablas[n]);
    idDe[n] = {};
    for (const f of crudo[n]) { llaveDe[f.id] = f.fields[LLAVE[n]]; idDe[n][f.fields[LLAVE[n]]] = f.id; }
  }
  const plano = {};
  for (const n of nombres) {
    plano[n] = Object.fromEntries(crudo[n].filter((f) => f.fields[LLAVE[n]]).map((f) => [f.fields[LLAVE[n]], Object.fromEntries(Object.entries(ESQUEMA[n])
      .map(([campo, c]) => [campo, c.enlaceA ? (f.fields[campo] ?? []).map((id) => llaveDe[id] ?? id).join(',') : f.fields[campo]]))]));
  }
  return { plano, idDe };
}

async function sincronizar(tablas, { original, final }) {
  const nombres = Object.keys(final);
  const { plano, idDe } = await leerPlano(tablas, nombres);
  const conflictos = [];
  for (const n of nombres) {
    const llave = LLAVE[n];
    const valor = (campo, v) => {
      const destino = ESQUEMA[n][campo].enlaceA;
      if (!destino) return v;
      if (v === null) return [];
      return v.split(',').map((x) => {
        if (!idDe[destino][x]) throw new Error(`${n}.${campo}: no existe ${x} en ${destino}`);
        return idDe[destino][x];
      });
    };
    const cambios = [], porEnlazar = [];
    for (const fila of final[n]) {
      const real = plano[n][fila[llave]];
      const antes = original[n]?.find((f) => f[llave] === fila[llave]);
      const campos = {};
      for (const [campo, v] of Object.entries(fila)) {
        if (campo === llave || igual(real?.[campo], v)) continue;
        const libre = !real || igual(real[campo], antes?.[campo]);
        // Una ficha que reemplaza a otra que aún no existe se enlaza después de crear ambas.
        if (libre && v && ESQUEMA[n][campo].enlaceA === n && !idDe[n][v]) porEnlazar.push([fila[llave], campo, v]);
        else if (libre) campos[campo] = valor(campo, v ?? null);
        else conflictos.push(`${n}.${fila[llave]}.${campo}: Airtable tiene "${mostrarDato(campo, real[campo])}", se esperaba escribir "${mostrarDato(campo, v)}"`);
      }
      if (!real || Object.keys(campos).length) cambios.push({ [llave]: fila[llave], ...campos });
    }
    const escribir = async (lista) => {
      for (let i = 0; i < lista.length; i += 10) {
        const r = await api('PATCH', `${BASE}/${tablas[n].id}`, {
          performUpsert: { fieldsToMergeOn: [llave] }, typecast: true, records: lista.slice(i, i + 10).map((fields) => ({ fields })),
        });
        for (const x of r.records) idDe[n][x.fields[llave]] = x.id;
      }
    };
    await escribir(cambios);
    await escribir(porEnlazar.map(([clave, campo, v]) => ({ [llave]: clave, [campo]: valor(campo, v) })));
    console.log(`${n}: ${final[n].length} filas, ${new Set([...cambios.map((c) => c[llave]), ...porEnlazar.map(([clave]) => clave)]).size} creadas o actualizadas`);
  }
  return conflictos;
}

async function verificar(tablas, final) {
  const errores = [];
  const { plano } = await leerPlano(tablas, Object.keys(final));
  for (const [n, filas] of Object.entries(final)) {
    // En el catálogo una fila de más es un error; en las demás tablas el usuario puede agregar.
    if (['Marcas', 'Fichas', 'Versiones'].includes(n) && Object.keys(plano[n]).length !== filas.length) errores.push(`${n}: ${Object.keys(plano[n]).length} filas, se esperaban ${filas.length}`);
    for (const fila of filas) {
      const real = plano[n][fila[LLAVE[n]]];
      if (!real) { errores.push(`${n}: falta ${fila[LLAVE[n]]}`); continue; }
      for (const [campo, v] of Object.entries(fila)) if (!igual(real[campo], v)) errores.push(`${n}.${fila[LLAVE[n]]}.${campo}: "${mostrarDato(campo, real[campo])}" != "${mostrarDato(campo, v)}"`);
    }
  }
  for (const [n, campos] of Object.entries(ESQUEMA)) {
    if (tablas[n]?.fields[0].name !== LLAVE[n]) { errores.push(`${n}: falta la tabla o su llave no es el primer campo`); continue; }
    for (const [campo, c] of Object.entries(campos)) {
      const real = tablas[n].fields.find((f) => f.name === campo);
      const tipo = c.enlaceA ? 'multipleRecordLinks' : c.type;
      if (real?.type !== tipo) errores.push(`${n}.${campo}: tipo ${real?.type}, se esperaba ${tipo}`);
      else if (c.enlaceA && real.options.linkedTableId !== tablas[c.enlaceA].id) errores.push(`${n}.${campo}: enlace equivocado`);
    }
  }
  return errores;
}

const json = (archivo) => JSON.parse(readFileSync(new URL(archivo, import.meta.url), 'utf8'));
const estado = combinar(json('./catalogo.json'), json('./ajustes.json'), json('./postventa.json'), json('./motor.json'), json('./clientes.json'));
const soloLectura = process.argv.includes('--verificar');
if (!soloLectura && !cuenta) {
  // Sin la cuenta real, una fila nueva o sin correo recibiría una dirección de ejemplo y los avisos no llegarían a nadie.
  const problema = existsSync(entorno) && /\bCUENTA/.test(readFileSync(entorno, 'utf8')) ? 'No es válida la' : 'Falta';
  console.error(`${problema} CUENTA en infra/entorno.sh (ver infra/entorno.ejemplo.sh): no se escribió nada. Para solo revisar: node airtable/cargar.mjs --verificar`);
  process.exit(1);
}
try {
  const tablas = soloLectura ? await leerTablas() : await crearEsquema();
  const conflictos = soloLectura ? [] : await sincronizar(tablas, estado);
  if (conflictos.length) console.log(`EDITADOS A MANO, no se tocaron (${conflictos.length}):\n${conflictos.join('\n')}`);
  const errores = await verificar(tablas, estado.final);
  console.log(errores.length ? `DIFERENCIAS (${errores.length}):\n${errores.join('\n')}` : 'Verificación correcta: esquema, tipos, enlaces y datos coinciden');
  process.exitCode = errores.length ? 1 : 0;
} catch (e) {
  console.error(ocultar(`No se completó: ${e.message}`));
  process.exitCode = 1;
}
console.log(`Llamadas API usadas: ${uso.llamadas}`);
