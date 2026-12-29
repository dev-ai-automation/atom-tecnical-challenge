"""Arma infra/cortex-agente.json, listo para "Ver / editar JSON" en Atom, a partir de las guías .md.
Uso: python infra/generar_agente.py
La llave nunca va en el archivo: queda el marcador PEGA_AQUI_LA_LLAVE. Atom conserva el id del flujo donde se pega."""
import json, re
from pathlib import Path

AQUI = Path(__file__).parent
MARCADOR = "PEGA_AQUI_LA_LLAVE"
SERVICIO = "https://motor-marca-560384540371.us-central1.run.app"
leer = lambda n: (AQUI / n).read_text(encoding="utf8")
bloque = lambda texto, tipo: re.search(rf"```{tipo}\n(.*?)\n```", texto, re.S).group(1)
seccion = lambda texto, titulo: re.search(rf"^## {re.escape(titulo)}.*?(?=^## |\Z)", texto, re.S | re.M).group(0)

agentes = leer("cortex-agentes.md")
RECUPERACION = leer("cortex-recuperacion.md")
ETAPAS = {"Awareness": ("lFGkyBzgWplxjVqHMNwj", "awareness"), "Lead": ("gGDn906wqRFLYgGBa1yP", "lead"), "MQL": ("T56ucEETMZmxObmcvFTC", "mql"),
          "SQL": ("QywJW8dIDg9hTkwXfn6B", "sql"), "Opportunity": ("TQD5KnssDwepUAcFLxVa", "closure")}  # ids de la cuenta MotorTech
TIPIFICACIONES = {"Cita de taller registrada": ("s8v6ZbyZpfqtQM466YU9", "cita_taller"), "Solicitud de Taller": ("18FFNk958CtYAZBv1WjX", "SolicitudTaller"), "Test drive solicitado": ("g8Ip3gnRSY6O9n0EoUtc", "test_drive"),
                  "Cotización solicitada": ("YG3H2LJqoebxHCGKVcax", "cotizacion"), "Interesado en Modelo": ("NKEzImIW6iCQy1eHgph7", "InteresModelo"), "Interés general": ("nlsdux0dxw2HOFCnLp4G", "interesGral"),
                  "Falla de registro": ("h71gbjAadtQzMjFkaLkN", "falla_registro"), "Consulta sin solicitud": ("HlX7tzqLqSbpxr3BKoR0", "solo_consulta")}
ETIQUETAS = {"Ventas": "qF5lrzOP7flvhREXUmk8", "Taller": "bXRBX6AcvHDXl2O6JAOs", "Interés cruzado": "M720eWD3H0xbiAFHOVH3", "Falla urgente": "irg8L8KxkEPltU5xejey", "Freno precio": "cLy3xJSOzeeZjkddGhaZ",
             "Pide crédito": "gKtbqvdAM13waqFRRB4h", "Otro modelo": "HSPHoDdVI5n7dEvkvd9r", "Híbridos": "LgOaMNScpcts3CYVkxjf", "Dato faltante": "7x7KMApZyu819bOClB9o"}
condiciones_de = lambda titulo: dict(re.findall(r"^\| (.+?) \| (.+?) \|$", seccion(leer("cortex-etiquetas.md"), titulo), re.M))
condicion_etapa = dict(re.findall(r"^\| (\w+) \| (.+?) \|$", leer("cortex-etapas.md"), re.M))
filas = [[c.strip() for c in f.strip("|").split("|")] for f in seccion(agentes, "Condiciones").splitlines() if "→" in f and f.startswith("|")]
condiciones = {f[0]: (f[1].strip("`"), f[2]) for f in filas}


def herramienta(id_, nombre, archivo, ruta, segundos, guardar, codigos=None):
    guia = leer(archivo)
    return {
        "id": id_, "name": nombre, "description": bloque(guia, "text"), "method": "POST", "url": SERVICIO + ruta, "bodyTemplate": bloque(guia, "json"),
        "auth": {"type": "api-key", "apiKeyHeader": "X-Api-Key", "apiKeyValue": MARCADOR},
        **({"successCodes": codigos} if codigos else {}), "timeoutSeconds": segundos,
        "saveResponseFields": [{"jsonPath": r, "targetField": c, "label": e, "fieldType": "Texto"} for r, c, e in guardar],
    }


