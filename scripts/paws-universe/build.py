#!/usr/bin/env python3
"""Build rapid-response.in/paws-universe from the hospital's own page as given
(owner, 23 Dec 2026: "use this. and ensure the font and button style aligns
with rrt website, change nothing else from this html ... ensure it loads
perfectly on all screen sizes").

    python3 scripts/paws-universe/build.py SOURCE.html

Changes made, and nothing else:
  1. Font: the RRT site's own fonts. Display text (the clock, "24x7 emergency
     care", the services, the helpline number, the address name) in Marcellus,
     the site's heading face; small labels and buttons in Arial, the site's
     body face.
  2. Buttons: "Book a visit", "Directions" and the call button take the RRT
     site's button look (square, a thin light border, the site's blue on hover).
  3. The "Not an advertisement" note stays first on the page (owner's earlier
     rule for this page: the affiliation note prominent and upfront).
  4. No pause button (owner's earlier rule for this page: "scroll and pause
     buttons not needed"); reduced-motion settings still stop all motion.
  5. The photo is a file of its own (same bytes), so the page opens fast and
     the photo is cached.
  6. Long dashes in the hidden picture title become plain hyphens (site rule).
  7. Layout fixes so it fits every screen (see LAYOUT below).
"""
import base64, hashlib, os, re, sys

WEB = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
src = open(sys.argv[1], encoding='utf-8').read()

# 5. The photo, as a file.
m = re.search(r'href="data:image/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)"', src)
assert m, 'no embedded photo'
ext = {'jpeg': 'jpg'}.get(m.group(1), m.group(1))
raw = base64.b64decode(m.group(2))
name = 'paws-universe-night.%s.%s' % (hashlib.sha1(raw).hexdigest()[:8], ext)
os.makedirs(os.path.join(WEB, 'assets', 'home'), exist_ok=True)
for old in os.listdir(os.path.join(WEB, 'assets', 'home')):
    if old.startswith('paws-universe-night.') and old != name:
        os.remove(os.path.join(WEB, 'assets', 'home', old))
open(os.path.join(WEB, 'assets', 'home', name), 'wb').write(raw)
s = src[:m.start()] + 'href="/assets/home/%s"' % name + src[m.end():]

# 6. Long dashes.
for code in (0x2014, 0x2013):
    s = s.replace(chr(code), '-')

# 4. No pause button (the script keeps working without it).
s = re.sub(r'<button class="motion-control".*?</button>\n?', '', s, flags=re.S)
s = s.replace("const control=document.getElementById('motionControl');",
              "const control=document.getElementById('motionControl')||document.createElement('button');")

# 3. The note, first.
NOTE = ('<p class="disclose" role="note"><b>Not an advertisement.</b> RRT lists Paws Universe so people can reach '
        'timely veterinary care. RRT receives no payment, referral fee or commission from Paws Universe.</p>\n'
        "<script>(function(){var d=document.currentScript.previousElementSibling;function s(){document.documentElement.style.setProperty('--disc',(d.offsetTop+d.offsetHeight)+'px')}s();addEventListener('resize',s)})()</script>\n")
assert s.count('<body>\n') == 1
s = s.replace('<body>\n', '<body>\n' + NOTE)

