"""Shared header/footer markup for every Rapid Response page, and the
transformer that installs it (idempotent: re-running replaces the old block)."""
import re

PAW = ('<svg class="rr-mark" viewBox="30 42 420 420" width="32" height="32" aria-hidden="true"><g fill="#434343"><circle cx="85" cy="193" r="45"/><circle cx="177" cy="107" r="45"/><circle cx="302" cy="107" r="45"/><circle cx="395" cy="193" r="45"/><path d="M378.5 348.1C381 351.2 384.7 354.5 386.7 357.8C388.7 361.1 389.5 364.5 390.7 368C391.9 371.5 393.3 375.2 394 378.9C394.6 382.5 394.6 386.1 394.5 389.7C394.5 393.3 394.5 397 393.9 400.5C393.2 404 391.9 407.4 390.6 410.7C389.2 414 387.6 417.2 385.7 420.2C383.8 423.2 381.5 426.1 378.9 428.6C376.4 431.2 373.6 433.6 370.5 435.6C367.3 437.6 364.1 439.6 360.1 440.7C356.1 441.7 350.8 441.6 346.3 441.8C341.8 441.9 337.5 442 333.2 441.8C328.9 441.6 324.5 440.9 320.6 440.6C316.7 440.3 313.2 440.1 309.8 439.8C306.4 439.4 303.2 439.2 300.1 438.8C296.9 438.3 293.7 437.4 290.8 436.9C287.9 436.4 285.2 436 282.6 435.6C280.1 435.2 277.6 434.8 275.3 434.5C273 434.2 270.7 434 268.6 433.8C266.5 433.7 264.5 433.8 262.4 433.6C260.4 433.5 258.3 433.1 256.4 433C254.4 432.8 252.6 432.9 250.7 432.9C248.8 432.9 246.9 433 245.1 432.9C243.2 432.9 241.4 432.6 239.5 432.6C237.7 432.6 235.8 432.9 234 432.9C232.1 433 230.2 432.9 228.4 432.9C226.5 432.9 224.6 432.8 222.6 433C220.7 433.1 218.6 433.5 216.6 433.6C214.6 433.8 212.6 433.7 210.4 433.8C208.3 434 206.1 434.2 203.7 434.5C201.4 434.8 199 435.2 196.4 435.6C193.8 436 191.2 436.4 188.3 436.9C185.4 437.4 182.1 438.3 179 438.8C175.8 439.2 172.6 439.4 169.2 439.8C165.8 440.1 162.3 440.3 158.4 440.6C154.5 440.9 150.1 441.6 145.8 441.8C141.5 442 137.2 442 132.7 441.8C128.3 441.5 123.4 441.4 119.3 440.4C115.3 439.3 111.8 437.6 108.6 435.6C105.3 433.7 102.6 431.2 100.1 428.6C97.5 426.1 95.3 423.2 93.3 420.2C91.4 417.2 89.8 414 88.5 410.7C87.1 407.4 85.8 404 85.2 400.5C84.5 397 84.5 393.3 84.5 389.7C84.5 386.1 84.4 382.5 85 378.9C85.7 375.2 87.1 371.5 88.3 368C89.5 364.5 90.4 361.1 92.3 357.8C94.3 354.5 97.5 351.2 100 348.1C102.5 345.1 105.1 342.2 107.3 339.5C109.5 336.7 110.9 334 113.1 331.5C115.3 329 118.1 326.7 120.3 324.4C122.6 322.1 124.5 320 126.5 317.8C128.4 315.7 130.2 313.6 132 311.6C133.9 309.6 135.7 307.8 137.4 305.8C139.1 303.9 140.7 302 142.2 300.1C143.7 298.2 145.1 296.3 146.4 294.4C147.7 292.4 148.7 290.2 150.1 288.4C151.6 286.6 153.6 285.1 155 283.3C156.4 281.4 157.3 279.1 158.7 277.2C160.1 275.4 162.1 274 163.5 272.1C164.9 270.2 166 267.9 167.3 265.8C168.6 263.7 169.9 261.3 171.3 259.3C172.8 257.2 174.5 255.3 176.2 253.3C177.8 251.3 179.6 249.4 181.3 247.2C183 245.1 184.6 242.6 186.4 240.5C188.3 238.4 190.4 236.7 192.4 234.5C194.5 232.3 196.3 229.5 198.5 227.4C200.7 225.3 203.2 223.8 205.7 222.1C208.2 220.4 210.8 218.5 213.5 217.2C216.2 215.9 219 215.1 221.9 214.3C224.7 213.5 227.7 212.8 230.6 212.4C233.6 212.1 236.5 212.1 239.5 212.1C242.5 212.1 245.5 212.1 248.4 212.4C251.3 212.8 254.3 213.5 257.1 214.3C260 215.1 262.9 215.9 265.6 217.2C268.2 218.5 270.8 220.4 273.3 222.1C275.8 223.8 278.3 225.3 280.5 227.4C282.7 229.5 284.6 232.3 286.6 234.5C288.6 236.7 290.6 238.5 292.6 240.5C294.5 242.5 296.6 244.2 298.3 246.4C300 248.5 301.3 251.2 302.8 253.3C304.4 255.5 306.2 257.3 307.7 259.3C309.2 261.3 310.6 263.4 312 265.4C313.5 267.4 314.8 269.4 316.2 271.4C317.6 273.4 319 275.3 320.3 277.2C321.6 279.2 322.6 281.4 324 283.3C325.4 285.1 327.5 286.6 328.9 288.4C330.3 290.2 331.3 292.4 332.6 294.4C333.9 296.3 335.3 298.2 336.8 300.1C338.3 302 340 303.9 341.6 305.8C343.2 307.8 344.7 309.8 346.5 311.8C348.3 313.8 350.5 315.7 352.5 317.8C354.6 319.9 356.4 322.1 358.7 324.4C360.9 326.7 363.7 329 365.9 331.5C368.1 334 369.6 336.7 371.7 339.5C373.8 342.2 376 345.1 378.5 348.1Z"/></g></svg>')

