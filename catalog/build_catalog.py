"""Descarga el catálogo completo de Mitos y Leyendas desde api.myl.cl y lo normaliza.

Uso: python catalog/build_catalog.py [--refresh]

Genera:
  catalog/dist/catalog.json      catálogo completo (ediciones, cartas e impresiones)
  app/assets/catalog.json        versión compacta para la app y la web
  (la web usa el mismo archivo; el deploy de Pages lo copia)
"""
import argparse
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "catalog" / "raw"
BLOG_EDITIONS = ROOT / "catalog" / "blog_editions.json"
DIST = ROOT / "catalog" / "dist"
EDITIONS_PAGE = "https://tor.myl.cl/views/cards.html"
EDITION_API = "https://api.myl.cl/cards/edition/{}"
IMAGE_URL = "https://api.myl.cl/static/cards/{}/{}.png"
UA = {"User-Agent": "myl-coleccion catalog builder"}


def fetch(url, retries=5):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt == retries - 1:
                raise
            print(f"  reintento {attempt + 1} ({e})", file=sys.stderr)
            time.sleep(2 * (attempt + 1))
        except Exception as e:  # noqa: BLE001
            if attempt == retries - 1:
                raise
            print(f"  reintento {attempt + 1} ({e})", file=sys.stderr)
            time.sleep(2 * (attempt + 1))


BLOCKS = {"PB", "PE", "FX", "2B", "LBF", "IMP"}


def edition_slugs():
    """Slugs de edición y su bloque, tomado del prefijo del selector ("PB - Helénica")."""
    html = fetch(EDITIONS_PAGE)
    slugs = set(re.findall(r'value="([^"]+)"', html))
    blocks = {}
    for slug, code in re.findall(r'value="([^"]+)"[^>]*>\s*([A-Z0-9]+) - ', html):
        if code in BLOCKS:
            blocks.setdefault(slug, code)
    return sorted(s for s in slugs - {"Todo", "todas", ""} if "{" not in s), blocks


def fetch_edition(slug, refresh):
    path = RAW / f"{slug}.json"
    if path.exists() and not refresh:
        return json.loads(path.read_text("utf-8"))
    for attempt in range(4):
        try:
            text = fetch(EDITION_API.format(urllib.parse.quote(slug)))
        except urllib.error.HTTPError:
            return None
        try:
            data = json.loads(text)
            break
        except json.JSONDecodeError:
            time.sleep(3 * (attempt + 1))
    else:
        return None
    if data.get("status") == "OK":
        path.write_text(json.dumps(data, ensure_ascii=False), "utf-8")
    time.sleep(0.5)
    return data


def clean(s):
    return re.sub(r"\s+", " ", (s or "").replace("\r", " ")).strip()


def title(name):
    name = clean(name)
    return name[:1].upper() + name[1:] if name.islower() else name


def normalize_key(s):
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def to_int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def add_blog_editions(editions, printings, missing, lookups):
    """Ediciones que la API no tiene, transcritas de las imágenes de blog.myl.cl."""
    # Raza y tipo se copian de una impresión con el mismo nombre; las de Primer Bloque tienen prioridad.
    pb_ids = {e["id"] for e in editions.values() if e["block"] == "PB"}
    known = {}
    for p in sorted(printings, key=lambda p: p["edition_id"] in pb_ids):
        known[normalize_key(p["name"])] = p
    ids = {key: {name: i for i, name in lookups[key].items()} for key in ("rarities", "races", "types")}
    for ed in json.loads(BLOG_EDITIONS.read_text("utf-8")):
        if any(e["slug"] == ed["slug"] for e in editions.values()):
            continue
        if ed["slug"] in missing:
            missing.remove(ed["slug"])
        editions[ed["id"]] = {
            "id": ed["id"],
            "slug": ed["slug"],
            "title": ed["title"],
            "release_date": ed["release_date"],
            "image": None,
            "card_count": len(ed["printings"]),
            "printed_total": ed.get("printed_total"),
            "block": "PB",
            "source": ed["source"],
        }
        # [id, número, nombre, imagen, extra?] — extra es la rareza cuando el pie la imprime ("350/320 S"),
        # o {"race", "type", "rarity"} para cartas nuevas que no tienen otra impresión de donde copiarlos.
        for pid, number, name, image, *rest in ed["printings"]:
            extra = rest[0] if rest else {}
            if isinstance(extra, str):
                extra = {"rarity": extra}
            ref = known.get(normalize_key(name), {})
            printings.append({
                "id": pid,
                "edition_id": ed["id"],
                "number": number,
                "slug": None,
                "name": name,
                "rarity_id": ids["rarities"][extra["rarity"]] if "rarity" in extra else None,
                "race_id": ids["races"][extra["race"]] if "race" in extra else ref.get("race_id"),
                "type_id": ids["types"][extra["type"]] if "type" in extra else ref.get("type_id"),
                "cost": None,
                "damage": None,
                "ability": "",
                "flavour": "",
                "image": image,
            })


# Sagas de Primer Bloque. Halloween son los productos de borde rojo; las demás se deducen de la raza
# o del producto, y las cartas sin raza (oros, armas, tótems, talismanes) heredan la de su nombre.
RACE_SAGA = {
    "Caballero": "Espada Sagrada", "Dragón": "Espada Sagrada", "Faerie": "Espada Sagrada",
    "Héroe": "Helénica", "Olímpico": "Helénica", "Titán": "Helénica",
    "Defensor": "Hijos de Daana", "Desafiante": "Hijos de Daana", "Sombra": "Hijos de Daana",
    "Eterno": "Dominios de Ra", "Faraón": "Dominios de Ra", "Sacerdote": "Dominios de Ra",
}
HALLOWEEN = {111, 145, 1012}  # Drácula, Inferno: El Camino de Dante, Colmillos del Inframundo
PRODUCT_SAGA = {
    **dict.fromkeys([19, 43, 93, 1002], "Espada Sagrada"),
    **dict.fromkeys([20, 44, 109, 110, 1004, 1005, 1006], "Helénica"),
    **dict.fromkeys([45, 46, 1001, 1007], "Hijos de Daana"),
    **dict.fromkeys([21, 47, 1008], "Dominios de Ra"),
}


