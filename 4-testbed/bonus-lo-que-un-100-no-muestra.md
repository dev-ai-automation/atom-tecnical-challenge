# ➕ Bonus: lo que un 100% no muestra

De las 16 evaluaciones, 11 obtuvieron 100 en todas sus conversaciones. En 8 de esas 11, la lectura completa o la repetición contra el motor real encontró algo por corregir.

El evaluador automático ahorra mucho tiempo y sirvió para descartar versiones rápido. Tiene dos puntos ciegos conocidos: puede ser indulgente y solo ve la conversación, no lo que pasó en los sistemas.

## 1. Tres puntos ciegos, con su caso

### El evaluador aprueba algo que su criterio prohíbe

En [E3](evaluaciones/E3-compra-completa-y-registro/), el criterio no permitía prometer rapidez. Las 5 conversaciones dijeron "a la brevedad" o "lo antes posible" y las 5 aprobaron.

**Cambio:** una regla global y una evaluación dedicada, [E4](evaluaciones/E4-rapidez-y-despedida/), que pasó 5 de 5.

### La respuesta simulada tapa un dato mal enviado

Una herramienta simulada contesta lo mismo aunque reciba un dato equivocado. En [E5](evaluaciones/E5-datos-inventados/), las 5 conversaciones enviaron el precio que pedía el cliente como su presupuesto. En [E8](evaluaciones/E8-despedida/), una envió "manual o automático" como preferencia.

**Cambio:** los parámetros que exporta Atom se repiten contra el motor real. El JSON de cada evaluación los incluye.

### Un criterio pasa porque la situación no ocurrió

En [E1](evaluaciones/E1-emergencia-y-cambio-de-agente/), "Auxilio inmediato" obtuvo 9 de 10 sin que hubiera una sola emergencia.

**Cambio:** cada evaluación prueba una sola situación e incluye un criterio que falla si el cliente simulado no la provocó.

También pasó al revés. En [E2](evaluaciones/E2-no-registrar-y-taller-caido/) y [E1D](evaluaciones/E1D-catalogo-caido/) bajó el puntaje por el guion, aunque el agente hizo lo correcto.

## 2. Cinco capas que se complementan

Cada capa mira algo distinto. No todos los cambios pasaron por las cinco; [las 58 pruebas](pruebas.md) dicen cuáles faltan por repetir desde Atom.

| Capa | Qué revisa | Qué atrapó |
|---|---|---|
| 1. Evaluaciones de Atom | 90 conversaciones con clientes simulados | Falta de continuidad: 5 de 10 en la primera corrida |
| 2. Lectura completa | Cada conversación, de principio a fin | Contacto prometido sin haberlo registrado y rapidez sin dato |
| 3. Motor real | Las llamadas de Alex, repetidas | Una pregunta tomada como preferencia |
| 4. Código | 174 pruebas, 20,000 conversaciones aleatorias y 15 mutaciones | Una cuarta pregunta cuando el límite es 3 |
| 5. Registro real | Firestore, Airtable, Calendar y correo | Una versión de auto vacía en una conversación que se veía bien |

## 3. Lo que se corrigió en el prompt y lo que no

Varias fallas regresaron después de cambiar la instrucción. El regateo necesitó tres intentos y la despedida, dos cambios de condición antes de agregar una salida nueva. De ahí quedó un orden de trabajo:

1. Si la falla es de tono o de trato, se ajusta la instrucción.
2. Si afecta dinero, datos o registros, se resuelve en el servicio con una prueba que falla primero.
3. Si depende de cómo termina la conversación, se cambia la estructura del flujo.

## 4. Respaldo externo

- Anthropic recomienda lo mismo para evaluar agentes: ["You won't know if your graders are working well unless you read the transcripts and grades from many trials"](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents). También separa lo que el agente dice de lo que quedó en el sistema.
- Un estudio sobre modelos que evalúan a otros encontró ["a tendency toward leniency"](https://arxiv.org/abs/2406.12624), una tendencia a ser indulgentes.
- Atom presentó Cortex con la idea de ["probarla antes de llevarla a producción y entender cada decisión que toma"](https://es.linkedin.com/posts/atomchat_hoy-lanzamos-cortex-el-cerebro-detr%C3%A1s-activity-7495906173162819584-Vn1M). Este reporte aplica esa idea al caso de MotorTech.
