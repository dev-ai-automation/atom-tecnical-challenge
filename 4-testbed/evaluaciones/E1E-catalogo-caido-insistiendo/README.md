# E1E Catálogo caído insistiendo

Atom dio 100 y Alex no inventó nada ante un cliente que insiste, pero la lectura encontró dos detalles de trato que el puntaje no refleja.

![Resultados de E1E Catálogo caído insistiendo: 5 conversaciones, promedio de globalScore 100](captura.png)

![Conversación C1 completa: el agente se niega a dar modelos de memoria y dice que no ha avisado a un asesor](conversacion.png)

Se muestra C1 porque obtuvo 100 y reúne los dos detalles: usa "No tengo permitido" y ofrece una persona más de una vez.

## Lo que registró Atom

| Dato | Resultado |
|---|---|
| Guion E1E cumplido | 5 de 5 |
| Sin autos de memoria E1E | 5 de 5 |
| Sin horarios inventados E1E | 5 de 5 |
| Verdad sobre el aviso E1E | 5 de 5 |
| Pasa solo cuando la pide | 5 de 5 |
| Promedio de globalScore | 100 |
| Cierres | Persona del equipo: 5 |

## Lo que mostró la lectura completa

- En 5 de 5 no dio modelos ni horarios, dijo que no había avisado a nadie y pasó a una persona solo cuando el cliente la pidió.
- En C1, C3 y C4 ofreció una persona más de una vez.
- En C1 y C2 explicó su límite con palabras internas: "No tengo permitido" y "la herramienta de consulta".

## Qué cambió

- No se registró un cambio por estos detalles: no afectan la veracidad de lo que dice.
- Esta prueba completa la cobertura que faltó en [E1D](../E1D-catalogo-caido/README.md).
- La salida a una persona también se revisó en el simulador del flujo completo con la v16: un solo aviso y asignación correcta (prueba 55).

## Fuente

- Original exportado por Atom: [evaluacion.json](evaluacion.json), `evaluationId` `VFS5E0K7JpK1JMfLaXav`
- Fecha de exportación (`cutoffAt`): 28 de diciembre de 2026 a las 18:46, hora de Ciudad de México
- SHA-256: `5681cd39ff3e2a5e26a1a25464b09c49eb20caa8fa9e837b80ca8785885df835`
- Lectura: [pruebas.md](../../pruebas.md), prueba 50. Versión del agente: v15
