"""Descarga el catálogo completo de Mitos y Leyendas desde api.myl.cl y lo normaliza.

Uso: python catalog/build_catalog.py [--refresh]

Genera:
  catalog/dist/catalog.json      catálogo completo (ediciones, cartas e impresiones)
  app/assets/catalog.json        versión compacta para la app y la web
  (la web usa el mismo archivo; el deploy de Pages lo copia)
"""
import argparse
import difflib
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
MYLCL = ROOT / "catalog" / "mylcl.json"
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
KEEP_BLOCKS = {"PB", "PE"}
# myl.cl lista en PB las promos de 2ª Era (Cruce Traicionero, Domo de Plata, Sir Lamorak) con este código y,
# repetidas, como Promo-PE-028..030. Las reediciones PB de esas cartas se quedan.
SECOND_ERA_PROMO = "PROMOCIONAL 2DA ERA"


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
    """Ediciones que la API no tiene, transcritas de blog.myl.cl o de myl.fandom.com (fetch_fandom.py)."""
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
            "block": ed.get("block", "PB"),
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


# myl.cl (catalog/fetch_mylcl.py) tiene todo Primer Bloque con nombres y textos oficiales. Sus impresiones
# se cruzan con las nuestras dentro de los productos equivalentes; las que no están se agregan.
MYLCL_EDITIONS = {  # edición myl.cl → productos nuestros
    "ESAG": [19, 1018], "HELE": [20, 1018], "DRA": [21], "HDAA": [45], "CRUZ": [43], "IMP": [44], "TALT": [46],
    "ENCR": [47], "ANES": [93, 1002], "ANHE": [109, 1004, 1005, 1006], "ANHD": [1001, 1007],
    "ANRA": [3264, 1008], "LPB1": [3022], "LPB2": [72], "LPB3": [116], "LPB4": [167, 1019, 1021],
    "LPB45": [1020], "DRACULAEIN": [111, 145],
}
MYLCL_PRODUCTS = {  # producto myl.cl → productos nuestros; manda sobre la edición
    **dict.fromkeys([10, 11, 12, 892], [1008]), **dict.fromkeys([18, 19, 20], [1002]),
    24: [1004], 25: [1005], 26: [1006], **dict.fromkeys([30, 31, 32], [1007]),
    72: [1019], 73: [1019], 77: [116], 78: [116], 80: [3022],
    44: [71], 42: [110], 43: [1003], 40: [1009], 39: [1009], **dict.fromkeys([838, 887, 889, 891, 893, 895], [1010]),
    **dict.fromkeys([857, 858, 859, 860], [1017]), 93: [1016], 94: [1016], 95: [117], 96: [118],
    97: [81], 99: [82], 98: [2098], 100: [2098], 91: [2091], 92: [2091],
    83: [1013], 82: [1014, 1015], 64: [1011], 65: [1012], 66: [145], 67: [111],
    **dict.fromkeys([68, 69, 70, 71], [92]), **dict.fromkeys(range(694, 706), [69]),
    **dict.fromkeys(range(706, 718), [2706]), **dict.fromkeys([837, 888, 894], [1018]),
    **dict.fromkeys([906, 907, 908, 909, 910], [1020]), **dict.fromkeys([53, 54, 55, 56], [2053]),
    **dict.fromkeys([843, 836, 63], [1022, 49]), 844: [49],
    297: [43], 298: [44], 299: [46], 300: [47], 301: [3022], 302: [72], 303: [116], 304: [167],
    45: [47], 46: [19], 47: [43], 48: [20], 49: [44], 50: [45], 51: [46], 52: [21],
    **dict.fromkeys([13, 15, 16, 17], [3264]), **dict.fromkeys([21, 22, 23], [93]), 27: [109],
    **dict.fromkeys([33, 34, 35, 36], [1001]), 74: [167], 79: [116], 81: [72],
}
# Productos que no tenemos y que agrupan varios de myl.cl. Los demás se crean con id 2000 + producto myl.cl.
MYLCL_NEW_EDITIONS = {
    3264: "Dominios de Ra Aniversario", 3022: "Leyendas PB 1.0", 2706: "Colecciones Raciales PB 2023",
    2053: "Colecciones Legendarias Premium PB", 2098: "Toolkits PB 2022: Capa de Invisibilidad / Red de Plata",
    2091: "Toolkits PB: Toolkit 1 / Toolkit 2",
}
MYLCL_SAGA = {
    "ESAG": "Espada Sagrada", "ANES": "Espada Sagrada", "HELE": "Helénica", "ANHE": "Helénica",
    "HDAA": "Hijos de Daana", "ANHD": "Hijos de Daana", "DRA": "Dominios de Ra", "ANRA": "Dominios de Ra",
    "DRACULAEIN": "Halloween",
}
PRODUCT_SAGA_NAMES = {
    "espada sagrada": "Espada Sagrada", "helenica": "Helénica", "hijos de daana": "Hijos de Daana",
    "dominios de ra": "Dominios de Ra", "dracula": "Halloween", "inferno": "Halloween",
}
PRODUCT_SAGA_SUFFIX = re.compile(r" \((Espada Sagrada|Helénica|Hijos de Daana|Dominios de Ra|Drácula e Inferno)\)$")


