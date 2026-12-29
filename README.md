# MotorTech + Atom: un asistente que vende, agenda y deja registro

Un concesionario pierde clientes cuando quien quiere comprar y quien trae una falla llegan al mismo WhatsApp. Alex, el agente de IA construido en Atom, entiende qué necesita cada persona, responde con datos del catálogo y deja listo el trabajo del asesor: contacto, folio, correo y cita.

Las reglas que no admiten error (precios, folios, asignación, citas) viven en un servicio con pruebas. El agente conversa; el servicio decide y registra.

![Mapa de la entrega: lo que pide el reto y los bonus, por carpeta](diagramas/mapa-entrega.png)

## 1. La entrega, carpeta por carpeta

✅ lo pide el reto · ⭐ bonus que menciona el propio enunciado · ➕ bonus agregado

| Carpeta | Lo que pide el reto | Bonus en la misma carpeta |
|---|---|---|
| [`1-flujo-conversacional`](1-flujo-conversacional/) | ✅ Clasifica Ventas o Taller en lenguaje natural<br>✅ Asesora con la base de conocimiento<br>✅ Captura los datos de cada rama | ➕ [Seguridad y datos ajenos](1-flujo-conversacional/bonus-seguridad-y-datos-ajenos.md)<br>➕ [Perfil, regateo y prueba de manejo](1-flujo-conversacional/bonus-perfil-regateo-y-prueba-de-manejo.md) |
| [`2-crm`](2-crm/) | ✅ CRM propio en Airtable<br>✅ Tablas relacionadas (17 tablas, 29 relaciones) | ➕ [Catálogo con evidencia](2-crm/bonus-catalogo-con-evidencia.md)<br>➕ [Garantía por vehículo](2-crm/bonus-garantia-por-vehiculo.md) |
| [`3-automatizacion`](3-automatizacion/) | ✅ Ventas crea o actualiza el contacto y su interés<br>✅ Taller registra el caso y agenda en Google Calendar | ⭐ [Correo al asesor y validación de datos](3-automatizacion/bonus-del-reto-avisos-y-validacion.md)<br>➕ [Sin duplicados y con reintentos](3-automatizacion/bonus-sin-duplicados-y-con-reintentos.md) |
| [`4-testbed`](4-testbed/) | ✅ Reporte con al menos 10 pruebas (hay 58)<br>✅ Respuestas fieles al catálogo | ➕ [Lo que un 100% no muestra](4-testbed/bonus-lo-que-un-100-no-muestra.md)<br>➕ [Evaluaciones adversariales](4-testbed/bonus-evaluaciones-adversariales/) |

El código está en [`motor/`](motor/) (servicio), [`airtable/`](airtable/) (esquema y datos) e [`infra/`](infra/) (configuración de Atom y despliegue). El video se entrega por separado.

## 2. Dónde ver cada criterio de evaluación

| Criterio | Evidencia corta | Detalle |
|---|---|---|
| Capacidad de arquitectura | Cada tabla tiene llave y propósito; un contacto puede tener varias oportunidades sin repetirse | [Modelo de datos](2-crm/) |
| Lógica de flujo | Máximo 3 preguntas antes de recomendar; pasa de Ventas a Taller sin volver a empezar | [Flujo final](1-flujo-conversacional/) |
| Habilidad de integración | Un registro se guarda una sola vez aunque Atom repita la llamada, y un correo que falla se intenta hasta 48 veces, alrededor de un día | [Integración](3-automatizacion/) |
| Comunicación | Cada carpeta abre con la respuesta y muestra su evidencia; los límites están a la vista | [Testbed](4-testbed/) |

## 3. El aprendizaje que más cambió el resultado

Varias evaluaciones de Atom salieron en 100% y, al leer las conversaciones y repetir las llamadas contra el servicio real, todavía había fallas. En E8, las 10 conversaciones obtuvieron 100; en una, Alex envió una pregunta del cliente ("¿manual o automático?") como si fuera su preferencia, y el motor real la habría rechazado.

La simulación hizo su trabajo: permitió probar sin tocar datos reales. Lo que faltaba era una segunda mirada. De ahí salieron cinco capas de prueba que se complementan. No todos los cambios pasaron por las cinco: cada prueba dice qué se comprobó y qué no. Los casos están en [Lo que un 100% no muestra](4-testbed/bonus-lo-que-un-100-no-muestra.md).

## 4. Decisiones que conviene conocer antes de revisar

| Decisión | Motivo | Costo aceptado |
|---|---|---|
| Cloud Run en lugar de n8n, Make o Zapier. El enunciado los propone y su nota final deja libre la herramienta | Las reglas se prueban con código, y asignar asesor y guardar ocurren en una sola escritura | Un equipo sin perfil técnico no puede editar la integración de forma visual |
| Airtable no se consulta en cada mensaje | El plan gratuito permite [1,000 llamadas al mes](https://support.airtable.com/docs/managing-api-call-limits-in-airtable) | El CRM recibe los cambios en ciclos de 30 minutos |
| Taller identifica por RFC y placa | Un cliente puede tener varios autos y garantías distintas | Se pide un dato más |
| El año del modelo sale de la ficha técnica oficial | El Excel y las fichas no siempre coincidían | Los precios de esas versiones se dicen "por confirmar" |

## 5. Revisarlo en cinco minutos

1. Mira el [flujo final](1-flujo-conversacional/) y el [modelo de datos](2-crm/).
2. Abre una evaluación con su captura y su JSON original, por ejemplo [E8](4-testbed/evaluaciones/E8-despedida/).
3. Corre las pruebas. Requiere Node.js 24; no hay dependencias que instalar ni credenciales que configurar.

```bash
node --test motor/*.test.mjs      # 174 pruebas
node motor/validar.mjs            # 20,000 conversaciones aleatorias que intentan refutar las reglas
node motor/probar-clientes.mjs    # clientes sintéticos de punta a punta, sin red
```

## 6. Alcance de lo comprobado

- La solución se probó en los simuladores de Atom y contra los servicios reales de Google y Airtable. No hubo acceso a un número de WhatsApp real.
- El simulador confirma la asignación al grupo Atención, pero no muestra la bandeja donde llega la conversación.
- Clientes, asesores, RFC y vehículos son sintéticos. Los RFC tienen un dígito verificador inválido a propósito.
- El seguimiento de postventa por WhatsApp está modelado en el CRM; el envío automático no está construido.
