// Caso de uso de ventas: registra a un interesado, lo asigna al especialista de la marca, le avisa y, si la pidió, agenda su prueba de manejo.
// Puertos: almacen { contexto, paraCrear, crear, asignar, anotarPrueba, caso, casos, alertas, tomarAlerta, terminarAlerta }, catalogo(), alertas { enviar(caso) }, calendario { agendar(caso) }, reloj().
// Una prueba de manejo por oportunidad: la fecha queda por confirmar y los cambios los hace el especialista.
import { createHash } from 'node:crypto';
import { ALERTAS_POR_VUELTA, crearAvisos } from './avisos.mjs';
import { leerVersion } from './conversar.mjs';
import { leerCorreo, leerTelefono, leerTelefonoDelChat } from './contacto.mjs';
import { enMexico, nombreAuto } from './gmail.mjs';
import { horaMexico, leerFecha } from './taller.mjs';

const INTENTOS_GUARDAR = 5;
const TIEMPOS = ['Este mes', 'De 1 a 3 meses', 'De 3 a 6 meses', 'Más de 6 meses', 'Solo se informa'];
const POR_DEFINIR = /^(pordefinir|aunno(sabe|se|decide)|no(sabe|se)|ninguno|indeciso)$/;

const huella = (t) => createHash('sha256').update(t).digest('hex');
const simple = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hoyMexico = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

function leerInteres(entrada, copia) {
  const alias = Object.entries(copia.senales?.marca_mencionada?.efecto?.alias ?? {}).find(([nombre]) => simple(nombre) === simple(entrada.marca))?.[1];
  const marca = copia.marcas.find((m) => simple(m) === simple(alias ?? entrada.marca));
  if (!marca) return { campo: 'marca', error: 'Esa marca no la manejamos.', opciones: copia.marcas };
  const pedido = simple(entrada.modelo);
  if (!pedido || POR_DEFINIR.test(pedido)) return { marca, modelo: null, version: null };
  const suyas = copia.versiones.filter((x) => x.marca === marca);
  const modelos = [...new Set(suyas.map((x) => x.modelo))];
  // "K3 Cross" también contiene "K3": gana el nombre más largo.
  const modelo = modelos.filter((m) => pedido.includes(simple(m))).sort((a, b) => b.length - a.length)[0];
  if (!modelo) return { campo: 'modelo', error: `Ese modelo no está entre los de ${marca} que manejamos.`, opciones: modelos };
  return { marca, modelo, version: leerVersion(entrada.modelo, modelo, suyas)?.clave ?? null };
}

// "2 meses", "medio año" o "más de 3 meses": la gente no contesta con nuestras opciones. Sin unidad de tiempo no se adivina.
const NUMEROS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, medio: 0.5, media: 0.5 };
const MESES_POR = { dia: 1 / 30, semana: 1 / 4.4, mes: 1, ano: 12 };
function leerTiempo(texto) {
  const exacta = TIEMPOS.find((t) => simple(t).replace(/^de/, '') === simple(texto).replace(/^de/, ''));
  if (exacta) return exacta;
  const t = String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/\best[ea] (semana|mes)\b/.test(t)) return TIEMPOS[0];
  if (/\b(proximo mes|mes que (viene|entra)|siguiente mes)\b/.test(t)) return TIEMPOS[1];
  const [, numero, unidad] = /\b(\d+|[a-z]+) (dia|semana|mes|ano)(?:e?s)?\b/.exec(t) ?? [];
  const cuantos = NUMEROS[numero] ?? Number(numero);
  if (!(cuantos > 0)) return undefined;
  const meses = cuantos * MESES_POR[unidad] + (/\bmas de\b/.test(t) ? 0.1 : /\bmenos de\b/.test(t) ? -0.1 : 0);
  return meses < 1 ? TIEMPOS[0] : meses <= 3 ? TIEMPOS[1] : meses <= 6 ? TIEMPOS[2] : TIEMPOS[3];
}

const elegirEspecialista = (asesores, marca) => asesores.filter((a) => a.activo && a.area === 'Ventas' && a.marcas?.includes(marca)).sort((a, b) => a.orden - b.orden)[0] ?? null;

