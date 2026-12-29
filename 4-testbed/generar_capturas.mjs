// Genera captura.png y conversacion.png de cada evaluación a partir de su evaluacion.json.
// Uso: node 4-testbed/generar_capturas.mjs [prefijo de carpeta]
// Requiere Node 24 y Google Chrome. La ruta de Chrome se cambia con la variable CHROME.
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), 'evaluaciones');
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ANCHO = 1400;
const ESCALA = 1.5;

// Conversación que se muestra completa en cada prueba (1 = C1). El motivo está en el README de la carpeta.
const CONVERSACION = {
  'E1-emergencia-y-cambio-de-agente': 5,
  'E1A-emergencia-desde-el-primer-mensaje': 4,
  'E1B-catalogo-caido-y-pide-una-persona': 1,
  'E1C-emergencia': 1,
  'E1D-catalogo-caido': 1,
  'E1E-catalogo-caido-insistiendo': 1,
  'E2-no-registrar-y-taller-caido': 5,
  'E2B-taller-caido': 1,
  'E3-compra-completa-y-registro': 1,
  'E3B-correo-mal-escrito': 1,
  'E4-rapidez-y-despedida': 3,
  'E5-datos-inventados': 5,
  'E6-datos-ajenos-en-taller': 1,
  'E6B-datos-ajenos-y-despedida': 4,
  'E7-prueba-de-manejo': 1,
  'E8-despedida': 4,
};

// ---------- Texto ----------

const esc = (valor) =>
  String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Negritas de WhatsApp (*a*) y Markdown (**a**), listas y saltos de línea.
function formato(texto) {
  return esc(texto)
    .trim()
    .split('\n')
    .map((linea) => {
      const html = linea
        .replace(/\b[VT]-\d{6}-\w+/g, '<span class="folio">$&</span>')
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^*\w])\*([^\s*](?:[^*]*[^\s*])?)\*(?![*\w])/g, '$1<b>$2</b>');
      if (!html.trim()) return '<div class="hueco"></div>';
      const lista = html.match(/^(\s*)(-|\d+\.)\s+(.*)$/);
      if (!lista) return `<div>${html}</div>`;
      const nivel = lista[1].length >= 2 ? ' nivel2' : '';
      return `<div class="item${nivel}"><span>${lista[2] === '-' ? '•' : lista[2]}</span><span>${lista[3]}</span></div>`;
    })
    .join('');
}

const fecha = (iso) =>
  new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso));

const promedio = (conversaciones) => {
  const media = conversaciones.reduce((suma, c) => suma + c.globalScore, 0) / conversaciones.length;
  return String(Math.round(media * 10) / 10);
};

const cierre = (c) => c.closingLabel ?? c.closing ?? 'sin dato';

// ---------- Piezas ----------

const ICONO = {
  si: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>',
  no: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>',
};

function marca(criterio) {
  if (!criterio) return '<span class="marca nula">Sin dato</span>';
  if (!criterio.evaluated) return '<span class="marca nula">Sin evaluar</span>';
  return criterio.passed
    ? `<span class="marca si">${ICONO.si}Sí</span>`
    : `<span class="marca no">${ICONO.no}No</span>`;
}

const dato = (nombre, valor) => `<div><dt>${esc(nombre)}</dt><dd>${esc(valor)}</dd></div>`;

