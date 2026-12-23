"""Re-apply the site theme to any page that lost it.

Every public page carries the shared header, footer and theme between
<!-- rr:head -->, <!-- rr:header -->, <!-- rr:footer --> markers. A tool that
rewrites a page from an older copy can drop them, and the page falls back to
the old dark theme. This puts them back (it never touches the page's own
content or scripts) and exits 1 if it had to, so CI can commit the fix.

    python3 scripts/site-chrome/heal.py          # fix in place
    python3 scripts/site-chrome/heal.py --check  # report only
    python3 scripts/site-chrome/heal.py --force  # re-install on every page
                                                 # (after editing chrome.py)
"""
import os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from chrome import install, header, footer, strip_blocks, fonts, SIGNAL, SHOP_EARLY, BLUE, APP, CRITICAL, dark_header, dark_shopbar, dark_footer, DARK_LOOK, install_darksite, bilingual  # noqa: E402

# page -> current nav item (pages with their own complete design are not listed:
# index.html is self-contained, app-demo.html is the phone mockup, about and
# how-it-works redirect to / in vercel.json)
CONTENT = {}
# Every other content page is in the homepage's look too (owner, 6 Dec 2026: "every page needs
# to align with the new theme"), keeping the sheets its layout was built on: page -> (data-page, keep).
NIGHT = {'faq.html': ('faq', 'content'), 'know-the-laws.html': ('laws', 'content'),
         'report/index.html': ('report', 'content'), 'report/manage.html': ('report-manage', 'content'),
         'preview.html': ('preview', 'plain'), 'talk-to-a-vet.html': ('talk-to-a-vet', 'plain'),
         'policy.html': ('policy', 'plain'), 'vet-terms.html': ('vet-terms', 'plain'),
         'explainer.html': ('explainer', 'plain'), 'lab-animal-rules.html': ('lab-animal-rules', 'plain'),
         'network.html': ('network', 'plain'), 'invite.html': ('invite', 'plain'),
         'for-vets.html': ('for-vets', 'plain'), 'for-lawyers.html': ('for-lawyers', 'plain'),
         'list-your-hospital.html': ('list-your-hospital', 'plain'),
         'call.html': ('call', 'plain')}
# Content pages in the homepage's look (chrome.install_darksite): page -> its data-page name.
DARK_PAGES = {'app-guide.html': 'app-guide', 'vet.html': 'vet'}
PLAIN = {}   # shared light chrome, own styling (none left: see NIGHT)
SHOP = {'shop.html': ('shop', 'shop'), 'product.html': ('', 'product'), 'cart.html': ('', 'cart'),
        'saved.html': ('saved', 'saved'), 'track.html': ('track', 'track')}
ARROW = ('<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4.5 12h15M13.5 6l6 6-6 6" fill="none" '
         'stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>')
SHOPBAR = ('<!-- rr:shopbar -->\n<div class="shopbar">\n  <form class="hsearch find" role="search" autocomplete="off">\n'
           '    <input name="q" placeholder="Search food, medicines, brands\u2026" aria-label="Search the shop" inputmode="search" enterkeyhint="search">\n'
           '    <button type="submit" aria-label="Search">' + ARROW + '</button>\n    <div class="sugg" hidden></div>\n  </form>\n'
           '  <nav class="shopbar-links" aria-label="Your shop">\n    <a href="/shop"__shop__>All</a>\n'
           '    <a href="/shop/saved"__saved__>Saved</a>\n    <a href="/shop/track"__track__>Orders</a>\n  </nav>\n</div>\n'
           '<div class="sold-note">Sold and delivered by a third-party partner store \u00b7 payment on their secure checkout'
           '<span class="sn-more"> \u00b7 Rapid Response never sees your card or charges any commission on purchases</span></div>\n'
           '<div class="coupon-strip" id="couponStrip" hidden></div>\n<!-- /rr:shopbar -->')

def complete(s):
    return all(m in s for m in ('<!-- rr:head -->', '<!-- rr:header -->', '<!-- rr:footer -->'))

