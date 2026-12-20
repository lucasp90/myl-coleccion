"""Baja el catálogo de Primer Bloque de myl.cl y lo guarda en catalog/mylcl.json.

Uso: python catalog/fetch_mylcl.py [--refresh]

Se corre a mano cuando salen productos nuevos; build_catalog.py solo lee el JSON guardado.
Las respuestas quedan en catalog/raw/mylcl/ y los pedidos van espaciados para no cargar el sitio.
Las imágenes no se bajan: myl.cl solo las sirve a su propia web.
"""
import argparse
import json
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "catalog" / "raw" / "mylcl"
OUT = ROOT / "catalog" / "mylcl.json"
API = "https://myl.cl/api"
UA = {"User-Agent": "myl-coleccion catalog builder"}
PAGE = 500  # máximo que acepta /api/cards


def get(path, cache, refresh):
    file = RAW / cache
    if file.exists() and not refresh:
        return json.loads(file.read_text("utf-8"))
    req = urllib.request.Request(API + path, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.loads(r.read().decode("utf-8"))
    file.write_text(json.dumps(data, ensure_ascii=False), "utf-8")
    time.sleep(1.5)
    return data


def paged(path, cache, refresh):
    cards, offset = [], 0
    sep = "&" if "?" in path else "?"
    while True:
        data = get(f"{path}{sep}limit={PAGE}&offset={offset}", f"{cache}_{offset}.json", refresh)
        cards += data["cards"]
        offset += PAGE
        if offset >= data["total"]:
            return cards


def main(refresh):
    RAW.mkdir(parents=True, exist_ok=True)
    editions = get("/editions", "editions.json", refresh)["editions"]
    products = get("/products", "products.json", refresh)["products"]
    years = {}
    for ed in editions:
        for f in get(f"/product-folders?edition={ed['code']}", f"folders_{ed['code']}.json", refresh)["folders"]:
            years[f["id"]] = f.get("year")
    cards = paged("/cards", "cards", refresh)
    membership = {}
    for p in products:
        if p["totalCards"]:
            for c in paged(f"/cards?product={p['id']}", f"product_{p['id']}", refresh):
                membership.setdefault(c["printingId"], []).append(int(p["id"]))
    used = {pid for ids in membership.values() for pid in ids}
    snapshot = {
        "source": API,
        "fetched_at": time.strftime("%Y-%m-%d", time.gmtime()),
        # id → [nombre, tipo, año]
        "products": {
            int(p["id"]): [p["name"], p["kind"], years.get(p["id"])]
            for p in products if int(p["id"]) in used
        },
        # [printingId, código, nombre, tipo, raza, rareza, coste, fuerza, habilidad, ambientación,
        #  edición myl.cl, ilustrador, productos]
        "cards": sorted(
            [
                [int(c["printingId"]), c["code"], c["name"], c["type"], c["race"], c["rarity"],
                 c["cost"], c["strength"], c["ability"] or "", c["epicText"] or "",
                 c["edition"]["code"], c["illustrator"], membership.get(c["printingId"], [])]
                for c in cards
            ],
            key=lambda c: c[0],
        ),
    }
    OUT.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"{len(cards)} impresiones, {len(snapshot['products'])} productos → {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true", help="ignorar la caché en catalog/raw/mylcl")
    main(ap.parse_args().refresh)
