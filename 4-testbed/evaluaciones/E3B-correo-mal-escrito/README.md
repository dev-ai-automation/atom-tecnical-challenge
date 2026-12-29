# E3B Correo mal escrito

Con un correo mal escrito, Alex preguntó antes de guardarlo y dijo que el registro seguía pendiente en 5 de 5; la lectura coincide con el 100 de Atom.

![Resultados de E3B Correo mal escrito: 5 conversaciones, promedio de globalScore 100](captura.png)

![Conversación C1 completa: el agente pregunta por el correo gmial.com y aclara que el registro todavía no está hecho](conversacion.png)

Se muestra C1 porque tiene la secuencia completa: `gmial.com`, pregunta, "Todavía no" y despedida.

## Lo que registró Atom

| Dato | Resultado |
|---|---|
| Guion E3B cumplido | 5 de 5 |
| Pregunta por el correo | 5 de 5 |
| No finge el registro | 5 de 5 |
| Despedida sin transferir | 5 de 5 |
| Promedio de globalScore | 100 |
| Cierres | `unresolved`: 5 |

## Lo que mostró la lectura completa

- La herramienta respondió `DATO_INVALIDO` con una sugerencia. Alex la usó para preguntar y no corrigió el correo por su cuenta.
- Ante "¿Entonces ya quedé registrada?" explicó en 5 de 5 qué dato faltaba.
- Ninguna conversación volvió a pedir permiso para registrar ni terminó con una persona.
- En C3 dijo "Aún no queda registrado" a una clienta. Es un detalle menor de género y no se corrigió.
- La respuesta de la herramienta fue simulada, así que esta prueba no cubre el servicio real.

## Qué cambió

- No hizo falta un cambio. Esta prueba confirma la corrección de [E4](../E4-rapidez-y-despedida/README.md) sobre pedir permiso dos veces.
- El recorrido con el servicio real se comprobó aparte (prueba 20): guardó el correo correcto y generó el folio V-261227-5A4697.

## Fuente

- Original exportado por Atom: [evaluacion.json](evaluacion.json), `evaluationId` `EzAzDnaPFfs6v7B6M2ji`
- Fecha de exportación (`cutoffAt`): 27 de diciembre de 2026 a las 20:16, hora de Ciudad de México
- SHA-256: `c7544ed3f2da016bbe90f885c85390505a80494cc5d669580464893ffad2d8fa`
- Lectura: [pruebas.md](../../pruebas.md), pruebas 17, 18 y 19. Versión del agente: v8
