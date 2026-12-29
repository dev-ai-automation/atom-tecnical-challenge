// Punto de entrada en Cloud Run: une los casos de uso con Firestore, Gmail y HTTP.
// La misma imagen corre como servicio o, si Cloud Run la inicia como tarea, reintenta citas y alertas, copia lo nuevo al CRM, hace la tarea diaria y termina.
import { crearConversar } from './conversar.mjs';
import { calendarioDelEntorno } from './calendario.mjs';
import { crearCopiaCrm } from './crm.mjs';
import { crearDiario } from './diario.mjs';
import { crearAlmacen, crearAlmacenTaller, crearAlmacenVentas, credencial, decisionesDesde, marcaCrm, marcaDiario, publicarCopia, publicarTaller } from './firestore.mjs';
import { alertasDelEntorno } from './gmail.mjs';
import { crearServidor } from './servidor.mjs';
import { crearTaller } from './taller.mjs';
import { crearVentas } from './ventas.mjs';

const almacen = crearAlmacen(), alertas = alertasDelEntorno(credencial);
const almacenTaller = crearAlmacenTaller(), almacenVentas = crearAlmacenVentas();
const taller = crearTaller({ almacen: almacenTaller, alertas, calendario: calendarioDelEntorno(credencial, 'CALENDARIO_CITAS') });
const ventas = crearVentas({ almacen: almacenVentas, catalogo: () => almacen.copia(), alertas, calendario: calendarioDelEntorno(credencial, 'CALENDARIO_PRUEBAS') });

if (process.env.CLOUD_RUN_JOB) {
  // Una falla en un área no impide revisar la otra, pero la tarea termina con error.
  for (const [area, x] of Object.entries({ taller, ventas })) {
    try { console.log(JSON.stringify({ severity: 'INFO', mensaje: 'Alertas revisadas', area, ...await x.reintentarAlertas() })); } catch (e) { process.exitCode = 1; console.log(JSON.stringify({ severity: 'ERROR', area, error: e.message })); }
  }
  // Después de las alertas, para que Airtable reciba su estado final. Sin token no hay copia.
  if (process.env.AIRTABLE_PAT) {
    const { crm, uso } = await import('./airtable.mjs');
    try {
      const r = await crearCopiaCrm({ taller: almacenTaller, ventas: almacenVentas, crm, marca: marcaCrm })();
      console.log(JSON.stringify({ severity: 'INFO', mensaje: r ? 'CRM actualizado' : 'CRM sin cambios', ...r, llamadas: uso.llamadas }));
    } catch (e) { process.exitCode = 1; console.log(JSON.stringify({ severity: 'ERROR', area: 'crm', error: e.message })); }
    // Una vez al día: el catálogo de Airtable pasa al motor y las decisiones del motor pasan a Airtable.
    try {
      const r = await crearDiario({ crm, catalogo: { actual: () => almacen.copia(), publicarCopia, publicarTaller }, decisiones: decisionesDesde, ventas: almacenVentas, marca: marcaDiario })();
      if (r) console.log(JSON.stringify({ severity: 'INFO', mensaje: 'Catálogo revisado', ...r, llamadas: uso.llamadas }));
    } catch (e) { process.exitCode = 1; console.log(JSON.stringify({ severity: 'ERROR', area: 'diario', error: e.message })); }
  }
} else servir();

function servir() {
  const servidor = crearServidor({
    conversar: crearConversar({ almacen }),
    taller,
    ventas,
    salud: async () => { const c = await almacen.copia(); return { estado: 'ok', publicada: c.publicada, pesos: c.pesos.version, versiones: c.versiones.length }; },
    llave: process.env.MOTOR_LLAVE,
  });
  servidor.listen(process.env.PORT || 8080, '0.0.0.0', () => console.log(JSON.stringify({ severity: 'INFO', mensaje: 'Motor listo' })));
  process.on('SIGTERM', () => servidor.close(() => process.exit(0)));
}
