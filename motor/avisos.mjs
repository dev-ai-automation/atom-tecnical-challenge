// Aviso por correo al responsable de un registro ya guardado. Lo comparten taller y ventas.
// Si el correo falla, el cliente no se entera: queda pendiente y la tarea programada lo reintenta.
const INTENTOS_ALERTA = 48; // la tarea corre cada 30 minutos: un día completo
const RESERVA_MS = 2 * 60_000; // mientras alguien envía una alerta, nadie más la toma
export const ALERTAS_POR_VUELTA = 20;

export function crearAvisos({ almacen, alertas, reloj, registrar }) {
  const reserva = () => new Date(reloj().getTime() + RESERVA_MS).toISOString();
  async function enviar(caso) {
    if (caso.alerta.intentos > INTENTOS_ALERTA) { await almacen.terminarAlerta(caso.caso_id, 'Fallida', caso.alerta.hasta, caso.alerta.ronda); return false; }
    try { await alertas.enviar(caso); } catch (e) {
      const agotada = caso.alerta.intentos >= INTENTOS_ALERTA;
      registrar({ severity: 'ERROR', aviso: agotada ? 'Alerta fallida' : 'Alerta pendiente', caso: caso.caso_id, intento: caso.alerta.intentos, error: e.message });
      if (agotada) await almacen.terminarAlerta(caso.caso_id, 'Fallida', caso.alerta.hasta, caso.alerta.ronda);
      return false;
    }
    await almacen.terminarAlerta(caso.caso_id, 'Enviada', caso.alerta.hasta, caso.alerta.ronda);
    return true;
  }
  async function reintentar() {
    const pendientes = await almacen.alertas('Pendiente', ALERTAS_POR_VUELTA);
    let enviadas = 0;
    for (const caso_id of pendientes) {
      const caso = await almacen.tomarAlerta(caso_id, reloj().toISOString(), reserva());
      if (caso && await enviar(caso)) enviadas++;
    }
    return { revisadas: pendientes.length, enviadas };
  }
  return { reserva, enviar, reintentar };
}
