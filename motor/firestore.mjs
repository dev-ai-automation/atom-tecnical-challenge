// Adaptador de Firestore por REST, sin dependencias. Usa la identidad de Cloud Run; en esta máquina, la sesión de gcloud "motortech".
import { execFileSync } from 'node:child_process';
import { esCorreo } from './gmail.mjs';
import { claveAbiertos, llaveRfc, llaveVehiculo } from './taller.mjs';

const PROYECTO = process.env.GOOGLE_CLOUD_PROJECT || 'atom-tecnical-challenge';
const RAIZ = `projects/${PROYECTO}/databases/(default)/documents`;
// Solo lo ponen las pruebas: separa sus colecciones de las de producción, que ya recibe casos reales.
const PREFIJO = process.env.FIRESTORE_PREFIJO || '';
const API = 'https://firestore.googleapis.com/v1/';
const DIAS = { conversacion: 30, decision: 365 };
const COPIA_VIGENTE_MS = 60_000;

let token = { valor: '', vence: 0 };
export async function credencial() {
  if (Date.now() < token.vence) return token.valor;
  if (process.env.K_SERVICE || process.env.CLOUD_RUN_JOB) {
    const r = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`Identidad de Cloud Run: ${r.status}`);
    const t = await r.json();
    token = { valor: t.access_token, vence: Date.now() + (t.expires_in - 120) * 1000 };
  } else {
    const valor = execFileSync('gcloud auth print-access-token', { shell: true, env: { ...process.env, CLOUDSDK_ACTIVE_CONFIG_NAME: 'motortech' } }).toString().trim();
    token = { valor, vence: Date.now() + 20 * 60_000 };
  }
  return token.valor;
}

async function pedir(metodo, ruta, cuerpo) {
  const r = await fetch(API + ruta, {
    method: metodo, headers: { Authorization: `Bearer ${await credencial()}`, 'Content-Type': 'application/json' },
    body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout(8000),
  });
  const datos = await r.json();
  if (r.ok) return datos;
  throw Object.assign(new Error(`Firestore ${metodo}: ${r.status} ${datos.error?.status}`), { estado: datos.error?.status });
}

const texto = (stringValue) => (stringValue === null || stringValue === undefined ? { nullValue: null } : { stringValue: String(stringValue) });
const fecha = (d) => ({ timestampValue: new Date(d).toISOString() });
const enDias = (n) => fecha(Date.now() + n * 86_400_000);
// El prefijo evita los nombres que Firestore reserva, como "." o "__x__".
const nombre = (coleccion, id) => `${RAIZ}/${PREFIJO}${coleccion}/c_${id}`;
const url = (n) => n.split('/').map(encodeURIComponent).join('/');

async function leerDoc(n) {
  try { return await pedir('GET', url(n)); } catch (e) { if (e.estado === 'NOT_FOUND') return null; throw e; }
}

export async function publicarCopia(copia) {
  const fields = { json: { stringValue: JSON.stringify(copia) }, publicada: fecha(copia.publicada), pesos: texto(copia.pesos.version) };
  // La versión fechada permite volver atrás; "actual" es la que lee el servicio.
  await pedir('POST', `${RAIZ}:commit`, { writes: [
    { update: { name: nombre('publicaciones', copia.publicada.replace(/[:.]/g, '-')), fields } },
    { update: { name: nombre('publicaciones', 'actual'), fields } },
  ] });
}