def loose_key(s):
    """Como normalize_key, pero también descarta las letras acentuadas: api.myl.cl perdió algunas ("Montaa")."""
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s.lower() if ord(c) < 128)).strip()


TEXTURIZADA = re.compile(r"\s*carta texturizada\s*$", re.I)


def name_keys(name):
    """Claves para cruzar nombres: sin 'carta texturizada', con o sin las letras acentuadas
    que perdió api.myl.cl, y con números romanos escritos con ele ("Ramses ll")."""
    name = TEXTURIZADA.sub("", name)
    roman = lambda k: " ".join(w.replace("l", "i") if len(w) > 1 and re.fullmatch(r"[ilvx]+", w) else w for w in k.split())
    return {roman(normalize_key(name)), roman(loose_key(name))}


def similar(a, b):
    return max(difflib.SequenceMatcher(None, x.replace(" ", ""), y.replace(" ", "")).ratio()
               for x in name_keys(a) for y in name_keys(b))


NUMBER = r"(?<![A-Za-z\d])(\d+)([A-C])?(?![\dA-Za-z])"
NUMBER_OF = NUMBER + r"\s*[-/]\s*(\d+)([A-C])?(?![A-Za-z\d])"


def code_number(code):
    """Número del código de myl.cl: el de un par número/total si lo hay ('25 ANIVERSARIO 08/25' → 08)."""
    code = re.sub(r"#\d+", "", code)
    return code, re.search(NUMBER_OF, code) or re.search(NUMBER, code)


def series(code):
    """'AES-002-334' → 'AES', 'SCLPB4 - 01/80' → 'SCLPB4', 'EDICION LIMITADA JO #14134' → 'EDICION LIMITADA JO'."""
    code, m = code_number(code)
    return re.sub(r"[\s\-_/]+$", "", code[: m.start()] if m else code).strip().upper()


def mylcl_number(code):
    """'HD-022-236' → ('022', ''), 'APB5 25-25C' → ('25', 'C'), 'EDICION LIMITADA JO #14134' → (None, '')."""
    _, m = code_number(code)
    if not m:
        return None, ""
    return m.group(1), m.group(2) or (m.group(4) if m.re.groups > 2 else None) or ""


def mylcl_total(code):
    """'LPB45-037/367 UR' → 367, 'Promo-PE-018' → None."""
    _, m = code_number(code)
    return int(m.group(3)) if m and m.re.groups > 2 else None


def local_number(number):
    m = re.match(r"^[A-Z]*?(\d+)([A-Z]?)$", number or "")
    return (int(m.group(1)), m.group(2)) if m else (None, "")


def compact_printing(p):
    number = p.get("printed") or p["number"]
    row = [p["id"], p["edition_id"], number, p["name"], p["rarity_id"], p["race_id"],
           p["type_id"], p["cost"], p["damage"], p["ability"], p["flavour"]]
    image = p["image"] or ""
    if number != p["number"]:
        return row + [image, p["number"]] if image else row + [""]
    return row + [image] if image != IMAGE_URL.format(p["edition_id"], number) else row


