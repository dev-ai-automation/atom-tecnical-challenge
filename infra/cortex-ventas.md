# Herramienta registrar_oportunidad (agente Ventas)

Registra al interesado en el CRM, lo asigna al especialista de la marca, le avisa por correo y, si la pidió, agenda su prueba de manejo en Google Calendar. Llega a Atom con `infra/cortex-agente.json`; esta guía explica qué hace.

| Opción | Valor |
|---|---|
| Método y URL | `POST https://motor-marca-560384540371.us-central1.run.app/v1/oportunidad` |
| Autorización | API key, cabecera `X-Api-Key` |
| Tiempo máximo | 20 segundos |

## Descripción

```text
Registra el interés de un cliente que quiere comprar, avisa al especialista de la marca y anota su prueba de manejo si la pidió. Llámala solo si el cliente aceptó que lo registres, y otra vez cuando dé o corrija un dato o pida una prueba de manejo. Nunca inventes un dato: si no lo dijo, déjalo vacío. Sin comillas dobles en los valores.

nombre: nombre del cliente
correo: su correo, como lo escribió
telefono: solo si dio uno distinto al de este chat; si no, vacío
marca: la marca que le interesa
modelo: modelo y versión por la que preguntó o que eligió. Si dijo Magnite Advance, escribe Magnite Advance, no solo Magnite. Si aún no decide: Por definir
tiempo_compra: para cuándo piensa comprar, como lo dijo, por ejemplo: este mes, 2 meses, medio año, solo se informa
fecha_hora_prueba: día y hora que pidió para la prueba de manejo, en formato AAAA-MM-DDTHH:MM. Vacío si no la pidió o si falta el día o la hora
```

## Cuerpo

```json
{
  "nombre": "{{nombre}}",
  "correo": "{{correo}}",
  "telefono": "{{telefono}}",
  "telefono_chat": "/{phone}",
  "marca": "{{marca}}",
  "modelo": "{{modelo}}",
  "tiempo_compra": "{{tiempo_compra}}",
  "fecha_hora_prueba": "{{fecha_hora_prueba}}",
  "_metadata": { "conversationId": "/{phone}" }
}
```

El perfil y el presupuesto no se piden: el servicio los toma de lo que ya recuerda de la conversación.

## Respuestas

| `codigo` | Cuándo | Trae |
|---|---|---|
| `FALTAN_DATOS` | Falta algo | `faltan` |
| `DATO_INVALIDO` | Teléfono, correo, marca, modelo o fecha de la prueba no sirven | `campo`, `mensaje` y, si aplica, `sugerencia` u `opciones` |
| `OPORTUNIDAD_CREADA` | Se guardó. Solo dice "le avisé" si el correo salió | `folio`, `especialista` |
| `OPORTUNIDAD_EXISTENTE` | El mismo teléfono ya tenía un registro abierto en esa marca | `folio`, `especialista` |

Con prueba de manejo, las dos últimas traen también `prueba_manejo` (hora del centro de México).

## Lo que el servicio resuelve solo

- **Tiempo de compra:** "2 meses", "medio año" o "más de 3 meses" se guardan en una de las 5 opciones. Si no se entiende, responde `FALTAN_DATOS` con `opciones`.
- **Versión:** "Magnite Advance" se reconoce como Advance MT. Si solo llega "Magnite", toma la versión por la que preguntó en la conversación, siempre que haya sido una sola.

## Prueba de manejo

- **Calendario:** "MotorTech - Pruebas de manejo", variable `CALENDARIO_PRUEBAS`. Un evento de 1 hora, "Por confirmar", con el folio como identificador para no duplicarlo.
- **Una por oportunidad.** Si ya estaba registrado, se agrega al mismo folio y se avisa otra vez. Otra fecha no la mueve: la cambia el especialista.
- **Airtable:** `prueba_fecha_hora`, `prueba_estado` y `prueba_evento_id` en Oportunidades de venta. La fecha y el estado se escriben una vez; después los maneja una persona.
- **Si Calendar falla,** el registro y el correo salen igual y la tarea de cada 30 minutos la agenda.
- **No revisa** horario de atención ni disponibilidad del auto. Avisa al especialista si se empalma con otra prueba suya.