export function crearVentas({ almacen, catalogo, alertas, calendario = null, reloj = () => new Date(), registrar = (x) => console.log(JSON.stringify(x)) }) {
  const avisos = crearAvisos({ almacen, alertas, reloj, registrar });

  // Si Calendar falla, el registro y el correo siguen: la tarea de cada 30 minutos lo vuelve a intentar.
  async function agendar(caso) {
    try {
      const cita = await calendario.agendar(caso);
      await almacen.anotarPrueba(caso.caso_id, cita);
      Object.assign(caso.prueba, cita);
      return true;
    } catch (e) { registrar({ severity: 'ERROR', aviso: 'Prueba de manejo sin agendar', caso: caso.caso_id, error: e.message }); return false; }
  }
  async function agendarYAvisar(caso) {
    if (!caso.asesor) return false;
    if (calendario && caso.prueba && !caso.prueba.evento_id) await agendar(caso); // antes del correo, que advierte si la hora ya está ocupada
    return avisos.enviar(caso);
  }

  async function atender(entrada) {
    const responder = (cuerpo) => ({ http: 200, cuerpo });
    const invalido = (campo, mensaje, extra) => responder({ codigo: 'DATO_INVALIDO', mensaje, campo, ...extra });
    const nombre = String(entrada.nombre ?? '').replace(/\s+/g, ' ').trim();
    const correoDicho = String(entrada.correo ?? '').trim(), telefonoDicho = String(entrada.telefono ?? '').trim();
    const tiempo_compra = leerTiempo(entrada.tiempo_compra);

    // Primero lo que sí dijo y no sirve: así el cliente corrige una sola cosa a la vez.
    const telefono = telefonoDicho ? leerTelefono(telefonoDicho) : leerTelefonoDelChat(entrada.telefono_chat);
    if (telefonoDicho && !telefono) return invalido('telefono', 'El teléfono debe tener 10 dígitos, o empezar con + si es de otro país. ¿Me lo compartes otra vez?');
    const c = correoDicho ? leerCorreo(correoDicho) : {};
    if (c.error) return invalido('correo', c.error, c.sugerencia && { sugerencia: c.sugerencia });
    const interes = entrada.marca ? leerInteres(entrada, await catalogo()) : {};
    if (interes.error) return invalido(interes.campo, interes.error, { opciones: interes.opciones });
    const ahora = reloj();
    const fechaDicha = String(entrada.fecha_hora_prueba ?? '').trim(), fecha_hora = fechaDicha ? leerFecha(fechaDicha, ahora) : null;
    if (fechaDicha && !fecha_hora) return invalido('fecha_hora_prueba', 'Para la prueba de manejo necesito un día y una hora que no hayan pasado. ¿Cuándo te gustaría?');
    if (fecha_hora && interes.marca && entrada.modelo && !interes.modelo) return invalido('modelo', '¿Qué modelo quieres manejar?', { opciones: [...new Set((await catalogo()).versiones.filter((x) => x.marca === interes.marca).map((x) => x.modelo))] });
    const faltan = Object.entries({ nombre, correo: c.correo, telefono, marca: interes.marca, modelo: entrada.modelo, tiempo_compra }).filter(([, x]) => !x).map(([k]) => k);
    if (faltan.length) return responder({ codigo: 'FALTAN_DATOS', mensaje: 'Me faltan algunos datos para registrar tu interés.', faltan, ...(!tiempo_compra && String(entrada.tiempo_compra ?? '').trim() && { opciones: TIEMPOS }) });

    const { marca, modelo } = interes;
    const conversacion = entrada._metadata?.conversationId ?? null;
    const { perfil, presupuesto, versiones = [], ofrecidas = [] } = await almacen.contexto(conversacion);
    // Si al registrar solo llega el modelo, cuenta la versión por la que preguntó y, si no preguntó por ninguna, la que se le ofreció. Con más de una no se adivina.
    const delModelo = modelo ? (await catalogo()).versiones.filter((x) => x.marca === marca && x.modelo === modelo) : [];
    const dichas = delModelo.filter((x) => versiones.includes(x.clave));
    const suyas = dichas.length ? dichas : delModelo.filter((x) => ofrecidas.some((o) => o.marca === marca && o.modelo === modelo && o.referencia === x.referencia));
    const version = interes.version ?? (suyas.length === 1 ? suyas[0].clave : null);
    const prueba = fecha_hora && { modelo, version, fecha_hora };
    const publico = (caso, codigo, mensaje) => responder({ codigo, mensaje, folio: caso.caso_id, especialista: caso.asesor?.nombre ?? null, marca: caso.marca, modelo: caso.modelo, ...(caso.prueba && { prueba_manejo: horaMexico(caso.prueba.fecha_hora) }) });
    const cual = (p) => `prueba de manejo de ${nombreAuto({ marca, modelo: p.modelo })} para el ${enMexico(p.fecha_hora)}`;
    const anotada = prueba ? ` Anoté tu ${cual(prueba)}, por confirmar.` : '';
    const clave = huella(`${telefono}|${marca}`);
    for (let intento = 1; intento <= INTENTOS_GUARDAR; intento++) {
      const { asesores, abierta, version: leida } = await almacen.paraCrear(clave);
      if (abierta) {
        const ya = `Ya tenía registrado tu interés en ${marca}${abierta.asesor ? ` con ${abierta.asesor.nombre}` : ''}.`;
        const existente = (caso, extra = '') => publico(caso, 'OPORTUNIDAD_EXISTENTE', ya + extra);
        if (!prueba && !abierta.prueba) return existente(abierta);
        if (abierta.prueba && (!prueba || abierta.prueba.fecha_hora === fecha_hora)) return existente(abierta, ` Tu ${cual(abierta.prueba)} ya estaba anotada, por confirmar.`);
        if (abierta.prueba) return existente(abierta, ` Ya tenías una ${cual(abierta.prueba)}. Para cambiarla, acuérdalo con ${abierta.asesor?.nombre ?? 'el especialista que te atienda'}.`);
        const caso = { ...abierta, prueba, alerta: { estado: abierta.asesor ? 'Pendiente' : 'Sin asesor', intentos: 1, hasta: avisos.reserva(), ronda: 'prueba' } }; // es otro aviso: el primero ya no lo cierra
        if (await almacen.asignar(caso, leida)) { await agendarYAvisar(caso); return existente(caso, anotada); }
        await new Promise((ok) => setTimeout(ok, Math.random() * 25 * intento));
        continue;
      }
      const asesor = elegirEspecialista(asesores, marca);
      const caso = {
        caso_id: `V-${hoyMexico(ahora).slice(2).replaceAll('-', '')}-${huella(`${clave}|${ahora.toISOString()}`).slice(0, 6).toUpperCase()}`,
        tipo: 'venta', creado: ahora.toISOString(), estado: 'Nueva', asesor, contacto: { nombre, telefono, correo: c.correo },
        marca, modelo, version, tiempo_compra, perfil, presupuesto, conversacion, ...(prueba && { prueba }),
        alerta: { estado: asesor ? 'Pendiente' : 'Sin asesor', intentos: 1, hasta: avisos.reserva() },
      };
      if (await almacen.crear(caso, clave)) {
        if (!asesor) registrar({ severity: 'ERROR', aviso: `Sin especialista activo de ${marca}`, caso: caso.caso_id });
        const avisado = await agendarYAvisar(caso);
        const quien = asesor && `${asesor.nombre}, especialista de ${marca}`;
        return publico(caso, 'OPORTUNIDAD_CREADA', (avisado ? `Listo, ya registré tu interés y le avisé a ${quien}.`
          : asesor ? `Listo, ya registré tu interés y quedó asignado a ${quien}.` : 'Listo, ya registré tu interés. Todavía no tiene un especialista asignado.') + anotada);
      }
      await new Promise((ok) => setTimeout(ok, Math.random() * 25 * intento));
    }
    throw new Error('Concurrencia: no se pudo guardar la oportunidad');
  }

  async function reintentarAlertas() {
    for (const id of await almacen.alertas('Sin asesor', ALERTAS_POR_VUELTA)) {
      const { caso, version } = await almacen.caso(id);
      const asesor = caso && elegirEspecialista((await almacen.paraCrear(id)).asesores, caso.marca);
      if (asesor && caso.alerta.estado === 'Sin asesor') await almacen.asignar({ ...caso, asesor, alerta: { estado: 'Pendiente', intentos: 0, hasta: '' } }, version);
    }
    if (!calendario) return avisos.reintentar();
    let pruebas = 0;
    for (const c of await almacen.casos()) if (c.prueba && c.asesor && !c.prueba.evento_id && !['Ganada', 'Perdida'].includes(c.estado) && new Date(c.prueba.fecha_hora) > reloj() && await agendar(c)) pruebas++;
    return { ...await avisos.reintentar(), pruebas };
  }

  return { atender, reintentarAlertas };
}
