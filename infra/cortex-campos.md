# Campos de información en Atom

Créalos antes de configurar las dos Peticiones HTTP. Los llena la respuesta de cada herramienta, no el agente ni el cliente.

Todos son de tipo **Texto**: el servicio ya controla los valores, y no está probado que Atom acepte en un selector un valor que llega por HTTP.

| Nombre de campo | Longitud | Descripción |
|---|---|---|
| Marca recomendada | 20 | Marca que el motor de MotorTech recomendó al cliente. La llena la herramienta priorizar_marca; no se deduce de la conversación. Ej. Nissan |
| Perfil de cliente | 15 | Perfil de compra que calculó el motor: Novato, Tradicional o Técnico. Lo llena la herramienta priorizar_marca; no se le pregunta al cliente. Ej. Novato |
| Resultado de ventas | 15 | Última respuesta del motor de ventas: preguntar, recomendar, conflicto o asesor. La llena la herramienta priorizar_marca. Ej. recomendar |
| Resultado de taller | 20 | Última respuesta del servicio de taller: CASO_CREADO, CASO_EXISTENTE, FALTAN_DATOS, RFC_INVALIDO o SIN_REGISTRO. La llena registrar_caso_taller. Ej. CASO_CREADO |
| Caso de taller | 20 | Folio del caso de taller abierto para el auto del cliente. Lo llena la herramienta registrar_caso_taller; nunca se inventa. Ej. T-261227-6B934F |
| Asesor de taller | 90 | Nombre del asesor de taller asignado por turno. Lo llena la herramienta registrar_caso_taller; no lo elige el agente. Ej. Mariana Solís |
| Folio de venta | 20 | Folio del interés de compra registrado. Lo llena la herramienta registrar_oportunidad; nunca se inventa. Ej. V-261227-5A4697 |
| Especialista de ventas | 90 | Nombre del especialista de la marca asignado al cliente. Lo llena la herramienta registrar_oportunidad; no lo elige el agente. Ej. Renata Cuevas |

No hace falta un campo para `senales`, `rfc`, `placa` ni los demás `{{marcadores}}`: el agente los llena en cada llamada.
