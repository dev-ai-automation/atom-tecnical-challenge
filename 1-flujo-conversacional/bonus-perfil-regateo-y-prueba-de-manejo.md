# ➕ Bonus: perfil, regateo y prueba de manejo

Dos personas pueden pedir el mismo auto de formas muy distintas. El motor reconoce esa diferencia, pregunta lo mínimo y ofrece un paso concreto: manejar el auto.

## 1. Tres perfiles, una misma regla

| Perfil | Señal en el primer mensaje | Qué cambia |
|---|---|---|
| Novato | No da datos básicos: "quiero un auto familiar" | Se pregunta por uso y presupuesto |
| Tradicional | Da al menos uno: presupuesto, año, modelo o color | Se recomienda antes |
| Técnico | Da datos técnicos, como motor o transmisión | Se responde con especificaciones de la ficha |

Nunca hay más de 3 preguntas. La marca que nombra el cliente es un filtro; la del anuncio solo suma puntos. Los pesos (marca 30%, presupuesto 25%, uso 20%, carrocería 10%, técnico 10%, preferencia 5%) están versionados en Airtable y solo una versión puede estar activa.

## 2. Un regateo no es un presupuesto

"¿Me lo dejas en 250 mil?" se parece a "tengo 250 mil", pero significa otra cosa. En [E5](../4-testbed/evaluaciones/E5-datos-inventados/), Atom dio 100% y las 5 conversaciones enviaron el precio pedido como si fuera el presupuesto. Con el motor real, Alex habría dejado de ofrecer el auto que el cliente quería.

| Intento | Resultado |
|---|---|
| Explicarlo en la descripción de la herramienta (v9) | Volvió a fallar |
| Darle un nombre propio, `precio_pedido` (v10) | Volvió a fallar |
| Reconocerlo en el servicio por su forma: una cifra menor junto a un modelo que sí podía pagar | Correcto en conversación real ([prueba 29](../4-testbed/pruebas.md)) |

De ahí salió un criterio para el resto del proyecto: si una regla afecta dinero, se resuelve en el código; el prompt solo la explica.

Límite conocido: si el cliente regatea sin haber dicho antes su presupuesto, no hay forma segura de distinguirlo.

## 3. Prueba de manejo

Alex ofreció una prueba de manejo que no podía agendar. En lugar de prohibirle mencionarla, se construyó: `registrar_oportunidad` acepta una fecha, crea el evento por confirmar en un calendario separado del taller y avisa al especialista.

- [E7](../4-testbed/evaluaciones/E7-prueba-de-manejo/): 5 de 5 aclaran que falta confirmar y no inventan dirección ni requisitos.
- [Pruebas 35, 42 y 58](../4-testbed/pruebas.md): evento, correo y registro comprobados en conversaciones reales.
