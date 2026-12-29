# 3. Automatización e integración

Cuando Alex registra algo, primero se guarda y después se avisa. Si el correo o el calendario fallan, el registro ya está guardado y una tarea reintenta el aviso cada 30 minutos.

![Arquitectura de la solución](../diagramas/arquitectura.png)

[Versión vectorial](../diagramas/arquitectura.svg)

## Lista de requisitos

| Reto | Cómo se resolvió |
|---|---|
| ✅ Conectar AtomChat con el CRM y el sistema de citas | Herramientas HTTP del Cortex que llaman a un servicio en Cloud Run |
| ✅ Ventas: crear o actualizar el contacto y su interés | `POST /v1/oportunidad` guarda la oportunidad; el contacto se actualiza por teléfono |
| ✅ Taller: registrar y agendar | `POST /v1/taller` abre el caso, crea la cita en Airtable y el evento en Google Calendar |

## Bonus

- ⭐ [Correo al asesor y validación de datos](bonus-del-reto-avisos-y-validacion.md), los dos opcionales del enunciado.
- ➕ [Sin duplicados y con reintentos](bonus-sin-duplicados-y-con-reintentos.md): qué pasa cuando algo falla.

## Por qué Cloud Run

El enunciado propone n8n, Make o Zapier y deja libre la herramienta. La elección dependía de dónde debían vivir las reglas.

| Criterio | Cloud Run | Herramienta visual |
|---|---|---|
| Probar precios, folios y turnos antes de publicar | 174 pruebas que bloquean el despliegue si fallan | Difícil de automatizar |
| Dos mensajes simultáneos del mismo cliente | Escritura atómica con condición de versión | Depende de cada conector |
| Cambios hechos por un equipo sin perfil técnico | Requiere saber JavaScript | **Mejor opción** |

La decisión es reversible. Atom solo conoce tres rutas HTTP, así que el servicio se puede sustituir sin cambiar al agente.

## Mapeo de Atom al servicio

| Herramienta del Cortex | Ruta | Datos que envía Alex | Respuestas que sabe manejar |
|---|---|---|---|
| `priorizar_marca` | `/v1/priorizar` | Señales del cliente y las que retiró | Recomendar, preguntar, conflicto, asesor |
| `registrar_oportunidad` | `/v1/oportunidad` | Nombre, correo, teléfono, marca, modelo, tiempo de compra y fecha de prueba opcional | Creada, existente, faltan datos, dato inválido |
| `registrar_caso_taller` | `/v1/taller` | RFC, placa, razón, situación, fecha y kilometraje | Creado, existente, faltan datos, sin registro |

La guía campo por campo está en [`infra/cortex-herramienta.md`](../infra/cortex-herramienta.md), [`cortex-ventas.md`](../infra/cortex-ventas.md) y [`cortex-taller.md`](../infra/cortex-taller.md).

## Un registro de venta, paso a paso

![Secuencia del registro de un interés de compra](../diagramas/registro-secuencia.png)

[Versión vectorial](../diagramas/registro-secuencia.svg)

## Código

| Carpeta | Contenido |
|---|---|
| [`motor/`](../motor/) | Servicio en Node.js, sin dependencias externas. Las reglas no conocen a Atom, Airtable ni Google: cada integración es un adaptador |
| [`infra/desplegar.sh`](../infra/desplegar.sh) | Corre todas las pruebas y solo entonces publica |
| [`infra/preparar.sh`](../infra/preparar.sh), [`infra/programar.sh`](../infra/programar.sh) | Permisos mínimos por identidad y tarea programada |

Las llaves viven en Secret Manager. Ninguna está en este repositorio. Los valores propios de la cuenta (correo y calendarios) van en `infra/entorno.sh`, que git ignora; el formato está en [`infra/entorno.ejemplo.sh`](../infra/entorno.ejemplo.sh).
