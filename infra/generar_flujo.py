"""Arma el archivo que importa el editor de flujos de Atom, "infra/MotorTech - Alex_flow_metadata.json": Inicio → Cortex MotorTech - Alex → aviso, tipificación y asignación.
Usa como molde un flujo real de la misma cuenta, así que el grupo "Atención" y las tipificaciones ya existen.
Uso: python infra/generar_flujo.py ["ID del Cortex o la dirección de su editor"]
Sin parámetro usa el Cortex MotorTech - Alex ya publicado."""
import copy, json, random, re, string, sys, uuid
from pathlib import Path

AQUI = Path(__file__).parent
MOLDE = json.loads(next((AQUI.parent / "docs-fundations").glob("*_flow_metadata.json")).read_text(encoding="utf8"))["cells"]
SALIDA = AQUI / "MotorTech - Alex_flow_metadata.json"  # mismo nombre con el que Atom descarga sus flujos
MAXIMO = 5 * 1024 * 1024
CORTEX = "xzLap9otYYB8uVXRDU0u"  # MotorTech - Alex, leído del flujo publicado
if len(sys.argv) > 1:
    hallados = set(re.findall(r"(?<![A-Za-z0-9])[A-Za-z0-9]{20}(?![A-Za-z0-9])", sys.argv[1])) - {"j5UMcVRZwBQ7lrSisxwS"}  # ese es el de la empresa
    if len(hallados) != 1: sys.exit(f"Se esperaba un id de 20 letras y números; encontré {len(hallados)}")
    CORTEX = hallados.pop()
AGENTE = (AQUI / "generar_agente.py").read_text(encoding="utf8")
PERSONA = re.search(r'PERSONA = .*?"(node-[\d]+-5)"$', AGENTE, re.M).group(1)
CIERRE = re.search(r'^CIERRE = "(node-[\d]+-6)"$', AGENTE, re.M).group(1)
azar = random.Random("motortech-alex")
nuevo_id = lambda: str(uuid.UUID(int=azar.getrandbits(128), version=4))
nuevo_cell = lambda: "".join(azar.choices(string.ascii_letters + string.digits, k=20))
molde = lambda etiqueta: next(c for c in MOLDE if c["attrs"].get("label", {}).get("text") == etiqueta)
celdas = []


def nodo(etiqueta, x, y, z, nombre=None):
    c = copy.deepcopy(molde(etiqueta))
    c.update(id=nuevo_id(), cellId=nuevo_cell(), position={"x": x, "y": y}, z=z)
    if nombre: c["attrs"]["label"]["text"] = c["attrs"]["alternativeLabel"]["text"] = nombre
    if c["type"] != "app.AgentNode":
        for p in c["ports"]["items"]: p["id"] = nuevo_id()
    celdas.append(c)
    return c


def mensaje(etiqueta, x, y, z, nombre, texto):
    c = nodo(etiqueta, x, y, z, nombre)
    c["attrs"]["data"]["info"]["text"] = c["attrs"]["description"]["text"] = c["attrs"]["description"]["replacedText"] = texto
    return c


def unir(origen, destino, puerto=None):
    enlace = copy.deepcopy(next(c for c in MOLDE if c["type"] == "app.Link" and "version" in c))
    puerto = puerto or next(p["id"] for p in origen["ports"]["items"] if p["group"] == "out")
    entrada = next(p["id"] for p in destino["ports"]["items"] if p["group"] == "in")
    enlace.update(id=nuevo_id(), cellId=nuevo_cell(), source={"id": origen["id"], "port": puerto, "magnet": "portButton"}, target={"id": destino["id"], "port": entrada, "magnet": "portBody"})
    celdas.append(enlace)


inicio = nodo("Inicio\nMensaje entrante", 0, 0, 1)
inicio["attrs"]["alternativeLabel"]["text"] = "Inicio MotorTech"
cortex = nodo("MotorTech Cortex", 0, 240, 2, "MotorTech - Alex")
cortex["attrs"]["data"] = {"exitPorts": [{"id": PERSONA, "label": "Persona del equipo"}, {"id": CIERRE, "label": "Conversación terminada"}], "agent": {"id": CORTEX, "name": "MotorTech - Alex"}}
puertos = {p["id"]: p for p in cortex["ports"]["items"]}
persona = puertos["node-end-asesor-5"]
persona["id"], persona["attrs"]["portLabel"]["text"] = PERSONA, "Persona del equipo"
cierre = puertos["node-end-consulta-3"]
cierre["id"], cierre["attrs"]["portLabel"]["text"] = CIERRE, "Conversación terminada"
cortex["ports"]["items"] = [puertos["in"], persona, cierre, puertos["no_answer"], puertos["out_of_context"]]
for p, x in zip(cortex["ports"]["items"][1:], (-365, -95, 175, 445)): p["args"]["x"] = x

