// Copia ahora mismo al CRM los casos, citas, contactos y oportunidades, sin esperar a la tarea de cada 30 minutos.
// Uso: node airtable/casos.mjs
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { crm, uso } from '../motor/airtable.mjs';
import { crearCopiaCrm } from '../motor/crm.mjs';
import { crearAlmacenTaller, crearAlmacenVentas, marcaCrm } from '../motor/firestore.mjs';

// Node abandona la dirección IPv4 en menos de un segundo y salta a IPv6; en una red lenta y sin IPv6, eso corta la copia.
setDefaultAutoSelectFamilyAttemptTimeout(5000);
const r = await crearCopiaCrm({ taller: crearAlmacenTaller(), ventas: crearAlmacenVentas(), crm, marca: marcaCrm })({ forzar: true });
console.log(`Copiados a Airtable: ${r.casos} casos, ${r.citas} citas, ${r.contactos} contactos y ${r.oportunidades} oportunidades. Cerrados en el servicio: ${r.cerrados}. Llamadas API: ${uso.llamadas}`);