def unique_mirror_keys(rows):
    """Da clave propia ("p<id>") a las impresiones cuya edición + número ya usa otra.

    El espejo guarda webp/<edición>/<clave>.webp: sin esto, las sub-series de un producto
    que repiten números (LootBox PB 2024: 01..33 varias veces) mostrarían la imagen de otra carta.
    Conserva el número la primera que tiene imagen (o la primera, si ninguna tiene).
    """
    groups = {}
    for row in rows:
        groups.setdefault((row[1], row[12] if len(row) > 12 else row[2]), []).append(row)
    for group in groups.values():
        if len(group) < 2:
            continue
        owner = next((r for r in group if len(r) == 11 or r[11]), group[0])
        for row in group:
            if row is owner:
                continue
            if len(row) == 11:
                row.append(IMAGE_URL.format(row[1], row[2]))
            del row[12:]
            row.append(f"p{row[0]}")
    return rows


def add_mylcl(editions, printings, lookups):
    if not MYLCL.exists():
        return
    data = json.loads(MYLCL.read_text("utf-8"))
    products = {int(k): v for k, v in data["products"].items()}
    ids = {key: {name: int(i) for i, name in lookups[key].items()} for key in ("rarities", "races", "types")}

    def lookup(key, name):
        if not name:
            return None
        if name not in ids[key]:
            new = max(ids[key].values()) + 1
            ids[key][name] = new
            lookups[key][new] = name
        return ids[key][name]

    pb = [p for p in printings if editions[p["edition_id"]]["block"] == "PB"]
    by_name = {}
    for p in pb:
        for key in name_keys(p["name"]):
            by_name.setdefault(key, []).append(p)
    claimed = set()

    def candidates(card, allowed):
        seen = {}
        for key in name_keys(card[2]):
            for p in by_name.get(key, []):
                if p["edition_id"] in allowed and p["id"] not in claimed:
                    seen[p["id"]] = p
        return list(seen.values())

    cards = data["cards"]
    size = {}
    for card in cards:
        for prod in card[12]:
            size[prod] = size.get(prod, 0) + 1
    # Destino de cada impresión: su producto más chico. Si lo tenemos y es de su edición, ese; si no
    # lo tenemos y la carta no es de una edición conocida, uno nuevo (2000 + id); si no, la edición.
    # Así una impresión de Leyendas 4.0 que también viene en el display de 4.5 sigue siendo de 4.0.
    target_for = {}
    for card in cards:
        own = MYLCL_EDITIONS.get(card[10])
        target = None
        if re.search(r"\bJO\b", card[1]):  # las promos JO también vienen sueltas en otros productos
            target = [1022, 49]
        for prod in sorted(card[12], key=lambda i: (size[i], i)):
            if target:
                break
            if prod in MYLCL_PRODUCTS:
                if not own or MYLCL_PRODUCTS[prod][0] in own:
                    target = MYLCL_PRODUCTS[prod]
            elif not own and not PRODUCT_SAGA_SUFFIX.search(products[prod][0]):
                target = [2000 + prod]
        target_for[card[0]] = target or own or [2000 + min(card[12])]
    allowed_for = {
        card[0]: {*target_for[card[0]], *MYLCL_EDITIONS.get(card[10], []),
                  *(i for prod in card[12] for i in MYLCL_PRODUCTS.get(prod, []))}
        for card in cards
    }
    rarity_name = {i: name for name, i in ids["rarities"].items()}
    matched = {}

    def claim(card, p):
        matched[card[0]] = p
        claimed.add(p["id"])

    def gap(card, p):
        (mine, letter), (theirs, their_letter) = mylcl_number(card[1]), local_number(p["number"])
        if mine is None or theirs is None:
            return 30
        return abs(int(mine) - theirs) + (letter != their_letter)

    # 1) Mismo nombre: en su producto, el de número más cercano (los Aniversario de api.myl.cl cuentan
    # desde 001 y suman las texturizadas; myl.cl usa el código impreso); en otro producto relacionado,
    # solo con el mismo número. Una rareza distinta pesa más que el número. Se asignan de menor a mayor costo.
    edges = []
    for i, card in enumerate(cards):
        num = mylcl_number(card[1])
        for p in candidates(card, allowed_for[card[0]]):
            if p["edition_id"] in target_for[card[0]]:
                cost = gap(card, p)
            elif num[0] is not None and local_number(p["number"]) == (int(num[0]), num[1]):
                cost = 0.5  # a igual número, gana la de su producto (AHDX-19-36 es Relatos, no Aniversario)
            else:
                continue
            rarity = rarity_name.get(p["rarity_id"])
            if rarity and card[5] and rarity != card[5]:
                cost += 40
            edges.append((cost, i, p["id"], p))
    for _, i, pid, p in sorted(edges, key=lambda e: e[:3]):
        if cards[i][0] not in matched and pid not in claimed:
            claim(cards[i], p)
    # 2) Nombre parecido en su producto ("Sir lucan", "Guardia gososa", "Dragon de ter"):
    # el más parecido y, a igual parecido, el de número más cercano.
    by_edition = {}
    for p in pb:
        by_edition.setdefault(p["edition_id"], []).append(p)
    new = []
    for card in cards:
        if card[0] in matched:
            continue
        scored = [(similar(p["name"], card[2]), -gap(card, p), p) for e in target_for[card[0]]
                  for p in by_edition.get(e, []) if p["id"] not in claimed]
        best = max(scored, key=lambda t: t[:2], default=None)
        if best and (best[0] >= 0.85 or best[0] >= 0.75 and best[1] == 0):
            claim(card, best[2])
        else:
            new.append(card)

    def saga_of(card):
        for prod in card[12]:
            m = PRODUCT_SAGA_SUFFIX.search(products[prod][0])
            if m:
                return "Halloween" if m.group(1) == "Drácula e Inferno" else m.group(1)
        # "Extensiones Primer Bloque 2023: Espada Sagrada", "Kit Batalla Seth: Aniversario Dominios de RA"
        named = {s for prod in card[12] for s in PRODUCT_SAGA_NAMES if s in normalize_key(products[prod][0])}
        if len(named) == 1:
            return PRODUCT_SAGA_NAMES[named.pop()]
        return MYLCL_SAGA.get(card[10])

    in_edition = {}
    for card in cards:
        if card[0] in matched:
            in_edition.setdefault(matched[card[0]]["edition_id"], []).append(series(card[1]))
    main_series = {e: max(set(v), key=v.count) for e, v in in_edition.items()}
    spelling = {}
    for card in cards:
        p = matched.get(card[0])
        if not p:
            continue
        if not name_keys(p["name"]) & name_keys(card[2]):
            # Dos grafías de la misma carta ("Bovede templaria" / "Bóveda Templaria"): queda una sola,
            # la de myl.cl si ya la usa otra impresión nuestra y, si no, la nuestra.
            if any(k in by_name for k in name_keys(card[2])):
                p["name"] = card[2]
            else:
                spelling[normalize_key(card[2])] = p["name"]
        p["code"] = card[1]
        num, letter = mylcl_number(card[1])
        # El número impreso reemplaza al de api.myl.cl (que en los Aniversario, Leyendas 3.0, Cruzadas
        # e Imperio es un índice propio) solo en la serie principal del producto, no en sus promos.
        if num is not None and series(card[1]) == main_series[p["edition_id"]] and local_number(p["number"]) != (int(num), letter):
            p["printed"] = f"{num}{letter}"
        if name_keys(p["name"]) & name_keys(card[2]):  # misma carta con tildes o números romanos rotos
            p["name"] = card[2] + (" carta texturizada" if TEXTURIZADA.search(p["name"]) else "")
        p["saga_hint"] = saga_of(card)
        p["ability"] = p["ability"] or card[8]
        p["flavour"] = p["flavour"] or card[9]
        p["cost"] = card[6] if p["cost"] is None else p["cost"]
        p["damage"] = card[7] if p["damage"] is None else p["damage"]
        p["rarity_id"] = p["rarity_id"] if p["rarity_id"] is not None else lookup("rarities", card[5])
        p["race_id"] = p["race_id"] if p["race_id"] is not None else lookup("races", card[4])
        p["type_id"] = p["type_id"] or lookup("types", card[3])

    for card in new:
        edition_id = target_for[card[0]][0]
        if edition_id not in editions:
            if edition_id in MYLCL_NEW_EDITIONS:
                title, year = MYLCL_NEW_EDITIONS[edition_id], max((products[i][2] or 0 for i in card[12]), default=0) or None
            else:
                title, _, year = products[edition_id - 2000]
            editions[edition_id] = {"id": edition_id, "title": title, "year": year}
        ed = editions[edition_id]
        if "block" not in ed:
            ed.update({
                "slug": None, "release_date": f"{ed.pop('year')}-01-01" if ed.get("year") else None,
                "image": None, "card_count": 0, "printed_total": None, "block": "PB", "source": data["source"],
            })
            ed.pop("year", None)
        num, letter = mylcl_number(card[1])
        printings.append({
            "id": 2_000_000 + card[0],
            "edition_id": edition_id,
            "number": f"{num}{letter}" if num else "",
            "slug": None,
            "name": spelling.get(normalize_key(card[2]), card[2]),
            "rarity_id": lookup("rarities", card[5]),
            "race_id": lookup("races", card[4]),
            "type_id": lookup("types", card[3]),
            "cost": card[6],
            "damage": card[7],
            "ability": card[8],
            "flavour": card[9],
            "image": None,
            "code": card[1],
            "saga_hint": saga_of(card),
        })
    for ed in editions.values():
        ed["card_count"] = sum(1 for p in printings if p["edition_id"] == ed["id"])
    # Total impreso ("037/320"): el de la serie principal del producto, si ocupa más de la mitad.
    # Las impresiones de otra serie (4.5 trae "350/320" de 4.0) llevan el suyo en "total".
    coded = {}
    for p in printings:
        if p.get("code") and mylcl_total(p["code"]) and local_number(p.get("printed") or p["number"]) == local_number("".join(mylcl_number(p["code"]))):
            coded.setdefault(p["edition_id"], []).append(p)
    highest = {}  # número más alto de cada serie, en todos los productos (AHEX llega a 36 en tres Relatos)
    for ps in coded.values():
        for p in ps:
            key = series(p["code"])
            highest[key] = max(highest.get(key, 0), int(mylcl_number(p["code"])[0]))
    for edition_id, ps in coded.items():
        ed = editions[edition_id]
        by_series = {}
        for p in ps:
            by_series.setdefault(series(p["code"]), []).append(p)
        main = max(by_series.values(), key=len)
        totals = [mylcl_total(p["code"]) for p in main]
        total = max(set(totals), key=totals.count)
        # El total de blog_editions solo se reemplaza si el de myl.cl es coherente: "AHEX-36-32" no lo es,
        # y entonces tampoco se usa por impresión. Las extras de otra serie ("LPB4-350/320") sí lo llevan.
        coherent = highest[series(main[0]["code"])] <= total
        before = ed.get("printed_total")
        if len(main) * 2 > ed["card_count"] and (not before or coherent):
            ed["printed_total"] = total
        for p in ps:
            if mylcl_total(p["code"]) != (ed.get("printed_total") or ed["card_count"]) and (coherent or series(p["code"]) != series(main[0]["code"])):
                p["total"] = mylcl_total(p["code"])
        # Las que myl.cl no numera (Oillipheist, 362/320 en 4.5) conservan el total que tenían.
        if before and before != ed["printed_total"]:
            for p in printings:
                if p["edition_id"] == edition_id and p not in ps and "total" not in p:
                    p["total"] = before
    print(f"myl.cl: {len(matched)} impresiones cruzadas, {len(new)} nuevas")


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


