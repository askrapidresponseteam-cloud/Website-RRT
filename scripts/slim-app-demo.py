#!/usr/bin/env python3
"""Makes the app preview (/app-demo, shown on /preview) light.

The preview's bundle carries the whole Material Symbols font, 4 MB, to draw a
few dozen icons. This cuts every icon font in it down to the icon names the
preview's own code mentions; the preview looks and behaves the same.
Run it again after replacing app-demo.html:  python3 scripts/slim-app-demo.py
Needs: pip install fonttools brotli
"""
import base64, gzip, io, json, re, sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

PAGE = Path(__file__).resolve().parent.parent / 'app-demo.html'
BIG = 300 * 1024


def ligatures(font):
    """glyph name of each ligature -> the text that makes it."""
    back = {g: chr(c) for c, g in font.getBestCmap().items()}
    out = {}
    for look in font['GSUB'].table.LookupList.Lookup:
        for sub in look.SubTable:
            sub = getattr(sub, 'ExtSubTable', sub)
            for first, ligs in (getattr(sub, 'ligatures', None) or {}).items():
                for l in ligs:
                    word = ''.join(back.get(g, '?') for g in [first] + l.Component)
                    out[word] = l.LigGlyph
    return out


def main():
    page = PAGE.read_text(encoding='utf-8')
    m = re.search(r'(<script type="__bundler/manifest">\s*)(\{.*?\})(\s*</script>)', page, re.S)
    files = json.loads(m.group(2))
    code = page[:m.start()] + page[m.end():]
    for f in files.values():
        if f['mime'].startswith(('text/', 'application/j')):
            raw = base64.b64decode(f['data'])
            code += (gzip.decompress(raw) if f.get('compressed') else raw).decode('utf-8', 'ignore')
    words = set(re.findall(r'[a-z0-9_]+', code))
    done = 0
    for f in files.values():
        raw = base64.b64decode(f['data'])
        if f['mime'] != 'font/woff2' or len(raw) < BIG:
            continue
        font = TTFont(io.BytesIO(raw))
        names = ligatures(font)
        keep = sorted(w for w in names if w in words)
        if not keep:
            sys.exit('an icon font with no icon in use: check it by hand')
        o = subset.Options()
        o.layout_features = ['*']
        o.glyph_names = False
        o.notdef_outline = True
        o.layout_closure = False
        s = subset.Subsetter(o)
        s.populate(glyphs=[names[w] for w in keep], text=''.join(sorted(set(''.join(keep)))))
        s.subset(font)
        out = io.BytesIO()
        font.flavor = 'woff2'
        font.save(out)
        left = set(ligatures(TTFont(io.BytesIO(out.getvalue()))))
        if not set(keep) <= left:
            sys.exit('icons were lost: ' + ', '.join(sorted(set(keep) - left)))
        f['data'] = base64.b64encode(out.getvalue()).decode()
        done += 1
        print(f'icon font: {len(raw) // 1024} KB -> {len(out.getvalue()) // 1024} KB, {len(keep)} icons kept')
    if not done:
        print('nothing to do: no large font in the preview')
        return
    PAGE.write_text(page[:m.start(2)] + json.dumps(files, separators=(',', ':')) + page[m.end(2):], encoding='utf-8')
    print(f'app-demo.html: {len(page) // 1024} KB -> {PAGE.stat().st_size // 1024} KB')


main()
