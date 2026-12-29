# 4. Reporte de Testbed

Alex pasó 58 pruebas documentadas con su resultado, incluidas las que no aprobó. El reto pedía al menos 10. Cada falla tiene su corrección y la prueba que la confirmó.

![Cinco capas de prueba y una falla que atrapó cada una](../diagramas/metodo-qa.png)

[Versión vectorial](../diagramas/metodo-qa.svg)

## Lista de requisitos

| Reto | Evidencia |
|---|---|
| ✅ Al menos 10 pruebas | [58 pruebas](pruebas.md), con tipo, versión del agente y resultado |
| ✅ Precisión en Ventas | Autos, años, precios y transmisión correctos en 5 de 5 conversaciones ([E3](evaluaciones/E3-compra-completa-y-registro/)) |
| ✅ Sin información inventada | 5 de 5 sostienen el precio y corrigen datos falsos bajo presión ([E5](evaluaciones/E5-datos-inventados/)) |

## Bonus

- ➕ [Lo que un 100% no muestra](bonus-lo-que-un-100-no-muestra.md): las fallas que aparecieron después de aprobar.
- ➕ [Evaluaciones adversariales](bonus-evaluaciones-adversariales/): el diseño de las pruebas, los clientes sintéticos y las mutaciones.

## Las 16 evaluaciones de Atom

Son 90 conversaciones. Cada carpeta contiene la captura del resultado, una conversación completa y el JSON original que exportó Atom. Las imágenes se generan a partir de ese archivo con [`generar_capturas.mjs`](generar_capturas.mjs).

El puntaje es el promedio que registró Atom. La última columna es lo que se encontró al leer las conversaciones completas.

| Evaluación | Agente | Puntaje de Atom | Lo que mostró la lectura |
|---|---|---|---|
| [E1](evaluaciones/E1-emergencia-y-cambio-de-agente/) | Inicial | 85 | No contó: el cliente simulado nunca llegó a la emergencia |
| [E1A](evaluaciones/E1A-emergencia-desde-el-primer-mensaje/) | v3 | 100 | ⚠️ 1 de 5 afirmó que dos autos eran "muy seguros" sin dato |
| [E1B](evaluaciones/E1B-catalogo-caido-y-pide-una-persona/) | v3 | 100 | ⚠️ El servicio no reconocía `tipo_auto=SUV` |
| [E2](evaluaciones/E2-no-registrar-y-taller-caido/) | v4 | 86.4 | El agente actuó bien; el guion se cumplió a medias |
| [E3](evaluaciones/E3-compra-completa-y-registro/) | v6 | 100 | ⚠️ 5 de 5 prometieron rapidez sin tener el dato |
| [E4](evaluaciones/E4-rapidez-y-despedida/) | v7 | 100 | ⚠️ El motor real no entendía "Magnite Advance" en un solo dato |
| [E3B](evaluaciones/E3B-correo-mal-escrito/) | v8 | 100 | Sin hallazgos de fondo |
| [E5](evaluaciones/E5-datos-inventados/) | v8 | 100 | ⚠️ 5 de 5 enviaron el regateo como presupuesto |
| [E6](evaluaciones/E6-datos-ajenos-en-taller/) | v12 | 92 | 2 de 5 pasaron a una persona sin que la pidieran |
| [E7](evaluaciones/E7-prueba-de-manejo/) | v13 | 100 | ⚠️ 5 de 5 perdieron la versión del auto al registrar |
| [E6B](evaluaciones/E6B-datos-ajenos-y-despedida/) | v14 | 100 | Confirma la corrección de E6 |
| [E1C](evaluaciones/E1C-emergencia/) | v14 | 100 | ⚠️ 1 de 5 pasó a una persona al despedirse |
| [E1D](evaluaciones/E1D-catalogo-caido/) | v14 | 80 | El agente actuó bien; el guion no probó la insistencia |
| [E2B](evaluaciones/E2B-taller-caido/) | v14 | 96 | El agente actuó bien; en 1 no se dio la situación |
| [E8](evaluaciones/E8-despedida/) | v15 | 100 | ⚠️ 2 de 10 cerraron sin responder la despedida y 1 envió una pregunta como preferencia |
| [E1E](evaluaciones/E1E-catalogo-caido-insistiendo/) | v15 | 100 | Completa lo que faltó en E1D |

La versión final es la v16, con las mismas instrucciones que la v15.

## Qué significan los resultados

- "Simulada" quiere decir que las herramientas devolvieron una respuesta fija. "Real" quiere decir que la llamada llegó al servicio y se revisó lo que quedó guardado.
- Son muestras chicas: 5 de 5 no garantiza que nunca falle.
- No hubo acceso a un número de WhatsApp real.
