"""Agrega a blog_editions.json productos de Primera Era que api.myl.cl no tiene, desde las listas de myl.fandom.com.

Raza, tipo y frecuencia salen de la lista; la imagen, del archivo "<sigla>-<número>-<total>.png" de la wiki
o, si no lo subieron, de la página de la carta, de la impresión que figura como origen
o de otra impresión con el mismo nombre en el catálogo.
"""
import json
import re
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BLOG_EDITIONS = ROOT / "blog_editions.json"
CATALOG = ROOT / "dist" / "catalog.json"
API = "https://myl.fandom.com/es/api.php"
UA = "myl-coleccion-catalog (+https://github.com/lucasp90/myl-coleccion)"

# id, slug, título, lanzamiento, total impreso, página de la lista, prefijo del código
EDITIONS = [
    (1023, "leyendas_pe_4.0", "Leyendas PE 4.0", "2025-09-05", 320, "Lista_de_cartas_de_Leyendas_-_Primera_Era_4.0", "LPE4"),
    (1024, "leyendas_pe_4.0_set_clasico", "Leyendas PE 4.0: Set Clásico", "2025-09-05", 80, "Lista_de_cartas_de_Leyendas_-_Primera_Era_4.0", "SCLPE4"),
    (1025, "tinieblas", "Tinieblas", "2026-10-16", 48, "Lista_de_cartas_de_Tinieblas", "HLPE26"),
    (1026, "abismo", "Abismo", "2026-10-16", 48, "Lista_de_cartas_de_Abismo", "HLPE26"),
]
TYPES = {"Oro Con Habilidad": "Oro", "Oro Sin Habilidad": "Oro"}
RARITIES = {"Sin Frecuencia": None}


def api(**params):
    url = f"{API}?{urllib.parse.urlencode({**params, 'format': 'json'})}"
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as r:
        return json.load(r)


def key(s):
    s = unicodedata.normalize("NFKD", s.lower())
    return re.sub(r"[^a-z0-9]+", " ", "".join(c for c in s if not unicodedata.combining(c))).strip()


def label(cell):
    m = re.search(r"\[\[([^|\]]+)(?:\|([^\]]+))?\]\]", cell)
    return (m.group(2) or m.group(1)).strip() if m else cell.strip()


def target(cell):
    m = re.search(r"\[\[([^|\]]+)", cell)
    return m.group(1).strip() if m and not m.group(1).startswith(":") else None


def page_images(titles):
    found = {}
    titles = sorted({t for t in titles if t})
    for i in range(0, len(titles), 50):
        d = api(action="query", titles="|".join(titles[i:i + 50]), prop="pageimages", piprop="original", redirects=1)
        alias = {r["to"]: r["from"] for r in d["query"].get("redirects", []) + d["query"].get("normalized", [])}
        for page in d["query"]["pages"].values():
            if "original" in page:
                url = page["original"]["source"]
                found[page["title"]] = found[alias.get(page["title"], page["title"])] = url
        time.sleep(1)
    return found


def rows(page):
    text = api(action="parse", page=page, prop="wikitext")["parse"]["wikitext"]["*"]
    for row in text.split("\n|-"):
        cells = [line[1:] for line in row.strip().split("\n") if line.startswith("|") and not line.startswith(("|}", "|-"))]
        if len(cells) >= 5:
            yield cells


def images(prefix):
    found, cont = {}, None
    while True:
        extra = {"aicontinue": cont} if cont else {}
        d = api(action="query", list="allimages", aiprefix=f"{prefix}-", ailimit=500, aiprop="url", **extra)
        for i in d["query"]["allimages"]:
            m = re.fullmatch(rf"{prefix}-0*(\d+)-(\d+)\.(png|jpe?g|webp)", i["name"], re.I)
            if m:
                found[(int(m.group(1)), int(m.group(2)))] = i["url"]
        cont = d.get("continue", {}).get("aicontinue")
        if not cont:
            return found
        time.sleep(1)


def main():
    catalog = json.loads(CATALOG.read_text("utf-8"))
    blocks = {e["id"]: e["block"] for e in catalog["editions"]}
    # Respaldo de imagen: la impresión más nueva de Primera Era con el mismo nombre.
    fallback = {}
    for p in sorted(catalog["printings"], key=lambda p: p["edition_id"]):
        # Sin las ediciones que se regeneran: si no, una corrida anterior se copiaría a sí misma.
        if blocks.get(p["edition_id"]) == "PE" and p.get("image") and p["edition_id"] not in {x[0] for x in EDITIONS}:
            fallback[key(p["name"])] = p["image"]
    editions = [e for e in json.loads(BLOG_EDITIONS.read_text("utf-8")) if e["id"] not in {x[0] for x in EDITIONS}]
    cache = {}
    for ed_id, slug, title, release, total, page, prefix in EDITIONS:
        if page not in cache:
            cache[page] = list(rows(page))
        if prefix not in cache:
            cache[prefix] = images(prefix)
        printings, pending = [], []
        for code, name, kind, rarity, race, *rest in cache[page]:
            m = re.match(rf"{prefix} - (\d+)/(\d+)|{prefix} (\d+)/(\d+)", code.strip())
            if not m:
                continue
            number, printed = int(m.group(1) or m.group(3)), int(m.group(2) or m.group(4))
            # Las promocionales no tienen columna de raza: la quinta celda ya es la nota.
            note = rest[0] if rest else race
            # La nota enlaza a la impresión de origen o al ilustrador; solo sirve la primera.
            origin = target(note)
            links = [target(name), origin if origin and key(origin).startswith(key(label(name))) else None]
            name, kind, rarity = label(name), label(kind), label(rarity)
            race = label(race) if ":Categoría:" in race else None
            image = cache[prefix].get((number, printed))
            if not image:
                pending.append((len(printings), links))
            extra = {"type": TYPES.get(kind, kind), "rarity": RARITIES.get(rarity, rarity), "race": race or "Sin Raza"}
            printings.append([ed_id * 1000 + len(printings) + 1, f"{number:02d}", name, image,
                              {k: v for k, v in extra.items() if v}])
        found = page_images(t for _, links in pending for t in links)
        for i, links in pending:
            p = printings[i]
            p[3] = next((found[t] for t in links if t in found), None) or fallback.get(key(p[2]), "")
        own = len(printings) - len(pending)
        print(f"{title}: {len(printings)} cartas, {own} con imagen propia, {sum(1 for p in printings if not p[3])} sin imagen")
        editions.append({"id": ed_id, "slug": slug, "title": title, "release_date": release, "printed_total": total,
                         "block": "PE", "source": f"https://myl.fandom.com/es/wiki/{page}", "printings": printings})
        time.sleep(1)
    BLOG_EDITIONS.write_text(json.dumps(editions, ensure_ascii=False, indent=1) + "\n", "utf-8")


if __name__ == "__main__":
    main()