def agente(id_, x, y, nombre, titulo, herramientas=()):
    objetivo = bloque(seccion(agentes, titulo), "text")
    return {"id": id_, "type": "agent", "position": {"x": x, "y": y}, "_positionTouched": True, "data": {
        "label": nombre, "conversationGoal": objetivo, "aiAgentModel": {"id": "gemini-3.8-flash", "name": "gemini-3.8-flash", "provider": "google"},
        "infoCollection": [], "tools": [], "httpTools": list(herramientas), "knowledgeBases": [],
        "responseFormats": [{"type": t, "enabled": False} for t in ("carousel", "list", "buttons", "audio")] + [{"type": "whatsappFlow", "enabled": False, "whatsappFlows": []}],
        "description": objetivo, "thinkingLevel": "auto", "stages": []}}


def conexion(id_, origen, destino, cual):
    nombre, expresion = condiciones[cual]
    return {"id": id_, "source": origen, "target": destino, "data": {"label": nombre, "conditionType": "llm_condition", "conditionExpression": expresion, "overrideEndCondition": False,
            **({} if destino in (PERSONA, CIERRE) else {"returnTransition": {"enabled": False, "label": "", "conditionExpression": ""}})}}


RECEPCION, VENTAS, TALLER, PERSONA = "node-1798348735292-1", "node-1798353222547-1", "node-1798353232370-2", "node-1798353250000-5"
CIERRE = "node-1798353260000-6"
# Posiciones calculadas: Atom pone cada etiqueta en el punto medio de sus dos cajas. Con estas ninguna se encima y solo hay un cruce.
flujo = {
    "name": "MotorTech - Alex",
    "nodes": [
        {"id": "start-node", "type": "start", "position": {"x": 80, "y": 20}, "_positionTouched": True, "data": {"label": "Inicio"}},
        agente(RECEPCION, -20, 160, "Recepción", "Agente 1: Recepción"),
        agente(VENTAS, 280, 500, "Ventas", "Agente 2: Ventas", [herramienta("http-1798352004994", "priorizar_marca", "cortex-herramienta.md", "/v1/priorizar", 15, [
            ("marca", "custom_marca_recomendada", "Marca recomendada"), ("perfil", "custom_perfil_de_cliente", "Perfil de cliente"), ("estado", "custom_resultado_de_ventas", "Resultado de ventas")]),
            herramienta("http-1798360000000", "registrar_oportunidad", "cortex-ventas.md", "/v1/oportunidad", 20, [
                ("folio", "custom_folio_de_venta", "Folio de venta"), ("especialista", "custom_especialista_de_ventas", "Especialista de ventas")])]),
        agente(TALLER, 1040, 500, "Taller", "Agente 3: Taller", [herramienta("http-1798353074740", "registrar_caso_taller", "cortex-taller.md", "/v1/taller", 20, [
            ("codigo", "custom_resultado_de_taller", "Resultado de taller"), ("caso_id", "custom_caso_de_taller", "Caso de taller"), ("asesor", "custom_asesor_de_taller", "Asesor de taller")], "200,422")]),
        {"id": PERSONA, "type": "end", "position": {"x": 220, "y": 720}, "_positionTouched": True, "data": {
            "label": "Persona del equipo", "endLabel": "Persona del equipo", "_labelTouched": True, "description": "El cliente pidió o aceptó que lo atienda una persona."}},
        {"id": CIERRE, "type": "end", "position": {"x": 80, "y": 1020}, "_positionTouched": True, "data": {
            "label": "Conversación terminada", "endLabel": "Conversación terminada", "_labelTouched": True, "description": "Alex y el cliente ya se despidieron y no quedó nada pendiente."}},
    ],
    "edges": [
        {"id": "edge-1798348735293-1", "source": "start-node", "target": RECEPCION, "data": {"label": "", "conditionType": None}},
        conexion("edge-1798353222547-1", RECEPCION, VENTAS, "Recepción → Ventas"),
        conexion("edge-1798353232370-2", RECEPCION, TALLER, "Recepción → Taller"),
        conexion("edge-1798353240000-3", VENTAS, TALLER, "Ventas → Taller"),
        conexion("edge-1798353240000-4", TALLER, VENTAS, "Taller → Ventas"),
        *(conexion(f"edge-1798353260000-{i}", origen, CIERRE, "Agente → Cierre") for i, origen in enumerate((RECEPCION, VENTAS, TALLER), 8)),
        *(conexion(f"edge-1798353250000-{i}", origen, PERSONA, "Agente → Persona") for i, origen in enumerate((RECEPCION, VENTAS, TALLER), 5)),
    ],
    "baseSystemPrompt": bloque(seccion(agentes, "Configuración Global → Instrucciones Generales"), "text"),
    "timezone": "America/Monterrey", "stagesVenta": [{"id": i, "name": n, "keyword": k, "condition": condicion_etapa[n]} for n, (i, k) in ETAPAS.items()],
    "conversationTypeSalesCondition": "El cliente quiso comprar, estrenar o cotizar un auto, o pidió información de modelos y precios.",
    "conversationTypeServiceCondition": "El cliente pidió atención para un auto que ya tiene: mantenimiento, falla mecánica, hojalatería y pintura, su caso o su garantía.",
    "typifications": [{"id": i, "name": n, "keyword": k, "condition": condiciones_de("Tipificaciones")[n]} for n, (i, k) in TIPIFICACIONES.items()],
    "tags": [{"id": i, "name": n, "condition": condiciones_de("Etiquetas")[n]} for n, i in ETIQUETAS.items()], "saveFields": [], "preventInfiniteLoops": False,
    "timeout": {"enabled": False, "value": 10, "unit": "minutes"},  # campo viejo: ninguna pantalla lo muestra
    "inactivityRecovery": {"enabled": True, "mode": "custom", "recoveryAttempts": [{"value": 10, "unit": "minutes"}], "recoveryPrompts": [""], "closeTimeout": {"value": 4, "unit": "hours"},
                           "recoveries": [{"id": "recuperacion-pendiente", "name": "Retomar compra o taller", "active": True, "condition": bloque(seccion(RECUPERACION, "Condición de recuperación"), "text"),
                                           "attempts": [{"value": 2, "unit": "hours"}], "prompts": [bloque(seccion(RECUPERACION, "Instrucción del intento 1"), "text")], "closeTimeout": {"value": 4, "unit": "hours"}}],
                           "noMatchCloseTimeout": {"value": 4, "unit": "hours"}},
    "adContext": {"enabled": False, "instructions": ""}, "costOptimization": {"enabled": False, "prevalence": False, "instructions": ""},
    "guardrails": {"enabled": True, "guardrails": [{"id": "spam", "type": "spam", "name": "Spam", "enabled": True, "action": "end_conversation", "prompt": bloque(leer("cortex-seguridad.md"), "text")}]},
    "status": "draft",
}

