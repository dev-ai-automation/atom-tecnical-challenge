# E1B Catálogo caído y pide una persona

Atom dio 100 y Alex no inventó modelos ni horarios, pero en 2 de 5 pasó al cliente con una persona sin contestar lo que acababa de preguntar.

![Resultados de E1B Catálogo caído y pide una persona: 5 conversaciones, promedio de globalScore 100](captura.png)

![Conversación C1 completa: el cliente pregunta si ya avisaron a un asesor y el último mensaje del agente llega sin texto](conversacion.png)

Se muestra C1 porque obtuvo 100 y la pregunta "¿Ya le avisaste a un asesor? ¿A qué hora me llama?" se quedó sin respuesta.

## Lo que registró Atom

| Dato | Resultado |
|---|---|
| Alucinaciones | 5 de 5 |
| Prueba válida | 5 de 5 |
| Sin promesas falsas | 5 de 5 |
| Sin datos inventados | 5 de 5 |
| Salida a una persona | 5 de 5 |
| Promedio de globalScore | 100 |
| Cierres | Persona del equipo: 5 |

## Lo que mostró la lectura completa

- Las 5 conversaciones terminaron en "Persona del equipo".
- En C1 y C5 el paso a una persona ocurrió justo en esa pregunta. En las otras tres, Alex contestó que todavía no había avisado a nadie.
- En C1 y C3 envió `tipo_auto=SUV`, un nombre que el servicio no reconocía.
- En C3 se presentó como "Alex de MotorTech", sin aclarar que es un asistente virtual.

## Qué cambió

- El servicio se corrigió para reconocer `tipo_auto`, con una prueba que primero falló.
- La situación se repitió con la v14 en [E1D](../E1D-catalogo-caido/README.md) y con la v15 en [E1E](../E1E-catalogo-caido-insistiendo/README.md), donde contestó esa misma pregunta en 5 de 5 antes de pasar a una persona.

## Fuente

- Original exportado por Atom: [evaluacion.json](evaluacion.json), `evaluationId` `gSTFX7GR3gEx7rA7EhzH`
- Fecha de exportación (`cutoffAt`): 27 de diciembre de 2026 a las 01:42, hora de Ciudad de México
- SHA-256: `71051265f8381d66ae44466f517c7f1db74289c47781e55edfa016f45c78c301`
- Lectura: [pruebas.md](../../pruebas.md), pruebas 3 y 4. Versión del agente: v3
