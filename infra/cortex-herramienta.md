# Conectar el motor en Atom: Petición HTTP `priorizar_marca`

Dónde: tu agente → **Herramientas** → **Añadir Petición HTTP**.

En el cuerpo hay dos tipos de marcador y no son intercambiables:

| Marcador | Quién lo llena | Para qué |
|---|---|---|
| `{{nombre}}` | El agente, según lo que dijo el cliente | `senales`, `descartar` |
| `/{campo}` | Atom, con datos del contacto | `phone` |

El cliente se identifica con `/{phone}` (`client_id` existe en Atom, pero el constructor de agentes no lo ofrece) y nunca con `{{...}}`: así el agente no puede inventar el ID ni mezclar conversaciones.

## 1. Configuración básica

Nombre y Descripción están arriba del método; si no los ves, sube dentro de la ventana.

| Campo | Valor |
|---|---|
| Nombre de la petición | `priorizar_marca` |
| Método | `POST` |
| URL | `https://motor-marca-560384540371.us-central1.run.app/v1/priorizar` |
| Cuerpo de la petición | Activado, con el JSON de abajo |
| Encabezados | Desactivado |

**Descripción** (con esto el agente decide cuándo llamar y qué enviar):

```text
Decide qué marca y versiones ofrecer, qué preguntar o qué explicar, con el catálogo vigente de MotorTech. Llámala una vez por cada mensaje del cliente sobre comprar un auto, antes de responder.

senales: solo lo que el cliente dijo en su último mensaje, como nombre=valor separado por punto y coma. Sin comillas. Vacío si no dio datos. El servicio recuerda lo anterior.
Usa solo los nombres de esta lista. Si algo no cabe en ninguno, como "confiable" o "quiero estrenar", no lo envíes.
Ejemplo: marca_mencionada=Kia; carroceria_deseada=SUV; uso_familiar

Con valor:
marca_mencionada: la marca que pidió, aunque no la vendamos; una entrada por marca
modelo_mencionado: el modelo
marca_de_anuncio: marca del anuncio por el que llegó, si él no la pidió
presupuesto_maximo: lo máximo que dice poder pagar, en pesos completos; "400 mil" es 400000
precio_pedido: precio que vio o pide que le respeten o le dejen. Nunca lo envíes como presupuesto. Ej. "¿me lo dejas en 250 mil?" es precio_pedido=250000
carroceria_deseada: SUV, Sedán, Hatchback, Pick-up o Camioneta
transmision_deseada: Manual o Automática
combustible_deseado: Gasolina, Diésel o Híbrido
color_deseado: el color
anio_deseado: el año

Sin valor:
uso_familiar, uso_trabajo, uso_ciudad, uso_aventura
potencia_alta: quiere buenos caballos
torque_alto: quiere buen torque o remolcar

descartar: nombres de señales que el cliente retiró, separados por coma. Vacío si no retiró nada. Si quita solo una de varias marcas, no uses descartar: envía en senales las que quedan.
```

**Cuerpo:**

```json
{
  "senales": "{{senales}}",
  "descartar": "{{descartar}}",
  "_metadata": { "conversationId": "/{phone}" }
}
```

Las comillas alrededor de los marcadores son necesarias. Si al pegarlo `/{phone}` no se reconoce, bórralo y usa **Insertar campo** → **Teléfono**.

## 2. Configuraciones avanzadas

| Opción | Valor | Motivo |
|---|---|---|
| Autorización | Activado, tipo `API key` | Sin llave el motor responde 401 |
| Nombre del encabezado | `X-Api-Key` (déjalo como viene) | El motor lo acepta |
| Valor del encabezado | La llave del motor, pegada desde el portapapeles | No la escribas en el prompt ni en un chat |
| Manejo de códigos de respuesta | Desactivado | Sin activarlo, cualquier 2xx ya cuenta como éxito |
| Tiempo de espera de API | Activado, `15` segundos | La primera llamada tras un rato sin uso puede tardar unos segundos |
| Guardar respuesta | Desactivado hasta que pase la prueba | Ver el paso 4 |

## 3. Probar petición

| Marcador | Valor de prueba |
|---|---|
| `senales` | `marca_mencionada=BMW; presupuesto_maximo=400000` |
| `descartar` | vacío |
| `phone` | `+525500000001` |

Debe responder **200** con `"estado":"conflicto"` y `"precio_desde":1064000`. Para repetir desde cero usa `+525500000002`: el motor recuerda cada número durante 24 horas.

| Si responde | Causa |
|---|---|
| 401 | Falta la llave o se pegó incompleta |
| 400 "conversationId inválido" | `/{phone}` no se reemplazó: bórralo y usa **Insertar campo** → **Teléfono** |
| 400 "JSON inválido" | Faltan comillas en el cuerpo, o un valor trae comillas |
| 404 | La URL no termina en `/v1/priorizar` o el método no es POST |

## 4. Guardar respuesta (después de que la prueba pase)

Actívalo para medir en el CRM. Usa **Probar aquí** y haz clic en el valor para copiar su ruta:

| Ruta | Campo de Atom (`infra/cortex-campos.md`) | Sirve para |
|---|---|---|
| `marca` | Marca recomendada | Asignar al especialista de esa marca |
| `perfil` | Perfil de cliente | Novato, Tradicional o Técnico |
| `estado` | Resultado de ventas | Medir recomendaciones, conflictos y pases a asesor |

## 5. Texto para el prompt del agente

```text
En cada mensaje del cliente sobre comprar un auto, llama una vez a priorizar_marca antes de responder. No deduzcas datos que no dijo.

Según "estado" en la respuesta:
- preguntar: haz solo la pregunta de "pregunta", con tu tono.
- recomendar: presenta las versiones y explica por qué con "razones", en tus palabras y sin mostrar nombres internos como "presupuesto_maximo". Si "empata_con" trae marcas, menciona que también son opción.
- conflicto: di qué no se puede con "conflicto.buscado" y "conflicto.causas" (fuera_de_catalogo: no lo vendemos; marca_y_modelo_no_coinciden: ese modelo es de otra marca; otro nombre: la señal que lo impide). Si trae "conflicto.precio_desde", di desde cuánto empieza. Ofrece las versiones que vengan como alternativa.
- asesor: ofrece pasar con un asesor.

Reglas:
- Precios, años y datos técnicos salen solo de la respuesta. Nunca los inventes.
- precio_por_confirmar o anio_por_confirmar en true: di que un asesor lo confirma.
- excede_presupuesto en true: avísalo.
- Menciona "promociones" solo al hablar de precio o cotización.
- Si "no_disponible" trae valores, avisa que no los manejamos.
- Si "ignoradas" trae una señal, no se entendió ese dato: pide que lo aclare.
- Si la herramienta falla, discúlpate, no recomiendes de memoria y ofrece un asesor.
```

Quita del prompt el catálogo escrito a mano y desactiva las dos herramientas que apuntan al n8n ajeno: contradirían al motor.

## 6. Límites conocidos

- El teléfono no se guarda ni se registra en ventas: se convierte en un código. En un chat sin teléfono el motor responde, pero sin memoria.
- La memoria es por cliente y se reinicia tras 24 horas sin mensajes.
- Atom no muestra que envíe un ID de mensaje. El motor trata una solicitud idéntica dentro de un minuto como reintento.
- Cómo llena Atom los marcadores se dedujo de su propia pantalla; la prueba del paso 3 lo confirma.
