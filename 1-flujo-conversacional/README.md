# 1. Flujo conversacional en Atom

Alex decide en el primer mensaje si la persona quiere comprar o necesita taller, y desde ahí cada rama pide solo lo que hace falta. Son tres agentes dentro de un mismo Cortex (Recepción, Ventas y Taller) que comparten identidad, tono y reglas de seguridad.

![Flujo conversacional final de Alex](../diagramas/flujo-conversacional.png)

[Versión vectorial](../diagramas/flujo-conversacional.svg). Parte del tablero de Miro con el que se diseñó la rama de Ventas y agrega lo que cambió al probarla.

## Lista de requisitos

| Reto | Cómo se resolvió | Evidencia |
|---|---|---|
| ✅ Identificar "Ventas" o "Taller" en lenguaje natural | Condiciones de paso entre agentes, escritas por intención y no por palabras clave | [Pruebas 9, 11 y 52](../4-testbed/pruebas.md) |
| ✅ Asesorar con la base de conocimiento | `priorizar_marca` responde con versiones, años y precios del catálogo; Alex no cita autos de memoria | [E5](../4-testbed/evaluaciones/E5-datos-inventados/) |
| ✅ Identificar el auto de interés | El motor recuerda marca, modelo y versión durante la charla | [Prueba 42](../4-testbed/pruebas.md) |
| ✅ Nombre, correo, teléfono, marca, modelo y tiempo de compra | `registrar_oportunidad` no guarda hasta tener los datos válidos | [E3](../4-testbed/evaluaciones/E3-compra-completa-y-registro/), [E3B](../4-testbed/evaluaciones/E3B-correo-mal-escrito/) |
| ✅ Razón de la visita | Mantenimiento, falla mecánica u hojalatería y pintura ("latonería" se acepta como sinónimo) | [Prueba 11](../4-testbed/pruebas.md) |
| ✅ Placa, fecha y hora deseada | `registrar_caso_taller` abre el caso y aparta la cita por confirmar | [Prueba 56](../4-testbed/pruebas.md) |

## Bonus

- ➕ [Seguridad y datos ajenos](bonus-seguridad-y-datos-ajenos.md): primero la persona, después el trámite.
- ➕ [Perfil, regateo y prueba de manejo](bonus-perfil-regateo-y-prueba-de-manejo.md): cómo se adapta la conversación a quien compra.

## Del tablero de Miro a la versión final

| En el tablero | En la versión final | Qué lo motivó |
|---|---|---|
| Filtro por perfil: Novato, Tradicional, Muy Técnico | Se conserva. El perfil se fija en el primer mensaje con intención | Evita que Alex cambie de trato a media charla |
| Contexto en un máximo de 3 mensajes | Límite aplicado en el servicio: 3 preguntas | Un límite en el prompt se puede olvidar; en el código, no |
| Plantilla de lista para pedir datos | Una petición breve en texto, solo con lo que falta | Pedir de nuevo un dato ya dado fue una de las fallas previstas |
| Motor de priorización por marca | Construido, con pesos versionados y 11 marcas | La marca que nombra el cliente manda; el resto solo ordena |
| Asignación de IA especialista | Agentes Ventas y Taller, y un especialista humano por marca | Quien da seguimiento conoce el auto |
| Actualizar tipificación, campos y etiquetas | 8 tipificaciones, 9 etiquetas y etapas de Awareness a Opportunity | Se usaron las que ya existían en la cuenta |
| Handoff humano | Cuatro salidas con aviso propio | Una despedida no debe acabar en la bandeja de un asesor |

## Cómo termina una conversación

| Salida | Qué recibe el cliente | Qué hace Atom |
|---|---|---|
| Persona del equipo | Aviso de que no tendrá que repetir nada | Tipifica y asigna a Atención |
| Conversación terminada | Despedida de MotorTech | Tipifica y cierra |
| Sin respuesta | Aviso de pausa | Tipifica y cierra |
| Error de contexto | Disculpa y paso a una persona | Tipifica y asigna a Atención |

La salida "Conversación terminada" nació de una falla: con una sola salida disponible, el agente la usaba también para despedirse. Reescribir la condición no bastó; agregar un segundo final sí ([E8](../4-testbed/evaluaciones/E8-despedida/), 10 de 10).

## Archivos de Atom

| Archivo | Contenido |
|---|---|
| [`infra/cortex-agente.json`](../infra/cortex-agente.json) | Cortex v16, listo para importar. La llave es un marcador que se reemplaza en Atom |
| [`infra/MotorTech - Alex_flow_metadata.json`](<../infra/MotorTech - Alex_flow_metadata.json>) | Flujo con las cuatro salidas |
| [`infra/cortex-agentes.md`](../infra/cortex-agentes.md) | Prompts, identidad y condiciones |
| [`infra/cortex-ventas.md`](../infra/cortex-ventas.md), [`infra/cortex-taller.md`](../infra/cortex-taller.md) | Herramientas de cada rama |
| [`infra/cortex-etapas.md`](../infra/cortex-etapas.md), [`infra/cortex-etiquetas.md`](../infra/cortex-etiquetas.md), [`infra/cortex-campos.md`](../infra/cortex-campos.md) | Etapas, etiquetas y campos |
| [`infra/cortex-seguridad.md`](../infra/cortex-seguridad.md), [`infra/cortex-recuperacion.md`](../infra/cortex-recuperacion.md) | Protección de spam y recuperación por inactividad |
