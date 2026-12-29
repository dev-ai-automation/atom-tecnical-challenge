// Copia los casos, sus citas, los contactos y las oportunidades de venta al CRM (Airtable), y cierra en el servicio lo que se cerró allá.
// "estado", la cita y la prueba de manejo los maneja una persona en Airtable: aquí solo se escriben al crear la fila.
import { createHash } from 'node:crypto';

const REVISION_MS = 24 * 3_600_000; // sin novedades aquí, una vuelta al día basta para ver lo que se cerró en Airtable
const TERMINADAS = ['Ganada', 'Perdida'];
const CASOS = 'Casos de taller', CITAS = 'Citas', CONTACTOS = 'Contactos', VENTAS = 'Oportunidades de venta';
const firmar = (lista) => createHash('sha256').update(lista.map((c) => `${c.caso_id}|${c.alerta.estado}|${c.estado}|${c.cita?.evento_id ?? ''}${c.prueba ? `|${c.prueba.fecha_hora}|${c.prueba.evento_id ?? ''}` : ''}`).sort().join('\n')).digest('hex');
const porClave = (filas, clave) => Object.fromEntries(filas.map((f) => [f[clave], f]));

// El teléfono identifica a la persona: sus oportunidades, de cualquier marca, forman un solo contacto con sus datos más recientes.
function juntarContactos(oportunidades) {
  const contactos = {};
  for (const o of oportunidades.toSorted((a, b) => a.creado.localeCompare(b.creado))) {
    const { telefono, nombre, correo } = o.contacto;
    contactos[telefono] = { telefono, nombre, correo, primer_contacto: contactos[telefono]?.primer_contacto ?? o.creado, ultimo_contacto: o.creado };
  }
  return Object.values(contactos);
}

// marca: qué se copió la última vez. Sin cambios no se llama a Airtable, que permite 1,000 llamadas al mes.
export function crearCopiaCrm({ taller, ventas, crm, marca, reloj = () => new Date() }) {
  return async function copiar({ forzar = false } = {}) {
    const [casos, oportunidades] = await Promise.all([taller.casos(), ventas.casos()]);
    const todos = [...casos, ...oportunidades], previa = await marca.leer();
    if (!forzar && previa?.firma === firmar(todos) && reloj() - new Date(previa.revisada) < REVISION_MS) return null;

    const enCasos = porClave(await crm.leer(CASOS), 'caso_id'), enCitas = porClave(await crm.leer(CITAS), 'cita_id'), enContactos = porClave(await crm.leer(CONTACTOS), 'telefono'), enVentas = porClave(await crm.leer(VENTAS), 'folio');
    const filasCasos = casos.filter((c) => enCasos[c.caso_id]?.alerta_estado !== c.alerta.estado).map((c) => ({
      caso_id: c.caso_id, cliente: [c.vehiculo.rfc], vehiculo: [c.vehiculo.vehiculo_id], asesor: c.asesor ? [c.asesor.asesor_id] : [],
      razon: c.razon, situacion: c.situacion, fecha_hora_deseada: c.fecha_hora_deseada, km: c.km, garantia: c.garantia.estado, garantia_base: c.garantia.base,
      reporta: Object.values(c.reporta).filter(Boolean).join(', '), alerta_estado: c.alerta.estado, creado: c.creado,
      ...(!enCasos[c.caso_id] && { estado: c.estado }),
    }));
    const citas = casos.map((c) => ({
      cita_id: c.caso_id.replace(/^T/, 'C'), caso: [c.caso_id], vehiculo: [c.vehiculo.vehiculo_id], razon: c.razon, fecha_hora: c.fecha_hora_deseada, estado: 'Por confirmar', creada_en: c.creado,
      ...(c.cita && { evento_calendar_id: c.cita.evento_id }),
    })).filter((c) => !enCitas[c.cita_id] || (c.evento_calendar_id && enCitas[c.cita_id].evento_calendar_id !== c.evento_calendar_id))
      .map((c) => (enCitas[c.cita_id] ? { cita_id: c.cita_id, evento_calendar_id: c.evento_calendar_id } : c)); // si ya existe, solo se anota su evento
    // Un contacto que ya existe solo cambia con un interés nuevo: así se respeta lo que alguien corrigió en Airtable.
    const contactos = juntarContactos(oportunidades).filter((c) => !enContactos[c.telefono] || new Date(enContactos[c.telefono].ultimo_contacto ?? 0) < new Date(c.ultimo_contacto))
      .map(({ primer_contacto, ...c }) => (enContactos[c.telefono] ? c : { ...c, primer_contacto }));
    // De la prueba de manejo, la fecha y el estado se escriben una vez; después solo se anota su evento.
    const pruebaDe = ({ prueba: p, caso_id }) => {
      const fila = enVentas[caso_id];
      return p ? { ...(!fila?.prueba_fecha_hora && !fila?.prueba_estado && !fila?.prueba_evento_id && { prueba_fecha_hora: p.fecha_hora, prueba_estado: 'Por confirmar' }), ...(p.evento_id && fila?.prueba_evento_id !== p.evento_id && { prueba_evento_id: p.evento_id }) } : {};
    };
    // Las versiones se enlazan por su clave. Las oportunidades anteriores a Contactos solo reciben su enlace.
    const parciales = oportunidades.filter((o) => enVentas[o.caso_id]?.aviso === o.alerta.estado).map((o) => ({ folio: o.caso_id, ...(!enVentas[o.caso_id].contacto?.length && { contacto: [o.contacto.telefono] }), ...pruebaDe(o) })).filter((f) => Object.keys(f).length > 1);
    const filasVentas = oportunidades.filter((o) => enVentas[o.caso_id]?.aviso !== o.alerta.estado).map((o) => ({
      folio: o.caso_id, contacto: [o.contacto.telefono], ...o.contacto, marca: [o.marca], modelo: o.modelo ?? 'Por definir', version: o.version ? [o.version] : [], presupuesto: o.presupuesto,
      tiempo_compra: o.tiempo_compra, perfil: o.perfil, conversacion: o.conversacion, especialista: o.asesor ? [o.asesor.asesor_id] : [], aviso: o.alerta.estado, creado: o.creado,
      ...(!enVentas[o.caso_id] && { estado: o.estado }), ...pruebaDe(o),
    })).concat(parciales);
    await crm.guardar(CASOS, 'caso_id', filasCasos); // antes que las citas, que se enlazan a su caso
    await crm.guardar(CITAS, 'cita_id', citas);
    await crm.guardar(CONTACTOS, 'telefono', contactos); // antes que las oportunidades, que se enlazan a su contacto
    await crm.guardar(VENTAS, 'folio', filasVentas);

    let cerrados = 0;
    for (const c of casos) if (c.estado !== 'Cerrado' && enCasos[c.caso_id]?.estado === 'Cerrado' && await taller.cerrarCaso(c.caso_id)) { c.estado = 'Cerrado'; cerrados++; }
    for (const o of oportunidades) {
      const estado = enVentas[o.caso_id]?.estado;
      if (!TERMINADAS.includes(o.estado) && TERMINADAS.includes(estado) && await ventas.cerrar(o.caso_id, estado)) { o.estado = estado; cerrados++; }
    }
    await marca.guardar({ firma: firmar(todos), revisada: reloj().toISOString() });
    return { casos: filasCasos.length, citas: citas.length, contactos: contactos.length, oportunidades: filasVentas.length, cerrados };
  };
}
