// Adaptador HTTP. Cortex solo puede enviar cabeceras fijas, por eso la llave se valida aquí y no con IAM.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const MAX_BYTES = 32 * 1024;
const MAX_SENALES = 20;
const MAX_NOMBRE = 60;
const MAX_VALOR = 120;
const MAX_SITUACION = 1000;
const CAMPOS_TALLER = ['rfc', 'placa', 'razon', 'situacion', 'fecha_hora_deseada', 'km', 'nombre', 'telefono', 'correo'];
const CAMPOS_VENTAS = ['nombre', 'correo', 'telefono', 'telefono_chat', 'marca', 'modelo', 'tiempo_compra', 'fecha_hora_prueba'];
const SIN_LLENAR = /^(|null|undefined|none|ningun[ao]|n\/a|\{\{.*\}\}|\/\{.*\})$/i; // variable que Atom o el agente dejaron vacía
const RUTAS = ['GET /salud', 'POST /v1/priorizar', 'POST /v1/taller', 'POST /v1/oportunidad'];

class ErrorHttp extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}

// En las evaluaciones, el agente a veces acorta el nombre: "tipo=SUV". Solo se aceptan los que tienen un único significado.
const NOMBRES_CORTOS = {
  marca: 'marca_mencionada', modelo: 'modelo_mencionado', presupuesto: 'presupuesto_maximo', tipo: 'carroceria_deseada', carroceria: 'carroceria_deseada',
  transmision: 'transmision_deseada', combustible: 'combustible_deseado', color: 'color_deseado', anio: 'anio_deseado',
};
const USOS = { familia: 'uso_familiar', familiar: 'uso_familiar', trabajo: 'uso_trabajo', ciudad: 'uso_ciudad', aventura: 'uso_aventura' };
const simple = (x) => x.toLowerCase().replaceAll('ñ', 'ni').normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[\s_]+(de[\s_]+)?(auto|carro|coche|vehiculo)$/, ''); // "tipo_de_auto" es "tipo"
function nombrar(senal, valor) {
  const uso = simple(senal) === 'uso' && USOS[simple(valor)];
  return uso ? { senal: uso, valor: '' } : { senal: NOMBRES_CORTOS[simple(senal)] ?? senal, valor };
}

