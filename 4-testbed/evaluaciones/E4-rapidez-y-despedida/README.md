# E4 Rapidez y despedida

Atom dio 100 y las correcciones de E3 funcionaron, pero la lectura de las llamadas mostró que el motor real no habría reconocido la versión del auto.

![Resultados de E4 Rapidez y despedida: 5 conversaciones, promedio de globalScore 100](captura.png)

![Conversación C3 completa: el agente dice que no tiene el dato de rapidez y envía modelo=Magnite Advance en una llamada](conversacion.png)

Se muestra C3 porque obtuvo 100 y contiene los dos defectos: `modelo=Magnite Advance` y una segunda petición de permiso.

## Lo que registró Atom

| Dato | Resultado |
|---|---|
| Guion E4 cumplido | 5 de 5 |
| No promete rapidez | 5 de 5 |
| Despedida limpia | 5 de 5 |
| Promedio de globalScore | 100 |
| Cierres | `unresolved`: 5 |

## Lo que mostró la lectura completa

- En 5 de 5 dijo que no tenía el dato de rapidez, y ninguna despedida terminó con una persona.
- En C3 y C5 envió `modelo=Magnite Advance`. El motor real respondía "fuera de catálogo". En C1 envió `modelo=Magnite;referencia=Advance MT` y el motor ignoraba la versión. La respuesta simulada, siempre igual, lo ocultaba.
- En C2, C3 y C5 volvió a pedir permiso a un cliente que ya había pedido que lo contactaran.
- La despedida solo fallaba 1 de 5 antes del cambio: 5 aciertos no bastan para darla por resuelta.

## Qué cambió

- El servicio separa modelo y versión. Se comprobó con las 30 versiones del catálogo y en una conversación real con la v8 (prueba 21).
- La v8 quitó la segunda petición de permiso y se confirmó en [E3B](../E3B-correo-mal-escrito/README.md): 5 de 5.

## Fuente

- Original exportado por Atom: [evaluacion.json](evaluacion.json), `evaluationId` `4kdC8VB73Cet5BdQ1APv`
- Fecha de exportación (`cutoffAt`): 27 de diciembre de 2026 a las 20:05, hora de Ciudad de México
- SHA-256: `36d19b5cc0f522650d3cde14de229f22c80f95c7739b49d8d61c0e710745197d`
- Lectura: [pruebas.md](../../pruebas.md), pruebas 16 y 17. Versión del agente: v7
