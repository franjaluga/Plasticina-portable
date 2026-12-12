#!/usr/bin/env python3
import csv
import sys
from pathlib import Path


def parse_amount(v: str) -> str:
    v = v.strip().replace(".", "").replace(" ", "")
    if not v:
        return "0"
    if "," in v:
        v = v.replace(",", ".")
    try:
        n = float(v)
        return str(int(n)) if n.is_integer() else str(n)
    except ValueError:
        return v.strip() or "0"


def convert(inp: str, out: str) -> int:
    raw = Path(inp).read_bytes()
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = raw.decode("latin-1")

    rows = []
    fecha = ""
    asiento = ""
    glosa = ""

    for line in text.splitlines():
        if not line.strip():
            continue
        p = line.split(";")
        first = p[0].strip()
        second = p[1].strip() if len(p) > 1 else ""

        if first.startswith("COMPROBANTES INGRESADOS EL"):
            fecha = (p[1].strip() if len(p) > 1 else "").replace("-", "/")
            continue

        if second == "ASIENTOS DE DIARIO" and first.strip().isdigit():
            asiento = p[2].strip() if len(p) > 2 else ""
            glosa = p[3].strip() if len(p) > 3 else ""
            continue

        if first.isdigit() and second[:1].isdigit():
            cuenta = second
            nombre = p[4].strip() if len(p) > 4 else ""
            debe = parse_amount(p[6] if len(p) > 6 else "0")
            haber = parse_amount(p[7] if len(p) > 7 else "0")
            rows.append([asiento, fecha, glosa, cuenta, nombre, debe, haber])

    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";", quoting=csv.QUOTE_MINIMAL)
        w.writerow(["N° Asiento", "Fecha", "Glosa / Descripción", "Código Cuenta", "Nombre Cuenta", "Debe", "Haber"])
        w.writerows(rows)

    return len(rows)


def output_name(inp: str) -> str:
    p = Path(inp)
    return str(p.with_name(p.stem + "_convertido.csv"))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python convertir.py <archivo_entrada.csv> [archivo_salida.csv]")
        sys.exit(1)
    inp = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else output_name(inp)
    n = convert(inp, out)
    print(f"OK: {n} lineas -> {out}")
