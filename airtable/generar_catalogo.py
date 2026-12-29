"""Genera airtable/catalogo.json desde el Excel y las fichas archivadas.

El año del modelo solo sale de EVIDENCIA (frase leída dentro del PDF).
El año del Excel se conserva como dato de auditoría y nunca se publica.
Uso: python airtable/generar_catalogo.py
"""
import hashlib, json, pathlib, re, unicodedata
import openpyxl

RAIZ = pathlib.Path(__file__).resolve().parent.parent
EXCEL = RAIZ / "docs-fundations" / "Autos Motortech.xlsx"
FICHAS = RAIZ / "docs-fundations" / "recursos" / "fichas"
HOY = "2026-12-26"

# slug de ficha -> (filas del Excel, año probado, frase del PDF)
EVIDENCIA = {
    "kia-k3": ([2, 3], None, "No declara año modelo. Solo fecha de revisión 2024/03/07. Ficha de kia.com.co"),
    "kia-k3-gt-line": ([4], 2026, "K3 Sedán 2026 (código BL7-MY26-0225-02)"),
    "kia-k3-cross": ([5], None, "No declara año modelo. Ficha de kia.com.co"),
    "nissan-versa": ([6, 7, 8], 2026, "2026 VERSA (el enlace dice 2025)"),
    "chevrolet-onix": ([9, 10], 2026, "Onix 2026"),
    "chevrolet-tracker": ([11, 12], 2024, "NUEVA CHEVROLET TRACKER 2024"),
    "mazda-3-sedan": ([13], 2025, "MAZDA3 SEDÁN 2025 FICHA TÉCNICA"),
    "mazda-3-hatchback": ([14], 2025, "MAZDA3 HATCHBACK 2025 FICHA TÉCNICA"),
    "toyota-corolla-hev": ([15], 2025, "COROLLA HEV MY 25"),
    "toyota-corolla": ([16], 2026, "COROLLA MY 26"),
    "vw-virtus": ([17, 18], None, "Solo 'Edición: octubre 2025', que es la fecha del catálogo"),
    "vw-taos": ([19], 2025, "MY25"),
    "nissan-magnite": ([20, 21], 2025, "2025 NISSAN MAGNITE"),
    "renault-duster": ([22], 2025, "Renault Duster Iconic CVT modelo 2025"),
    "renault-kwid": ([23], None, "El PDF no declara año. MY26 aparece solo en el enlace"),
    "kia-sportage": ([24], 2026, "Nueva Kia Sportage 2026 (código NQ5-MY26-0525-01)"),
    "hyundai-tucson": ([25], None, "No declara año modelo"),
    "ford-ranger": ([26, 27], None, "No se pudo descargar (HTTP 403)"),
    "bmw-320i": ([28], None, "No se pudo descargar (sin respuesta del servidor)"),
    "bmw-330e": ([29], None, "No se pudo descargar (sin respuesta del servidor)"),
    "suzuki-swift": ([30], 2024, "SWIFT BOOSTERJET SPORT 2024"),
    "suzuki-jimny": ([31], 2025, "JIMNY 2025"),
}
OBSERVACION = {
    19: "Transmisión: el Excel dice Tiptronic 6v y la ficha MY25 dice Tiptronic (8).",
    22: "El enlace sí es de la Duster 2025, pero la fila mezcla dos versiones de la ficha: Iconic TM (1.6L, 115 hp, manual 5v) e Iconic CVT (1.3L turbo, 154 hp, CVT). No existe una Iconic manual 1.3 turbo. El color dice Verde y la foto es plata.",
    23: "Año probable 2026 según el enlace; falta confirmarlo.",
    25: "La ficha lista GLS, Limited y Limited Tech; no existe 'GLS Premium'. El motor, los 187 hp y la caja de 8 velocidades sí coinciden.",
}


def slug(texto):
    ascii_ = unicodedata.normalize("NFD", texto).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_).strip("-")


def main():
    filas = {i: r for i, r in enumerate(openpyxl.load_workbook(EXCEL).active.iter_rows(values_only=True), 1) if i > 1 and r[0]}
    cubiertas = sorted(f for filas_, *_ in EVIDENCIA.values() for f in filas_)
    assert cubiertas == sorted(filas), "Cada fila del Excel debe tener exactamente una ficha"

    fichas, ficha_de = [], {}
    for nombre, (filas_, anio, frase) in EVIDENCIA.items():
        urls = {filas[f][15].split("viewer?url=")[-1] for f in filas_}
        assert len(urls) == 1, f"{nombre}: enlaces distintos {urls}"
        pdf = FICHAS / f"{nombre}.pdf"
        sha = hashlib.sha256(pdf.read_bytes()).hexdigest() if pdf.exists() else None
        assert not anio or sha, f"{nombre}: año probado sin PDF"
        ficha_id = f"{nombre}@{sha[:8] if sha else 'sin-descarga'}"
        fichas.append(dict(ficha_id=ficha_id, url=urls.pop(), sha256=sha, anio_modelo=anio, evidencia_anio=frase,
                           estado="Vigente" if anio else "Por validar", vigente_desde=HOY if anio else None))
        ficha_de.update({f: (ficha_id, anio) for f in filas_})

    versiones = []
    for f, r in filas.items():
        ficha_id, anio = ficha_de[f]
        versiones.append(dict(
            clave=slug(f"{r[0]} {r[1]} {r[2]}"), marca=r[0], ficha_actual=ficha_id, modelo=r[1], referencia=r[2],
            precio_lista=r[5], precio_descuento=r[6],
            precio_por_confirmar=(anio is not None and anio != int(r[10])) or f == 23,
            motor=r[3], transmision=r[7], combustible=r[8], carroceria=r[9], hp=int(r[11]), torque_nm=int(r[12]),
            color=r[4], origen=r[13], imagen_url=r[14], anio_excel=int(r[10]), observacion=OBSERVACION.get(f)))
    assert len({v["clave"] for v in versiones}) == len(versiones), "Claves de versión repetidas"

    marcas = [dict(marca=m, activa=True) for m in dict.fromkeys(r[0] for r in filas.values())]
    destino = RAIZ / "airtable" / "catalogo.json"
    destino.write_text(json.dumps(dict(marcas=marcas, fichas=fichas, versiones=versiones), ensure_ascii=False, indent=1), "utf8")
    print(f"{len(marcas)} marcas, {len(fichas)} fichas ({sum(x['estado']=='Vigente' for x in fichas)} vigentes), "
          f"{len(versiones)} versiones, {sum(v['precio_por_confirmar'] for v in versiones)} precios por confirmar, "
          f"{sum(ficha_de[f][1] is not None for f in filas)} filas con año probado")


if __name__ == "__main__":
    main()
