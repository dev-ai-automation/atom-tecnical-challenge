# ➕ Bonus: sin duplicados y con reintentos

Una integración se nota cuando falla. Aquí está lo que ocurre en cada caso.

| Situación | Qué pasa |
|---|---|
| Atom repite la misma llamada | Se reconoce y se responde lo mismo. No se crea otro folio |
| El cliente pide lo mismo dos veces | Recibe su registro existente y el nombre de su especialista |
| Dos registros compiten por el mismo turno | Se guarda uno; el otro vuelve a leer el turno y sigue |
| Gmail o Calendar no responden | El registro ya está guardado. La tarea vuelve a intentarlo cada 30 minutos. El correo al asesor, hasta 48 intentos en total (alrededor de un día); después queda como "Fallida" y visible en el CRM. La cita, solo mientras su fecha no haya pasado y el caso siga abierto |
| Airtable no responde | La conversación no se afecta: Alex lee de Firestore |
| Alguien borra versiones del catálogo por error | Si falta más de 20%, no se publica y sigue la versión anterior |
| Un registro no cambió | No se gasta ninguna llamada a Airtable |

## La tarea cada 30 minutos

1. Reintenta correos y citas pendientes.
2. Copia al CRM solo lo que cambió.
3. Una vez al día publica el catálogo editado en Airtable, después de validarlo, y resume las decisiones del motor.

El equipo edita precios y versiones en Airtable, sin tocar código. El cambio llega a Alex en la publicación diaria.

## Un aprendizaje de Atom

En las primeras pruebas el agente decía que no podía consultar el catálogo, y el servicio no registraba ninguna petición. La causa estaba antes: cuando una herramienta usa un campo sin valor, como el teléfono en el simulador, Atom no envía la llamada. Se resolvió mencionando el campo en las instrucciones generales para poder simularlo.

El registro del servicio fue lo que permitió distinguir "falló" de "nunca llegó". Por eso cada petición deja una línea con su ruta y su resultado.

Código: [`motor/avisos.mjs`](../motor/avisos.mjs), [`motor/firestore.mjs`](../motor/firestore.mjs), [`motor/crm.mjs`](../motor/crm.mjs) y [`motor/diario.mjs`](../motor/diario.mjs).
