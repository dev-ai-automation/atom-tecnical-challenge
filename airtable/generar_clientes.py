"""Genera asesores y clientes sintéticos: airtable/clientes.json. Uso: python airtable/generar_clientes.py
Nadie real puede coincidir: el dígito verificador del RFC y del NIV es inválido a propósito, y las placas llevan
letras que la NOM-001-SCT-2-2016 nunca usa (I, O, Q). Los correos usan example.com y no hay teléfonos.
"mensajes" es redacción sintética inspirada en expresiones vistas en foros mexicanos; no son citas."""
import json, pathlib

VAL = {**{str(i): i for i in range(10)}, **{c: 10 + i for i, c in enumerate("ABCDEFGHIJKLMN")}, "&": 24, **{c: 25 + i for i, c in enumerate("OPQRSTUVWXYZ")}, " ": 37, "Ñ": 38}

def digito_rfc(base):
    r = sum(VAL[c] * p for c, p in zip(base.rjust(12), range(13, 1, -1))) % 11
    return "0" if r == 0 else "A" if r == 1 else str(11 - r)

def rfc_falso(base):  # base: todo menos el último carácter
    return base + ("0" if digito_rfc(base) != "0" else "1")

LETRA = {**{str(i): i for i in range(10)}, **dict(zip("ABCDEFGH", range(1, 9))), **dict(zip("JKLMN", range(1, 6))), "P": 7, "R": 9, **dict(zip("STUVWXYZ", range(2, 10)))}
def digito_niv(n):
    r = sum(LETRA[c] * p for c, p in zip(n, (8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2))) % 11
    return "X" if r == 10 else str(r)

def niv_falso(i, anio):
    n = f"3ZZSYNTH0{ {2024: 'R', 2025: 'S', 2026: 'T'}[anio] }X{i:06d}"
    return n[:8] + ("1" if digito_niv(n) != "1" else "2") + n[9:]

def s(**k): return [{"senal": a, "valor": v} for a, v in k.items()]

# clave de versión, año, plan, entrega, km, fecha_km
AUTOS = {
    "sportage": ("kia-sportage-ex-pack", 2026, "kia-general", "2026-02-14", 9200, "2026-12-05"),
    "kwid": ("renault-kwid-outsider", 2025, "renault-hasta-abril-2026", "2025-07-19", 14800, "2026-11-20"),
    "magnite": ("nissan-magnite-advance-mt", 2025, "nissan-general", "2025-05-10", 11300, "2026-10-08"),
    "versa": ("nissan-versa-advance-cvt", 2026, "nissan-general", "2026-01-17", 10400, "2026-12-10"),
    "bmw": ("bmw-serie-3-320i-sport", 2024, "bmw-serie-3", "2023-11-25", 41200, "2026-11-30"),
    "tucson": ("hyundai-tucson-gls-premium", 2025, "hyundai-general", "2025-03-08", 21500, "2026-12-01"),
    "mazda_sedan": ("mazda-mazda-3-sedan-i-sport", 2025, "mazda-hasta-2026", "2025-09-06", None, None),
    "ranger_xl": ("ford-ranger-xl-doble-cabina", 2025, "ford-ranger", "2025-04-12", 38900, "2026-12-12"),
    "flota1": ("nissan-versa-sense-mt", 2026, "nissan-general", "2025-08-18", 64300, "2026-12-15"),
    "flota2": ("nissan-versa-sense-mt", 2026, "nissan-general", "2025-08-18", 58700, "2026-12-15"),
    "flota3": ("nissan-versa-sense-mt", 2026, "nissan-general", "2025-10-03", 47100, "2026-12-15"),
    "ranger_xlt": ("ford-ranger-xlt-diesel-4x4", 2025, "ford-ranger", "2025-06-28", 33600, "2026-11-28"),
    "corolla": ("toyota-corolla-le-hibrido", 2025, "toyota-general", "2025-02-22", 24700, "2026-12-03"),
    "mazda_hb": ("mazda-mazda-3-hb-signature-turbo", 2025, "mazda-hasta-2026", "2025-11-29", 12900, "2026-12-08"),
    "mazda_sedan2": ("mazda-mazda-3-sedan-i-sport", 2025, "mazda-hasta-2026", "2025-01-11", 26800, "2026-12-08"),
}
PLACAS = {"sportage": "OQI-101-A", "kwid": "A10-OQI", "magnite": "OQI-102-A", "versa": "OQI-103-A", "bmw": "A11-OQI", "tucson": "OQI-104-A", "mazda_sedan": "OQI-105-A",
          "ranger_xl": "OQI-106-A", "flota1": "OQI-201-A", "flota2": "OQI-202-A", "flota3": "OQI-203-A", "ranger_xlt": "OQI-107-A", "corolla": "A12-OQI", "mazda_hb": "OQI-108-A", "mazda_sedan2": "OQI-109-A"}