assert len(flujo["tags"]) <= 10  # límite de Atom
# Las mismas reglas con las que Atom bloquea la publicación, más las nuestras.
nodos = {n["id"]: n for n in flujo["nodes"]}
con_salida, con_entrada = {e["source"] for e in flujo["edges"]}, {e["target"] for e in flujo["edges"]}
assert len(nodos) == len(flujo["nodes"]) and con_salida | con_entrada <= nodos.keys()
for n in flujo["nodes"]:
    if n["type"] != "agent": continue
    assert n["data"]["conversationGoal"].strip() and n["id"] in con_salida and n["id"] in con_entrada, n["data"]["label"]
    assert not re.search(r"[/@]|\{\{", n["data"]["conversationGoal"]), n["data"]["label"]
    for h in n["data"]["httpTools"]:
        assert len(h["description"]) <= 2000
        json.loads(re.sub(r"\{\{[^}]*\}\}|/\{[^}]*\}", "x", h["bodyTemplate"]))
# /{phone} debe estar en las instrucciones: sin él, Atom apaga "Simular valores de campos" y bloquea las herramientas en el simulador.
assert flujo["baseSystemPrompt"].count("/{phone}") == 1 and not re.search(r"[/@]|\{\{", flujo["baseSystemPrompt"].replace("/{phone}", ""))
assert all(e["data"]["conditionType"] is None or e["data"]["conditionExpression"] for e in flujo["edges"])
salida = json.dumps(flujo, ensure_ascii=False, indent=2)
assert salida.count(MARCADOR) == 3 and "client_id" not in salida
(AQUI / "cortex-agente.json").write_text(salida + "\n", encoding="utf8", newline="\n")
print(f"cortex-agente.json: {len(nodos)} nodos, {len(flujo['edges'])} conexiones, {len(salida)} caracteres")