ramas = [
    (PERSONA, "Aviso contingencia", "Aviso de transferencia", "Te paso con una persona del equipo. Puede leer esta conversación, así que no tienes que repetir nada.", "Tipificación #1", "Derivado a asesor", "Asignar asesor"),
    (CIERRE, "Aviso inactividad", "Aviso de cierre", "Gracias por escribir a MotorTech. Aquí estamos cuando lo necesites.", "Cerrar consulta", "Cerrar conversación", None),
    ("no_answer", "Aviso inactividad", "Aviso de pausa", "Dejo tu conversación en pausa. Cuando quieras seguir, escríbeme por aquí.", "Cerrar inactividad", "Cerrar por inactividad", None),
    ("out_of_context", "Aviso contingencia", "Aviso de error", "Perdón, no pude seguir con tu consulta. Te paso con una persona del equipo.", "Tipificación #1", "Derivado por error", "Asignar contingencia"),
]
for i, (puerto, molde_msj, nombre, texto, molde_tip, nombre_tip, asignar) in enumerate(ramas):
    x = -884 + i * 480  # las cuatro ramas quedan centradas bajo el Cortex
    aviso = mensaje(molde_msj, x, 540, 3 + i, nombre, texto)
    tip = nodo(molde_tip, x + 164, 820, 6 + i, nombre_tip)
    unir(cortex, aviso, puerto); unir(aviso, tip)
    if asignar: unir(tip, nodo(asignar, x + 164, 1000, 9 + i))
unir(inicio, cortex)

# Comprobaciones: cada enlace llega a un puerto que existe, cada nodo es alcanzable y nada apunta al flujo o al Cortex del molde.
nodos = {c["id"]: c for c in celdas if c["type"] != "app.Link"}
enlaces = [c for c in celdas if c["type"] == "app.Link"]
ids = [c[k] for c in celdas for k in ("id", "cellId")]
assert len(ids) == len(set(ids)) and not set(ids) & {c[k] for c in MOLDE for k in ("id", "cellId")}
grupo = lambda n, p: next(x["group"] for x in nodos[n]["ports"]["items"] if x["id"] == p)
assert all(grupo(e["source"]["id"], e["source"]["port"]) == "out" and grupo(e["target"]["id"], e["target"]["port"]) == "in" for e in enlaces)
salidas = [(c["id"], p["id"]) for c in nodos.values() for p in c["ports"]["items"] if p["group"] == "out"]
assert sorted(salidas) == sorted((e["source"]["id"], e["source"]["port"]) for e in enlaces), "hay una salida sin conectar o conectada dos veces"
vistos, cola = set(), [inicio["id"]]
while cola:
    n = cola.pop(); vistos.add(n); cola += [e["target"]["id"] for e in enlaces if e["source"]["id"] == n]
assert vistos == nodos.keys()
# Bloques en orden de lectura (de arriba abajo y de izquierda a derecha) y después las conexiones.
bloques = sorted(nodos.values(), key=lambda c: (c["position"]["y"], c["position"]["x"]))
lugar = {c["id"]: i for i, c in enumerate(bloques)}
enlaces.sort(key=lambda e: (lugar[e["source"]["id"]], lugar[e["target"]["id"]]))
texto = json.dumps({"cells": bloques + enlaces}, ensure_ascii=False, indent=2)
assert "Ayrton" not in texto and "3osZIUJfBJU3Ykw3eWxj" not in texto and "node-end-" not in texto
assert len(texto.encode()) < MAXIMO
SALIDA.write_text(texto + "\n", encoding="utf8", newline="\n")
print(f"{SALIDA.name}: {len(nodos)} bloques, {len(enlaces)} conexiones, {len(texto.encode()) / 1024:.0f} KB, Cortex {CORTEX}")
