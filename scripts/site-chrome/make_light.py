#!/usr/bin/env python3
"""Builds assets/rr-light.css: the white theme of the site's new look.

Every page in the new look (the homepage, the shop, the content pages) is drawn dark by
these stylesheets: the homepage's own <style> in index.html, assets/rr-site-dark.css,
assets/rr-shop-dark.css, the homepage's district atlas, assets/rr-atlas.css, and the network
page, assets/rr-network.css (both loaded before rr-light.css, so the white rules win). This script reads them and writes, for every rule that sets a
colour, the same rule under html[data-look=light] with each colour's lightness turned
round in the OKLab colour space (hue and colourfulness kept): the near-black ground
becomes pure white, white text becomes near-black, the pale blue links become a deep
blue, a hairline of see-through white becomes one of see-through black. Contrast is
kept because the lightness steps between colours are kept.

Left alone: whatever sits on a photo or the moving film (the hero, the network photo,
the slideshow), where white text stays white, and the homepage's deep blue band. Hand-made rules that no colour sum can
give (the switch, the logo, the homepage's top bar over the film) follow the generated
part, from LIGHT_EXTRA in this file.

Run: python3 scripts/site-chrome/make_light.py        (writes assets/rr-light.css)
     python3 scripts/site-chrome/make_light.py --check (exit 1 if the file is stale)
"""
import math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'assets', 'rr-light.css')
P = 'html[data-look=light]'

# Rules whose selector names one of these sit on a photo or the film: not turned.
KEEP = re.compile(r'\.why-film|\.hero\b|\.hero-|\.network\b|\.network-(copy|photo)|\.roles\b|\.solid\b|\.slideshow|\.video-error|'
                  r'\.card-picture|\.shop-hero-photo|\.rr-coach|\.vg-card|::selection')

KEEP_SHEETS = re.compile(r'\.save\b|\.network-photo|\.shop-hero-photo|\.rr-coach|\.vg-card|::selection')

NAMED = {'white': (255, 255, 255, 1.0), 'black': (0, 0, 0, 1.0)}
COLOR = re.compile(r'#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{4}\b|#[0-9a-fA-F]{3}\b|'
                   r'rgba?\(\s*[\d.]+%?\s*,?\s*[\d.]+%?\s*,?\s*[\d.]+%?\s*(?:[,/]\s*[\d.]+%?\s*)?\)|\b(?:white|black)\b')


def parse(c):
    c = c.strip()
    if c.lower() in NAMED:
        return NAMED[c.lower()]
    if c.startswith('#'):
        h = c[1:]
        if len(h) in (3, 4):
            h = ''.join(ch * 2 for ch in h)
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        a = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
        return r, g, b, a
    nums = re.findall(r'[\d.]+%?', c)
    v = [float(n.rstrip('%')) * (2.55 if n.endswith('%') and i < 3 else (0.01 if n.endswith('%') else 1)) for i, n in enumerate(nums)]
    return v[0], v[1], v[2], (v[3] if len(v) > 3 else 1.0)


def to_lin(u):
    u /= 255
    return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4


def from_lin(u):
    u = max(0.0, min(1.0, u))
    return 255 * (12.92 * u if u <= 0.0031308 else 1.055 * u ** (1 / 2.4) - 0.055)