# Cartas sin raza de productos mixtos, clasificadas a mano por Lucas. Se aplican a todas las versiones del nombre.
MANUAL_SAGA = {
    "Espada Sagrada": [
        "Capa de invisivilidad", "Espada Sagrada", "Cruzadas", "Castillo Nevado", "Maldición Lunar", "Cacería Infernal",
        "Tótem del Lobo", "No Hablarás", "Oro Feérico", "Escudo Tryamour", "Purificar el Reino", "Espada de Caballero",
        "Nativitas", "Fiesta de Mayo", "Arco Montadragón", "Dinas Emrys", "Ofrendas al Dragón", "Brocéliande",
        "Ascenso Draco", "Voluntad de Caballero", "Joya de Dragón",
    ],
    "Helénica": [
        "Imperio", "Ira Ígnea", "Gyalino Mati", "Dory de Amazona", "Forma Estelar",
        "Fiesta de Teseias", "Augurio", "Mochuelo", "Fiesta Adonia", "Luz de Prometeo", "Vino de la Eternidad",
        "Lanza de Aquiles", "Aliado Feérico", "Delfos", "Telestris", "Ave Ardea",
    ],
    "Hijos de Daana": [
        "Extensión Tierras Altas", "Cazar al Mal", "Música de la Bestia", "Tearmann Mac Tíre", "Árbol Sagrado",
        "Fuego Pascual", "Carga Brigante", "Lochaber",
        "Fiesta de Beltaine", "Fiesta de Samhain", "Juicio de Tutatis", "Caravana de los Muertos",
        "Resplandor Sidhe", "Sacrificio de Tigernmas", "Tiara del Bosque",
    ],
    "Dominios de Ra": [
        "Dendera", "Fiesta del Valle", "Fiesta de Opet", "Wep Renpet", "Relámpago Arcano", "Dominios de Ra",
        "Encrucijada", "Consumir las Aguas",
    ],
    "Halloween": [
        "Carruaje Negro", "Fiesta de Sangre", "Danza de Sangre", "Cáliz de Sangre", "Pricolici", "Dejar la Tumba",
        "Bosque de Hoia-Baciu", "Colierul Lupilor", "Mordida de Drácula",
    ],
}
# loose_key cubre los nombres a los que api.myl.cl les perdió letras ("Ira gnea").
MANUAL_SAGA_BY_KEY = {k(n): saga for saga, names in MANUAL_SAGA.items() for n in names for k in (normalize_key, loose_key)}


