# Flujo de Atom que usa el Cortex MotorTech - Alex

El Cortex conversa. El flujo recibe el mensaje, lo entrega al Cortex y decide qué pasa en cada salida. Se eligió Flujos y no Canales porque Canales le quita el número a la automatización que lo atiende hoy.

Estructura comprobada en un flujo de ejemplo de la cuenta (Inicio → Cortex → Mensaje o Tipificación → Asignación). Se genera con `python infra/generar_flujo.py`, que usa como molde ese flujo de ejemplo (no incluido en el repositorio), y se importa como archivo: `infra/MotorTech - Alex_flow_metadata.json`. Importación comprobada en Atom: entran todos los bloques y el grupo Atención.

| Salida del Cortex | Aviso al cliente | Tipificación | Después |
|---|---|---|---|
| Persona del equipo | Te paso con una persona del equipo. Puede leer esta conversación, así que no tienes que repetir nada. | Seguimiento: Derivado a asesor | Asigna a Atención |
| Conversación terminada | Gracias por escribir a MotorTech. Aquí estamos cuando lo necesites. | Fin: Resuelto por Bot | Cierra |
| Sin Respuesta | Dejo tu conversación en pausa. Cuando quieras seguir, escríbeme por aquí. | Fin: Sin respuesta | Cierra |
| Error de contexto | Perdón, no pude seguir con tu consulta. Te paso con una persona del equipo. | Seguimiento: Derivado a asesor | Asigna a Atención |

El grupo "Atención" y las tipificaciones ya existen en la cuenta: vienen del flujo de ejemplo. Al importar, Atom rehace las salidas del Cortex según su versión publicada y suelta sus conexiones: hay que volver a unirlas a mano. "Sin Respuesta" debería aparecer al encender **Recuperación por inactividad** y publicar el Cortex (`infra/cortex-recuperacion.md`): en el flujo publicado las tres salidas están conectadas.

**Conversación terminada** llegó con la v15 del Cortex. Su aviso lo pone el flujo porque Alex a veces cierra sin contestar la despedida (2 de 10 en E8). Ya viene en el archivo del flujo: se importa y se unen a mano las cuatro salidas del Cortex.