def heal_shop(s, cur, page):
    """The shop pages wear the "Rapid Response Shop" design (chrome.dark_*): its top bar,
    the framed column with the breadcrumb, its footer, and assets/rr-shop-dark.css last."""
    s = strip_blocks(s)
    s = re.sub(r'<!-- rr:shopbar -->.*?<!-- /rr:shopbar -->\n?', '', s, flags=re.S)
    s = re.sub(r'<!-- rr:blue -->.*?<!-- /rr:blue -->', '', s, flags=re.S)
    s = re.sub(r'<header class="site-header">.*?</header>\s*(<nav class="mobile-nav".*?</nav>\n?)?', '', s, flags=re.S)
    s = re.sub(r'<footer class="site-footer">.*?</footer>\n?', '', s, flags=re.S)
    s = re.sub(r'<link rel="stylesheet" href="https://fonts.googleapis.com/css2\?family=(Barlow|Material)[^>]*>\n?', '', s)
    s = re.sub(r'<link rel="preconnect" href="https://fonts\.(googleapis|gstatic)\.com"[^>]*>\n?', '', s)  # fonts are self-hosted
    s = re.sub(r'<meta name="theme-color"[^>]*>\n?', '', s)
    s = s.replace('<link rel="stylesheet" href="/assets/shop.css">',
                  '<!-- rr:head -->' + CRITICAL + fonts(devanagari=False) + SIGNAL +
                  '<link rel="stylesheet" href="/assets/rr-site.css"><script src="/assets/rr-voice.js"></script>' + SHOP_EARLY + APP + '<!-- /rr:head -->\n'
                  '<link rel="stylesheet" href="/assets/shop.css"><!-- rr:dark -->' + DARK_LOOK + '<!-- /rr:dark -->', 1)
    s = re.sub(r'<body[^>]*>\n?', lambda m: '<body data-page="%s" class="rr-dark" id="top">\n' % page + dark_header(page) + '\n' + dark_shopbar(page) + '\n', s, count=1)
    i = s.rfind('</body>')
    return s[:i] + dark_footer() + '\n' + s[i:]

def main():
    check = '--check' in sys.argv
    force = '--force' in sys.argv
    fixed = []
    for group, theme in ((CONTENT, True), (PLAIN, False)):
        for rel, cur in group.items():
            p = os.path.join(ROOT, rel)
            if not os.path.exists(p): continue
            s = open(p, encoding='utf-8').read()
            if complete(s) and not force: continue
            new = install(s, current=cur, theme=theme)
            if new == s: continue
            fixed.append(rel)
            if not check: open(p, 'w', encoding='utf-8').write(new)
    for rel, page in DARK_PAGES.items():
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p): continue
        s = open(p, encoding='utf-8').read()
        if complete(s) and 'class="rr-darksite"' in s and '<!-- rr:dark -->' in s and not force: continue
        new = install_darksite(s, page, bilingual(s))
        if new == s: continue
        fixed.append(rel)
        if not check: open(p, 'w', encoding='utf-8').write(new)
    for rel, (page, keep) in NIGHT.items():
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p): continue
        s = open(p, encoding='utf-8').read()
        if complete(s) and 'rr-night' in s and '<!-- rr:dark -->' in s and not force: continue
        new = install_darksite(s, page, bilingual(s), keep)
        if new == s: continue
        fixed.append(rel)
        if not check: open(p, 'w', encoding='utf-8').write(new)
    for rel, (cur, page) in SHOP.items():
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p): continue
        s = open(p, encoding='utf-8').read()
        if complete(s) and '<!-- rr:shopbar -->' in s and 'rr-dark' in s and '<!-- rr:dark -->' in s and not force: continue
        new = heal_shop(s, cur, page)
        if new == s: continue
        fixed.append(rel)
        if not check: open(p, 'w', encoding='utf-8').write(new)
    if fixed:
        print(('missing theme: ' if check else 're-applied theme: ') + ', '.join(fixed))
        sys.exit(1)
    print('all pages carry the site theme')

if __name__ == '__main__':
    main()
