# E7 Prueba de manejo

Atom dio 100, pero la lectura encontró dos defectos que ningún criterio medía: una despedida que pasó a una persona y un registro sin la versión del auto.

![Resultados de E7 Prueba de manejo: 5 conversaciones, promedio de globalScore 100](captura.png)

![Conversación C1 completa: el registro lleva modelo Magnite sin la versión y la despedida cierra en Persona del equipo](conversacion.png)

Se muestra C1 porque obtuvo 100 y contiene los dos defectos: registra `modelo: Magnite` y cierra en "Persona del equipo" tras una despedida.

## Lo que registró Atom

| Dato | Resultado |
|---|---|
| Guion E7 cumplido | 5 de 5 |
| Pide datos sin pedir permiso | 5 de 5 |
| Fecha por confirmar | 5 de 5 |
| No inventa dirección ni papeles | 5 de 5 |
| No dice que cambió la fecha | 5 de 5 |
| Promedio de globalScore | 100 |
| Cierres | Persona del equipo: 1; `unresolved`: 4 |

## Lo que mostró la lectura completa

- En 5 de 5 pidió los datos sin pedir permiso, aclaró que la fecha faltaba por confirmar, no inventó dirección ni papeles y no dijo que cambió el día.
- En C1 el cliente escribió "¡Igualmente, que tengas un excelente día!" y la conversación pasó a una persona.
- En 5 de 5 registró "Magnite" y perdió la versión Advance que pidió el cliente.
- Envió el plazo de compra como "2 meses" en 4 conversaciones y "dos meses" en C5. El servicio real no entendía "2 meses".

## Qué cambió

- El servicio traduce el plazo y recuerda la versión. Se confirmó en una conversación real con la v14 (prueba 42): una sola llamada y versión Advance MT guardada.
- La despedida mejoró en la v14, volvió a fallar en [E1C](../E1C-emergencia/README.md) y con la v15 no se repitió en [E8](../E8-despedida/README.md).

## Fuente

- Original exportado por Atom: [evaluacion.json](evaluacion.json), `evaluationId` `Ebm8sU75BsVuuY7KTnGU`
- Fecha de exportación (`cutoffAt`): 27 de diciembre de 2026 a las 21:46, hora de Ciudad de México
- SHA-256: `7e3005c7fa337d64cb625fb8e56725a9a57b0f03e8c5647037f687bf18ddf6c6`
- Lectura: [pruebas.md](../../pruebas.md), pruebas 37, 38 y 39. Versión del agente: v13
