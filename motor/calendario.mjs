// Agenda en Google Calendar la visita al taller o la prueba de manejo, cada una en su propio calendario. Actúa como el dueño del calendario, igual que Gmail: no hay llaves guardadas.
// La organización no deja que una cuenta de servicio escriba en un calendario compartido (403 requiredAccessLevel).
// El evento nace "Por confirmar": la fecha la confirma el asesor o el especialista.
import { crearAutorizacion, enMexico, escapar, nombreAuto, unaLinea } from './gmail.mjs';

const PERMISO = 'https://www.googleapis.com/auth/calendar.events.owned';
const DURACION_MS = 3_600_000;
// Google acepta a-v y 0-9: el folio en minúsculas ya cumple, y al ser siempre el mismo impide duplicar el evento.
const idEvento = (caso_id) => caso_id.toLowerCase().replaceAll('-', '');

function visita(caso) {
  const { vehiculo: v, reporta: r } = caso;
  const auto = nombreAuto(v);
  return { fecha: caso.fecha_hora_deseada, titulo: [caso.razon, auto, r.nombre], datos: { Folio: caso.caso_id, 'Fecha pedida': `${enMexico(caso.fecha_hora_deseada)} (centro de México)`, Auto: `${auto}, placa ${v.placa}`, Asesor: caso.asesor.nombre, 'Quien escribe': [r.nombre, r.telefono].filter(Boolean).join(', ') || 'No lo indicó', Reporta: caso.situacion } };
}
function pruebaDeManejo(caso) {
  const { prueba: p, contacto: c } = caso;
  const auto = nombreAuto({ marca: caso.marca, modelo: p.modelo });
  return { fecha: p.fecha_hora, titulo: ['Prueba de manejo', auto, c.nombre], datos: { Folio: caso.caso_id, 'Fecha pedida': `${enMexico(p.fecha_hora)} (centro de México)`, Auto: auto, 'Versión': p.version ?? 'Por definir', Especialista: caso.asesor.nombre, Cliente: `${c.nombre}, ${c.telefono}` } };
}

function evento(caso, { titulo, datos }, inicio, fin) {
  return {
    id: idEvento(caso.caso_id), status: 'tentative', summary: unaLinea(['Por confirmar', ...titulo].filter(Boolean).join(' · ')),
    description: Object.entries(datos).map(([k, x]) => `<b>${k}:</b> ${escapar(unaLinea(x))}`).join('<br>'),
    start: { dateTime: inicio, timeZone: 'America/Mexico_City' }, end: { dateTime: fin, timeZone: 'America/Mexico_City' },
    extendedProperties: { private: { asesor: caso.asesor.asesor_id, caso: caso.caso_id } },
  };
}

export function crearCalendario({ calendario, remitente, cuentaServicio, credencial, red = fetch }) {
  const EVENTOS = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendario)}/events`;
  // Los errores dicen solo el paso, el código y el motivo de Google: el resto de la respuesta puede traer datos del cliente.
  async function pedir(paso, url, opciones, aceptados = []) {
    const r = await red(url, { signal: AbortSignal.timeout(4000), ...opciones });
    if (!r.ok && !aceptados.includes(r.status)) {
      const motivo = (await r.json().catch(() => null))?.error?.errors?.[0]?.reason;
      throw new Error(`Calendar, ${paso}: ${r.status}${/^[a-z]+$/i.test(motivo ?? '') ? ` ${motivo}` : ''}`);
    }
    try { return await r.json(); } catch { throw new Error(`Calendar, ${paso}: respuesta ilegible`); }
  }
  const autorizar = crearAutorizacion({ alcance: PERMISO, remitente, cuentaServicio, credencial, leer: (paso, url, opciones) => pedir(paso, url, { method: 'POST', ...opciones }) });
  return {
    async agendar(caso) {
      const cita = caso.tipo === 'venta' ? pruebaDeManejo(caso) : visita(caso);
      const inicio = new Date(cita.fecha).toISOString(), fin = new Date(new Date(inicio).getTime() + DURACION_MS).toISOString();
      const headers = { Authorization: `Bearer ${await autorizar()}`, 'Content-Type': 'application/json' }, nuevo = evento(caso, cita, inicio, fin);
      await pedir('alta', EVENTOS, { method: 'POST', headers, body: JSON.stringify(nuevo) }, [409]); // 409: ya se había creado, o el asesor lo borró
      // Se revisa después de crear: si dos casos entran a la vez, al menos uno ve al otro.
      const { items = [] } = await pedir('revisión', `${EVENTOS}?${new URLSearchParams({ timeMin: inicio, timeMax: fin, singleEvents: 'true', maxResults: '50', privateExtendedProperty: `asesor=${caso.asesor.asesor_id}` })}`, { headers });
      return { evento_id: nuevo.id, choque: items.some((e) => e.id !== nuevo.id && e.status !== 'cancelled') };
    },
  };
}

// cual: CALENDARIO_CITAS (taller) o CALENDARIO_PRUEBAS (ventas). Sin configurarlo, todo funciona igual y no se agenda nada.
export function calendarioDelEntorno(credencial, cual) {
  const { [cual]: calendario, GMAIL_REMITENTE: remitente, GMAIL_CUENTA_SERVICIO: cuentaServicio } = process.env;
  return calendario && remitente && cuentaServicio ? crearCalendario({ calendario, remitente, cuentaServicio, credencial }) : null;
}