# base RFC, nombre, icp, autos, contexto, mensajes de compra, señales, mensajes de taller, taller (auto, razón, situación, km, garantía esperada)
CLIENTES = [
    ("SOTR880412QX", "Rosa Isela Sosa Tamayo", "Novato", ["sportage"], "Mamá de dos; compra por espacio y seguridad, no por ficha técnica.",
     ["hola buenas tardes", "busco un auto familiar"], s(uso_familiar=""),
     ["buenas, ya me toca el servicio de los 10 mil", "se puede en sabado?"], ("sportage", "Mantenimiento", "Ya le toca el servicio de los 10 mil", "9800", "Vigente")),
    ("CAME020915QX", "Emiliano Cano Medrano", "Novato", ["kwid"], "Primer empleo y primer auto, a crédito.",
     ["Buen dia, quiero un carrito para ir al trabajo", "es el primero q compro, no se mucho"], s(uso_ciudad=""),
     ["oigan se me prendio el check engine", "y como que se quiere apagar"], ("kwid", "Falla mecánica", "Se prendió el check y como que se quiere apagar", "15 mil", "Vigente")),
    ("LUBG590227QX", "Guadalupe Luna Barrera", "Novato", ["magnite"], "La dueña es la mamá; quien escribe es su hijo Iván.",
     ["hola!!", "algo para mi mamá q la lleve al doctor y al super", "q me recomiendan?"], s(uso_ciudad=""),
     ["hola, el carro es de mi mamá", "le suena un rechinido cuando pasa un tope"], ("magnite", "Falla mecánica", "Rechinido en la suspensión al pasar un tope", "", "Vigente")),
    ("VIAJ790630QX", "Jorge Villa Aranda", "Tradicional", ["versa", "bmw"], "Paga de contado; un auto para diario y otro de fin de semana. Una garantía vigente y otra vencida.",
     ["buenas", "tienen versa 2026?", "en q sale de contado"], s(modelo_mencionado="Versa", anio_deseado="2026"),
     ["buenas, el bmw trae un golpeteo", "todavia tiene garantia no?"], ("bmw", "Falla mecánica", "Trae un golpeteo adelante", "42,000 km", "Vencida")),
    ("REOP850118QX", "Paulina Reyes Ocampo", "Tradicional", ["tucson", "mazda_sedan"], "Familia de cuatro con dos autos y dos garantías vigentes a la vez.",
     ["hola ando buscando camioneta", "somos 4, maximo 600 mil"], s(carroceria_deseada="Camioneta", uso_familiar="", presupuesto_maximo="600000"),
     ["me chocaron en el estacionamiento", "la fascia de atras, tengo fotos del golpe"], ("mazda_sedan", "Hojalatería y pintura", "Le pegaron en la fascia trasera; tiene fotos del golpe", "", "Por confirmar")),
    ("GAMT720804QX", "Tomás Gallegos Mora", "Tradicional", ["ranger_xl"], "Contratista; la usa a diario en obra.",
     ["buen dia, busco una ranger", "traigo tope de 800 mil"], s(modelo_mencionado="Ranger", presupuesto_maximo="800000"),
     ["le toca servicio a la ranger", "ando en obra, solo puedo temprano"], ("ranger_xl", "Mantenimiento", "Servicio de los 40 mil", "39500", "Vigente")),
    ("RSX150320QX", "Repartos Sintéticos SA de CV", "Tradicional", ["flota1", "flota2", "flota3"], "Persona moral con flotilla; escribe la encargada. Tres autos iguales que solo distingue la placa.",
     ["buenas tardes, somos una empresa de reparto", "necesitamos sedanes de maximo 330 mil"], s(carroceria_deseada="Sedán", presupuesto_maximo="330000", uso_trabajo=""),
     ["una de las unidades se jalonea al arrancar"], ("flota1", "Falla mecánica", "La unidad se jalonea al arrancar", "64500", "Vencida")),
    ("BEHS830511QX", "Sergio Benítez Huerta", "Técnico", ["ranger_xlt"], "Jala remolque; compara torque y tracción.",
     ["buenas", "pickup diesel 4x4", "minimo 400 nm, es para jalar remolque"], s(carroceria_deseada="Pick-up", combustible_deseado="Diésel", torque_alto=""),
     ["cascabelea cuando agarra temperatura", "va cargada en subida"], ("ranger_xlt", "Falla mecánica", "Cascabelea cuando agarra temperatura, con carga y en subida", "34,100", "Vigente")),
    ("NAVD911007QX", "Diana Navarrete Vela", "Técnico", ["corolla"], "Compara consumo y garantía de la batería.",
     ["tienen la hibrida?", "cuanto da real en ciudad km/l"], s(combustible_deseado="Híbrido"),
     ["quiero agendar afinacion mayor del hibrido"], ("corolla", "Mantenimiento", "Afinación mayor del híbrido", "25000", "Por confirmar")),
    ("QUIR860223QX", "Rodrigo Quiroz Ibarra", "Técnico", ["mazda_hb", "mazda_sedan2"], "Entusiasta con dos Mazda 3 del mismo año: ni la marca ni el modelo ni el año los distinguen.",
     ["busco algo automatico con buenos caballos", "q jale en carretera"], s(transmision_deseada="Automática", potencia_alta=""),
     ["traigo desgaste raro en el clutch del aire", "es el mazda 3 2025"], ("mazda_hb", "Falla mecánica", "Ruido en el clutch del compresor de aire", "13200", "Vigente")),
]