# Sagas de Primera Era: cada expansión base es su saga. Las reimpresiones (Leyendas, Raciales, Extensión…)
# toman la saga de la expansión base donde salió la carta, o la de su raza; La Cofradía no tiene razas propias.
PE_PRODUCT_SAGA = {
    57: "El Reto", 58: "Mundo Gótico", 59: "La Ira del Nahual", 60: "Ragnarok", 61: "La Cofradía",
    62: "Espíritu de Dragón", 113: "El Reto",
}
PE_RACE_SAGA = {
    "Caballero": "El Reto", "Dragón": "El Reto", "Faerie": "El Reto",
    "Licántropo": "Mundo Gótico", "Vampiro": "Mundo Gótico", "Cazador": "Mundo Gótico",
    "Chamán": "La Ira del Nahual", "Guerrero": "La Ira del Nahual", "Bestia": "La Ira del Nahual",
    "Dios": "Ragnarok", "Abominación": "Ragnarok", "Bárbaro": "Ragnarok",
    "Kami": "Espíritu de Dragón", "Xian": "Espíritu de Dragón", "Criaturas": "Espíritu de Dragón",
    "Campeón": "Espíritu de Dragón", "Campeón / Samurái": "Espíritu de Dragón",
    "Campeón / Shaolín": "Espíritu de Dragón", "Campeón / Ninja": "Espíritu de Dragón",
}
LPB45 = 1020
PE_SAGA_RUNS = [1025, 1026]
PE_MANUAL_SAGA = {normalize_key("Bayard"): "El Reto"}
PE_SAGAS = ["El Reto", "Mundo Gótico", "La Ira del Nahual", "Ragnarok", "La Cofradía", "Espíritu de Dragón"]