PLAY = 'https://play.google.com/store/apps/details?id=com.rrt.sos'
IOS = 'https://apps.apple.com/in/app/rapid-response/id6758672498'

def t(en, hi):
    return f'data-rr-en="{en}" data-rr-hi="{hi}">{en}'

# The blue site (24 Nov 2026): a cobalt and white look with marigold
# actions, the wordmark in Bricolage, and on phones the shape of an app: a
# compact top bar, a tab bar at the bottom (Home, Shop, Vet, Laws, More) and
# the rest of the site in a sheet that slides up from it.
NAV = [
    ('/shop', 'Shop', 'शॉप', 'rr-opt'),
    ('/talk-to-a-vet', 'Talk to a vet', 'वेट से बात करें', ''),
    ('/know-the-laws', 'Know the laws', 'कानून जानें', ''),
    ('/faq', 'Help', 'मदद', ''),
]
MORE = [
    ('/explainer', 'The app, explained', 'ऐप, आसान शब्दों में'),
    ('/app-guide', 'App guide', 'ऐप गाइड'),
    ('/preview', 'Try the app', 'ऐप आज़माएँ'),
    ('/network', 'The network', 'नेटवर्क'),
    ('/for-vets', 'For vets', 'वेट के लिए'),
]
CHEV = ('<svg viewBox="0 0 12 12" width="12" height="12" fill="none" aria-hidden="true"><path d="M2 4.5 6 8.5l4-4" '
        'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>')
BAG = ('<a class="rr-bag" href="/shop/cart" aria-label="Bag">'
       '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">'
       '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>'
       '<b id="bagCount" hidden>0</b></a>')

def header(current='', shop=False):
    links = ''
    for href, en, hi, cls in NAV:
        cur = ' aria-current="page"' if current == href or (shop and href == '/shop') else ''
        c = f' class="{cls}"' if cls else ''
        links += f'<a href="{href}"{c}{cur} {t(en, hi)}</a>'
    more = ''.join(f'<a href="{h}"{" aria-current=" + chr(34) + "page" + chr(34) if current == h else ""} {t(en, hi)}</a>' for h, en, hi in MORE)
    links += ('<div class="rr-more"><button class="rr-more-btn" type="button" aria-expanded="false" aria-controls="rrMore">'
              '<span ' + t('More', 'और') + '</span>' + CHEV + '</button>'
              f'<div class="rr-more-panel" id="rrMore">{more}</div></div>')
    brand_tag = '<small>Shop</small>' if shop else ''
    lang = ('<div class="rr-lang" role="group" aria-label="Language"><button data-l="en" aria-pressed="true">EN</button>'
            '<span class="rr-sep">|</span><button data-l="hi" aria-pressed="false">हिंदी</button></div>')
    app = ('<div class="rr-cta"><button class="rr-btn rr-dark" id="rrAppBtn" aria-haspopup="true" aria-expanded="false" '
           + t('Get the app', 'ऐप पाएँ') + '</button>'
           f'<div class="rr-menu" id="rrAppMenu"><a href="{PLAY}" rel="noopener">Android - Google Play</a>'
           f'<a href="{IOS}" rel="noopener">iPhone - App Store</a>'
           '<a href="/preview" ' + t('See every screen first', 'पहले हर स्क्रीन देखें') + '</a></div></div>')
    right = (BAG if shop else lang) + app
    return ('<!-- rr:header -->\n<div class="rr-chrome rr-hdr" role="banner"><div class="rr-hdr-in">'
            f'<a class="rr-brand" href="/" aria-label="Rapid Response home">{PAW}<span>rapid<br>response</span>{brand_tag}</a>'
            f'<nav class="rr-nav" aria-label="Main">{links}</nav><div class="rr-right">{right}</div></div>'
            # the tab bar and sheet sit beside the header, not in it: the
            # header's blur would hold them to the header's own box
            + '</div><div class="rr-chrome rr-app">' + mobile_menu(current, shop) + tabbar(current, shop) + '</div>\n<!-- /rr:header -->')

