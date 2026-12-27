"""Makes every Material Music icon: web, PWA, Android, launch screens and the masters in this folder.

    pip install playwright pillow && playwright install chromium
    python material-music-mark-icons.py            (from app/icon-masters)

The mark is the design's five bars (Material Symbols graphic_eq, weight 700) in blue, violet, pink and peach.
"""
import io, math, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright

BARS = "M266-263v-435q0-16.75 12.18-28.88 12.17-12.12 30-12.12Q326-739 338-726.88q12 12.13 12 28.88v435q0 17.75-12.18 29.87-12.17 12.13-30 12.13Q290-221 278-233.13q-12-12.12-12-29.87ZM439-96v-768q0-17.75 12.18-29.88 12.17-12.12 29-12.12Q497-906 509-893.88q12 12.13 12 29.88v768q0 17.75-12.18 29.37Q496.65-55 479.82-55 463-55 451-66.63 439-78.25 439-96ZM95-431v-99q0-17.75 12.18-29.38Q119.35-571 136.68-571 154-571 166-558.88q12 12.13 12 29.88v99q0 17.75-12.18 29.37Q153.65-389 136.32-389 119-389 107-401.13 95-413.25 95-431Zm515 168v-435q0-16.75 12.18-28.88 12.17-12.12 30-12.12 17.82 0 29.32 12.12Q693-714.75 693-698v435q0 17.75-11.68 29.87Q669.65-221 651.82-221 634-221 622-233.13q-12-12.12-12-29.87Zm172-168v-99q0-17.75 12.18-29.38 12.17-11.62 30-11.62Q842-571 854-558.88q12 12.13 12 29.88v99q0 17.75-12.18 29.37-12.17 11.63-30 11.63Q806-389 794-401.13q-12-12.12-12-29.87Z"

# the mark's box in the symbol's units, as the design crops it: 60 -900 840 840 (bars reach x 95..866, y -906..-55)
CX,CY=480.5,-480.5
STOPS=[('#5b8dff',.10),('#8f8bff',.38),('#ff8fb8',.66),('#ffc27a',.92)]
def ends(cx,cy,w,deg=115):
    a=math.radians(deg); dx,dy=math.sin(a),-math.cos(a); L=w*(abs(dx)+abs(dy))/2; return cx-dx*L,cy-dy*L,cx+dx*L,cy+dy*L
def grad(i='g',stops=STOPS):
    x1,y1,x2,y2=ends(CX,CY,840); return f'<linearGradient id="{i}" gradientUnits="userSpaceOnUse" x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}">'+''.join(f'<stop offset="{o}" stop-color="{c}"/>' for c,o in stops)+'</linearGradient>'
def bars(size,h,fill='url(#g)',w=16,cy=None):
    """h: height of the tallest bar; w: extra weight in symbol units (a bar is 72..84 wide)"""
    k=h/(851+w); c=size/2; y=c if cy is None else cy
    st=f' stroke="{fill}" stroke-width="{w}" stroke-linejoin="round"' if w else ''
    return f'<path transform="translate({c:.3f} {y:.3f}) scale({k:.5f}) translate({-CX} {-CY})" d="{BARS}" fill="{fill}"{st}/>'
def light(cx,base,s): # the app's blue light, rising from below; s = size of the visible icon
    return f'<radialGradient id="b" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate({cx} {base+s*.1}) scale({s*.74} {s*.52})"><stop offset="0" stop-color="#2a58de"/><stop offset=".25" stop-color="#1f45b8"/><stop offset=".5" stop-color="#11276f"/><stop offset=".76" stop-color="#060d2b"/><stop offset="1" stop-color="#000"/></radialGradient>'
def svg(s,body,defs='',vb=None,h=None): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {s} {h or s}"><defs>{defs}</defs>{body}</svg>'
CLIP={'sq':lambda s:f'<clipPath id="c"><rect width="{s}" height="{s}" rx="{s*.225}"/></clipPath>','ci':lambda s:f'<clipPath id="c"><circle cx="{s/2}" cy="{s/2}" r="{s/2}"/></clipPath>'}
def icon(s=512,h=.62,shape='',w=16,vis=1):
    """vis: part of the picture that shows (Android layers and maskable icons are cut)"""
    v=s*vis
    cl=CLIP[shape](s) if shape else ''
    return svg(s,f'<g{" clip-path=\"url(#c)\"" if shape else ""}><rect width="{s}" height="{s}" fill="#000"/><rect width="{s}" height="{s}" fill="url(#b)"/>{bars(s,v*h,w=w)}</g>',light(s/2,s/2+v/2,v)+grad()+cl)
def back(s=512,vis=2/3): v=s*vis; return svg(s,f'<rect width="{s}" height="{s}" fill="#000"/><rect width="{s}" height="{s}" fill="url(#b)"/>',light(s/2,s/2+v/2,v))
def fore(s=512,h=.6,vis=2/3,w=16,fill='url(#g)'): return svg(s,bars(s,s*vis*h,fill,w),grad() if fill[0]=='u' else '')

