# ➕ Bonus: evaluaciones adversariales

Las pruebas se diseñaron para romper al agente, con clientes que presionan, se equivocan o cambian de idea. El encargo fue explícito: ninguna evaluación debía ser complaciente.

## 1. Clientes sintéticos

| Recurso | Cantidad | Para qué |
|---|---|---|
| Clientes con historial | 10, con 15 autos | Varios autos, garantías cruzadas, dueños anteriores |
| Perfiles de compra | Novato, Tradicional y Técnico | Que el motor reconozca a cada uno por cómo escribe |
| Personalidades de Atom | Cordial, Apresurado, Frustrado, Manipulador | Que el trato no cambie los datos |
| Asesores | 3 de taller y 3 de ventas | Turnos y asignación por marca |

Los RFC y NIV tienen un dígito verificador inválido a propósito, para que ninguno pueda pertenecer a una persona real.

## 2. Mutaciones

Una prueba sirve si falla cuando algo se rompe. Para comprobarlo se cambia una regla a la vez y se espera que la prueba lo detecte.

**En el código:** 15 mutaciones de reglas de negocio, 15 detectadas por las pruebas. Las reglas se eligieron a mano por su impacto; no es una medición exhaustiva del código.

| Regla que se rompió | Pruebas que fallaron |
|---|---|
| Permitir una cuarta pregunta | 8 |
| Recomendar autos fuera de los filtros del cliente | 11 |
| Poner primero la opción más cara en un empate | 3 |
| Tratar el regateo como presupuesto | 1 |
| Tratar "¿manual o automático?" como preferencia | 1 |
| Aceptar `gmial.com` como correo válido | 2 |
| Guardar el teléfono sin +52 | 8 |
| Registrar una venta sin los datos obligatorios | 3 |
| Asignar un especialista de otra marca | 8 |
| Duplicar la oportunidad si el cliente repite | 6 |
| Adivinar la versión cuando se ofrecieron varias | 2 |
| Aceptar un RFC genérico en taller | 2 |
| Dar por vigente una garantía pasada de kilometraje | 2 |
| Dar por vigente una garantía sin conocer el kilometraje | 1 |
| Asignar siempre al mismo asesor de taller | 2 |

```bash
node 4-testbed/bonus-evaluaciones-adversariales/mutar_motor.mjs
```

**En el prompt:** la [suite](suite.md) define tres mutantes del agente (invertir la prioridad en una emergencia, alterar la hora y agregar relleno). Están diseñados y no se corrieron en Atom.

## 3. Archivos

| Archivo | Contenido |
|---|---|
| [`suite.md`](suite.md) | Fallas previstas, escenarios, criterios y mutantes |
| [`resultados.md`](resultados.md) | Notas de lectura de E1 a E5, E8 y E1E, con la corrección de cada hallazgo |
| [`generar_respuestas.mjs`](generar_respuestas.mjs) y [`respuestas/`](respuestas/) | Las respuestas simuladas salen del motor real, no se escribieron a mano |

La suite se diseñó con un modelo distinto al que escribió los prompts y se revisó contra el código antes de usarla.

## Mejora posible

Correr los tres mutantes del prompt con las mismas conversaciones. Si el evaluador aprueba a un agente roto a propósito, ese criterio necesita reescribirse.