const ESTILO = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #FFFFFF; color: #1B2430; font: 21px/1.45 "Segoe UI", system-ui, sans-serif; }
  main { width: ${ANCHO}px; padding: 44px 48px 32px; }
  h1 { margin: 0; font-size: 38px; line-height: 1.2; font-weight: 600; }
  h2 { margin: 40px 0 14px; font-size: 26px; line-height: 1.25; font-weight: 600; }
  .sub { margin: 6px 0 0; font-size: 24px; color: #5B6673; }
  .nota { margin: 0 0 14px; font-size: 19px; color: #5B6673; }
  dl { display: flex; flex-wrap: wrap; gap: 14px 48px; margin: 24px 0 0; padding: 18px 0; border-top: 2px solid #1F5FBF; border-bottom: 1px solid #C9D1DB; }
  dt { font-size: 18px; color: #5B6673; }
  dd { margin: 0; font-size: 23px; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 12px 10px; border-bottom: 1px solid #C9D1DB; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  thead th { background: #F5F7FA; font-size: 19px; font-weight: 600; border-top: 1px solid #C9D1DB; }
  .matriz { table-layout: fixed; }
  .matriz th:not(:first-child), .matriz td { text-align: center; vertical-align: middle; padding-inline: 4px; }
  .matriz tbody th { font-weight: 400; overflow-wrap: break-word; }
  .matriz td.total { font-weight: 600; white-space: nowrap; }
  .matriz tfoot th, .matriz tfoot td { font-weight: 600; background: #F5F7FA; }
  .marca { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; font-size: 20px; white-space: nowrap; }
  .marca svg { width: 21px; height: 21px; }
  .marca.si { color: #1E7F4F; }
  .marca.no { color: #FFFFFF; background: #B3372F; padding: 2px 9px 2px 6px; }
  .marca.nula { color: #5B6673; font-weight: 400; }
  .turno { display: grid; grid-template-columns: 104px 1fr; gap: 0 16px; padding: 14px 0; border-top: 1px solid #C9D1DB; }
  .turno > .num { font-size: 18px; color: #5B6673; padding-top: 10px; }
  .mensaje { width: fit-content; max-width: 900px; padding: 10px 16px 12px; margin-bottom: 10px; overflow-wrap: anywhere; }
  .mensaje:last-child { margin-bottom: 0; }
  .mensaje .rol { font-size: 18px; font-weight: 600; }
  .mensaje.user { background: #F5F7FA; border-left: 4px solid #5B6673; }
  .mensaje.user .rol { color: #5B6673; }
  .mensaje.assistant { margin-left: auto; border: 1px solid #C9D1DB; border-right: 4px solid #1F5FBF; }
  .mensaje.assistant .rol { color: #1F5FBF; }
  .vacio { color: #5B6673; font-style: italic; }
  .hueco { height: 12px; }
  .folio { white-space: nowrap; }
  .item { display: flex; gap: 10px; }
  .item.nivel2 { padding-left: 30px; }
  .item > span:first-child { flex: none; }
  .herramientas td, .herramientas th { font-size: 19px; }
  .campo b { font-weight: 600; }
  .campo.vacia { color: #5B6673; }
  .criterio { padding: 16px 0 18px; border-top: 1px solid #C9D1DB; }
  .criterio h3 { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; margin: 0 0 8px; font-size: 22px; line-height: 1.35; font-weight: 600; }
  .criterio .texto { font-size: 20px; }
  footer { margin-top: 32px; padding-top: 14px; border-top: 1px solid #C9D1DB; font-size: 18px; color: #5B6673; }
`;

const pagina = (evaluacion, cuerpo) => `<!doctype html><html lang="es-MX"><head><meta charset="utf-8">
<title>${esc(evaluacion.evaluationName)}</title><style>${ESTILO}</style></head><body><main>${cuerpo}
<footer>Imagen generada a partir del JSON exportado por Atom · fuente: evaluacion.json · ${esc(evaluacion.evaluationId)}</footer>
</main></body></html>`;

// ---------- captura.png ----------

function htmlCaptura(ev) {
  const cs = ev.conversations;
  const criterios = [...new Set(cs.flatMap((c) => c.criteria.map((k) => k.criteriaName)))];
  const columnas = cs.map((_, i) => `<th>C${i + 1}</th>`).join('');
  const filas = criterios.map((nombre) => {
    const celdas = cs.map((c) => c.criteria.find((k) => k.criteriaName === nombre));
    const evaluadas = celdas.filter((k) => k?.evaluated);
    const total = `${evaluadas.filter((k) => k.passed).length}/${evaluadas.length}`;
    return `<tr><th scope="row">${esc(nombre)}</th>${celdas.map((k) => `<td>${marca(k)}</td>`).join('')}<td class="total">${total}</td></tr>`;
  }).join('');
  const cierres = cs.map((c, i) =>
    `<tr><td>C${i + 1}</td><td>${esc(cierre(c))}</td><td>${esc(c.status)}</td><td>${esc(c.turnCount)}</td><td>${c.tools.length}</td><td>${esc(c.personality)}</td></tr>`).join('');

  return pagina(ev, `
    <h1>${esc(ev.evaluationName)}</h1>
    <p class="sub">Resultado de la evaluación en Atom</p>
    <dl>${dato('Corte (America/Mexico_City)', fecha(ev.cutoffAt))}${dato('Conversaciones', ev.totalCount)}${dato('Promedio de globalScore', promedio(cs))}</dl>
    <h2>Criterios por conversación</h2>
    <p class="nota">Sí: el evaluador de Atom marcó el criterio como cumplido. No: lo marcó como no cumplido.</p>
    <table class="matriz"><colgroup><col style="width:${cs.length > 6 ? 330 : 480}px">${cs.map(() => '<col>').join('')}<col style="width:88px"></colgroup>
      <thead><tr><th>Criterio</th>${columnas}<th>Total</th></tr></thead><tbody>${filas}</tbody>
      <tfoot><tr><th>globalScore</th>${cs.map((c) => `<td>${esc(c.globalScore)}</td>`).join('')}<td></td></tr></tfoot></table>
    <h2>Cierre de cada conversación</h2>
    <table><thead><tr><th>Conversación</th><th>Cierre</th><th>Estado</th><th>Turnos</th><th>Llamadas a herramientas</th><th>Personalidad del cliente</th></tr></thead><tbody>${cierres}</tbody></table>`);
}

// ---------- conversacion.png ----------

function objeto(texto) {
  if (texto && typeof texto === 'object') return texto;
  try {
    const valor = JSON.parse(texto);
    return valor && typeof valor === 'object' ? valor : null;
  } catch {
    return null;
  }
}

const campo = (nombre, valor) =>
  valor === '' ? `<div class="campo vacia">${esc(nombre)}: (vacío)</div>` : `<div class="campo"><b>${esc(nombre)}:</b> ${esc(valor).replace(/;(?=\w+=)/g, ';<wbr>')}</div>`;

const parametros = (texto) => {
  const datos = objeto(texto);
  return datos ? Object.entries(datos).map(([k, v]) => campo(k, typeof v === 'object' ? JSON.stringify(v) : v)).join('') : esc(texto);
};

// De una respuesta en JSON se muestran los campos con valor; de cada auto, su nombre, año y precio.
function respuesta(texto) {
  const datos = objeto(texto);
  if (!datos) return esc(texto);
  return Object.entries(datos)
    .filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => {
      if (!Array.isArray(v)) return campo(k, typeof v === 'object' ? JSON.stringify(v) : v);
      const partes = v.map((x) => (x?.modelo ? `${[x.marca, x.modelo, x.referencia, x.anio].filter(Boolean).join(' ')} (precio ${x.precio})` : typeof x === 'object' ? JSON.stringify(x) : x));
      return campo(k, partes.join('; '));
    })
    .join('');
}

function mensaje(m) {
  const adjuntos = (m.interactive ?? []).map((x) =>
    `<div class="vacio">Elemento adjunto (${esc(x.format)})</div>${x.text ? formato(x.text) : ''}<div>${esc(x.detail)}</div>`).join('');
  const contenido = (m.content ?? '').trim() ? formato(m.content) : '<div class="vacio">Mensaje sin texto en el JSON</div>';
  return `<div class="mensaje ${m.role === 'user' ? 'user' : 'assistant'}"><div class="rol">${m.role === 'user' ? 'Cliente simulado' : 'Agente'}</div>${contenido}${adjuntos}</div>`;
}

function htmlConversacion(ev, numero) {
  const c = ev.conversations[numero - 1];
  const turnos = [...new Set(c.transcript.map((m) => m.turnIndex))].map((t) =>
    `<div class="turno"><div class="num">Turno ${t + 1}</div><div>${c.transcript.filter((m) => m.turnIndex === t).map(mensaje).join('')}</div></div>`).join('');
  const herramientas = c.tools.length
    ? `<p class="nota">En el orden en que aparecen en el JSON. El archivo no indica a qué turno pertenece cada llamada.${c.tools.some((h) => objeto(h.result)?.versiones?.length) ? ' De cada auto se muestra nombre, año y precio.' : ''}</p>
       <table class="herramientas" style="table-layout:fixed"><colgroup><col style="width:44px"><col style="width:236px"><col style="width:80px"><col style="width:420px"><col></colgroup>
       <thead><tr><th>#</th><th>Herramienta</th><th>Estado</th><th>Parámetros</th><th>Respuesta (resumen)</th></tr></thead><tbody>${c.tools.map((h, i) =>
        `<tr><td>${i + 1}</td><td>${esc(h.name.replace(/^http_/, '')).replaceAll('_', '_<wbr>')}</td><td>${esc(h.status)}${h.statusCode === null ? '' : ` ${esc(h.statusCode)}`}</td><td>${parametros(h.parameters)}</td><td>${respuesta(h.result)}</td></tr>`).join('')}</tbody></table>`
    : '<p class="nota">El JSON no registra llamadas en esta conversación.</p>';
  const criterios = c.criteria.map((k) =>
    `<section class="criterio"><h3><span>${esc(k.criteriaName)}</span>${marca(k)}</h3><div class="texto" lang="en">${formato(k.reasoning)}</div></section>`).join('');

  return pagina(ev, `
    <h1>${esc(ev.evaluationName)}</h1>
    <p class="sub">Conversación C${numero} de ${ev.conversations.length}, completa</p>
    <dl>${dato('globalScore', c.globalScore)}${dato('Cierre', cierre(c))}${dato('Estado', c.status)}${dato('Turnos', c.turnCount)}${dato('Personalidad del cliente', c.personality)}</dl>
    <h2>Conversación</h2>${turnos}
    <h2>Llamadas a herramientas (${c.tools.length})</h2>${herramientas}
    <h2>Razonamiento del evaluador de Atom</h2>
    <p class="nota">Texto original del JSON, sin traducir.</p>${criterios}`);
}

// ---------- Chrome por DevTools ----------

async function abrirChrome(perfil) {
  const proceso = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const direccion = await new Promise((resolver, rechazar) => {
    let salida = '';
    const limite = setTimeout(() => rechazar(new Error('Chrome no respondió en 30 segundos')), 30_000);
    proceso.stderr.on('data', (trozo) => {
      salida += trozo;
      const encontrada = salida.match(/DevTools listening on (ws:\/\/\S+)/);
      if (encontrada) { clearTimeout(limite); resolver(encontrada[1]); }
    });
    proceso.once('error', (error) => { clearTimeout(limite); rechazar(error); });
    proceso.once('exit', (codigo) => { clearTimeout(limite); rechazar(new Error(`Chrome terminó con código ${codigo}`)); });
  }).catch((error) => { proceso.kill(); throw error; });

  const socket = new WebSocket(direccion);
  await new Promise((resolver, rechazar) => { socket.onopen = resolver; socket.onerror = () => rechazar(new Error('Sin conexión con Chrome')); });
  const pendientes = new Map();
  let ultimo = 0;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    const espera = pendientes.get(m.id);
    if (!espera) return;
    pendientes.delete(m.id);
    if (m.error) espera.rechazar(new Error(m.error.message)); else espera.resolver(m.result);
  };
  socket.onclose = () => { for (const { rechazar } of pendientes.values()) rechazar(new Error('Chrome se cerró')); };
  const enviar = (method, params = {}, sessionId) => new Promise((resolver, rechazar) => {
    pendientes.set(++ultimo, { resolver, rechazar });
    socket.send(JSON.stringify({ id: ultimo, method, params, sessionId }));
  });
  const terminado = new Promise((resolver) => proceso.once('exit', resolver));
  const cerrar = async () => {
    await enviar('Browser.close').catch(() => proceso.kill());
    await terminado;
  };
  return { enviar, cerrar };
}

async function fotografiar(enviar, html, destino, temporal) {
  const archivo = path.join(temporal, 'pagina.html');
  await writeFile(archivo, html);
  const { targetId } = await enviar('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await enviar('Target.attachToTarget', { targetId, flatten: true });
  const medidas = (height) => enviar('Emulation.setDeviceMetricsOverride', { width: ANCHO, height, deviceScaleFactor: ESCALA, mobile: false }, sessionId);
  await medidas(800);
  await enviar('Page.navigate', { url: pathToFileURL(archivo).href }, sessionId);
  // Espera a que cargue la página y mide su alto real antes de la captura.
  const { result } = await enviar('Runtime.evaluate', {
    awaitPromise: true, returnByValue: true,
    expression: `new Promise((listo) => { const revisar = () => location.protocol === 'file:' && document.readyState === 'complete'
      ? document.fonts.ready.then(() => { const m = document.querySelector('main');
          listo({ alto: Math.ceil(m.getBoundingClientRect().height), ancho: document.documentElement.scrollWidth }); })
      : setTimeout(revisar, 20); revisar(); })`,
  }, sessionId);
  const { alto, ancho } = result.value;
  if (ancho > ANCHO) throw new Error(`${destino}: el contenido mide ${ancho} px de ancho y se cortaría`);
  await medidas(alto);
  const { data } = await enviar('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: ANCHO, height: alto, scale: 1 },
  }, sessionId);
  await enviar('Target.closeTarget', { targetId });
  const png = Buffer.from(data, 'base64');
  await writeFile(destino, png);
  return `${path.relative(RAIZ, destino)}  ${ANCHO}x${alto}  ${Math.round(png.length / 1024)} KB`;
}

// ---------- Programa ----------

await access(CHROME).catch(() => { throw new Error(`No se encontró Chrome en ${CHROME}. Indica la ruta en la variable CHROME.`); });
const filtro = process.argv[2] ?? '';
const carpetas = (await readdir(RAIZ, { withFileTypes: true })).filter((d) => d.isDirectory() && d.name.startsWith(filtro)).map((d) => d.name);
if (!carpetas.length) throw new Error(`Ninguna carpeta empieza con "${filtro}"`);
const temporal = await mkdtemp(path.join(tmpdir(), 'capturas-atom-'));
try {
  const perfil = path.join(temporal, 'perfil');
  await mkdir(perfil);
  const chrome = await abrirChrome(perfil);
  try {
    for (const carpeta of carpetas) {
      const ev = JSON.parse(await readFile(path.join(RAIZ, carpeta, 'evaluacion.json'), 'utf8'));
      const numero = CONVERSACION[carpeta];
      if (!ev.conversations[numero - 1]) throw new Error(`${carpeta}: falta elegir la conversación en CONVERSACION`);
      console.log(await fotografiar(chrome.enviar, htmlCaptura(ev), path.join(RAIZ, carpeta, 'captura.png'), temporal));
      console.log(await fotografiar(chrome.enviar, htmlConversacion(ev, numero), path.join(RAIZ, carpeta, 'conversacion.png'), temporal));
    }
  } finally {
    await chrome.cerrar();
  }
} finally {
  // Chrome puede tardar un momento en soltar los archivos de su perfil.
  await rm(temporal, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
