// Envía la alerta al asesor con Gmail. Cloud Run firma con su propia identidad: no hay llaves ni contraseñas guardadas.
// Requiere que el administrador de Google Workspace autorice la cuenta de servicio solo para enviar correo.
import { randomUUID } from 'node:crypto';

const PERMISO = 'https://www.googleapis.com/auth/gmail.send';
const TOKEN = 'https://oauth2.googleapis.com/token';

export const unaLinea = (t) => String(t ?? '').replace(/[\r\n]+/g, ' ').trim();
export const escapar = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replaceAll('&#60;', '&lt;').replaceAll('&#62;', '&gt;');
const base64 = (t) => Buffer.from(t, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
export const enMexico = (iso) => new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'full', timeStyle: 'short' }).format(new Date(iso));

// Algunos modelos ya traen la marca: "Mazda 3" no se escribe "Mazda Mazda 3".
export const nombreAuto = (v) => unaLinea(`${v.modelo.startsWith(`${v.marca} `) ? '' : `${v.marca} `}${v.modelo} ${v.anio ?? ''}`);
export const esCorreo = (t) => /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(t ?? '');

function contenidoTaller(caso) {
  const { vehiculo: v, reporta: r } = caso;
  const auto = nombreAuto(v);
  return { asunto: `${auto}: ${caso.razon}`, novedad: 'un caso nuevo de taller', cierre: `Caso ${caso.caso_id}`, datos: [
    ['Cliente', `${v.cliente} (RFC terminado en ${v.rfc.slice(-3)})`],
    ['Quien escribe', [r.nombre, r.telefono, r.correo].filter(Boolean).join(', ') || 'No lo indicó'],
    ['Auto', `${auto}, placa ${v.placa}, NIV terminado en ${v.vehiculo_id.slice(-6)}`],
    ['Razón', caso.razon], ['Reporta', caso.situacion], ['Fecha deseada', `${enMexico(caso.fecha_hora_deseada)} (centro de México)`],
    ...(caso.cita?.choque ? [['Atención', 'Ya tienes otra cita a esa hora. Acuerda con el cliente cuál mover.']] : []),
    ['Garantía', `${caso.garantia.estado}. ${caso.garantia.base}. Sujeta a revisión en el taller.`],
  ] };
}
function contenidoVenta(caso) {
  const interes = caso.modelo ? nombreAuto(caso) : caso.marca, p = caso.prueba;
  const manejar = p && nombreAuto({ marca: caso.marca, modelo: p.modelo });
  return { asunto: p ? `Prueba de manejo: ${manejar}` : `${interes}: ${caso.tiempo_compra}`, novedad: p ? 'una prueba de manejo por confirmar' : 'una oportunidad de venta nueva', cierre: `Oportunidad ${caso.caso_id}`, datos: [
    ...(p ? [['Prueba de manejo', `${manejar}, ${enMexico(p.fecha_hora)} (centro de México), por confirmar`]] : []),
    ...(p?.choque ? [['Atención', 'Ya tienes otra prueba de manejo a esa hora. Acuerda con el cliente cuál mover.']] : []),
    ['Cliente', caso.contacto.nombre], ['Teléfono', caso.contacto.telefono], ['Correo', caso.contacto.correo],
    ['Interés', caso.modelo ? interes : `${interes}, modelo por definir`], ['Versión', caso.version ?? 'Por definir'], ['Piensa comprar', caso.tiempo_compra],
    ['Presupuesto', caso.presupuesto ? `$${caso.presupuesto.toLocaleString('en-US')}` : 'No lo indicó'], ['Perfil', caso.perfil ?? 'Sin clasificar'],
  ] };
}