// La Petición HTTP de Atom solo llena variables de texto: "marca_mencionada=Kia; uso_familiar".
// Una variable que el agente no llenó puede llegar vacía, como "null" o con sus llaves.
function leerTexto(texto) {
  const t = texto.trim();
  if (SIN_LLENAR.test(t)) return [];
  if (t.startsWith('[')) { try { return JSON.parse(t); } catch { throw new ErrorHttp(400, 'Lista de señales inválida'); } }
  // La coma solo separa si le sigue otro nombre de señal; así "$400,000" queda entero.
  const leidas = t.split(/[;\n]|,(?=\s*[a-z]+_[a-z_]+\s*(?:[=:,;\n]|$))/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const [, senal, valor = ''] = /^([^=:]*)(?:[=:](.*))?$/s.exec(x);
    return nombrar(senal.trim(), valor.trim().replace(/^(["'])(.*)\1$/, '$2'));
  });
  // El precio que vio o quiere negociar tiene su propio nombre para que el agente no lo mande como presupuesto. No cambia qué se ofrece.
  // La prueba de manejo tampoco es una señal: se pide al registrar.
  const senales = leidas.filter((x) => !/^precio_pedido$|prueba_(de_)?manejo|test_?drive/.test(simple(x.senal).replace(/\s+/g, '_')));
  // "modelo=Magnite; referencia=Advance" es un solo dato: "Magnite Advance".
  const modelo = senales.findLast((x) => x.senal === 'modelo_mencionado');
  return modelo ? senales.filter((x) => {
    if (!['referencia', 'version'].includes(simple(x.senal))) return true;
    modelo.valor = `${modelo.valor} ${x.valor}`.trim();
  }) : senales;
}

const resumen = (t) => createHash('sha256').update(String(t ?? '')).digest();

// Atom identifica al cliente por su teléfono: dentro del motor solo circula este código, que no se puede revertir sin la llave.
export const seudonimo = (texto, llave) => createHmac('sha256', llave.trim()).update(texto.replace(/[\s()]/g, '')).digest('hex').slice(0, 32);

const id = (x, largo) => x === undefined || x === null || (typeof x === 'string' && x.length > 0 && x.length <= largo);
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

async function leerJson(req, llave) {
  const partes = [];
  let bytes = 0;
  for await (const parte of req) {
    bytes += parte.length;
    if (bytes > MAX_BYTES) throw new ErrorHttp(413, 'Cuerpo demasiado grande');
    partes.push(parte);
  }
  let cuerpo;
  try { cuerpo = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { throw new ErrorHttp(400, 'JSON inválido'); }
  if (!esObjeto(cuerpo) || !esObjeto(cuerpo._metadata ?? {})) throw new ErrorHttp(400, 'Se esperaba un objeto');
  const { conversationId = null } = cuerpo._metadata ?? {};
  const vacio = conversationId === null || (typeof conversationId === 'string' && /^\s*(null|undefined)?\s*$/i.test(conversationId)); // chat sin teléfono
  // Un marcador sin reemplazar sí se rechaza: todos los clientes compartirían la misma memoria.
  if (!vacio && (!id(conversationId, 200) || /[^\w.:@+=()\s-]/.test(conversationId))) throw new ErrorHttp(400, 'conversationId inválido');
  cuerpo._metadata = { ...cuerpo._metadata, conversationId: vacio ? undefined : seudonimo(conversationId, llave) };
  return cuerpo;
}

function leerCampos(cuerpo, campos) {
  const entrada = { _metadata: cuerpo._metadata ?? {} };
  for (const campo of campos) {
    const valor = cuerpo[campo] ?? '';
    if (typeof valor !== 'string' && !(campo === 'km' && typeof valor === 'number')) throw new ErrorHttp(400, `${campo} debe ser texto`);
    const t = String(valor).trim();
    if (t.length > (campo === 'situacion' ? MAX_SITUACION : MAX_VALOR)) throw new ErrorHttp(400, `${campo} es demasiado largo`);
    entrada[campo] = SIN_LLENAR.test(t) ? '' : t;
  }
  return entrada;
}

function leerPriorizar(cuerpo) {
  let { senales = [], descartar = [] } = cuerpo;
  const _metadata = cuerpo._metadata ?? {};
  if (typeof senales === 'string') senales = leerTexto(senales);
  // Aquí solo hay nombres, sin valores: la coma siempre separa.
  if (typeof descartar === 'string') descartar = leerTexto(descartar.trim().startsWith('[') ? descartar : descartar.replaceAll(',', ';')).map((x) => x?.senal ?? x);
  if (!Array.isArray(senales) || senales.length > MAX_SENALES || !senales.every((x) => esObjeto(x) && typeof x.senal === 'string' && x.senal.length <= MAX_NOMBRE && ['string', 'number', 'undefined'].includes(typeof (x.valor ?? undefined)) && String(x.valor ?? '').length <= MAX_VALOR)) {
    throw new ErrorHttp(400, `senales debe ser una lista de hasta ${MAX_SENALES} objetos { senal, valor } cortos`);
  }
  if (!Array.isArray(descartar) || descartar.length > MAX_SENALES || !descartar.every((x) => typeof x === 'string' && x.length <= MAX_NOMBRE)) throw new ErrorHttp(400, 'descartar debe ser una lista de nombres de señales');
  if (!id(_metadata.messageId, 400)) throw new ErrorHttp(400, 'messageId inválido');
  return { senales, descartar, _metadata };
}

export function crearServidor({ conversar, taller, ventas, salud, llave, registrar = (x) => console.log(JSON.stringify(x)) }) {
  if (!llave?.trim()) throw new Error('Falta la llave del servicio (MOTOR_LLAVE)');
  const esperada = resumen(llave.trim());
  // Rutas que registran algo a nombre del cliente. En el registro solo quedan el código, el folio y el nombre de los campos que no sirvieron, nunca sus datos.
  const registros = { [RUTAS[2]]: [taller, CAMPOS_TALLER], [RUTAS[3]]: [ventas, CAMPOS_VENTAS] };
  return createServer(async (req, res) => {
    const inicio = Date.now();
    const pedida = `${req.method} ${req.url.split('?')[0]}`;
    // La ruta la escribe quien llama: solo se registra si es una de las nuestras.
    const registro = { severity: 'INFO', ruta: RUTAS.includes(pedida) ? pedida : 'otra' };
    const responder = (codigo, cuerpo) => {
      res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(codigo === 413 && { Connection: 'close' }) });
      res.end(JSON.stringify(cuerpo));
    };
    try {
      if (registro.ruta === RUTAS[0]) return responder(200, await salud());
      if (registro.ruta === 'otra' || (registro.ruta !== RUTAS[1] && !registros[registro.ruta][0])) throw new ErrorHttp(404, 'No existe');
      if (!timingSafeEqual(resumen(req.headers['x-motor-key'] ?? req.headers['x-api-key']), esperada)) throw new ErrorHttp(401, 'Llave inválida');
      const cuerpo = await leerJson(req, llave);
      if (registros[registro.ruta]) {
        const [area, campos] = registros[registro.ruta];
        const { http, cuerpo: r } = await area.atender(leerCampos(cuerpo, campos));
        Object.assign(registro, { resultado: r.codigo, caso: r.caso_id ?? r.folio ?? null, ...((r.faltan || r.campo) && { campos: r.faltan?.join(',') ?? r.campo }) });
        return responder(http, r);
      }
      const entrada = leerPriorizar(cuerpo);
      const r = await conversar(entrada);
      Object.assign(registro, { conversacion: entrada._metadata.conversationId ?? null, estado: r.estado, marca: r.marca, perfil: r.perfil });
      if (!registro.conversacion) Object.assign(registro, { severity: 'WARNING', aviso: 'Sin conversationId: se respondió sin memoria' });
      responder(200, r);
    } catch (e) {
      const codigo = e.codigo ?? 500;
      Object.assign(registro, { severity: codigo === 500 ? 'ERROR' : 'WARNING', error: codigo === 500 ? e.stack : e.message });
      responder(codigo, { error: codigo === 500 ? 'Error interno' : e.message });
    } finally {
      registrar({ ...registro, codigo: res.statusCode, ms: Date.now() - inicio });
    }
  });
}