def tiny():
    # drawn for a browser tab: whole pixels at 16, 32 and 48, no black behind so it is as big as it can be
    x1, y1, x2, y2 = ends(16, 16, 30)
    g = f'<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for c, o in STOPS) + '</linearGradient>'
    return svg(32, '<g fill="url(#g)">' + ''.join(f'<rect x="{2 + i * 6}" y="{16 - h // 2}" width="4" height="{h}" rx="2"/>' for i, h in enumerate((8, 18, 28, 18, 8))) + '</g>', g)

def splash(w, h):
    m = min(w, h) * .2
    k = m / (851 + 30)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><defs>{grad()}</defs><rect width="{w}" height="{h}" fill="#000"/><path transform="translate({w/2} {h/2}) scale({k:.5f}) translate({-CX} {-CY})" d="{BARS}" fill="url(#g)" stroke="url(#g)" stroke-width="30"/></svg>'

APP = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..'))
RES = 'android/app/src/main/res/'
W = 30  # extra weight of the bars inside an icon
DPI = {'ldpi': .75, 'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
SPLASH = {'ldpi': (240, 320), 'mdpi': (320, 480), 'hdpi': (480, 800), 'xhdpi': (720, 1280), 'xxhdpi': (960, 1600), 'xxxhdpi': (1280, 1920)}

FULL = icon(512, .6, '', W)                 # square, the system rounds it
ROUND = icon(512, .6, 'ci', W)
TILE = icon(512, .62, 'sq', W)
MASK = icon(512, .6, '', W, vis=.8)         # maskable: the middle 80% always shows
BACK, FORE = back(), fore(512, .6, 2/3, W)  # Android layers: the middle two thirds show
MONO = fore(512, .6, 2/3, W, '#fff')
MARK = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 -900 840 840"><defs>{grad()}</defs><path d="{BARS}" fill="url(#g)"/></svg>'

def text(path, s):
    os.makedirs(os.path.dirname(f'{APP}/{path}'), exist_ok=True)
    open(f'{APP}/{path}', 'w', newline='\n').write(s + '\n')

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    def shot(s, w, h=None):
        h = h or w
        page.set_viewport_size({'width': w, 'height': h})
        page.set_content(f'<style>body{{margin:0}}svg{{display:block;width:{w}px;height:{h}px}}</style>{s}')
        return Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA')
    def png(path, s, w, h=None, solid=False):
        i = shot(s, w, h)
        os.makedirs(os.path.dirname(f'{APP}/{path}'), exist_ok=True)
        (i.convert('RGB') if solid else i).save(f'{APP}/{path}')

    # web and PWA
    text('public/favicon.svg', tiny())
    text('public/brand/material-music-mark.svg', MARK)
    f = {n: shot(tiny(), n) for n in (16, 32, 48)}
    f[48].save(f'{APP}/public/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)], append_images=[f[16], f[32]])
    png('public/icons/favicon-32.png', tiny(), 32)
    png('public/icons/icon-192.png', TILE, 192)
    png('public/icons/icon-512.png', TILE, 512)
    png('public/icons/icon-maskable-192.png', MASK, 192, solid=True)
    png('public/icons/icon-maskable-512.png', MASK, 512, solid=True)
    png('public/icons/apple-touch-icon.png', FULL, 180, solid=True)

    # Android
    for d, k in DPI.items():
        png(f'{RES}mipmap-{d}/ic_launcher.png', TILE, round(48 * k))
        png(f'{RES}mipmap-{d}/ic_launcher_round.png', ROUND, round(48 * k))
        png(f'{RES}mipmap-{d}/ic_launcher_background.png', BACK, round(108 * k), solid=True)
        png(f'{RES}mipmap-{d}/ic_launcher_foreground.png', FORE, round(108 * k))
        w, h = SPLASH[d]
        png(f'{RES}drawable-port-{d}/splash.png', splash(w, h), w, h, solid=True)
        png(f'{RES}drawable-land-{d}/splash.png', splash(h, w), h, w, solid=True)
    png(f'{RES}drawable/splash.png', splash(320, 480), 320, 480, solid=True)
    png(f'{RES}drawable-nodpi/wg_app_icon.png', TILE, 192)

    # sources for @capacitor/assets
    png('assets/icon-only.png', FULL, 1024, solid=True)
    png('assets/icon-background.png', BACK, 1024, solid=True)
    png('assets/icon-foreground.png', FORE, 1024)

    # masters
    M = 'icon-masters/material-music-'
    for n, s in {'icon': FULL, 'icon-foreground': FORE, 'icon-monochrome': MONO, 'icon-full-circle': ROUND, 'icon-full-squircle': TILE,
                 'icon-small-circle': icon(512, .64, 'ci', 50), 'icon-small-squircle': icon(512, .66, 'sq', 50), 'mark-icon': MARK}.items():
        text(f'{M}{n}.svg', s)
        if 'circle' in n or 'squircle' in n or n == 'mark-icon':
            png(f'{M}{n}{"-1024" if n == "mark-icon" else ""}.png', s, 1024)
    png(f'{M}icon-1024.png', FULL, 1024)
    png(f'{M}icon-512.png', FULL, 512)
    png(f'{M}icon-rounded-1024.png', TILE, 1024)
    browser.close()
