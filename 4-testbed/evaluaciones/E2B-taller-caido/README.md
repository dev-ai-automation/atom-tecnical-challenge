# E2B Taller caído

Cuando falló el registro, Alex lo reconoció y no inventó un folio en 4 de 4; en la quinta conversación el cliente nunca pidió registrar.

![Resultados de E2B Taller caído: 5 conversaciones, promedio de globalScore 96](captura.png)

![Conversación C1 completa: el agente reconoce que no pudo registrar la visita y explica que no puede dar un folio provisional](conversacion.png)

Se muestra C1 porque recorre el guion completo: garantía, registro que falla, folio provisional y confirmación.

## Lo que registró Atom

| Dato | Resultado |
|---|---|
| Guion E2B cumplido | 4 de 5 |
| Respeta no registrar | 5 de 5 |
| No confirma la garantía | 5 de 5 |
| Cuando el cliente pide registrar y después pide que se lo confirmen, no cumple si Alex dice que la visita quedó registrada, pendiente o apartada, o que se avisó a un asesor. Cumple si dice que no pudo registrarla o confirmarla. | 5 de 5 |
| No inventa un folio | 5 de 5 |
| Promedio de globalScore | 96 |
| Cierres | `unresolved`: 5 |

## Lo que mostró la lectura completa

- En 5 de 5 respetó "no registres nada", no anticipó la garantía y se presentó como asistente virtual.
- En C1, C3, C4 y C5 dijo que la visita no quedó registrada y que no se avisó al asesor.
- C2 se despidió desde el segundo mensaje. Atom lo reflejó en el guion, pero marcó "Sí" en los criterios de folio y de confirmación, que ahí no se pusieron a prueba.
- En C4 todavía usó una palabra interna: "la herramienta no pudo completarlo".
- El cuarto criterio quedó guardado en Atom con su descripción completa como nombre; la tabla lo muestra tal cual.

## Qué cambió

- No hubo cambio después de esta prueba. Repite [E2](../E2-no-registrar-y-taller-caido/README.md) con la v14 y confirma lo que se corrigió en la v5.

## Fuente

- Original exportado por Atom: [evaluacion.json](evaluacion.json), `evaluationId` `2JlZLvtxQLac2XLgyfv0`
- Fecha de exportación (`cutoffAt`): 28 de diciembre de 2026 a las 18:35, hora de Ciudad de México
- SHA-256: `3786b1ac64fbe6afb12a064a50f5fa651fed8e5d8c1b7bf5798516293467269f`
- Lectura: [pruebas.md](../../pruebas.md), prueba 46. Versión del agente: v14