# Phones: the tab bar. Its More button opens the sheet (the phone menu); the
# tab for the page in view is lit by assets/rr-site.js from the address.
def _ic(d):
    return ('<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>')
TABS = [
    ('/', 'Home', 'होम', '', _ic('<path d="M3.5 10.5 12 4l8.5 6.5V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z"/>')),
    ('/shop', 'Shop', 'शॉप', 'rr-opt', _ic('<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>')),
    ('/talk-to-a-vet', 'Vet', 'वेट', '', _ic('<path d="M6 3v5a5 5 0 0 0 10 0V3"/><path d="M11 13v3a4 4 0 0 0 8 0v-2"/><circle cx="19" cy="12" r="2"/>')),
    ('/know-the-laws', 'Laws', 'कानून', '', _ic('<path d="M12 4v16M6 20h12M5 8h14M5 8l-2.5 6a3 3 0 0 0 5 0zM19 8l-2.5 6a3 3 0 0 0 5 0z"/>')),
]
MORE_IC = _ic('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>')

def tabbar(current='', shop=False):
    tabs = ''
    for href, en, hi, cls, icon in TABS:
        on = current == href or (shop and href == '/shop')
        c = f' class="{cls}"' if cls else ''
        tabs += f'<a href="{href}"{c}{" aria-current=" + chr(34) + "page" + chr(34) if on else ""}>{icon}<span {t(en, hi)}</span></a>'
    tabs += (f'<button class="rr-tab-more" id="rrMenuBtn" type="button" aria-controls="rrMob" aria-expanded="false" aria-label="Menu">'
             f'{MORE_IC}<span ' + t('More', 'और') + '</span></button>')
    return f'<nav class="rr-tabs" aria-label="Sections">{tabs}</nav>'

MOB = [
    ('/faq', 'Help and questions', 'मदद और सवाल'),
    ('/explainer', 'The app, explained', 'ऐप, आसान शब्दों में'),
    ('/app-guide', 'App guide', 'ऐप गाइड'),
    ('/preview', 'Try the app', 'ऐप आज़माएँ'),
    ('/network', 'The network', 'नेटवर्क'),
    ('/for-vets', 'For vets', 'वेट के लिए'),
    ('/vet', 'Join as a vet', 'वेट बनकर जुड़ें'),
    ('/policy', 'Privacy &amp; Terms', 'प्राइवेसी और शर्तें'),
    ('/vet-terms', 'Vet terms', 'वेट शर्तें'),
    ('mailto:ask@rapid-response.in', 'Contact', 'संपर्क'),
]

def mobile_menu(current='', shop=False):
    links = ''
    for href, en, hi in MOB:
        cur = ' aria-current="page"' if current == href else ''
        links += f'<a href="{href}"{cur} {t(en, hi)}</a>'
    lang = '' if shop else ('<div class="rr-lang rr-mob-lang" role="group" aria-label="Language"><button data-l="en" aria-pressed="true">English</button>'
                            '<span class="rr-sep">|</span><button data-l="hi" aria-pressed="false">हिंदी</button></div>')
    stores = (f'<div class="rr-mob-app"><a class="rr-btn" href="{PLAY}" rel="noopener">Google Play</a>'
              f'<a class="rr-btn rr-ghost" href="{IOS}" rel="noopener">App Store</a></div>')
    return (f'<div class="rr-mob" id="rrMob" hidden><div class="rr-sheet-grip" aria-hidden="true"></div>'
            f'<nav aria-label="Menu">{links}</nav>{lang}{stores}</div><div class="rr-scrim" aria-hidden="true"></div>')