orden = list(AUTOS)
nivs = {k: niv_falso(i + 1, AUTOS[k][1]) for i, k in enumerate(orden)}
clientes, vehiculos, guiones = [], [], []
for base, nombre, icp, autos, contexto, m_compra, senales, m_taller, (auto, razon, situacion, km, garantia) in CLIENTES:
    rfc = rfc_falso(base)
    clientes.append({"rfc": rfc, "tipo": "Persona moral" if len(rfc) == 12 else "Persona física", "nombre": nombre, "correo": f"cliente{len(clientes) + 1:02d}@example.com",
                     "aviso_privacidad": min(AUTOS[a][3] for a in autos), "icp": icp, "sintetico": True, "notas": contexto})
    for a in autos:
        version, _, plan, entrega, lectura, fecha_km = AUTOS[a]
        vehiculos.append({"vehiculo_id": nivs[a], "cliente": rfc, "placa": PLACAS[a], "version": version, "plan": plan, "fecha_entrega": entrega,
                          "km_reportado": lectura, "fecha_km": fecha_km, "km_por_mes": 1000, "acepta_mensajes": True, "fecha_consentimiento": entrega})
    guiones.append({"cliente": nombre, "icp": icp, "compra": {"mensajes": m_compra, "senales": senales},
                    "taller": {"mensajes": m_taller, "rfc": rfc, "placa": PLACAS[auto], "vehiculo_id": nivs[auto], "razon": razon, "situacion": situacion, "km": km, "garantia": garantia}})

rfcs = [c["rfc"] for c in clientes]
assert len(set(rfcs)) == len(rfcs) and all(digito_rfc(r[:-1]) != r[-1] for r in rfcs)
assert len(set(nivs.values())) == len(nivs) and all(len(n) == 17 and digito_niv(n) != n[8] and not set(n) & set("IOQÑ") for n in nivs.values())
assert digito_rfc("XXXX990231ZZ") == "8"  # ejemplo del algoritmo del SAT
asesores = [{"asesor_id": f"asesor-{i}", "nombre": n, "correo": f"asesor{i}@example.com", "orden": i, "activo": True, "area": "Taller"}
            for i, n in enumerate(["Mariana Solís", "Héctor Arriaga", "Daniela Montes"], 1)]
# Especialistas de venta, también ficticios. Cada marca tiene uno; no entran al turno del taller.
asesores += [{"asesor_id": f"ventas-{i}", "nombre": n, "correo": f"ventas{i}@example.com", "orden": 3 + i, "activo": True, "area": "Ventas", "marcas": m}
             for i, (n, m) in enumerate([("Renata Cuevas", "Nissan,Toyota,Mazda,Suzuki"), ("Óscar Beltrán", "Kia,Hyundai,Chevrolet,Ford"), ("Fernanda Ibáñez", "VW,BMW,Renault")], 1)]
pathlib.Path(__file__).with_name("clientes.json").write_text(json.dumps({"asesores": asesores, "clientes": clientes, "vehiculos": vehiculos, "guiones": guiones}, ensure_ascii=False, indent=1), encoding="utf8")
print(f"{len(asesores)} asesores, {len(clientes)} clientes, {len(vehiculos)} autos")
