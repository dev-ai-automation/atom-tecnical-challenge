// Caso de uso de taller: ubica el auto por RFC + placa, abre el caso, asigna asesor por turno y le avisa.
// Puertos: almacen { vehiculo, conocido, paraCrear, crearCaso, caso, alertas, tomarAlerta, terminarAlerta, casos, anotarCita }, alertas { enviar(caso) }, calendario { agendar(caso) } opcional, reloj().
import { createHash } from 'node:crypto';
import { ALERTAS_POR_VUELTA, crearAvisos } from './avisos.mjs';
import { leerTelefonoDelChat } from './contacto.mjs';

const GENERICOS = ['XAXX010101000', 'XEXX010101000']; // el SAT los asigna a muchos compradores: no identifican a nadie
const RAZONES = { mantenimiento: 'Mantenimiento', servicio: 'Mantenimiento', falla: 'Falla mecánica', fallamecanica: 'Falla mecánica',
  hojalateria: 'Hojalatería y pintura', hojalateriaypintura: 'Hojalatería y pintura', latoneria: 'Hojalatería y pintura', pintura: 'Hojalatería y pintura' };
const INTENTOS_GUARDAR = 15;

const huella = (t) => createHash('sha256').update(t).digest('hex');
// Los casos abiertos son de un dueño y su auto: si el auto se vende, el nuevo dueño empieza sin historial.
export const claveAbiertos = (v) => huella(`${v.rfc}|${v.vehiculo_id}`);
// Atom y el cliente hablan en hora del centro; adentro se guarda en UTC.
export const horaMexico = (iso) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)).replace(' ', 'T');
const enMexico = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const fechaReal = (a, m, d) => { const f = new Date(Date.UTC(a, m - 1, d)); return f.getUTCMonth() === m - 1 && f.getUTCDate() === d; };

// Se revisa antes de pasar a mayúsculas: algunas letras de otros alfabetos se convierten en letras normales.
const soloLetras = (texto, permitido) => { const t = String(texto ?? '').normalize('NFC'); return permitido.test(t) ? t.toUpperCase().replace(/[\s.-]/g, '') : ''; };

export function normalizarRfc(texto) {
  const rfc = soloLetras(texto, /^[A-Za-zÑñ&0-9\s.-]*$/);
  if (GENERICOS.includes(rfc)) return { motivo: 'generico' };
  const p = /^([A-ZÑ&]{3,4})(\d{2})(\d{2})(\d{2})[A-Z0-9]{3}$/.exec(rfc);
  // El RFC no dice el siglo: basta con que la fecha exista en 1900 o en 2000.
  if (!p || ![1900, 2000].some((siglo) => fechaReal(siglo + Number(p[2]), Number(p[3]), Number(p[4])))) return { motivo: 'formato' };
  return { rfc, tipo: p[1].length === 3 ? 'Persona moral' : 'Persona física' };
}
export const normalizarPlaca = (texto) => soloLetras(texto, /^[A-Za-z0-9\s.-]*$/);
// Única forma de llegar a un auto: con los dos datos. No existe una consulta que liste los autos de un RFC.
export const llaveVehiculo = (rfc, placa) => huella(`${rfc}|${placa}`);
export const llaveRfc = (rfc) => huella(`dueño|${rfc}`);

function leerRazon(texto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z_]/g, '');
  return Object.hasOwn(RAZONES, t) ? RAZONES[t] : null;
}

// null: no lo dijo. NaN: dijo un número que no se entiende ("35.000", "35,00") y hay que preguntarlo.
function leerKm(texto) {
  const t = String(texto ?? '').trim();
  if (!/\d/.test(t)) return /\bmil\b/i.test(t) ? NaN : null; // "sesenta y cinco mil"
  const p = /^(\d{1,3}(?:[, ]\d{3})+|\d+)(\.\d{1,2})?\s*(mil)?\s*(?:km|kms|kil[oó]metros)?$/i.exec(t);
  return p ? Math.ceil(Number(p[1].replace(/[, ]/g, '') + (p[2] ?? '')) * (p[3] ? 1000 : 1)) : NaN;
}

// "2026-12-30T10:00" en hora del centro de México, que desde 2022 no cambia de horario.
export function leerFecha(texto, ahora) {
  const p = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::[0-5]\d)?$/.exec(String(texto ?? '').trim());
  if (!p || !fechaReal(+p[1], +p[2], +p[3]) || +p[4] > 23 || +p[5] > 59) return null;
  const fecha = new Date(`${p[1]}-${p[2]}-${p[3]}T${p[4]}:${p[5]}:00-06:00`);
  return fecha > ahora ? fecha.toISOString() : null;
}

