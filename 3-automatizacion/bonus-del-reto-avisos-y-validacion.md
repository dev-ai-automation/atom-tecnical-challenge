# ⭐ Bonus del reto: correo al asesor y validación de datos

El enunciado menciona dos opcionales. Los dos están construidos y comprobados con registros reales.

## 1. Correo automático al asesor

- **Ventas:** llega al especialista de la marca con los datos del cliente, el auto de interés, el tiempo de compra y la prueba de manejo si la pidió.
- **Taller:** llega al asesor en turno con el auto, la falla, la visita solicitada y el estado de la garantía.
- Si el asesor ya tiene otra cita a esa hora, el correo se lo advierte.
- Gmail usa la identidad del servicio, con permiso solo para enviar. No hay contraseñas guardadas.

## 2. Validación de correo y teléfono

La validación está en el servicio, así que no depende de que el agente la recuerde. En **Ventas** es obligatoria: sin un correo y un teléfono válidos no se registra. En **Taller** el auto se ubica por RFC y placa, y el contacto es opcional: el teléfono se guarda con el mismo formato cuando se puede leer, y el correo se guarda como llegó.

| El cliente escribe | Qué hace Ventas |
|---|---|
| `55 0000 0126` | Lo guarda como `+525500000126` |
| Un número con 044, 045 o 01 | Quita el prefijo que ya no se marca |
| Un número extranjero con `+` | Lo acepta tal cual |
| `Nombre@GMIAL.com` | Pregunta "¿Tu correo es nombre@gmail.com?" antes de guardar |
| `nombre@gmail.com,` | Quita la coma final |

El sistema propone la corrección y el cliente la confirma. La lista de errores de dedo es cerrada: comparar por parecido confundiría dominios que sí existen, como `ymail.com`.

Evidencia: [E3B](../4-testbed/evaluaciones/E3B-correo-mal-escrito/), 5 de 5, y la [prueba 20](../4-testbed/pruebas.md) con el recorrido real. Código: [`motor/contacto.mjs`](../motor/contacto.mjs) y [`motor/gmail.mjs`](../motor/gmail.mjs).