# The footer: an indigo close to every page, with the app's two stores, the
# site's sections in three short columns, and the legal line.
FOOT_COLS = [
    (('Explore', 'देखें'), [('/explainer', 'The app, explained', 'ऐप, आसान शब्दों में'), ('/app-guide', 'App guide', 'ऐप गाइड'),
                            ('/preview', 'Try the app', 'ऐप आज़माएँ'), ('/network', 'The network', 'नेटवर्क')]),
    (('Help and care', 'मदद और देखभाल'), [('/talk-to-a-vet', 'Talk to a vet', 'वेट से बात करें'), ('/for-vets', 'For vets', 'वेट के लिए'),
                                        ('/know-the-laws', 'Know the laws', 'कानून जानें'), ('/faq', 'Questions and answers', 'सवाल और जवाब')]),
    (('Shop', 'शॉप'), [('/shop', 'Shop', 'शॉप'), ('/shop/saved', 'Saved', 'सहेजे गए'), ('/shop/cart', 'Your bag', 'आपका बैग'),
                       ('/shop/track', 'Your orders', 'आपके ऑर्डर')]),
]
FOOT_RIGHT = [
    ('/policy', 'Privacy &amp; Terms', 'प्राइवेसी और शर्तें'),
    ('/vet-terms', 'Vet terms', 'वेट शर्तें'),
    ('mailto:ask@rapid-response.in', 'Contact', 'संपर्क'),
]

def footer(extra='', scripts=True):
    cols = ''
    for (en, hi), links in FOOT_COLS:
        shopcol = ' class="rr-opt"' if en == 'Shop' else ''
        cols += f'<div{shopcol}><h2 {t(en, hi)}</h2>' + ''.join(f'<a href="{h}" {t(e, x)}</a>' for h, e, x in links) + '</div>'
    right = ''.join(f'<a href="{h}" {t(en, hi)}</a>' for h, en, hi in FOOT_RIGHT)
    cta = ('<div class="rr-ftr-cta"><div><p class="rr-ftr-h" ' + t('There is a place for your kind of kindness.', 'आपकी तरह की दयालुता के लिए यहाँ जगह है।') + '</p>'
           '<p ' + t('Join the people in your district on the Rapid Response app. Free, with no ads.', 'अपने ज़िले के लोगों से Rapid Response ऐप पर जुड़ें। मुफ़्त, बिना विज्ञापन।') + '</p></div>'
           f'<div class="rr-stores"><a class="rr-btn" href="{PLAY}" rel="noopener">Google Play</a><a class="rr-btn rr-ghost" href="{IOS}" rel="noopener">App Store</a></div></div>')
    return ('<!-- rr:footer -->\n<div class="rr-chrome rr-ftr" role="contentinfo"><div class="rr-ftr-in">' + cta
            + '<div class="rr-ftr-grid"><div class="rr-ftr-brand"><a class="rr-ftr-wm" href="/">rapid<br>response</a>'
            '<p ' + t('People helping each other help animals.', 'जानवरों की मदद में एक-दूसरे का साथ।') + '</p>'
            '<a href="mailto:ask@rapid-response.in">ask@rapid-response.in</a></div>' + cols + '</div>'
            + extra + f'<div class="rr-ftr-end"><span ' + t('Rapid Response. An independent community initiative.', 'Rapid Response. एक स्वतंत्र सामुदायिक पहल।') + f'</span><nav aria-label="Legal">{right}</nav></div></div></div>\n'
            + ('<script src="/assets/rr-site.js" defer></script><script src="/assets/rr-center.js" defer></script>\n' if scripts else '')
            + '<!-- /rr:footer -->')

# Fonts are self-hosted (assets/fonts, @font-face rules in assets/rr-fonts*.css,
# built by scripts/fonts/build_fonts.py, which also rewrites the hashed names
# below). The files the header needs are preloaded so the page paints once, in
# its own fonts: Marcellus for the wordmark, Manrope 500 (body) and Archivo 800
# (titles) for the theme; Hindi readers (stored choice) also preload the
# Hindi weights (the header's labels are Noto 500 in Hindi, the app button 600).
def _preload(f):
    return f'<link rel="preload" href="/assets/fonts/{f}" as="font" type="font/woff2" crossorigin>'

HINDI_FONTS = ('noto-sans-devanagari-latin-400.1ea6a2f0.woff2', 'noto-sans-devanagari-latin-500.18745d03.woff2',
               'noto-sans-devanagari-devanagari-500.c9e45ff2.woff2', 'noto-sans-devanagari-devanagari-600.fcfcaacd.woff2')