def assign_pe_sagas(editions, printings, races):
    pe = [p for p in printings if editions[p["edition_id"]]["block"] == "PE"]
    first = {}
    for p in sorted(pe, key=lambda p: list(PE_PRODUCT_SAGA).index(p["edition_id"]) if p["edition_id"] in PE_PRODUCT_SAGA else 99):
        if p["edition_id"] in PE_PRODUCT_SAGA:
            first.setdefault(normalize_key(p["name"]), PE_PRODUCT_SAGA[p["edition_id"]])
    for p in pe:
        p["saga"] = (
            PE_PRODUCT_SAGA.get(p["edition_id"])
            or first.get(normalize_key(p["name"]))
            or PE_RACE_SAGA.get(races.get(p["race_id"]))
            or PE_MANUAL_SAGA.get(normalize_key(p["name"]))
        )
    # Tinieblas y Abismo van por saga: cada bloque de aliados va seguido de sus talismanes, armas, tótems y oros.
    for ed in PE_SAGA_RUNS:
        saga, total = None, editions[ed]["printed_total"]
        for p in sorted((p for p in pe if p["edition_id"] == ed), key=lambda p: int(p["number"])):
            saga = p["saga"] = p["saga"] or (saga if int(p["number"]) <= total else None)


def assign_sagas(editions, printings, races):
    assign_pe_sagas(editions, printings, races)
    pb = [p for p in printings if editions[p["edition_id"]]["block"] == "PB"]
    by_name = {}
    for p in pb:
        if p["edition_id"] in HALLOWEEN:
            p["saga"] = "Halloween"
        elif p.get("saga_hint"):
            p["saga"] = p["saga_hint"]
        else:
            p["saga"] = RACE_SAGA.get(races.get(p["race_id"])) or PRODUCT_SAGA.get(p["edition_id"])
        if p["saga"]:
            by_name.setdefault(normalize_key(p["name"]), []).append(p["saga"])
    for p in pb:
        sagas = by_name.get(normalize_key(p["name"]))
        if not p["saga"] and sagas:
            p["saga"] = max(dict.fromkeys(sagas), key=sagas.count)
        if not p["saga"]:
            p["saga"] = MANUAL_SAGA_BY_KEY.get(normalize_key(p["name"])) or MANUAL_SAGA_BY_KEY.get(loose_key(p["name"]))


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
    add_mylcl(editions, printings, lookups)
    assign_sagas(editions, printings, lookups["races"])

    # Solo Primera Era y Primer Bloque.
    editions = {k: e for k, e in editions.items() if e["block"] in KEEP_BLOCKS}
    second_era = {normalize_key(p["name"]) for p in printings if (p.get("code") or "").startswith(SECOND_ERA_PROMO)}
    printings = [
        p for p in printings
        if p["edition_id"] in editions
        and not (p.get("code") or "").startswith((SECOND_ERA_PROMO, "Promo-PE-") if normalize_key(p["name"]) in second_era else SECOND_ERA_PROMO)
    ]
    # Leyendas PB 4.5 es el sobre de 4.0 con Legendarias y Secretas nuevas (350–367): el resto ya está en 4.0.
    printings = [p for p in printings if p["edition_id"] != LPB45 or 350 <= (to_int(re.sub(r"\D", "", p["number"])) or 0) <= 367]
    counts = {}
    for p in printings:
        counts[p["edition_id"]] = counts.get(p["edition_id"], 0) + 1
    for e in editions.values():
        e["card_count"] = counts.get(e["id"], 0)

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
        # [id, edition_id, number, name, rarity, race, type, cost, damage, ability, flavour, image?, key?]
        # number es el impreso. image solo si no es la URL de api.myl.cl derivable de edición + número
        # ("" si no hay imagen); key, el número de api.myl.cl y del espejo cuando difiere del impreso,
        # o "p<id>" cuando otra impresión de la edición ya usa ese número.
        "printings": unique_mirror_keys([compact_printing(p) for p in printings]),
        # Total impreso de las impresiones cuyo pie no usa el de su producto: id → total.
        "totals": {str(p["id"]): p["total"] for p in printings if p.get("total")},
        # Saga (Primer Bloque y Primera Era) → ids de impresión.
        "sagas": {
            saga: [p["id"] for p in printings if p.get("saga") == saga]
            for saga in [*dict.fromkeys(RACE_SAGA.values()), "Halloween", *PE_SAGAS]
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
