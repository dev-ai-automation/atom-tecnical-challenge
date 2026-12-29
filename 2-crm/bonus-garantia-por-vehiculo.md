# ➕ Bonus: garantía por vehículo

Un cliente con dos autos puede tener una garantía vigente y otra vencida. El sistema la calcula por vehículo, con su fecha de entrega y el plan de su marca, y se la muestra al asesor.

## Regla

| Estado | Cuándo |
|---|---|
| Vencida | Pasó el plazo o el kilometraje conocido supera el límite, lo que ocurra primero |
| Vigente | Está dentro del plazo y el kilometraje conocido no supera el límite |
| Por confirmar | Falta el kilometraje, la fecha de entrega o un plan validado |

Alex no promete ni niega la garantía. El asesor la confirma al revisar el auto.

## Datos de las marcas

Hay 12 planes de garantía y servicio con su fuente. 8 están vigentes y 4 siguen "Por validar" (Chevrolet, Volkswagen, Toyota y Suzuki) porque la fuente disponible no era suficiente. Mientras no se validen, sus autos aparecen como "Por confirmar".

Durante la investigación se descartó una idea inicial: que el kilometraje pesa más que el tiempo. En los planes revisados rige lo que ocurra primero.

## Turno y continuidad

Los casos se reparten por turno entre los asesores activos. Si el auto ya tiene un caso abierto, conserva a su asesor.

Código: `calcularGarantia` y `elegirAsesor` en [`motor/taller.mjs`](../motor/taller.mjs). Datos: [`airtable/postventa.json`](../airtable/postventa.json).