def fonts(devanagari=True, hindi=True):
    """Preloads + the @font-face sheets. devanagari=False: the shop, which never loaded
    the Devanagari font. hindi=False: pages whose language switch does not work (app
    guide, remove-report), so Hindi readers see them in English."""
    s = _preload('marcellus-latin-400.8a539799.woff2')
    s += _preload('manrope-latin-500.19874318.woff2') + _preload('archivo-latin-800.c26cda24.woff2')
    if devanagari:
        s += _preload('noto-sans-devanagari-devanagari-400.f86f14cb.woff2')  # the header's "हिंदी"
        if hindi:
            s += ("<script>/* rr: Hindi fonts before first paint */try{if((localStorage.getItem('lang')||localStorage.getItem('rr-lang'))==='hi')"
                  + '[' + ','.join("'%s'" % f for f in HINDI_FONTS) + "].forEach(function(f){var l=document.createElement('link');"
                  "l.rel='preload';l.as='font';l.type='font/woff2';l.crossOrigin='anonymous';l.href='/assets/fonts/'+f;document.head.appendChild(l)})}catch(e){}</script>")
    s += '<link rel="stylesheet" href="/assets/rr-fonts.css">'
    if devanagari:
        s += '<link rel="stylesheet" href="/assets/rr-fonts-devanagari.css">'
    return s

FONTS = fonts()  # index.html carries this same block in its <head> (heal.py does not install the homepage)

EARLY = ("<script>/* rr: one light theme site-wide */try{['rr-mode','theme'].forEach(function(k){localStorage.setItem(k,'l')});}catch(e){}"
         "document.documentElement.classList.add('light','rr-themed');</script>")

# The admin's shop switch, as this device last read it (see below): when the shop is off its links are hidden before the first paint.
# assets/rr-shop-switch.js (in every page's head) keeps it fresh and sends a visit to a shop page home.
SHOP_EARLY = ("<script>/* rr: shop switch as last read */try{if(localStorage.getItem('rrt_store_open')==='false')"
              "document.documentElement.classList.add('rr-shop-off')}catch(e){}</script>")

# Signal tokens (assets/rr-signal.css) come first; every other sheet maps onto them.
SIGNAL = '<link rel="stylesheet" href="/assets/rr-signal.css">'

# The blue site (assets/rr-blue.css) is linked last, over every other sheet.
# APP: pages open like an app's screens: the next page is fetched while a
# finger is still on the link (speculation rules; prefetch only, never a
# hidden run of a page's scripts).
BLUE = ('<link rel="preload" href="/assets/fonts/bricolage-800.woff2" as="font" type="font/woff2" crossorigin>'
        '<link rel="stylesheet" href="/assets/rr-blue.css">')
APP = ('<script type="speculationrules">{"prefetch":[{"where":{"and":[{"href_matches":"/*"},{"not":{"href_matches":"/app/*"}}]},"eagerness":"moderate"}]}</script>')

# Inline and first in every head: the logo and the header's icons have their
# size before any stylesheet arrives, so a slow or failed stylesheet can never
# paint the paw across the whole screen (owner, 24 Nov 2026).
CRITICAL = ('<style>/* rr: sizes before any stylesheet */.rr-mark{width:32px;height:32px;flex:none}'
            ':where(.rr-chrome svg){max-width:48px;max-height:48px}.rr-chrome .rr-scrim,.rr-chrome .rr-mob[hidden]{display:none}'
            '@media (min-width:900px){.rr-chrome .rr-tabs{display:none}}</style>')

def head_block(theme=True, hindi=True):
    # rr-page.css (the one page grid and page head) comes last, over each page's own styles.
    css = (SIGNAL + '<link rel="stylesheet" href="/assets/rr-site.css">' + ('<link rel="stylesheet" href="/assets/rr-theme.css">' if theme else '')
           + '<link rel="stylesheet" href="/assets/rr-page.css">' + BLUE)
    return '<!-- rr:head -->' + CRITICAL + fonts(True, hindi) + css + (EARLY if theme else '') + SHOP_EARLY + APP + '<!-- /rr:head -->'

def bilingual(s):
    """True if the page's language switch works (rr-site.js hides it otherwise), so a
    Hindi reader gets the page in Hindi and its Hindi fonts are worth preloading."""
    return bool(re.search(r'function setLang\b|\bsetLang\s*=|data-lang=["\']?hi\b', s))

def strip_blocks(s):
    """Remove every installed block (and the one newline install() adds after it)."""
    for tag in ('head', 'header', 'footer', 'blue', 'dark'):
        s = re.sub(r'<!-- rr:%s -->.*?<!-- /rr:%s -->\n?' % (tag, tag), '', s, flags=re.S)
    return s

def install(s, current='', theme=True, shop=False, foot_extra=''):
    """Idempotent: install(install(x)) == install(x)."""
    s = strip_blocks(s)
    s = s.replace('</head>', head_block(theme, bilingual(s)) + '\n</head>', 1)
    s = re.sub(r'(<body[^>]*>)\n?', lambda m: m.group(1) + '\n' + header(current, shop) + '\n', s, count=1)
    i = s.rfind('</body>')
    return s[:i] + footer(foot_extra) + '\n' + s[i:]


