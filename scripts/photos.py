"""Verkleinert die CC0-Vorlagen aus quellen/ fuer das Spiel. Braucht Pillow.
Aufruf: python scripts/photos.py <quellen> <ziel> <rohhimmel> [name,name]"""
import io, json, math, os, random, sys, zipfile
from PIL import Image, ImageChops, ImageEnhance, ImageFilter, ImageStat

src, out, raw = sys.argv[1:4]
only = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else None
info_path = f'{out}/photos.json'
info = json.load(open(info_path)) if os.path.exists(info_path) else {}
lin = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

# Name im Spiel: Vorlage, Kantenlaenge in Pixeln, Breite der Aufnahme in Metern
SURFACES = {
    'korn': ('granular_concrete', 1024, 1.4), 'bruch': ('worn_rock_natural_01', 1024, 1.6), 'ziegel': ('red_brick', 1536, 1.5),
    'putz': ('painted_plaster_wall', 1024, 2.0), 'bretter': ('weathered_brown_planks', 1024, 1.9), 'platten': ('concrete_pavement', 1536, 3.0),
    'pflaster': ('cobblestone_floor_08', 1024, 1.6), 'kies': ('stadium_limestone_gravel_floor', 1024, 2.0), 'schutt': ('rocks_ground_05', 1024, 2.4),
    'rinde': ('bark_platanus', 512, 1.0), 'rasen': ('Grass005', 1024, 1.6),
}

def picture(name, what):
    if name.startswith('Grass'):
        part = {'Diffuse': 'Color', 'nor_gl': 'NormalGL', 'Rough': 'Roughness', 'AO': 'AmbientOcclusion'}[what]
        return Image.open(io.BytesIO(zipfile.ZipFile(f'{src}/ambientcg/{name}.zip').read(f'{name}_2K-JPG_{part}.jpg'))).convert('RGB')
    if what in ('Rough', 'AO'):
        return Image.open(f'{src}/polyhaven/{name}_arm.jpg').convert('RGB').getchannel('G' if what == 'Rough' else 'R').convert('RGB')
    return Image.open(f'{src}/polyhaven/{name}_{what}.jpg').convert('RGB')

def surface(key, name, size, metres):
    fit = lambda im: im.resize((size, size), Image.LANCZOS)
    color, normal, rough, ao = (fit(picture(name, w)) for w in ('Diffuse', 'nor_gl', 'Rough', 'AO'))
    # Schatten in den Ritzen steckt halb in der Farbe
    color = Image.blend(color, ImageChops.multiply(color, ao), 0.55)
    color.save(f'{out}/{key}.webp', quality=82, method=6)
    x, y, _ = normal.split()
    Image.merge('RGB', (x, y, rough.getchannel('R'))).save(f'{out}/{key}-relief.jpg', quality=84, subsampling=0, optimize=True)
    small = color.resize((128, 128), Image.BOX).convert('RGB').tobytes()
    info[key] = {'metres': metres, 'mean': [round(sum(lin(v / 255) for v in small[c::3]) / 128 ** 2, 4) for c in range(3)]}

def sprites(name, boxes):
    z = zipfile.ZipFile(f'{src}/ambientcg/{name}.zip')
    color, alpha = (Image.open(io.BytesIO(z.read(f'{name}_2K-JPG_{p}.jpg'))).convert(m) for p, m in (('Color', 'RGB'), ('Opacity', 'L')))
    color.putalpha(alpha)
    return [color.crop(b) for b in boxes]

def bleed(im):
    """Zieht die Blattfarbe ueber den Rand hinaus, sonst werden ferne Blaetter dunkel gesaeumt"""
    alpha = im.getchannel('A')
    base = Image.new('RGBA', im.size, (0, 0, 0, 0))
    for r in (64, 32, 16, 8, 4, 2):
        w, h = im.size
        soft = im.convert('RGBa').resize((max(1, w // r), max(1, h // r)), Image.BOX).resize((w, h), Image.BILINEAR).convert('RGBA')
        solid = soft.getchannel('A').point(lambda v: 255 if v > 8 else 0)
        base.paste(soft.convert('RGB'), (0, 0), solid)
    base.paste(im.convert('RGB'), (0, 0), alpha.point(lambda v: 255 if v > 200 else 0))
    base.putalpha(alpha)
    return base

def twigs():
    """Vier Zweige mit je rund hundert Blaettern auf einer Karte"""
    rnd = random.Random(7)
    leaves = [l.crop(l.getchannel('A').getbbox()) for l in sprites('LeafSet024', [(x * 683, y * 683, x * 683 + 682, y * 683 + 682) for y in range(3) for x in range(3)][:8])]
    size = 1024
    sheet = Image.new('RGBA', (2 * size, 2 * size), (0, 0, 0, 0))
    for k in range(4):
        card = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        n = 190
        for i in range(n):
            # Hinten dunkel, vorne hell; die Blaetter zeigen vom Stiel unten nach aussen
            t = i / n
            a = rnd.uniform(-1.25, 1.25)
            d = size * 0.50 * math.sqrt(rnd.random()) * (1 - 0.15 * t)
            x, y = size / 2 + math.sin(a * 1.5) * d, size * 0.60 - math.cos(a) * d * 1.2 + rnd.uniform(-80, 330)
            leaf = rnd.choice(leaves)
            h = int(size * rnd.uniform(0.075, 0.12))
            w = int(h * leaf.width / leaf.height * rnd.uniform(0.55, 1.0))
            leaf = leaf.resize((w, h), Image.LANCZOS)
            rgb = ImageEnhance.Brightness(ImageEnhance.Color(leaf.convert('RGB')).enhance(rnd.uniform(0.75, 1.05))).enhance((0.35 + 0.75 * t) * rnd.uniform(0.82, 1.18))
            leaf = Image.merge('RGBA', (*rgb.split(), leaf.getchannel('A'))).rotate(-math.degrees(a * 1.2) + rnd.uniform(-45, 45), Image.BICUBIC, expand=True)
            px, py = int(min(max(x - leaf.width / 2, 8), size - leaf.width - 8)), int(min(max(y - leaf.height / 2, 8), size - leaf.height - 8))
            card.alpha_composite(leaf, (px, py))
        sheet.paste(card, (size * (k % 2), size * (k // 2)))
    bleed(sheet).resize((1536, 1536), Image.LANCZOS).save(f'{out}/zweige.webp', quality=80, alpha_quality=90, method=6, exact=True)

def skies():
    for key, name in (('abend', 'evening_road_01_puresky'), ('vormittag', 'kloofendal_48d_partly_cloudy_puresky')):
        file = next(f for f in os.listdir(raw) if f.startswith(name) and f.endswith('.raw'))
        w, h = map(int, file[len(name) + 1:-4].split('x'))
        Image.frombytes('RGB', (w, h), open(f'{raw}/{file}', 'rb').read()).save(f'{out}/{key}.webp', quality=88, method=6)

for key, (name, size, metres) in SURFACES.items():
    if not only or key in only: surface(key, name, size, metres)
for key, make in (('zweige', twigs), ('himmel', skies)):
    if not only or key in only: make()
json.dump(info, open(info_path, 'w'), indent=1)
total = 0
for f in sorted(os.listdir(out)):
    s = os.path.getsize(f'{out}/{f}'); total += s
    print(f'{f:24}{s / 1024:8.0f} KB')
print(f'{total / 1e6:.1f} MB')