export function construirCorreo(caso, remitente) {
  // Lleva datos personales: solo sale a un buzón del mismo dominio que lo envía.
  if (!esCorreo(caso.asesor.correo) || caso.asesor.correo.split('@')[1] !== remitente.split('@')[1]) throw new Error('El asesor no tiene un buzón válido del dominio');
  const { asunto, novedad, cierre, datos } = caso.tipo === 'venta' ? contenidoVenta(caso) : contenidoTaller(caso);
  const filas = datos.map(([k, x]) => [k, unaLinea(x)]);
  const saludo = `Hola, ${unaLinea(caso.asesor.nombre)}: tienes ${novedad}.`;
  const texto = `${saludo}\n\n${filas.map(([k, x]) => `${k}: ${x}`).join('\n')}\n\n${cierre}`;
  const html = `<p>${escapar(saludo)}</p><table cellpadding="6">${filas.map(([k, x]) => `<tr><th align="left" valign="top">${k}</th><td>${escapar(x)}</td></tr>`).join('')}</table><p>${cierre}</p>`;
  const corte = `caso-${randomUUID()}`;
  const parte = (tipo, contenido) => `--${corte}\r\nContent-Type: ${tipo}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${base64(contenido)}\r\n`;
  return [
    `From: ${unaLinea(remitente)}`, `To: ${unaLinea(caso.asesor.correo)}`,
    `Subject: =?UTF-8?B?${Buffer.from(`[${caso.caso_id}] ${asunto}`, 'utf8').toString('base64')}?=`,
    'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${corte}"`,
  ].join('\r\n') + `\r\n\r\n${parte('text/plain', texto)}${parte('text/html', html)}--${corte}--\r\n`;
}

// Permiso para actuar como el buzón "remitente", solo en el alcance que autorizó el administrador. leer(paso, url, opciones) hace el POST.
export function crearAutorizacion({ alcance, remitente, cuentaServicio, credencial, leer }) {
  let permiso = { valor: '', vence: 0 };
  return async function autorizar() {
    if (Date.now() < permiso.vence) return permiso.valor;
    const iat = Math.floor(Date.now() / 1000);
    const { signedJwt } = await leer('firma', `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${cuentaServicio}:signJwt`, {
      headers: { Authorization: `Bearer ${await credencial()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: JSON.stringify({ iss: cuentaServicio, sub: remitente, scope: alcance, aud: TOKEN, iat, exp: iat + 3600 }) }),
    });
    const t = await leer('permiso', TOKEN, { body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedJwt }) });
    permiso = { valor: t.access_token, vence: Date.now() + (t.expires_in - 120) * 1000 };
    return permiso.valor;
  };
}

export function crearAlertas({ remitente, cuentaServicio, credencial, red = fetch }) {
  // Los errores dicen solo el paso y el código: la respuesta de Google puede traer datos del correo.
  async function pedir(paso, url, opciones) {
    const r = await red(url, { method: 'POST', signal: AbortSignal.timeout(8000), ...opciones });
    if (!r.ok) throw new Error(`Gmail, ${paso}: ${r.status}`);
    return r;
  }
  async function leer(paso, ...x) {
    const r = await pedir(paso, ...x);
    try { return await r.json(); } catch { throw new Error(`Gmail, ${paso}: respuesta ilegible`); }
  }
  const autorizar = crearAutorizacion({ alcance: PERMISO, remitente, cuentaServicio, credencial, leer });
  return {
    // Basta el código de éxito: leer el cuerpo podría fallar después de enviado y repetir el correo.
    async enviar(caso) {
      await pedir('envío', 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        headers: { Authorization: `Bearer ${await autorizar()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: Buffer.from(construirCorreo(caso, remitente), 'utf8').toString('base64url') }),
      });
    },
  };
}

// Sin Gmail configurado los casos se guardan igual y sus alertas quedan pendientes.
export function alertasDelEntorno(credencial) {
  const { GMAIL_REMITENTE: remitente, GMAIL_CUENTA_SERVICIO: cuentaServicio } = process.env;
  return remitente && cuentaServicio ? crearAlertas({ remitente, cuentaServicio, credencial }) : { async enviar() { throw new Error('Gmail sin configurar'); } };
}