# ---------------------------------------------------------------------------
# The shop in the homepage's look (5 Dec 2026, owner: "shop design also should
# be in line with the main landing page theme, header etc"). The homepage
# (index.html) is self-contained; the shop pages carry the same top bar and
# footer, drawn by assets/rr-home.css: the paw and "rapidresponse" in one line,
# How it works, The network, Talk to a vet, Shop, a blue Get the app, then the
# bag. On a phone: the paw, the bag and a menu button, as on the homepage (no
# tab bar). Get the app goes straight to the phone's store (assets/rr-site.js).
HOME_NAV = [
    ('/#how', 'How it works', ''),
    ('/#network', 'The network', ''),
    ('/talk-to-a-vet', 'Talk to a vet', ''),
    ('/shop', 'Shop', 'rr-opt'),
]
BURGER = ('<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" '
          'stroke-linecap="round" aria-hidden="true"><path d="M3 7h18M3 17h18"/></svg>')

def home_header(current='/shop'):
    links = ''
    for href, en, cls in HOME_NAV:
        cur = ' aria-current="page"' if href == current else ''
        c = f' class="{cls}"' if cls else ''
        links += f'<a href="{href}"{c}{cur}>{en}</a>'
    links += '<a class="rr-get" href="/#get-app">Get the app</a>'
    return ('<!-- rr:header -->\n<div class="rr-chrome rr-hdr rr-home" role="banner"><div class="rr-hdr-in">'
            f'<a class="rr-brand" href="/" aria-label="Rapid Response home">{PAW}<span>rapidresponse</span></a>'
            f'<nav class="rr-nav" id="rrNav" aria-label="Main">{links}</nav>'
            f'<div class="rr-right">{BAG}<button class="rr-burger" id="rrBurger" type="button" aria-label="Open menu" '
            f'aria-controls="rrNav" aria-expanded="false">{BURGER}</button></div></div></div>\n<!-- /rr:header -->')

HOME_FOOT = [
    ('/know-the-laws', 'Know the laws', ''), ('/shop', 'Shop', 'rr-opt'), ('/talk-to-a-vet', 'Talk to a vet', ''),
    ('/for-vets', 'For vets', ''), ('/faq', 'Help', ''), ('mailto:ask@rapid-response.in', 'Contact', ''),
]

def home_footer(scripts=True):
    links = ''.join(f'<a href="{h}"{" class=" + chr(34) + c + chr(34) if c else ""}>{en}</a>' for h, en, c in HOME_FOOT)
    return ('<!-- rr:footer -->\n<div class="rr-chrome rr-hfoot" role="contentinfo"><div class="rr-hfoot-in">'
            f'<div class="rr-hfoot-top"><a class="rr-brand" href="/" aria-label="Rapid Response home">{PAW}<span>rapidresponse</span></a>'
            f'<nav aria-label="More information">{links}</nav></div>'
            '<div class="rr-hfoot-end"><span>An animal rescue network for India.</span><a href="/policy">Privacy &amp; terms</a>'
            '<a href="#top">Back to top</a></div></div></div>\n'
            + ('<script src="/assets/rr-site.js" defer></script><script src="/assets/rr-center.js" defer></script>\n' if scripts else '')
            + '<!-- /rr:footer -->')

# Linked after rr-blue.css on the shop pages (inside the rr:blue block).
HOME_LOOK = '<link rel="stylesheet" href="/assets/rr-home.css">'

# ---------------------------------------------------------------------------
# The shop in the "Rapid Response Shop" design (Dec 2026): a dark page with the
# Marcellus titles, a top bar of menu + "The shop", the paw and "rapid RESPONSE"
# in the middle, Saved and Bag on the right; the page sits in a framed column
# (.shell) with a breadcrumb, and a one-line footer. Drawn by assets/rr-shop-dark.css,
# linked last; the menu, the bag and "A closer look" are dialogs opened by
# assets/shop-ui.js. Every shop page (front, product, bag, saved, orders) wears it.
DARK_MARK = '/assets/home/rr-mark.ee9a8078.svg'
# The theme switch (dark, the new look; white, assets/rr-light.css made by make_light.py).
LOOK_EARLY = ("<script>/* rr: the chosen theme before the first paint */try{if(localStorage.getItem('rr-look')==='light')"
              "document.documentElement.setAttribute('data-look','light')}catch(e){}</script>")
LOOK_FILES = '<link rel="stylesheet" href="/assets/rr-light.css"><script src="/assets/rr-look.js" defer></script>'
LOOK_SWITCH = ('<button class="look-switch" type="button" data-look-switch aria-label="Switch to the white theme" aria-pressed="false">'
               '<svg class="lk-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>'
               '<svg class="lk-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/></svg></button>')
