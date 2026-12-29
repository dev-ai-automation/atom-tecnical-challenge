# 2. CRM propio en Airtable

El CRM responde tres preguntas del negocio: quién es la persona, qué quiere y quién la atiende. Un contacto puede preguntar por dos marcas y seguir siendo un solo contacto con dos oportunidades.

![Tablas principales del CRM y sus relaciones](../diagramas/crm-nucleo.png)

[Versión vectorial](../diagramas/crm-nucleo.svg)

## Lista de requisitos

| Reto | Cómo se resolvió |
|---|---|
| ✅ CRM propio, con una herramienta que permita relaciones | Airtable, plan gratuito |
| ✅ Al menos 2 tablas relacionadas | 17 tablas y 29 relaciones, separadas por propósito |
| ✅ Estructura útil para un negocio real | Cada tabla tiene llave, tipos nativos y estados que una persona puede operar |

## Bonus

- ➕ [Catálogo con evidencia](bonus-catalogo-con-evidencia.md): qué dato cambió, por qué y con qué fuente.
- ➕ [Garantía por vehículo](bonus-garantia-por-vehiculo.md): cada auto se calcula con su propia fecha y su propio plan.

## Las tablas, por propósito

| Propósito | Tablas | Pregunta que responden |
|---|---|---|
| Ventas | Contactos, Oportunidades de venta | ¿Quién pregunta, por qué auto y para cuándo? |
| Taller | Clientes, Vehículos de clientes, Casos de taller, Citas | ¿De quién es el auto, qué le pasa y cuándo viene? |
| Equipo | Asesores | ¿Quién atiende cada marca o el siguiente turno? |
| Catálogo | Marcas, Versiones, Fichas, Ajustes | ¿Qué se vende y de dónde sale cada dato? |
| Motor | Señales, Pesos, Estrategias GTM, Decisiones | ¿Qué se recomendó y por qué? |
| Postventa | Planes de servicio, Seguimientos | ¿Qué cubre la garantía y cuándo conviene escribirle al cliente? |

## Por qué esta estructura

1. **La llave es el dato que mejor identifica a cada quien.** En ventas es el teléfono. En taller son el RFC y la placa, porque un cliente puede tener varios autos y cambiar de número.
2. **Contacto y cliente son tablas distintas.** Quien pregunta todavía no compra. Cuando lo hace, una persona enlaza ambos registros.
3. **Nada se borra.** Una ficha reemplazada pasa a "Deprecada" y una versión de pesos pasa a "Retirada". Así se puede explicar una recomendación pasada.
4. **Cargar dos veces no duplica.** El esquema se crea y se actualiza por llave, y conserva lo que alguien haya editado a mano.

Un detalle de la plataforma: el teléfono de Contactos es de tipo texto. Airtable no permite usar un campo de tipo teléfono como llave para actualizar sin duplicar.

<details>
<summary>Catálogo y motor: qué se recomendó y por qué</summary>

![Tablas del catálogo y del motor](../diagramas/crm-motor.png)

[Versión vectorial](../diagramas/crm-motor.svg)
</details>

<details>
<summary>Postventa: garantía y seguimiento</summary>

![Tablas de postventa](../diagramas/crm-postventa.png)

[Versión vectorial](../diagramas/crm-postventa.svg)
</details>

## Código

[`airtable/cargar.mjs`](../airtable/cargar.mjs) contiene el esquema completo, lo crea y verifica tipos, enlaces y datos. Los datos están en [`airtable/`](../airtable/). `generar_catalogo.py` parte del Excel y las fichas oficiales, que no se publican aquí; su resultado es `catalogo.json`.
