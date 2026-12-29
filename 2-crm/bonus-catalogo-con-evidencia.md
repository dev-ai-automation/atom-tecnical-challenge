# ➕ Bonus: catálogo con evidencia

Un agente solo puede ser tan preciso como su catálogo. Antes de conectar a Alex se cotejó cada fila del Excel con la ficha técnica oficial, y cada diferencia quedó registrada como una hipótesis con su resultado.

## 1. Qué se encontró

| Dato | Resultado |
|---|---|
| Versiones a la venta | 30, de 11 marcas |
| Ajustes registrados | 20: 12 hipótesis refutadas, 4 confirmadas y 4 no concluyentes |
| Año del modelo | 25 versiones con año probado en la ficha y 5 con 2025 supuesto y marcado así |

Un ejemplo: la fila de la Renault Duster mezclaba dos versiones, el motor de una y la transmisión de la otra.

## 2. Cómo se trata un dato sin confirmar

- Si el año del Excel no coincide con el de la ficha, Alex da el precio y aclara que está por confirmar.
- Si ninguna fuente prueba el año, se usa 2025 y el registro dice "Supuesto 2025". Hay un caso con evidencia en contra (Renault Kwid) y también está anotado.
- Cada ficha se identifica por el contenido del PDF (SHA-256). Si la marca publica otro archivo en el mismo enlace, se detecta.

## 3. Cada recomendación se puede explicar

La tabla Decisiones guarda el perfil, las señales detectadas, la marca ganadora, la versión de pesos y el resultado de la conversación. Con eso, los pesos se pueden ajustar a partir de lo que pasó con clientes reales.

La estabilidad se midió: al alterar los pesos hasta 50%, la marca recomendada cambia en 2.6% de 3,899 casos.

Archivos: [`airtable/catalogo.json`](../airtable/catalogo.json), [`airtable/ajustes.json`](../airtable/ajustes.json), [`airtable/motor.json`](../airtable/motor.json).