def oklab(r, g, b):
    r, g, b = to_lin(r), to_lin(g), to_lin(b)
    l = (0.4122214708 * r + 0.5363069807 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


def rgb(L, a, b):
    l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
    s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3
    return (from_lin(4.0767416621 * l - 3.3077085060 * m + 0.2309667093 * s),
            from_lin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
            from_lin(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s))


def flip(c):
    """One colour of the dark look -> its colour in the white look."""
    r, g, b, alpha = parse(c)
    L, A, B = oklab(r, g, b)
    # Lightness turned round so the page's near-black (L 0.13) lands on white and white
    # text (L 1) on a near-black ink (L 0.12); colours in between keep their steps.
    L2 = min(1.0, max(0.0, 1.12 - L))
    chroma = math.hypot(A, B)
    if L2 >= 0.92 and chroma < 0.05:  # the page's ground and its near-black panels: pure white
        R, G, Bb = 255, 255, 255
    else:
        k = 1.0
        for _ in range(12):  # bring the colour into the screen's range by easing its colourfulness
            R, G, Bb = rgb(L2, A * k, B * k)
            raw = [v for v in (R, G, Bb)]
            if all(-0.5 <= v <= 255.5 for v in raw):
                break
            k *= 0.85
    R, G, Bb = (int(round(max(0, min(255, v)))) for v in (R, G, Bb))
    if alpha >= 0.999:
        return '#%02x%02x%02x' % (R, G, Bb)
    return '#%02x%02x%02x%02x' % (R, G, Bb, int(round(alpha * 255)))


PAINT = re.compile(r'^(color|background(-(color|image|repeat|position|position-x|position-y|size|clip|origin|attachment))?|border(-(top|right|bottom|left|inline|block|inline-start|inline-end))?(-color)?|'
                   r'outline(-color)?|box-shadow|text-shadow|fill|stroke|text-decoration(-color)?|caret-color|accent-color|column-rule(-color)?)$')


def flip_value(prop, val):
    """The declaration as the white theme has it, or None to leave it out. Every paint
    declaration is repeated (turned where it holds a colour, as it is where it holds none,
    such as background:none), so a more exact rule of the dark look still wins over a
    looser one in the white theme, as it did in the dark."""
    if PAINT.match(prop):
        if 'url(' in val:
            # A drawn mark in a data URL (the list arrow): its colours turn too.
            return re.sub(r'%23([0-9a-fA-F]{6})\b', lambda m: '%23' + flip('#' + m.group(1))[1:], val) if 'svg' in val else val
        if not COLOR.search(val):
            return val
        return COLOR.sub(lambda m: flip(m.group(0)), val)
    if 'url(' in val:
        return None
    if prop == 'filter' or prop == '-webkit-filter':
        return None
    if not COLOR.search(val):
        return None
    if prop.startswith('--') and not re.fullmatch(r'\s*(' + COLOR.pattern + r')\s*(!important)?\s*', val) \
            and not re.search(r'gradient|shadow|\d+px', val):
        pass
    return COLOR.sub(lambda m: flip(m.group(0)), val)


def prefix(sel):
    out = []
    for part in split_top(sel):
        part = part.strip()
        if not part:
            continue
        # :where() adds nothing to the rule's weight: the white rule weighs what the dark
        # one weighed and wins only by coming later, so every other sheet's rules keep
        # their standing against it.
        if part.startswith(':root'):
            out.append(':root:where([data-look=light])' + part[5:])
        elif re.match(r'html\b', part):
            m = re.match(r'html((?:[.#\[:][^\s>+~]*)?)(.*)', part, flags=re.S)
            out.append('html' + m.group(1) + ':where([data-look=light])' + m.group(2))
        else:
            out.append(':where(html[data-look=light]) ' + part)
    return ', '.join(out)


def split_top(sel):
    parts, depth, cur = [], 0, ''
    for ch in sel:
        if ch in '([':
            depth += 1
        elif ch in ')]':
            depth -= 1
        if ch == ',' and depth == 0:
            parts.append(cur)
            cur = ''
        else:
            cur += ch
    parts.append(cur)
    return parts


def decls(body):
    out, depth, cur = [], 0, ''
    for ch in body:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ';' and depth == 0:
            out.append(cur)
            cur = ''
        else:
            cur += ch
    out.append(cur)
    for d in out:
        if ':' in d:
            k, v = d.split(':', 1)
            yield k.strip(), v.strip()


def walk(css):
    """Yields (at-rule prelude or None, selector, body) for every style rule."""
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    i, n = 0, len(css)
    stack = []

    def block_end(j):
        depth = 0
        while j < n:
            if css[j] == '{':
                depth += 1
            elif css[j] == '}':
                depth -= 1
                if depth == 0:
                    return j
            j += 1
        return n

    def go(a, b, media):
        j = a
        while j < b:
            k = css.find('{', j)
            if k < 0 or k >= b:
                return
            head = css[j:k].strip()
            end = block_end(k)
            if head.startswith('@media') or head.startswith('@supports'):
                yield from go(k + 1, end, head)
            elif head.startswith('@'):
                pass
            else:
                yield media, head, css[k + 1:end]
            j = end + 1

    yield from go(0, n, None)


def build(sources):
    out = []
    for name, css in sources:
        out.append('\n/* ---- from %s ---- */' % name)
        groups = []
        for media, sel, body in walk(css):
            # The film and photo rules are the homepage's; the shop's own .hero is plain type
            # on the ground and turns with everything else.
            if (KEEP if name == 'index.html' else KEEP_SHEETS).search(sel):
                continue
            new = []
            for k, v in decls(body):
                fv = flip_value(k.lower(), v)
                if fv is not None and (fv != v or PAINT.match(k.lower())):
                    new.append('%s:%s' % (k, fv))
            if not new:
                continue
            groups.append((media, '%s{%s}' % (prefix(sel), ';'.join(new))))
        cur = None
        for media, rule in groups:
            if media != cur:
                if cur:
                    out.append('}')
                if media:
                    out.append(media + '{')
                cur = media
            out.append(rule)
        if cur:
            out.append('}')
    return '\n'.join(out) + '\n'


HEADER = """/* ==========================================================================
   The white theme of the site's new look (html[data-look=light], chosen with the switch
   in the top bar and kept on the device by assets/rr-look.js). GENERATED by
   scripts/site-chrome/make_light.py from the dark stylesheets: do not edit by hand,
   change the dark look or LIGHT_EXTRA in that script and run it again.
   ========================================================================== */
"""

LIGHT_EXTRA = """
/* ---- hand-made ---- */
html[data-look=light], html[data-look=light] body { background: #fff !important; color-scheme: light; }
/* the paw: black on white */
html[data-look=light] :is(.brand, .footer .brand) img { filter: brightness(0) !important; }
html[data-look=light] :is(.burger, .menu-button) span { background: #0b1219 !important; }
/* the homepage's top bar over the film keeps its white marks until the page scrolls */
html[data-look=light] body:not(.rr-darksite):not(.rr-dark):not(:has(.menu.open)) .header:not(.scrolled) { background: transparent !important; color: #fff; border-bottom-color: #ffffff25 !important; }
html[data-look=light] body:not(.rr-darksite):not(.rr-dark):not(:has(.menu.open)) .header:not(.scrolled) .brand img { filter: brightness(0) invert(1) !important; }
html[data-look=light] body:not(.rr-darksite):not(.rr-dark):not(:has(.menu.open)) .header:not(.scrolled) .burger span { background: #fff !important; }
html[data-look=light] body:not(.rr-darksite):not(.rr-dark):not(:has(.menu.open)) .header:not(.scrolled) .shop-link { color: #fff; }
html[data-look=light] body:not(.rr-darksite):not(.rr-dark):not(:has(.menu.open)) .header:not(.scrolled) .look-switch { color: #fff; }
/* the app guide's notes: their bold words in the note's own ink */
html[data-look=light] .callout p b { color: inherit !important; }
/* product photos sit on white in both themes (their own white backgrounds meet it): no frame */
html[data-look=light] body.rr-dark { --dk-paper: #fff !important; --plate: #fff !important; }
/* lists (sizes, sort, state) on white, like the fields beside them */
html[data-look=light] body.rr-dark :is(.variant-select, select) { background-color: #fff; }
/* a button that cannot be pressed yet reads as resting, not as a grey slab */
html[data-look=light] body.rr-dark .product-dialog .primary:disabled, html[data-look=light] body.rr-dark button.primary:disabled { opacity: 1; background: #eef1f4 !important; color: #5d6b7b !important; border-color: #dfe4ea !important; box-shadow: none !important; }
/* the film and the photos keep white words */
html[data-look=light] body:not(.rr-dark):not(.rr-darksite) :is(.hero, .network-photo, .network) { color: #fff; }
/* the district atlas: its colours deepened by hand, so the map stays bright and every key reads on white */
html[data-look=light] .rr-atlas { --ra-blue: #3d68d8; --ra-mint: #0f9a72; --ra-amber: #c27d12; }
html[data-look=light] .rr-atlas .ra-district { stroke: #6f87a866; }
html[data-look=light] .nwx { --nx-blue: #3d68d8; --nx-mint: #0f9a72; --nx-amber: #b8730c; --nx-gold: #a8741c; --nx-silver: #5f6f86; --nx-bronze: #a0582a; }
html[data-look=light] .nwx .nwx-d { stroke: #6f87a866; }
html[data-look=light] .nwx .nwx-st { stroke: #3d5c8c55; }
/* pictures that were cut to sit on the dark ground keep it */
html[data-look=light] .rr-coach-card { color-scheme: dark; }
/* Every button on rapid-response.in has sharp corners, in both looks (owner, 23 Dec 2026:
   "better if all the buttons on rapid response website have sharp corners and not rounded").
   Buttons, button-styled links, option chips and step pills; text fields keep their shape.
   This file is on every page, so the rule lives here. Checked by scripts/test-sharp-buttons.js. */
:is(button,[role=button],input[type=submit],input[type=button],input[type=reset],a[class*=btn],[class*=-btn],[class*=-cta],.tv-btn,a.store,a.primary,.ra-join,.ac-tag,.ac-field,.ac-gtab,.chip,.fl-chips label,.fl-stages li,.nf-go a){border-radius:0!important}
"""

SWITCH = """
/* ---- the theme switch, in both themes ---- */
.look-switch { position: absolute; top: 0; bottom: 0; left: calc(5.3% + 82px); width: 46px; display: grid; place-items: center; background: transparent; border: 0; padding: 0; color: inherit; cursor: pointer; z-index: 2; }
.look-switch svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
.look-switch .lk-moon { display: none; }
html[data-look=light] .look-switch .lk-sun { display: none; }
html[data-look=light] .look-switch .lk-moon { display: block; }
.look-switch:focus-visible { outline: 2px solid #8cbaff; outline-offset: -6px; }
@media (max-width: 800px) { .look-switch { left: calc(6% + 55px); width: 40px; } }
@media (max-width: 540px) { .look-switch { left: calc(8% + 38px); width: 36px; } .look-switch svg { width: 17px; height: 17px; } }
@media (max-width: 340px) { .look-switch { left: calc(8% + 34px); width: 32px; } }
/* the shop's top bar: the switch follows "The shop" */
.header-left .look-switch { position: static; height: 100%; }
@media print { .look-switch { display: none !important; } }
"""


def sources():
    idx = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    home = ''.join(re.findall(r'<style[^>]*>(.*?)</style>', idx.split('</head>')[0], flags=re.S))
    return [('index.html', home),
            ('assets/rr-site-dark.css', open(os.path.join(ROOT, 'assets', 'rr-site-dark.css'), encoding='utf-8').read()),
            ('assets/rr-shop-dark.css', open(os.path.join(ROOT, 'assets', 'rr-shop-dark.css'), encoding='utf-8').read()),
            ('assets/rr-atlas.css', open(os.path.join(ROOT, 'assets', 'rr-atlas.css'), encoding='utf-8').read()),
            ('assets/rr-network.css', open(os.path.join(ROOT, 'assets', 'rr-network.css'), encoding='utf-8').read())]


def main():
    text = HEADER + SWITCH + build(sources()) + LIGHT_EXTRA
    if '--check' in sys.argv:
        cur = open(OUT, encoding='utf-8').read() if os.path.exists(OUT) else ''
        if cur != text:
            print('assets/rr-light.css is stale: run python3 scripts/site-chrome/make_light.py')
            sys.exit(1)
        print('white theme up to date')
        return
    open(OUT, 'w', encoding='utf-8').write(text)
    print('wrote assets/rr-light.css (%d bytes)' % len(text))


if __name__ == '__main__':
    main()