def assign_sagas(editions, printings, races):
    pb = [p for p in printings if editions[p["edition_id"]]["block"] == "PB"]
    by_name = {}
    for p in pb:
        if p["edition_id"] in HALLOWEEN:
            p["saga"] = "Halloween"
        else:
            p["saga"] = RACE_SAGA.get(races.get(p["race_id"])) or PRODUCT_SAGA.get(p["edition_id"])
        if p["saga"]:
            by_name.setdefault(normalize_key(p["name"]), []).append(p["saga"])
    for p in pb:
        sagas = by_name.get(normalize_key(p["name"]))
        if not p["saga"] and sagas:
            p["saga"] = max(set(sagas), key=sagas.count)


def build(refresh=False):
    RAW.mkdir(parents=True, exist_ok=True)
    DIST.mkdir(parents=True, exist_ok=True)
    slugs, blocks = edition_slugs()
    print(f"{len(slugs)} ediciones listadas")

    editions, printings, missing = {}, [], []
    lookups = {"races": {}, "rarities": {}, "types": {}, "keywords": {}}
    for i, slug in enumerate(slugs, 1):
        data = fetch_edition(slug, refresh)
        if not data or data.get("status") != "OK":
            missing.append(slug)
            continue
        ed = data["edition"]
        ed_id = int(ed["id"])
        for key in ("races", "rarities", "types"):
            for item in data.get(key, []):
                lookups[key][int(item["id"])] = item["name"]
        for kw in data.get("keywords", []):
            lookups["keywords"][int(kw["id"])] = kw["title"]
        cards = data.get("cards", [])
        editions[ed_id] = {
            "id": ed_id,
            "slug": ed["slug"],
            "title": clean(ed["title"]),
            "release_date": ed.get("date_release"),
            "image": ed.get("image"),
            "card_count": len(cards),
            "block": blocks.get(slug) or ("IMP" if ed["title"].startswith("IMP - ") else None),
        }
        for c in cards:
            printings.append({
                "id": int(c["id"]),
                "edition_id": ed_id,
                "number": c["edid"],
                "slug": c["slug"],
                "name": title(c["name"]),
                "rarity_id": to_int(c.get("rarity")),
                "race_id": to_int(c.get("race")),
                "type_id": to_int(c.get("type")),
                "cost": to_int(c.get("cost")),
                "damage": to_int(c.get("damage")),
                "ability": clean(c.get("ability")),
                "flavour": clean(c.get("flavour")),
                "image": IMAGE_URL.format(ed_id, c["edid"]),
            })
        print(f"[{i}/{len(slugs)}] {slug}: {len(cards)} cartas")

    add_blog_editions(editions, printings, missing, lookups)
    assign_sagas(editions, printings, lookups["races"])

    # Una "carta" agrupa todas las impresiones con el mismo nombre normalizado.
    cards = {}
    for p in printings:
        key = normalize_key(p["name"])
        card = cards.setdefault(key, {"id": len(cards) + 1, "name": p["name"], "printings": 0})
        card["printings"] += 1
        p["card_id"] = card["id"]

    printings.sort(key=lambda p: (p["edition_id"], p["number"]))
    catalog = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "editions": sorted(editions.values(), key=lambda e: (e["release_date"] or "", e["id"])),
        "races": lookups["races"],
        "rarities": lookups["rarities"],
        "types": lookups["types"],
        "cards": list(cards.values()),
        "printings": printings,
        "missing_editions": missing,
    }
    (DIST / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False), "utf-8")

    compact = {
        # [id, title, card_count, printed_total, block] (printed_total y block pueden ser null)
        "editions": [
            [e["id"], e["title"], e["card_count"], e.get("printed_total"), e["block"]]
            for e in catalog["editions"]
        ],
        "races": lookups["races"],
        "rarities": lookups["rarities"],
        "types": lookups["types"],
        # [id, edition_id, number, name, rarity, race, type, cost, damage, ability, flavour, image?]
        # image solo si no es la URL de api.myl.cl derivable de edición + número.
        "printings": [
            [p["id"], p["edition_id"], p["number"], p["name"], p["rarity_id"], p["race_id"],
             p["type_id"], p["cost"], p["damage"], p["ability"], p["flavour"]]
            + ([p["image"]] if p["image"] != IMAGE_URL.format(p["edition_id"], p["number"]) else [])
            for p in printings
        ],
        # Saga de Primer Bloque → ids de impresión.
        "sagas": {
            saga: [p["id"] for p in printings if p.get("saga") == saga]
            for saga in [*dict.fromkeys(RACE_SAGA.values()), "Halloween"]
        },
    }
    blob = json.dumps(compact, ensure_ascii=False, separators=(",", ":"))
    for target in (ROOT / "app" / "assets" / "catalog.json",):
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(blob, "utf-8")

    print(f"{len(editions)} ediciones, {len(printings)} impresiones, {len(cards)} cartas únicas")
    if missing:
        print(f"Sin datos: {', '.join(missing)}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true", help="ignorar la caché en catalog/raw")
    build(ap.parse_args().refresh)