function sumarMeses(fecha, meses) {
  const [a, m, d] = fecha.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m + meses, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + meses, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

// Cada auto se evalúa con su propia entrega y su propio plan: que se crucen las garantías de dos autos no influye.
export function calcularGarantia({ fecha_entrega, plan }, hoy, km) {
  if (!plan || plan.estado !== 'Vigente' || !plan.garantia_meses || !plan.garantia_km || !fecha_entrega) return { estado: 'Por confirmar', base: 'Faltan datos validados del plan de la marca o la fecha de entrega' };
  const hasta = sumarMeses(fecha_entrega, plan.garantia_meses);
  const base = `Entrega ${fecha_entrega}; cubre hasta ${hasta} o ${plan.garantia_km.toLocaleString('en-US')} km, lo que ocurra primero; kilometraje: ${km === null ? 'desconocido' : km.toLocaleString('en-US')}`;
  if (hoy >= hasta || (km !== null && km > plan.garantia_km)) return { estado: 'Vencida', base };
  return { estado: km === null ? 'Por confirmar' : 'Vigente', base };
}

// Conserva al asesor que ya atiende el auto, empezando por el del caso más reciente; si ninguno está activo, sigue el turno.
function elegirAsesor(asesores, ultimo, abiertos) {
  const activos = asesores.filter((a) => a.activo && a.area !== 'Ventas').sort((a, b) => a.orden - b.orden);
  const mismo = abiertos.map((c) => activos.find((a) => a.asesor_id === c.asesor?.asesor_id)).findLast(Boolean);
  if (mismo) return { asesor: mismo, ultimo };
  const asesor = activos.find((a) => a.orden > ultimo) ?? activos[0] ?? null;
  return { asesor, ultimo: asesor ? asesor.orden : ultimo };
}

const MENSAJES = {
  FALTAN_DATOS: 'Con gusto te ayudo. Me faltan algunos datos para registrar tu visita al taller.',
  formato: 'Creo que al RFC le falta o le sobra algo. ¿Me lo compartes otra vez, tal como viene en tu factura?',
  generico: 'Ese es un RFC genérico y no me permite ubicar tu auto. ¿Me compartes el RFC del dueño?',
  SIN_REGISTRO: 'Gracias. Con esos datos no encontramos registros en nuestra base. ¿Me ayudas a revisar el RFC y la placa?',
  CASO_CREADO: 'Listo, ya registré tu caso y le avisé a tu asesor. Te confirmará la fecha y la hora.',
  SIN_ASESOR: 'Listo, ya registré tu caso. Un asesor te contactará para confirmar la fecha y la hora.',
  ALERTA_PENDIENTE: 'Listo, ya registré tu caso y quedó asignado. Tu asesor te confirma la fecha y la hora.',
  EXISTENTE_SIN_ASESOR: 'Ya tenemos registrado este caso. Un asesor te contactará para confirmar la fecha y la hora.',
  CASO_EXISTENTE: 'Ya tenemos registrado este caso y tu asesor le está dando seguimiento.',
};

export function crearTaller({ almacen, alertas, calendario = null, reloj = () => new Date(), registrar = (x) => console.log(JSON.stringify(x)) }) {
  const { reserva, enviar, reintentar } = crearAvisos({ almacen, alertas, reloj, registrar });

  // Si Calendar falla, el caso y el correo siguen: la tarea de cada 30 minutos lo vuelve a intentar.
  async function agendar(caso) {
    try {
      const cita = await calendario.agendar(caso);
      await almacen.anotarCita(caso.caso_id, cita);
      caso.cita = cita;
      return true;
    } catch (e) { registrar({ severity: 'ERROR', aviso: 'Cita sin agendar', caso: caso.caso_id, error: e.message }); return false; }
  }

  async function atender(entrada) {
    const ahora = reloj();
    const placa = normalizarPlaca(entrada.placa);
    const id = normalizarRfc(entrada.rfc);
    const razon = leerRazon(entrada.razon);
    const situacion = String(entrada.situacion ?? '').trim();
    const fecha_hora_deseada = leerFecha(entrada.fecha_hora_deseada, ahora);
    const kmDicho = leerKm(entrada.km);
    const faltan = Object.entries({ rfc: String(entrada.rfc ?? '').trim(), placa, razon, situacion, fecha_hora_deseada, km: !Number.isNaN(kmDicho) }).filter(([, v]) => !v).map(([k]) => k);
    const pedirDatos = { http: 200, cuerpo: { codigo: 'FALTAN_DATOS', mensaje: MENSAJES.FALTAN_DATOS, faltan } };

    if (!faltan.includes('rfc') && id.motivo) return { http: 200, cuerpo: { codigo: 'RFC_INVALIDO', mensaje: MENSAJES[id.motivo], motivo: id.motivo } };
    if (faltan.includes('rfc') || faltan.includes('placa')) return pedirDatos;
    // Siempre se hacen las dos consultas: ni el tiempo de respuesta dice cuál de los datos falló.
    const [vehiculo, conocido] = await Promise.all([almacen.vehiculo(llaveVehiculo(id.rfc, placa)), almacen.conocido(llaveRfc(id.rfc))]);
    if (!vehiculo) registrar({ severity: 'INFO', aviso: 'Taller sin registro', motivo: conocido ? 'La placa no corresponde al RFC' : 'RFC desconocido' });
    if (!vehiculo) return { http: 422, cuerpo: { codigo: 'SIN_REGISTRO', mensaje: MENSAJES.SIN_REGISTRO } };
    if (faltan.length) return pedirDatos;

    // El odómetro no retrocede: se usa el mayor entre lo que dice el cliente y lo ya registrado.
    const lecturas = [kmDicho, vehiculo.km_reportado].filter((x) => x !== null && x !== undefined);
    const km = lecturas.length ? Math.max(...lecturas) : null;
    const publico = (c, codigo, mensaje) => ({ http: 200, cuerpo: {
      codigo, mensaje, caso_id: c.caso_id, asesor: c.asesor?.nombre ?? null, razon: c.razon, fecha_hora_deseada: horaMexico(c.fecha_hora_deseada),
      vehiculo: { marca: vehiculo.marca, modelo: vehiculo.modelo, anio: vehiculo.anio },
    } });

    for (let intento = 1; intento <= INTENTOS_GUARDAR; intento++) {
      const { asesores, turno, abiertos } = await almacen.paraCrear(claveAbiertos(vehiculo));
      const mismo = abiertos.lista.find((c) => c.razon === razon);
      if (mismo) return publico(mismo, 'CASO_EXISTENTE', MENSAJES[mismo.asesor ? 'CASO_EXISTENTE' : 'EXISTENTE_SIN_ASESOR']);

      const { asesor, ultimo } = elegirAsesor(asesores, turno.ultimo, abiertos.lista);
      const caso = {
        caso_id: `T-${enMexico(ahora).slice(2).replaceAll('-', '')}-${huella(`${claveAbiertos(vehiculo)}|${razon}|${ahora.toISOString()}`).slice(0, 6).toUpperCase()}`,
        creado: ahora.toISOString(), estado: 'Abierto', vehiculo, asesor, razon, situacion, fecha_hora_deseada, km,
        garantia: calcularGarantia(vehiculo, enMexico(ahora), km),
        reporta: { nombre: entrada.nombre || null, telefono: leerTelefonoDelChat(entrada.telefono) || entrada.telefono || null, correo: entrada.correo || null },
        conversacion: entrada._metadata?.conversationId ?? null,
        alerta: { estado: asesor ? 'Pendiente' : 'Sin asesor', intentos: 1, hasta: reserva() },
      };
      const lista = [...abiertos.lista, { caso_id: caso.caso_id, razon, asesor: asesor && { asesor_id: asesor.asesor_id, nombre: asesor.nombre }, fecha_hora_deseada }];
      if (await almacen.crearCaso(caso, { ...turno, ultimo }, { ...abiertos, lista })) {
        if (asesor && calendario) await agendar(caso); // antes del correo, que advierte si la hora ya está ocupada
        const avisado = asesor && await enviar(caso);
        if (!asesor) registrar({ severity: 'ERROR', aviso: 'No hay asesores activos: caso sin asignar', caso: caso.caso_id });
        return publico(caso, 'CASO_CREADO', MENSAJES[avisado ? 'CASO_CREADO' : asesor ? 'ALERTA_PENDIENTE' : 'SIN_ASESOR']);
      }
      await new Promise((ok) => setTimeout(ok, Math.random() * 25 * intento));
    }
    throw new Error('Concurrencia: no se pudo guardar el caso');
  }

  // Un caso que se abrió sin asesores activos toma turno en cuanto haya alguno.
  async function asignarPendiente(caso_id) {
    const { caso, version } = await almacen.caso(caso_id);
    if (caso?.alerta.estado !== 'Sin asesor' || caso.estado === 'Cerrado') return;
    const { asesores, turno, abiertos } = await almacen.paraCrear(claveAbiertos(caso.vehiculo));
    const { asesor, ultimo } = elegirAsesor(asesores, turno.ultimo, abiertos.lista);
    if (!asesor) return;
    const lista = abiertos.lista.map((c) => (c.caso_id === caso_id ? { ...c, asesor: { asesor_id: asesor.asesor_id, nombre: asesor.nombre } } : c));
    await almacen.crearCaso({ ...caso, asesor, alerta: { estado: 'Pendiente', intentos: 0, hasta: '' } }, { ...turno, ultimo }, { ...abiertos, lista }, version);
  }

  async function reintentarAlertas() {
    for (const caso_id of await almacen.alertas('Sin asesor', ALERTAS_POR_VUELTA)) await asignarPendiente(caso_id);
    let citas = 0;
    if (calendario) for (const c of await almacen.casos()) if (c.asesor && !c.cita && c.estado !== 'Cerrado' && new Date(c.fecha_hora_deseada) > reloj() && await agendar(c)) citas++;
    return { ...await reintentar(), citas };
  }

  return { atender, reintentarAlertas };
}