export function crearAlmacen({ registrar = (x) => console.log(JSON.stringify(x)) } = {}) {
  let copia = null, revisada = 0;
  return {
    async copia() {
      if (copia && Date.now() - revisada < COPIA_VIGENTE_MS) return copia;
      try {
        const doc = await leerDoc(nombre('publicaciones', 'actual'));
        if (!doc) throw new Error('No hay una copia publicada del catálogo');
        copia = JSON.parse(doc.fields.json.stringValue);
      } catch (e) {
        if (!copia) throw e;
        registrar({ severity: 'ERROR', error: `Se sigue con la copia anterior: ${e.message}` });
      }
      revisada = Date.now();
      return copia;
    },
    async leer(id) {
      const doc = await leerDoc(nombre('conversaciones', id));
      return doc ? { estado: JSON.parse(doc.fields.json.stringValue), version: doc.updateTime } : { estado: null, version: null };
    },
    // Guarda la conversación y su decisión juntas, solo si nadie escribió desde que se leyó.
    async guardar(id, estado, version, d) {
      const decision = {
        conversacion: texto(d.conversacion), fecha: fecha(d.fecha), estado: texto(d.estado), perfil: texto(d.perfil), marca: texto(d.marca),
        margen: d.margen === null ? { nullValue: null } : { doubleValue: d.margen }, versiones: { arrayValue: { values: d.versiones.map(texto) } },
        senales: texto(JSON.stringify(d.senales)), razones: { arrayValue: { values: d.razones.map(texto) } }, estrategias: { arrayValue: { values: (d.estrategias ?? []).map(texto) } }, pesos_version: texto(d.pesos_version), copia: texto(d.copia), expira: enDias(DIAS.decision),
      };
      try {
        await pedir('POST', `${RAIZ}:commit`, { writes: [
          { update: { name: nombre('conversaciones', id), fields: { json: { stringValue: JSON.stringify(estado) }, expira: enDias(DIAS.conversacion) } }, currentDocument: version ? { updateTime: version } : { exists: false } },
          { update: { name: nombre('decisiones', d.id), fields: decision } },
        ] });
        return true;
      } catch (e) {
        if (['ABORTED', 'FAILED_PRECONDITION', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(e.estado)) return false;
        throw e;
      }
    },
  };
}

// Nombres de los documentos, por páginas. filtro: [campo, valor].
async function buscar(coleccion, { filtro, limite = Infinity } = {}) {
  const PAGINA = 300, nombres = [];
  while (nombres.length < limite) {
    const pagina = (await pedir('POST', `${RAIZ}:runQuery`, { structuredQuery: {
      from: [{ collectionId: PREFIJO + coleccion }], select: { fields: [{ fieldPath: '__name__' }] }, orderBy: [{ field: { fieldPath: '__name__' } }], limit: Math.min(PAGINA, limite - nombres.length),
      ...(filtro && { where: { fieldFilter: { field: { fieldPath: filtro[0] }, op: 'EQUAL', value: { stringValue: filtro[1] } } } }),
      ...(nombres.length && { startAt: { values: [{ referenceValue: nombres.at(-1) }], before: false } }),
    } })).filter((x) => x.document).map((x) => x.document.name);
    nombres.push(...pagina);
    if (pagina.length < PAGINA) break;
  }
  return nombres;
}
const leerJson = async (n) => { const d = await leerDoc(n); return { dato: d && JSON.parse(d.fields.json.stringValue), version: d?.updateTime ?? null }; };
const docJson = (n, dato, extra) => ({ update: { name: n, fields: { json: { stringValue: JSON.stringify(dato) }, ...extra } } });
const siSigue = (version) => ({ currentDocument: version ? { updateTime: version } : { exists: false } });
const cerrado = (caso) => ['Cerrado', 'Ganada', 'Perdida'].includes(caso.estado);
const coleccionDe = (caso) => (caso.tipo === 'venta' ? 'oportunidades' : 'casos');
const docCaso = (caso) => docJson(nombre(coleccionDe(caso), caso.caso_id), caso, { alerta: texto(cerrado(caso) ? 'Ninguna' : caso.alerta.estado), estado: texto(caso.estado), expira: enDias(DIAS.decision) });
// Falso si otra solicitud escribió antes; así quien llama vuelve a leer e intenta de nuevo.
async function escribirSi(writes) {
  try { await pedir('POST', `${RAIZ}:commit`, { writes }); return true; } catch (e) {
    if (['ABORTED', 'FAILED_PRECONDITION', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(e.estado)) return false;
    throw e;
  }
}

// Reemplaza el directorio de autos y asesores que consulta el taller. Cada auto se guarda solo bajo su RFC + placa.
export async function publicarTaller({ vehiculos, asesores }) {
  if (!vehiculos.length || !asesores.length) throw new Error('Directorio de taller vacío; no se publica');
  const repetido = (lista) => new Set(lista).size !== lista.length;
  if (repetido(vehiculos.map((v) => v.vehiculo_id)) || !vehiculos.every((v) => /^[A-HJ-NPR-Z0-9]{17}$/.test(v.vehiculo_id))) throw new Error('Cada auto necesita un NIV de 17 caracteres, sin repetir');
  if (repetido(asesores.map((a) => a.orden)) || repetido(asesores.map((a) => a.asesor_id)) || !asesores.every((a) => a.asesor_id && Number.isInteger(a.orden) && a.orden > 0 && esCorreo(a.correo))) throw new Error('Cada asesor necesita un correo, y un identificador y un orden distintos');
  const porLlave = new Map(vehiculos.map((v) => [llaveVehiculo(v.rfc, v.placa), v]));
  if (porLlave.size !== vehiculos.length) throw new Error('Hay dos autos con el mismo RFC y placa');
  const { version } = await leerJson(nombre('publicaciones', 'asesores')); // si alguien publica a la vez, esta publicación falla completa
  const nuevos = [...[...porLlave].map(([llave, v]) => docJson(nombre('vehiculos', llave), v)), ...[...new Set(vehiculos.map((v) => v.rfc))].map((rfc) => docJson(nombre('duenos', llaveRfc(rfc)), true))];
  const vigentes = new Set(nuevos.map((w) => w.update.name));
  const sobran = [...await buscar('vehiculos'), ...await buscar('duenos')].filter((n) => !vigentes.has(n));
  const writes = [{ ...docJson(nombre('publicaciones', 'asesores'), asesores), ...siSigue(version) }, ...nuevos, ...sobran.map((n) => ({ delete: n }))];
  if (writes.length > 500) throw new Error('Demasiados autos para una sola publicación');
  await pedir('POST', `${RAIZ}:commit`, { writes });
}

// Lectura y avisos de los registros que atiende una persona: casos de taller u oportunidades de venta.
function colaDe(coleccion) {
  const doc = (id) => nombre(coleccion, id);
  return {
    async caso(id) { const { dato: caso, version } = await leerJson(doc(id)); return { caso, version }; },
    async alertas(estado, limite) { return (await buscar(coleccion, { filtro: ['alerta', estado], limite })).map((n) => n.split('/c_').at(-1)); },
    async tomarAlerta(id, ahora, hasta) {
      const { dato: caso, version } = await leerJson(doc(id));
      if (caso?.alerta.estado !== 'Pendiente' || cerrado(caso) || caso.alerta.hasta > ahora) return null;
      caso.alerta = { ...caso.alerta, intentos: caso.alerta.intentos + 1, hasta };
      return await escribirSi([{ ...docCaso(caso), ...siSigue(version) }]) ? caso : null;
    },
    // ronda: a qué aviso corresponde; un correo anterior que termina tarde no cierra uno nuevo.
    // Un correo enviado siempre se marca. Un fallo solo cuenta si quien falló todavía tiene la alerta reservada.
    async terminarAlerta(id, estado, hasta, ronda) {
      for (let i = 0; i < 5; i++) {
        const { dato: caso, version } = await leerJson(doc(id));
        if (!caso || caso.alerta.ronda !== ronda || (estado !== 'Enviada' && (caso.alerta.estado !== 'Pendiente' || caso.alerta.hasta !== hasta))) return;
        caso.alerta.estado = estado;
        if (await escribirSi([{ ...docCaso(caso), ...siSigue(version) }])) return;
      }
      throw new Error('Concurrencia: no se pudo marcar la alerta');
    },
    async casos() { return Promise.all((await buscar(coleccion)).map(async (n) => (await leerJson(n)).dato)); },
  };
}

export function crearAlmacenTaller() {
  return {
    async vehiculo(llave) { return (await leerJson(nombre('vehiculos', llave))).dato; },
    async conocido(llave) { return (await leerJson(nombre('duenos', llave))).dato === true; },
    async paraCrear(clave) {
      const [asesores, turno, abiertos] = await Promise.all([nombre('publicaciones', 'asesores'), nombre('taller', 'turno'), nombre('abiertos', clave)].map(leerJson));
      return { asesores: asesores.dato ?? [], turno: { ultimo: turno.dato?.ultimo ?? 0, version: turno.version }, abiertos: { clave, lista: abiertos.dato ?? [], version: abiertos.version } };
    },
    // version: la del caso cuando ya existe y solo se le asigna asesor.
    crearCaso: (caso, turno, abiertos, version = null) => escribirSi([
      { ...docCaso(caso), ...siSigue(version) },
      { ...docJson(nombre('taller', 'turno'), { ultimo: turno.ultimo }), ...siSigue(turno.version) },
      { ...docJson(nombre('abiertos', abiertos.clave), abiertos.lista), ...siSigue(abiertos.version) },
    ]),
    ...colaDe('casos'),
    async anotarCita(id, cita) {
      for (let i = 0; i < 5; i++) {
        const { dato: caso, version } = await leerJson(nombre('casos', id));
        if (!caso || await escribirSi([{ ...docCaso({ ...caso, cita }), ...siSigue(version) }])) return;
      }
      throw new Error('Concurrencia: no se pudo anotar la cita');
    },
    // Al cerrarse en el CRM, el auto puede abrir otro caso por la misma razón.
    async cerrarCaso(id) {
      for (let i = 0; i < 5; i++) {
        const { dato: caso, version } = await leerJson(nombre('casos', id));
        if (!caso || cerrado(caso)) return false;
        const n = nombre('abiertos', claveAbiertos(caso.vehiculo));
        const abiertos = await leerJson(n);
        const lista = (abiertos.dato ?? []).filter((c) => c.caso_id !== id);
        if (await escribirSi([{ ...docCaso({ ...caso, estado: 'Cerrado' }), ...siSigue(version) }, { ...docJson(n, lista), ...siSigue(abiertos.version) }])) return true;
      }
      throw new Error('Concurrencia: no se pudo cerrar el caso');
    },
  };
}

// "interesados" guarda, por teléfono y marca, el folio abierto: es lo que impide duplicar al mismo cliente.
export function crearAlmacenVentas() {
  const indice = (clave) => nombre('interesados', clave);
  return {
    ...colaDe('oportunidades'),
    // Lo que el motor ya sabe de la conversación; el agente no tiene que repetirlo.
    async contexto(conversacion) {
      const { dato } = conversacion ? await leerJson(nombre('conversaciones', conversacion)) : {};
      return { perfil: dato?.perfil ?? null, presupuesto: dato?.senales.find((x) => x.senal === 'presupuesto_maximo')?.valor ?? null, versiones: dato?.versiones_dichas ?? [], ofrecidas: dato?.turnos?.flatMap((t) => t.respuesta.versiones ?? []) ?? [] };
    },
    async paraCrear(clave) {
      const [asesores, abierta] = await Promise.all([leerJson(nombre('publicaciones', 'asesores')), leerJson(indice(clave))]);
      const { dato, version } = abierta.dato ? await leerJson(nombre('oportunidades', abierta.dato.folio)) : { dato: null, version: null };
      return { asesores: asesores.dato ?? [], abierta: dato, version };
    },
    crear: (caso, clave) => escribirSi([
      { ...docCaso({ ...caso, clave }), ...siSigue(null) },
      { ...docJson(indice(clave), { folio: caso.caso_id }, { expira: enDias(DIAS.decision) }), ...siSigue(null) },
    ]),
    asignar: (caso, version) => escribirSi([{ ...docCaso(caso), ...siSigue(version) }]),
    async anotarPrueba(id, cita) {
      for (let i = 0; i < 5; i++) {
        const { dato: caso, version } = await leerJson(nombre('oportunidades', id));
        if (!caso?.prueba || await escribirSi([{ ...docCaso({ ...caso, prueba: { ...caso.prueba, ...cita } }), ...siSigue(version) }])) return;
      }
      throw new Error('Concurrencia: no se pudo anotar la prueba de manejo');
    },
    // Al ganarse o perderse en el CRM, el mismo cliente puede volver a interesarse en la marca.
    async cerrar(id, estado) {
      const { dato: caso, version } = await leerJson(nombre('oportunidades', id));
      if (!caso || cerrado(caso) || !cerrado({ estado })) return false;
      return escribirSi([{ ...docCaso({ ...caso, estado }), ...siSigue(version) }, { delete: indice(caso.clave) }]);
    },
  };
}

// Qué se hizo la última vez: la copia al CRM y la tarea diaria.
const marcaDe = (id) => ({
  leer: async () => (await leerJson(nombre('publicaciones', id))).dato,
  guardar: (marca) => pedir('POST', `${RAIZ}:commit`, { writes: [docJson(nombre('publicaciones', id), marca)] }),
});
export const marcaCrm = marcaDe('crm');
export const marcaDiario = {
  async cambiar(fn) {
    for (let i = 0; i < 5; i++) {
      const { dato, version } = await leerJson(nombre('publicaciones', 'diario')), nuevo = fn(dato);
      if (!nuevo) return null;
      if (await escribirSi([{ ...docJson(nombre('publicaciones', 'diario'), nuevo), ...siSigue(version) }])) return nuevo;
    }
    throw new Error('Concurrencia: no se pudo apartar la tarea diaria');
  },
};

// Decisiones del motor desde una fecha, para el resumen diario.
export async function decisionesDesde(desde) {
  const PAGINA = 300, lista = [];
  for (let ultimo = null; ;) {
    const docs = (await pedir('POST', `${RAIZ}:runQuery`, { structuredQuery: {
      from: [{ collectionId: `${PREFIJO}decisiones` }], where: { fieldFilter: { field: { fieldPath: 'fecha' }, op: 'GREATER_THAN_OR_EQUAL', value: fecha(desde) } },
      orderBy: [{ field: { fieldPath: 'fecha' } }, { field: { fieldPath: '__name__' } }], limit: PAGINA, ...(ultimo && { startAt: { values: [ultimo.fields.fecha, { referenceValue: ultimo.name }], before: false } }),
    } })).filter((x) => x.document).map((x) => x.document);
    const de = (v) => (v?.arrayValue?.values ?? []).map((x) => x.stringValue);
    lista.push(...docs.map(({ fields: f }) => ({ conversacion: f.conversacion?.stringValue ?? null, fecha: f.fecha.timestampValue, estado: f.estado.stringValue, perfil: f.perfil?.stringValue ?? null, marca: f.marca?.stringValue ?? null,
      margen: f.margen?.doubleValue ?? null, versiones: de(f.versiones), senales: JSON.parse(f.senales.stringValue), razones: de(f.razones), estrategias: de(f.estrategias), pesos_version: f.pesos_version?.stringValue ?? null })));
    if (docs.length < PAGINA) return lista;
    ultimo = docs.at(-1);
  }
}

// Borra todo lo que dejó una prueba de taller. Sin prefijo serían los datos reales: se niega.
export async function vaciarPruebas() {
  if (!PREFIJO) throw new Error('vaciarPruebas necesita FIRESTORE_PREFIJO: no borra datos de producción');
  const nombres = (await Promise.all(['casos', 'abiertos', 'taller', 'publicaciones', 'vehiculos', 'duenos', 'oportunidades', 'interesados'].map((c) => buscar(c)))).flat();
  if (nombres.length) await pedir('POST', `${RAIZ}:commit`, { writes: nombres.map((n) => ({ delete: n })) });
  return nombres.length;
}

// Borra una conversación y sus decisiones: pruebas o solicitud del titular de los datos.
// id: el que devuelve seudonimo(teléfono, llave) en servidor.mjs.
export async function borrarConversacion(id) {
  const r = await pedir('POST', `${RAIZ}:runQuery`, { structuredQuery: {
    from: [{ collectionId: `${PREFIJO}decisiones` }], where: { fieldFilter: { field: { fieldPath: 'conversacion' }, op: 'EQUAL', value: { stringValue: id } } }, select: { fields: [{ fieldPath: '__name__' }] }, limit: 400,
  } });
  const nombres = [nombre('conversaciones', id), ...r.filter((x) => x.document).map((x) => x.document.name)];
  await pedir('POST', `${RAIZ}:commit`, { writes: nombres.map((n) => ({ delete: n })) });
  return nombres.length;
}