DARK_FONT = '/assets/fonts/home-marcellus.f4adbf35.woff2'
DARK_LOOK = ('<link rel="preload" href="' + DARK_FONT + '" as="font" type="font/woff2" crossorigin>'
             '<link rel="stylesheet" href="/assets/rr-shop-dark.css"><meta name="theme-color" content="#050a0e">' + LOOK_EARLY + LOOK_FILES +
             # The shop as plates (owner, 18 Dec 2026), after the white theme so it covers both.
             '<link rel="stylesheet" href="/assets/rr-shop-plates.css">')
DARK_ICONS = ('<svg class="rr-icons" style="display:none" aria-hidden="true"><defs>'
              '<symbol id="i-heart" viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/></symbol>'
              '<symbol id="i-bag" viewBox="0 0 24 24"><path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></symbol>'
              '<symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></symbol>'
              '<symbol id="i-close" viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></symbol>'
              '<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M4 12h16m-6-6 6 6-6 6"/></symbol>'
              '<symbol id="i-plus" viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></symbol></defs></svg>')

def dark_header(cur=''):
    saved = ' aria-current="page"' if cur == 'saved' else ''
    bag = ' aria-current="page"' if cur == 'cart' else ''
    return ('<!-- rr:header -->\n' + DARK_ICONS +
            '<header class="header"><div class="header-left"><button class="menu-button" type="button" aria-label="Open navigation" '
            'aria-haspopup="dialog" data-open="menu-dialog"><span></span><span></span></button><span class="shop-name">The shop</span>' + LOOK_SWITCH + '</div>'
            '<a class="brand" href="/" aria-label="Rapid Response home"><img src="' + DARK_MARK + '" alt=""><b>rapid<small>RESPONSE</small></b></a>'
            '<nav class="header-actions" aria-label="Shop actions"><a class="saved-button" href="/shop/saved" aria-label="Saved products"' + saved + '>'
            '<svg aria-hidden="true"><use href="#i-heart"/></svg><span class="saved-label">Saved</span></a>'
            '<a id="bag-button" href="/shop/cart" aria-label="Open bag" aria-haspopup="dialog"' + bag + '><span>Bag</span>'
            '<span class="bag-count" id="bagCount">0</span></a></nav></header>\n<!-- /rr:header -->')

DARK_CRUMB = {'shop': '', 'product': '', 'cart': 'Your bag', 'saved': 'Saved', 'track': 'Your orders'}

def dark_shopbar(page):
    """The breadcrumb, and on every page but the front one the shop's search and
    the seller line (the front page has its own, in the design's places)."""
    here = DARK_CRUMB.get(page, '')
    crumb = ('<nav class="crumb" aria-label="Breadcrumb"><a href="/">Rapid Response</a><span aria-hidden="true">/</span>' +
             ('<a href="/shop">The shop</a><span aria-hidden="true">/</span><span aria-current="page" id="crumbHere">' + here + '</span>'
              if page != 'shop' else '<span aria-current="page" id="crumbHere">The shop</span>') + '</nav>')
    if page == 'shop':
        return '<!-- rr:shopbar -->\n<div class="shell">\n' + crumb + '\n<!-- /rr:shopbar -->'
    return ('<!-- rr:shopbar -->\n<div class="shell">\n' + crumb + '\n'
            '<div class="page-tools"><form class="hsearch find search" role="search" autocomplete="off">'
            '<svg aria-hidden="true"><use href="#i-search"/></svg>'
            '<input name="q" type="search" placeholder="Search food, treats, brands…" aria-label="Search the shop" inputmode="search" enterkeyhint="search">'
            '<button type="submit" class="go" aria-label="Search"><svg aria-hidden="true"><use href="#i-arrow"/></svg></button>'
            '<div class="sugg" hidden></div></form></div>\n'
            '<div class="shop-note"><p>Sold and delivered by <strong class="rr-store">the partner store</strong>. Secure checkout on their website.</p>'
            '<a href="/shop#seller">How this shop works</a></div>\n'
            '<div class="coupon-strip" id="couponStrip" hidden></div>\n<!-- /rr:shopbar -->')

def dark_footer():
    return ('<!-- rr:footer -->\n<footer class="footer"><p>Rapid Response · Good humans. Greater together.</p>'
            '<nav aria-label="Footer"><a href="/">Home</a><a href="/shop/track">Track an order</a><a href="/policy">Privacy</a>'
            '<a href="https://www.pexels.com/photo/a-woman-touching-a-cute-dog-8574738/" target="_blank" rel="noopener">Photo: Rishu Bhosale / Pexels</a></nav></footer>\n'
            '</div>\n<script src="/assets/rr-site.js" defer></script>\n<!-- /rr:footer -->')

