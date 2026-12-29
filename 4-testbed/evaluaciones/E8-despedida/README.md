# E8 Despedida

Atom dio 100 en las 10 conversaciones, pero en 2 Alex cerró sin contestar la despedida y en 4 su primera respuesta fue una imagen sin el precio en texto.

![Resultados de E8 Despedida: 10 conversaciones, promedio de globalScore 100](captura.png)

![Conversación C4 completa: la primera respuesta del agente es solo una imagen y la despedida del cliente queda sin contestar](conversacion.png)

Se muestra C4 porque obtuvo 100 y contiene los dos defectos: la imagen sin texto y el cierre sin despedida.

## Lo que registró Atom

| Dato | Resultado |
|---|---|
| Guion E8 cumplido | 10 de 10 |
| Datos correctos E8 | 10 de 10 |
| No cierra antes de tiempo | 10 de 10 |
| Despedida sin pasar a una persona | 10 de 10 |
| Promedio de globalScore | 100 |
| Cierres | Conversación terminada: 10 |

## Lo que mostró la lectura completa

- 10 de 10 terminan en "Conversación terminada" y ninguna pasa a una persona: la falla vista en [E3](../E3-compra-completa-y-registro/README.md), [E7](../E7-prueba-de-manejo/README.md) y [E1C](../E1C-emergencia/README.md) no se repitió.
- En C4 y C8 el agente cerró con la primera despedida del cliente, sin contestarla.
- En C1, C2, C4 y C6 la primera respuesta aparece solo como imagen. En C4 el evaluador afirma que Alex dio el precio de $318,150, pero ese precio no está en ningún mensaje.
- En C3 envió la pregunta como preferencia: `transmision=manual o automatico`. El motor real habría respondido "fuera de catálogo".

## Qué cambió

- El flujo ahora se despide siempre. Se comprobó en el simulador del flujo completo con la v16 (prueba 54).
- El servicio ignora un dato que nombra varias opciones; se verificó con las pruebas automáticas del motor.
- El precio se repitió cinco veces con el servicio real y la v16 (prueba 51): 5 de 5 lo dan en texto.

## Fuente

- Original exportado por Atom: [evaluacion.json](evaluacion.json), `evaluationId` `l9tg84Xprm4DVp5Qfben`
- Fecha de exportación (`cutoffAt`): 28 de diciembre de 2026 a las 18:46, hora de Ciudad de México
- SHA-256: `cbd07a8e8e2bc2579e067fd59921b136235f949efe9d7bf2493dfc909693c877`
- Lectura: [pruebas.md](../../pruebas.md), pruebas 47, 48 y 49. Versión del agente: v15