CSS = r'''
/* ---- RRT (rapid-response.in) additions; see scripts/paws-universe/build.py ---- */
@font-face{font-family:Marcellus;src:url('/assets/fonts/home-marcellus.f4adbf35.woff2') format('woff2');font-display:swap}
/* 1. Fonts: Marcellus for display text, Arial for labels and buttons (the RRT site's pair). */
.day,.digits,.open-label,.service-label,.contact-number,.address strong{font-family:Marcellus,Georgia,serif}
.digits{letter-spacing:0}
.open-label strong{font-weight:400}
.contact-label,.period,.address,.action{font-family:Arial,Helvetica,sans-serif}
/* 2. Buttons: the RRT site's button (square, thin light border, blue on hover). */
.action{border:1px solid #ffffff45;border-radius:0;background:#050a0e66;color:#f6f7f8;font-size:clamp(14px,1vw,17px);line-height:1.2;padding:clamp(11px,1.2vh,16px) clamp(16px,1.5vw,26px);transition:background .3s,border-color .3s}
.action:hover,.action:focus-visible{background:#123a7a;border-color:#123a7a}
.icon-phone{border:1px solid #ffffff45;border-radius:0;transition:background .3s,border-color .3s}
.contact:hover .icon-phone,.contact:focus-visible .icon-phone{background:#123a7a;border-color:#123a7a}
/* 3. The note. */
.disclose{text-wrap:balance;margin:12px 12px 0;padding:12px 18px;border-radius:12px;background:#f6f7f8;color:#081018;font:400 13px/1.45 Arial,Helvetica,sans-serif;text-align:center}
.disclose b{font-weight:700}
.scene{min-height:calc(100svh - var(--disc,0px))}

/* 7. LAYOUT: every screen.
   Wide screens keep the original picture with the words placed on it. Where
   the screen is too short or too narrow for that (a laptop with a short
   window, a tall tablet, a phone on its side), the words get the room they
   need instead of running into each other or the footer. */
@media(min-aspect-ratio:1/1){
 .service-list{max-width:none}
}
/* Tall screens wider than a phone (portrait tablets) use the phone layout too. */
@media(max-aspect-ratio:1/1) and (min-width:851px){
 :root{--u:clamp(.83px,calc(100vw/620),1.6px);--position-x:50%}
 .scene{min-height:calc(100svh - var(--disc,0px));display:flex;flex-direction:column}
 .plate{object-position:86% center;height:46svh;min-height:420px;width:100%;top:0;z-index:-1}
 .scene::before{z-index:0;background:linear-gradient(180deg,transparent 0,transparent 20svh,#08101820 32svh,#081018 46svh);pointer-events:none}
 .scene::after{display:none}
 .clock,.emergency,.service-list,.footer{position:relative;left:auto;right:auto;top:auto;bottom:auto;transform:none;z-index:1}
 .clock{margin:max(400px,38svh) 0 0;padding:0 20px}
 .emergency{margin:22px auto 26px}
 .service-list{max-width:calc(100vw - 80px);width:max-content;margin:0 auto 36px;gap:16px}
 .footer{margin:auto 40px 0;padding:22px 0 max(26px,env(safe-area-inset-bottom));border-top:1px solid var(--line);align-items:center;flex-wrap:wrap;gap:22px 16px}
 .contact{width:100%;justify-content:center}
 .footer-meta{display:flex;flex-direction:column;width:100%;gap:16px}
 .address{text-align:center}
 .routes{justify-content:center}
}
/* Phones: the words wrap instead of running off a small screen, and the footer sits centred
   (its desktop right offset no longer pushes it left). */
@media(max-aspect-ratio:1/1) and (max-width:850px){
 .footer{right:auto}
 .service-list{max-width:calc(100vw - 44px)}
 .service{white-space:normal}
 .service-label{min-width:0}
 .clock{margin-top:clamp(214px,calc(43svh - 60px),520px)}
 .footer-meta .routes{flex-wrap:wrap}
}
/* A phone on its side and other short wide screens: the plate fills, the words sit in a left column. */
@media(max-height:560px) and (min-aspect-ratio:1/1){
 :root{--u:calc(min(100vw,177.7778svh)/1200)}
 .scene{min-height:max(calc(100svh - var(--disc,0px)),430px)}
 .clock{top:9%}
 .day{font-size:clamp(13px,calc(23 * var(--u)),23px)}
 .digits{font-size:clamp(34px,calc(62 * var(--u)),62px)}
 .period{font-size:clamp(10px,calc(14 * var(--u)),14px)}
 .emergency{top:calc(9% + clamp(80px,calc(122 * var(--u)),134px))}
 .open-label{font-size:clamp(13px,calc(18 * var(--u)),18px)}
 .service-list{top:calc(9% + clamp(112px,calc(178 * var(--u)),192px));gap:clamp(6px,calc(8 * var(--u)),10px)}
 .service-label{font-size:clamp(13px,calc(19 * var(--u)),19px)}
 .symbol{width:clamp(20px,calc(27 * var(--u)),27px);height:clamp(20px,calc(27 * var(--u)),27px)}
 .symbol svg{width:62%;height:62%}
 .footer{bottom:10px;align-items:flex-end}
 .address{font-size:11px}
 .action{padding:8px 12px;font-size:13px}
 .contact-number{font-size:16px}
}
'''
assert s.count('</style>') == 1
s = s.replace('</style>', CSS + '</style>', 1)
open(os.path.join(WEB, 'paws-universe.html'), 'w', encoding='utf-8').write(s)
print('wrote paws-universe.html (%d bytes) and assets/home/%s (%d bytes)' % (len(s.encode()), name, len(raw)))