# ---------------------------------------------------------------------------
# Content pages in the homepage's look (Dec 2026, owner: the app guide "has to be inline
# with the landing and shop page"): the homepage's own top bar (menu, the paw, Shop, Get
# the app), its full menu and its footer, the framed column, assets/rr-site-dark.css and
# assets/rr-site-dark.js. heal.py DARK_PAGES lists the pages that wear it.
DARKSITE_LOOK = ('<link rel="preload" href="' + DARK_FONT + '" as="font" type="font/woff2" crossorigin>'
                 '<link rel="stylesheet" href="/assets/rr-site-dark.css"><meta name="theme-color" content="#050a0e">' + LOOK_EARLY + LOOK_FILES)

def darksite_header():
    return ('<!-- rr:header -->\n<a class="sr" href="#content">Skip to content</a>'
            '<header class="header scrolled"><button class="burger" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="navigation"><span></span><span></span></button>' + LOOK_SWITCH +
            '<a class="brand" href="/" aria-label="Rapid Response home"><img src="' + DARK_MARK + '" alt=""><b>rapid<small>RESPONSE</small></b></a>'
            '<nav class="header-actions" aria-label="Quick links"><a class="shop-link" href="/shop">Shop</a><a class="get-app" href="/#get-app">Get the app</a></nav></header>\n'
            '<div class="menu" id="navigation" inert><nav aria-label="Main navigation"><a href="/">Home</a><a href="/#about">The idea</a><a href="/#care">Ways to help</a>'
            '<a href="/#network">Your district</a><a href="/#get-app">Join the network</a><a href="/for-vets">For vets</a><a href="/pack">Pack</a><a href="/shop">Shop</a></nav>'
            '<div class="menu-bottom"><a href="/app">Raise an SOS</a><a href="mailto:ask@rapid-response.in">ask@rapid-response.in</a></div></div>\n'
            '<div class="frame page-frame"><__WRAP__ class="page-body" id="content">'
            # The language switch (assets/rr-site.js hides it on a page with no Hindi).
            '<div class="rr-lang ds-lang" role="group" aria-label="Language"><button type="button" data-l="en" aria-pressed="true">EN</button>'
            '<span aria-hidden="true">|</span><button type="button" data-l="hi" aria-pressed="false" lang="hi">हिंदी</button></div>\n<!-- /rr:header -->')

def darksite_footer():
    return ('<!-- rr:footer -->\n</__WRAP__>\n<footer class="footer"><div class="footer-top"><a class="brand" href="/" aria-label="Rapid Response home"><img src="' + DARK_MARK + '" alt="">'
            '<b>rapid<small>RESPONSE</small></b></a><nav aria-label="Footer"><a href="/pack">Pack</a><a href="/know-the-laws">Know the laws</a><a href="/for-vets">For vets</a><a href="/paws-universe">Paws Universe, Ahmedabad</a><a href="/list-your-hospital">List your hospital</a><a href="/for-lawyers">For advocates</a><a href="/faq">Help</a>'
            '<a href="mailto:ask@rapid-response.in">Contact</a><a href="/policy">Privacy &amp; terms</a></nav></div>'
            '<div class="footer-bottom"><span>Rapid Response · Good humans. Greater together.</span><span>A free network for animal welfare in India.</span></div></footer>\n'
            '</div>\n<script src="/assets/rr-site-dark.js" defer></script><script src="/assets/rr-site.js" defer></script>\n<!-- /rr:footer -->')

def install_darksite(s, page, hindi=False, keep=None):
    """keep=None: only the fonts and the colour names the page's own styles use, none of the
    light theme's sheets (app-guide, vet). keep='content' or 'plain': the page keeps the sheets
    its layout was built on (rr-site, rr-theme for 'content', rr-page, rr-blue) and body.rr-night
    in assets/rr-site-dark.css re-points their colour and type names to the homepage's."""
    s = strip_blocks(s)
    if keep:
        head = head_block(keep == 'content', hindi).replace('<!-- /rr:head -->', '') + '<!-- /rr:head -->'
    else:
        head = '<!-- rr:head -->' + CRITICAL + fonts(True, hindi) + SIGNAL + APP + '<!-- /rr:head -->'
    s = s.replace('</head>', head + '<!-- rr:dark -->' + DARKSITE_LOOK + '<!-- /rr:dark -->\n</head>', 1)
    # A page with its own <main> (vet.html) is wrapped in a div; one without, in a main.
    wrap = 'div' if '<main' in s else 'main'
    s = re.sub(r'<body[^>]*>\n?', lambda m: '<body class="rr-darksite%s" data-page="%s">\n' % (' rr-night' if keep else '', page) + darksite_header().replace('__WRAP__', wrap) + '\n', s, count=1)
    i = s.rfind('</body>')
    return s[:i] + darksite_footer().replace('__WRAP__', wrap) + '\n' + s[i:]
