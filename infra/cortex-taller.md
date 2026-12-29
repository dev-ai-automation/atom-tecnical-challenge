# Conectar el taller en Atom: Petición HTTP `registrar_caso_taller`

Dónde: tu agente → **Herramientas** → **Añadir Petición HTTP**. Es otra petición; no cambies `priorizar_marca`.

## 1. Configuración básica

| Campo | Valor |
|---|---|
| Nombre de la petición | `registrar_caso_taller` |
| Método | `POST` |
| URL | `https://motor-marca-560384540371.us-central1.run.app/v1/taller` |
| Cuerpo de la petición | Activado, con el JSON de abajo |

**Descripción:**

```text
Registra una visita al taller: mantenimiento, falla mecánica u hojalatería y pintura. Ubica el auto con el RFC del dueño y la placa, abre el caso y avisa al asesor asignado. Llámala solo si el cliente quiere una visita y ya tienes RFC y placa, y otra vez cuando el cliente dé los datos que falten. Nunca inventes un dato: si no lo dijo, déjalo vacío. Sin comillas dobles en los valores.

rfc: RFC del dueño del auto, como lo escribió
placa: placa del auto, como la escribió
razon: Mantenimiento, Falla mecánica u Hojalatería y pintura
situacion: lo que reporta, con sus palabras (hasta 1000 letras)
fecha_hora_deseada: AAAA-MM-DDTHH:MM, hora del centro de México
km: kilometraje actual si lo dijo, por ejemplo 35000
nombre: nombre de quien escribe
```

**Cuerpo:**

```json
{
  "rfc": "{{rfc}}",
  "placa": "{{placa}}",
  "razon": "{{razon}}",
  "situacion": "{{situacion}}",
  "fecha_hora_deseada": "{{fecha_hora_deseada}}",
  "km": "{{km}}",
  "nombre": "{{nombre}}",
  "telefono": "/{phone}",
  "_metadata": { "conversationId": "/{phone}" }
}
```

`/{phone}` lo llena Atom. Es contacto para el asesor; no sirve para ubicar el auto. No se usa `/{email}`: si el contacto no tiene correo, Atom puede no enviar la petición ("quedó un valor sin resolver").

## 2. Configuraciones avanzadas

| Opción | Valor |
|---|---|
| Autorización | `API key`, encabezado `X-Api-Key`, la misma llave de `priorizar_marca` |
| Manejo de códigos de respuesta | **Activado**, códigos de éxito: `200,422` |
| Tiempo de espera de API | Activado, `20` segundos |
| Guardar respuesta | `codigo` → Resultado de taller; `caso_id` → Caso de taller; `asesor` → Asesor de taller (`infra/cortex-campos.md`) |

El **422** es el código interno de "sin registro". Se agrega a los códigos de éxito para que el agente reciba el mensaje amable en lugar de un error. Se eligió 422 y no 404 porque un 404 también aparece si la URL está mal escrita, y el bot le diría a un cliente real que no existe.

## 3. Respuestas

| HTTP | `codigo` | Significa |
|---|---|---|
| 200 | `CASO_CREADO` | Caso guardado, con asesor asignado |
| 200 | `CASO_EXISTENTE` | Ese auto ya tiene un caso abierto por la misma razón |
| 200 | `FALTAN_DATOS` | La lista `faltan` dice cuáles: `rfc`, `placa`, `razon`, `situacion`, `fecha_hora_deseada`, o `km` si el número no se entendió |
| 200 | `RFC_INVALIDO` | Mal escrito o genérico del SAT |
| 422 | `SIN_REGISTRO` | No hay un auto con ese RFC y esa placa juntos: no procede garantía. El motivo exacto queda solo en los registros internos |
| 400 | sin código | Un campo pasa de 120 letras (1000 en `situacion`) o `/{phone}` no se reemplazó o pasa de 200 |

## 4. Texto para el prompt del agente

```text
Para taller, pide el RFC del dueño y la placa. Explica que son para ubicar el auto exacto. Después usa registrar_caso_taller.

- Usa "mensaje" como base de tu respuesta, con tu tono.
- Fecha y hora: el cliente la dice como quiera y tú la conviertes a AAAA-MM-DDTHH:MM. Si no dice el año, usa la próxima fecha futura. Si no dice la hora, pídela.
- FALTAN_DATOS: pide solo lo que venga en "faltan", en un mensaje.
- SIN_REGISTRO: di con amabilidad que no encontramos registros con esos datos y ofrece revisarlos o hablar con un asesor. No menciones garantía, ni digas que no compró con nosotros, ni cuál de los dos datos falló.
- CASO_CREADO: confirma el auto, la razón y el nombre del asesor, si viene. La fecha es la deseada; la confirma el asesor.
- Nunca digas si la garantía aplica o no: lo define el asesor después de la revisión.
- Si la herramienta falla, discúlpate y ofrece un asesor.
```
