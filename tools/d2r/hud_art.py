# D2R-style bottom HUD as inline SVG
FILTERS='''
<filter id="blot" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.6 0 0 0 -1.15"/></filter>
<filter id="speck" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="5"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.4 0 0 0 -1.75"/></filter>
<filter id="sculpt" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="b"/>
<feDiffuseLighting in="b" surfaceScale="5" diffuseConstant="1.35" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="48"/></feDiffuseLighting>
<feComposite in="d" in2="SourceAlpha" operator="in" result="d2"/><feBlend in="SourceGraphic" in2="d2" mode="multiply" result="m"/>
<feSpecularLighting in="b" surfaceScale="5" specularConstant=".7" specularExponent="12" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="38"/></feSpecularLighting>
<feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/>
<feTurbulence type="fractalNoise" baseFrequency="1.7" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -.9 .75" result="n2"/><feComposite in="n2" in2="SourceAlpha" operator="in" result="n3"/>
<feComposite in="m" in2="s2" operator="arithmetic" k2="1" k3=".55" result="ms"/><feComposite in="n3" in2="ms" operator="over" result="msn"/><feBlend in="ms" in2="msn" mode="multiply"/></filter>
<filter id="vol" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur in="SourceAlpha" stdDeviation="7" result="b"/>
<feDiffuseLighting in="b" surfaceScale="14" diffuseConstant="1.45" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="45"/></feDiffuseLighting>
<feComposite in="d" in2="SourceAlpha" operator="in" result="d2"/><feBlend in="SourceGraphic" in2="d2" mode="multiply"/></filter>
<filter id="vol2" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur in="SourceAlpha" stdDeviation="2.6" result="b"/>
<feDiffuseLighting in="b" surfaceScale="6" diffuseConstant="1.75" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="52"/></feDiffuseLighting>
<feComposite in="d" in2="SourceAlpha" operator="in" result="d2"/><feBlend in="SourceGraphic" in2="d2" mode="multiply" result="m"/>
<feSpecularLighting in="b" surfaceScale="6" specularConstant=".35" specularExponent="10" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="52"/></feSpecularLighting>
<feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/><feComposite in="m" in2="s2" operator="arithmetic" k2="1" k3=".6"/></filter>
<filter id="carve" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur in="SourceAlpha" stdDeviation="1.3" result="b"/>
<feDiffuseLighting in="b" surfaceScale="2.6" diffuseConstant="1.2" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="42"/></feDiffuseLighting>
<feComposite in="d" in2="SourceAlpha" operator="in" result="d2"/><feBlend in="SourceGraphic" in2="d2" mode="multiply" result="m"/>
<feSpecularLighting in="b" surfaceScale="2.6" specularConstant=".5" specularExponent="14" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="42"/></feSpecularLighting>
<feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/><feComposite in="m" in2="s2" operator="arithmetic" k2="1" k3=".45"/></filter>
<filter id="orbtex" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="4" seed="12"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 2.2 -.95"/></filter>
<filter id="rghd" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="7" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="2.2" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="weather" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".05 .08" numOctaves="5" seed="31"/><feColorMatrix values="0 0 0 0 .08  0 0 0 0 .07  0 0 0 0 .06  0 0 0 2.4 -1.05"/></filter>
<linearGradient id="ao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".55" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></linearGradient>
<filter id="soft1"><feGaussianBlur stdDeviation=".6"/></filter>
<filter id="soft"><feGaussianBlur stdDeviation="2"/></filter>
<filter id="soft6"><feGaussianBlur stdDeviation="6"/></filter>
<pattern id="lat" patternUnits="userSpaceOnUse" width="12" height="12"><rect width="12" height="12" fill="#0b0a09"/><path d="M2 2 L10 10 M10 2 L2 10" stroke="#4a4843" stroke-width="2.4"/><path d="M2 2 L10 10 M10 2 L2 10" stroke="#5c5a55" stroke-width=".8" transform="translate(-.5,-.5)"/><circle cx="6" cy="6" r="1.6" fill="#55534e"/></pattern>
<radialGradient id="orbR" cx=".45" cy=".42" r=".62" fx=".6" fy=".3"><stop offset="0" stop-color="#ff5b4c"/><stop offset=".22" stop-color="#d4201b"/><stop offset=".58" stop-color="#8e0c0a"/><stop offset=".88" stop-color="#3d0403"/><stop offset="1" stop-color="#150101"/></radialGradient>
<radialGradient id="orbB" cx=".52" cy=".42" r=".62" fx=".38" fy=".3"><stop offset="0" stop-color="#6a7dff"/><stop offset=".22" stop-color="#2c37d6"/><stop offset=".58" stop-color="#131a8e"/><stop offset=".88" stop-color="#05083d"/><stop offset="1" stop-color="#010215"/></radialGradient>
<radialGradient id="glassE" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#1a1a20" stop-opacity=".45"/><stop offset=".75" stop-color="#08080a" stop-opacity=".7"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></radialGradient>
<linearGradient id="goldv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d27a"/><stop offset=".5" stop-color="#c9952f"/><stop offset="1" stop-color="#7a5414"/></linearGradient>
<linearGradient id="slab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c3a37"/><stop offset="1" stop-color="#1e1d1b"/></linearGradient>
<linearGradient id="redslot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d1612"/><stop offset="1" stop-color="#4a0907"/></linearGradient>
'''

# Armoured figure for the inventory paper doll (left half, mirrored by <use>)
KN_HALF='''
<path d="M60 92 L24 300 L56 336 L100 304 V92Z" style="fill:url(#cape)" stroke="#000" stroke-width="1.5"/>
<path d="M100 14 C86 14 77 24 77 42 V68 L85 78 H100Z" stroke="#000" stroke-width="1.8"/>
<path d="M80 46 H100 M80 54 H100" stroke="#000" stroke-width="3" fill="none"/>
<path d="M85 78 L83 88 H100 V78Z" stroke="#000" stroke-width="1.5"/>
<path d="M84 88 C62 82 42 90 34 112 C31 123 38 130 47 129 L72 118 L86 102Z" stroke="#000" stroke-width="1.8"/>
<path d="M40 104 C52 96 66 94 80 96" stroke="#fff" stroke-opacity=".35" fill="none" stroke-width="1.5"/>
<path d="M72 118 L86 96 H100 V208 L90 216 H78 L68 172Z" stroke="#000" stroke-width="1.8"/>
<path d="M76 130 H100 M74 150 H100 M72 170 H100 M76 190 H100" stroke="#000" stroke-opacity=".55" fill="none" stroke-width="1.4"/>
<path d="M70 212 H100 V224 H72Z" stroke="#000" stroke-width="1.5"/>
<path d="M72 224 H100 V268 L92 276 L66 270Z" stroke="#000" stroke-width="1.6"/>
<path d="M38 128 L56 124 L60 188 L44 194Z" stroke="#000" stroke-width="1.6"/>
<ellipse cx="50" cy="194" rx="11" ry="8" stroke="#000" stroke-width="1.5"/>
<path d="M42 200 L58 196 L60 252 L46 258Z" stroke="#000" stroke-width="1.6"/>
<path d="M46 258 L60 252 L64 284 L50 292 L44 276Z" stroke="#000" stroke-width="1.6"/>
<path d="M75 270 H100 V344 L92 352 L76 346Z" stroke="#000" stroke-width="1.6"/>
<path d="M74 348 Q88 340 100 348 V364 Q88 374 76 366Z" stroke="#000" stroke-width="1.6"/>
<path d="M77 368 H100 V432 H82Z" stroke="#000" stroke-width="1.6"/>
<path d="M78 432 H100 V460 H66 L72 442Z" stroke="#000" stroke-width="1.6"/>
'''

DOLL_DEFS=('<linearGradient id="d2steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9aa0aa"/><stop offset=".35" stop-color="#4c5059"/><stop offset="1" stop-color="#17181c"/></linearGradient>'
  '<linearGradient id="cape" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e1a14"/><stop offset="1" stop-color="#1c0605"/></linearGradient>'
  '<symbol id="d2-knight" viewBox="0 0 200 470"><g stroke-linejoin="round"><g id="d2-knh">'+KN_HALF+'</g><use href="#d2-knh" transform="translate(200,0) scale(-1,1)"/></g></symbol>')

def frame_svg():
    """99x99 nine-slice of the D2 braided iron frame (slice 33). Measured cross-section, outside in."""
    t=['<svg xmlns="http://www.w3.org/2000/svg" width="99" height="99" viewBox="0 0 99 99">']
    layers=[(0,'#0c0a08'),(2,'#26231f'),(3,'#65625d'),(4,'#8c8a86'),(5,'#b8b6b1'),(6,'#a2a09b'),(7,'#77746f'),(8,'#3a3834'),
            (9,'#2e2c29'),(10,'#4c4a46'),(24,'#383633'),(25,'#1e1c1a'),(26,'#8a867d'),(27,'#a7a299'),(28,'#5f5b54'),(29,'#141311'),(31,'#1d1c1a')]
    for o,c in layers:
        t.append(f'<rect x="{o}" y="{o}" width="{99-2*o}" height="{99-2*o}" fill="{c}"/>')
    t.append('<rect x="33" y="33" width="33" height="33" fill="#000" fill-opacity="0"/>')
    def loz(cx,cy,horiz=True):
        a,b=(8.0,6.1) if horiz else (6.1,8.0)
        d=f'M{cx-a} {cy} L{cx} {cy-b} L{cx+a} {cy} L{cx} {cy+b}Z'
        return (f'<path d="{d}" fill="#45433f" stroke="#1a1816" stroke-width="1.5"/>'
                f'<path d="{d}" fill="none" stroke="#9a9893" stroke-width=".7" transform="translate(.6,.6)" opacity=".75"/>'
                f'<circle cx="{cx}" cy="{cy}" r="1.3" fill="#b0aea9"/>')
    for k in (41.25,57.75):
        t.append(loz(k,17)); t.append(loz(k,82)); t.append(loz(17,k,False)); t.append(loz(82,k,False))
    for cx,cy in ((17,17),(82,17),(17,82),(82,82)):
        t.append(f'<rect x="{cx-9}" y="{cy-9}" width="18" height="18" fill="#3a3834" stroke="#14120f" stroke-width="1.4"/>'
                 f'<rect x="{cx-7}" y="{cy-7}" width="14" height="14" fill="none" stroke="#8a8782" stroke-width=".8"/>'
                 f'<circle cx="{cx}" cy="{cy}" r="4.2" fill="#6d6a65" stroke="#14120f"/><circle cx="{cx-1}" cy="{cy-1}" r="1.6" fill="#c9c6bf"/>')
    t.append('</svg>')
    return ''.join(t)

def stone_svg():
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260">'
            '<filter id="b" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="4" seed="9" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -1.05"/></filter>'
            '<filter id="s" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="5" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  3.2 0 0 0 -1.7"/></filter>'
            '<filter id="l" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="21" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2 0 0 0 -1.1"/></filter>'
            '<rect width="260" height="260" filter="url(#b)" opacity=".55"/><rect width="260" height="260" filter="url(#l)" opacity=".12"/><rect width="260" height="260" filter="url(#s)" opacity=".5"/></svg>')

def data_uri(svg):
    from urllib.parse import quote
    return 'url("data:image/svg+xml,'+quote(svg.replace('"',"'"),safe=" =:/,;'()-.")+'")'

STONE='#8f8b84'

import math
def lens(r,t,w):
    (x0,y0),(x1,y1)=r,t
    mx,my=(x0+x1)/2,(y0+y1)/2; dx,dy=x1-x0,y1-y0; L=math.hypot(dx,dy) or 1
    px,py=-dy/L*w,dx/L*w
    return f'M{x0:.1f} {y0:.1f} Q{mx+px:.1f} {my+py:.1f} {x1:.1f} {y1:.1f} Q{mx-px:.1f} {my-py:.1f} {x0:.1f} {y0:.1f}Z'

def taper(p0,p1,w0,w1,bend=0):
    (x0,y0),(x1,y1)=p0,p1; dx,dy=x1-x0,y1-y0; L=math.hypot(dx,dy) or 1
    nx,ny=-dy/L,dx/L; mx,my=(x0+x1)/2+nx*bend,(y0+y1)/2+ny*bend
    return (f'M{x0+nx*w0:.1f} {y0+ny*w0:.1f} Q{mx+nx*(w0+w1)/2:.1f} {my+ny*(w0+w1)/2:.1f} {x1+nx*w1:.1f} {y1+ny*w1:.1f} '
            f'L{x1-nx*w1:.1f} {y1-ny*w1:.1f} Q{mx-nx*(w0+w1)/2:.1f} {my-ny*(w0+w1)/2:.1f} {x0-nx*w0:.1f} {y0-ny*w0:.1f}Z')

_sid=[0]
def statue(base, detail, grooves='', cid='st'):
    _sid[0]+=1; c=f'{cid}{_sid[0]}'
    b=''.join(f'<path d="{d}" fill="{col}"/>' for d,col in base)
    clip=''.join(f'<path d="{d}"/>' for d,col in base+detail)
    det=''.join(f'<path d="{d}" fill="{col}" filter="url(#vol2)"/>' for d,col in detail)
    return (f'<clipPath id="{c}">{clip}</clipPath>'
            f'<g style="filter:drop-shadow(3px 4px 4px rgba(0,0,0,.8))"><g filter="url(#rghd)">'
            f'<g filter="url(#vol)">{b}</g>{det}'
            f'<g clip-path="url(#{c})"><rect x="-200" y="-140" width="400" height="260" filter="url(#weather)" opacity=".55"/>'
            f'<rect x="-200" y="-140" width="400" height="260" fill="url(#ao)" opacity=".55"/></g>'
            f'{grooves}</g></g>')

def groove(d,w=1.4):
    return (f'<path d="{d}" fill="none" stroke="#1d1b18" stroke-width="{w}" stroke-linecap="round" opacity=".8" filter="url(#soft1)"/>'
            f'<path d="{d}" fill="none" stroke="#c9c4ba" stroke-width="{w*.5}" stroke-linecap="round" opacity=".35" transform="translate(-.8,-.8)"/>')

def wingpath():
    d='M-92 -44 C-100 -84 -134 -98 -156 -68 C-174 -40 -172 20 -160 64 '
    x0,y0,x1,y1=-158,70,-98,4
    n=6
    for k in range(1,n+1):
        xa=x0+(x1-x0)*k/n; ya=y0+(y1-y0)*k/n
        xp=x0+(x1-x0)*(k-1)/n; yp=y0+(y1-y0)*(k-1)/n
        d+=f'Q{(xa+xp)/2+10:.1f} {(ya+yp)/2+16:.1f} {xa:.1f} {ya:.1f} '
    return d+'C-100 -14 -96 -30 -92 -44Z'

def angel():
    W,R,S,H,F='#77736c','#807c75','#8c887f','#6d6962','#7c7870'
    wing=[(wingpath(),'#6f6b64')]
    feath=[]
    for row,(A,B,dv,ln,w,n,col) in enumerate([((-104,6),(-160,18),(-0.08,1),70,9,8,'#6f6b64'),((-100,-24),(-160,-24),(-0.15,1),42,8.5,8,'#77736c'),((-96,-48),(-150,-62),(-0.3,1),26,8,7,'#807c75')]):
        for j in range(n):
            t=j/(n-1); rx=A[0]+(B[0]-A[0])*t; ry=A[1]+(B[1]-A[1])*t
            L=ln*(0.8+0.25*t); feath.append((lens((rx,ry),(rx+dv[0]*L-6*t,ry+dv[1]*L),w),col))
    body=[
     ('M-90 -98 C-100 -98 -108 -88 -108 -74 C-108 -58 -104 -44 -98 -30 C-96 -44 -94 -54 -90 -60 C-92 -66 -92 -74 -88 -80 C-84 -86 -78 -90 -72 -94 C-78 -98 -84 -99 -90 -98Z',H),
     ('M-84 -64 C-82 -58 -80 -54 -78 -48 L-92 -46 C-92 -52 -92 -58 -92 -64Z',S),
     ('M-100 -50 C-90 -54 -78 -52 -70 -46 C-64 -40 -62 -30 -63 -18 C-64 -8 -62 4 -60 16 C-56 44 -52 72 -46 98 L-128 98 C-124 72 -118 40 -114 14 C-112 -10 -110 -34 -100 -50Z',R),
     ('M-130 98 C-128 86 -110 78 -90 80 C-70 80 -54 86 -46 98Z',F)]
    det=[('M-86 -95 C-77 -100 -68 -95 -66 -88 C-65 -85 -64 -83 -61 -79 L-64 -77 C-64 -75 -63 -73 -64 -71 C-65 -69 -66 -68 -67 -66 C-68 -62 -72 -60 -77 -60 C-82 -61 -86 -66 -87 -74 C-88 -82 -89 -90 -86 -95Z','#948f86'),
     (taper((-72,-46),(-47,-85),8,5.5,4),S),
     (taper((-50,-85),(-10,-80),6,4,-4),S),
     ('M-12 -86 C-4 -90 4 -88 9 -82 C10 -79 9 -76 7 -75 C4 -78 0 -79 -3 -78 C-6 -77 -9 -76 -11 -76Z',S),
     (taper((-66,-36),(-40,56),8,5,-7),S),
     ('M-42 56 C-34 64 -22 68 -10 70 C-6 71 -3 72 -2 74 C-4 78 -10 79 -16 78 C-26 76 -36 70 -46 62Z',S)]
    folds=[(taper((-104+i*11,-8+i*3),(-122+i*17,96),3.2,5.5,(-1)**i*3),F) for i in range(5)]
    hair=''.join(groove(f'M{-90-i*4} {-94+i*2} C{-100-i*2} {-80+i*4} {-102+i} {-60+i*6} {-98+i*2} {-36+i*3}',1.1) for i in range(3))
    face=groove('M-79 -84 l5 0',1) + groove('M-66 -70 l2 1',.8)
    fingers=''.join(groove(f'M{-2+i*3} -86 l1 7',.8) for i in range(3))
    belt=groove('M-110 -6 C-92 -1 -76 -3 -63 -10',2)
    gold='<path d="M-60 -70 l8 6" stroke="url(#goldv)" stroke-width="4.5"/>'
    return statue(wing+body, feath+det+folds, hair+face+fingers+belt, 'an')+gold

def demon():
    W,B,S,Hn,M='#5e5a54','#6a665f','#77736b','#86827a','#706c65'
    wingb=[('M106 -36 L150 -74 L182 -4 Q164 14 176 50 Q154 64 160 96 Q140 82 132 98 L112 60Z',W)]
    bones=[(taper((106,-36),(150,-74),4,3),M)]+[(taper((150,-74),t,3,1),M) for t in ((182,-4),(176,50),(160,96),(132,98))]
    body=[('M66 -84 C58 -96 56 -110 64 -122 C70 -130 80 -132 92 -128 C82 -124 74 -116 72 -106 C71 -98 74 -90 78 -84Z',Hn),
     ('M86 -84 C94 -100 108 -112 126 -112 C134 -112 140 -108 144 -102 C134 -104 122 -102 112 -96 C104 -90 98 -84 94 -78Z',Hn),
     ('M72 -50 C88 -60 108 -56 120 -40 C130 -26 132 -6 130 14 C128 40 122 70 114 98 L60 98 C64 78 68 58 68 40 C68 20 66 0 64 -16 C62 -30 64 -42 72 -50Z',B),
     ('M70 -96 C82 -100 94 -94 98 -82 C100 -72 98 -62 94 -54 L88 -46 L74 -44 C70 -48 66 -50 62 -52 C60 -54 58 -56 56 -58 C54 -60 52 -62 51 -65 L55 -67 C53 -70 52 -73 54 -76 C56 -78 57 -80 57 -83 C58 -90 63 -95 70 -96Z',S),
     ('M60 98 C62 80 74 66 92 64 C110 62 122 76 124 98Z',B)]
    det=[('M56 -82 C62 -86 70 -86 76 -82 L74 -78 C68 -80 62 -80 57 -78Z',S),
     ('M90 -80 L106 -92 L97 -73Z',S),
     (taper((70,-48),(32,-84),12,7.5,5),S),
     (lens((40,-60),(62,-78),10),S),
     (taper((34,-84),(-4,-77),8,5,-4),S),
     ('M-6 -82 C-14 -82 -20 -78 -20 -72 C-20 -68 -18 -64 -16 -62 L-14 -66 L-12 -58 L-9 -64 L-6 -56 L-3 -63 L0 -58 L1 -66 C0 -70 -2 -74 -2 -76Z',S),
     (taper((86,12),(32,78),11,6,7),S),
     ('M30 74 C22 75 14 76 8 76 L5 81 L10 80 L11 86 L16 81 L20 87 L24 81 L29 86 L34 82Z',S),
     ('M78 -46 m-14 0 a14 12 0 1 0 28 0 a14 12 0 1 0 -28 0Z',S),
     ('M76 -20 m-12 0 a12 10 0 1 0 24 0 a12 10 0 1 0 -24 0Z',M)]
    det+=[(taper((60+i*6,-52),(64+i*5,-24+i*2),3,.8,(-1)**i*2),M) for i in range(4)]
    ridges=''.join(groove(f'M{60+i*3} {-122+i*9} q8 -2 12 4',1) for i in range(4))+''.join(groove(f'M{100+i*10} {-104+i*2} q3 6 -2 10',1) for i in range(4))
    face=groove('M79 -4 V40',1.2)+''.join(groove(f'M72 {6+r*12} q7 3 14 0',1) for r in range(3))+groove('M58 -66 l6 1',1)+'<circle cx="64" cy="-77" r="1.8" fill="#ff5a3c"/>'
    gold='<path d="M48 -82 l-5 9" stroke="url(#goldv)" stroke-width="4.5"/>'
    return statue(wingb+body, bones+det, ridges+face, 'dm')+gold


def orb(kind, key):
    g='url(#orbR)' if kind=='hp' else 'url(#orbB)'
    hx=26 if kind=='hp' else -24
    cid=key+'-clip'
    return f"""<g>
<ellipse cx="0" cy="66" rx="58" ry="10" fill="#000" opacity=".55" filter="url(#soft6)"/>
<clipPath id="{cid}"><circle r="70"/></clipPath>
<circle r="70" fill="{g}"/>
<g clip-path="url(#{cid})"><g class="d2-swirl"><rect x="-100" y="-100" width="200" height="200" filter="url(#orbtex)" opacity=".45"/></g>
<rect id="{key}-empty" x="-70" y="-70" width="140" height="0" fill="url(#glassE)"/>
<g id="{key}-men"><path d="M-70 -70 Q0 -64 70 -70" stroke="#fff" stroke-opacity=".25" stroke-width="1.2" fill="none"/></g></g>
<circle r="70" fill="none" stroke="#000" stroke-width="2.5"/>
<path d="M-52 -30 A58 58 0 0 1 10 -62" stroke="#fff" stroke-opacity=".18" stroke-width="7" fill="none" filter="url(#soft)" stroke-linecap="round"/>
<circle cx="{hx}" cy="-36" r="7" fill="#fff" opacity=".55" filter="url(#soft)"/><circle cx="{hx}" cy="-36" r="3.2" fill="#fff"/>
<circle r="69" fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="2"/>
</g>"""

def window(x,y,w,h):
    ys=y+w*0.62
    p=f'M{x} {y+h} L{x} {ys} A{w} {w} 0 0 1 {x+w/2} {y} A{w} {w} 0 0 1 {x+w} {ys} L{x+w} {y+h}Z'
    return f'<path d="{p}" fill="url(#lat)"/><path d="{p}" fill="none" stroke="#86837b" stroke-width="6" filter="url(#carve)"/><path d="{p}" fill="none" stroke="#000" stroke-width="1.2"/>'

def rosette(cx,cy,r):
    return (f'<g filter="url(#carve)" fill="none" stroke="#77746d" stroke-width="2.4"><circle cx="{cx}" cy="{cy}" r="{r}"/>'
            + ''.join(f'<circle cx="{cx+dx*r*.45}" cy="{cy+dy*r*.45}" r="{r*.42}"/>' for dx,dy in ((1,0),(-1,0),(0,1),(0,-1))) + '</g>')

def gothic_panel(x0, flip=False):
    s='<rect x="0" y="0" width="300" height="195" fill="url(#slab)"/><rect x="0" y="0" width="300" height="195" filter="url(#blot)" opacity=".5"/><rect x="0" y="0" width="300" height="195" filter="url(#speck)" opacity=".5"/>'
    s+='<rect x="4" y="2" width="64" height="191" fill="#1c1b19"/><g filter="url(#carve)" fill="none" stroke="#86837b" stroke-width="4.5">'
    for cy in (34,98,162):
        s+=f'<ellipse cx="36" cy="{cy}" rx="22" ry="28"/><path d="M36 {cy-20} L50 {cy} L36 {cy+20} L22 {cy}Z" stroke-width="2.5"/>'
    s+='<path d="M10 2 V193 M62 2 V193" stroke-width="3"/></g>'
    for cy in (34,98,162):
        s+=f'<circle cx="36" cy="{cy}" r="4" fill="#77746d" filter="url(#carve)"/>'
    s+='<rect x="78" y="8" width="214" height="182" fill="#1a1917"/><rect x="78" y="8" width="214" height="182" fill="none" stroke="#86837b" stroke-width="5" filter="url(#carve)"/><path d="M80 12 H290" stroke="#9a7a3a" stroke-width="1.5"/>'
    for i in range(3): s+=window(96+i*64,46,50,136)
    for i in range(4): s+=rosette(91+i*64,30,10)
    s+='<path d="M80 186 H290" stroke="#6e6b65" stroke-width="4" filter="url(#carve)"/>'
    tr=f'translate({x0},0)'+(' scale(-1,1)' if flip else '')
    return f'<g transform="{tr}">{s}</g>'

ICON={
 'person':'<circle cx="12" cy="7" r="4"/><path d="M4 21 C4 14 8 12 12 12 C16 12 20 14 20 21Z"/>',
 'armor':'<path d="M8 4 L12 6 L16 4 L21 8 L18 11 V20 H6 V11 L3 8Z"/>',
 'book':'<path d="M4 4 H11 C12 4 12 5 12 6 C12 5 12 4 13 4 H20 V19 H13 C12 19 12 20 12 20 C12 20 12 19 11 19 H4Z"/>',
 'scroll':'<path d="M6 4 H17 C19 4 19 7 17 7 H16 V18 C16 21 13 21 13 18 V17 H4 V18 C4 21 7 21 7 21 H15 M6 4 C4 4 4 7 6 7 H7"/>',
 'save':'<path d="M4 4 H17 L20 7 V20 H4Z"/><rect x="8" y="4" width="7" height="5" fill="#1a140a"/>',
 'gear':'<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4.5 L14.4 9.7 L19.8 10.4 L15.8 14.1 L16.9 19.5 L12 16.8 L7.1 19.5 L8.2 14.1 L4.2 10.4 L9.6 9.7Z" fill="none" stroke="currentColor" stroke-width="1.4"/>',
 'sword':'<path d="M20 3 L9 14 L7 12 L18 1Z M6 11 L13 18 L11 20 L4 13Z M7 16 L3 20 L4 21 L8 17Z"/>',
 'bolt':'<path d="M14 2 L5 14 H11 L9 22 L19 9 H13Z"/>',
 'eye':'<path d="M2 12 C6 5 18 5 22 12 C18 19 6 19 2 12Z"/><circle cx="12" cy="12" r="3.5" fill="#3a0606"/>',
}
def icon(name,x,y,s,color='url(#goldv)'):
    return f'<g transform="translate({x},{y}) scale({s/24})" fill="{color}" color="#e9c46a">{ICON[name]}</g>'

LINE_ICON={
 'armor':'M8 4 L12 6 L16 4 L21 8 L18 11 V20 H6 V11 L3 8Z',
 'book':'M4 5 C7 4 10 4 12 6 C14 4 17 4 20 5 V19 C17 18 14 18 12 20 C10 18 7 18 4 19Z M12 6 V20',
 'save':'M5 4 H16 L19 7 V20 H5Z M8 4 V9 H15 V4 M8 20 V14 H16 V20',
 'scroll':'M7 4 H18 C20 4 20 8 18 8 H17 V18 C17 21 14 21 14 18 V17 H5 V18 C5 21 8 21 8 21 H15 M7 4 C5 4 5 8 7 8 H8 V17',
 'gear':'M12 4 L14.4 9.7 L20 10.4 L15.8 14.1 L16.9 19.5 L12 16.8 L7.1 19.5 L8.2 14.1 L4 10.4 L9.6 9.7Z',
}
def line_icon(name,x,y,s,color='#e2bd62'):
    if name not in LINE_ICON: return icon(name,x,y,s)
    return (f'<g transform="translate({x},{y}) scale({s/24})" fill="none" stroke-linejoin="round" stroke-linecap="round">'
            f'<path d="{LINE_ICON[name]}" stroke="#000" stroke-width="3.6" opacity=".7"/><path d="{LINE_ICON[name]}" stroke="{color}" stroke-width="1.9"/></g>')

def rect_btn(x,y,w,h,name):
    s=min(w,h)*.64
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#141310" stroke="#000"/>'
            f'<rect x="{x+1.5}" y="{y+1.5}" width="{w-3}" height="{h-3}" fill="none" stroke="#8a6d35" stroke-width="1.2"/>'
            f'<rect x="{x+3}" y="{y+3}" width="{w-6}" height="{h-6}" fill="#22201c"/>'+line_icon(name,x+(w-s)/2,y+(h-s)/2,s))

def red_slot(x,y,w,h,name,label=None,cls=''):
    t=(f'<g class="{cls}"><rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#0c0b0a" stroke="#000"/><rect x="{x+3}" y="{y+3}" width="{w-6}" height="{h-6}" fill="url(#redslot)"/>'
       f'<rect x="{x+3}" y="{y+3}" width="{w-6}" height="{h-6}" filter="url(#speck)" opacity=".6"/><rect x="{x+3.5}" y="{y+3.5}" width="{w-7}" height="{h-7}" fill="none" stroke="#a52a22" stroke-opacity=".5"/>'
       + (line_icon(name, x+(w-min(w,h)*.6)/2, y+h*.12, min(w,h)*.6, '#d0483c') if name in LINE_ICON else icon(name, x+(w-min(w,h)*.6)/2, y+h*.12, min(w,h)*.6, '#b7342c')))
    if label:
        t+=f'<text x="{x+w/2}" y="{y+h-6}" text-anchor="middle" font-family="Cinzel,serif" font-size="{10 if w<70 else 12}" fill="#f0d9b5" stroke="#000" stroke-width="2" style="paint-order:stroke">{label}</text>'
    return t+'</g>'

HOT=[]
def hot(view,id,x,y,w,h,label,mode='all'):
    HOT.append(dict(view=view,id=id,x=x,y=y,w=w,h=h,label=label,mode=mode))

def belt_frames(view,x,y,w,h,n=4):
    sw=w/n; t=f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="#0f0e0c" stroke="#000"/>'
    for i in range(n):
        sx=x+i*sw+2
        t+=(f'<rect x="{sx}" y="{y+2}" width="{sw-4}" height="{h-4}" fill="#17150f" stroke="#7a6232" stroke-width="1.4"/>'
            f'<rect x="{sx+3}" y="{y+5}" width="{sw-10}" height="{h-10}" fill="#0c0b09" stroke="#3a2e17"/>'
            f'<text x="{sx+5}" y="{y+h-6}" font-family="Cinzel,serif" font-size="{h*.22:.0f}" fill="#bdb7a9" stroke="#000" stroke-width="2" style="paint-order:stroke">{i+1}</text>')
        hot(view,f'belt{i}',sx,y+2,sw-4,h-4,f'Öv {i+1}')
    t+=f'<path d="M{x+w/2-7} {y} L{x+w/2} {y-7} L{x+w/2+7} {y}Z" fill="#8a7a5a"/>'
    return t

def centre_bar(x0=440,x1=1125):
    W=x1-x0
    t=f'<rect x="{x0}" y="104" width="{W}" height="91" fill="url(#slab)"/><rect x="{x0}" y="104" width="{W}" height="91" filter="url(#speck)" opacity=".5"/>'
    t+=f'<rect x="{x0}" y="104" width="{W}" height="91" fill="none" stroke="#6e6b65" stroke-width="4" filter="url(#carve)"/>'
    t+=f'<rect x="{x0+14}" y="112" width="{W-28}" height="11" fill="#050505" stroke="#5a5852"/>'
    t+=f'<rect id="d2-prog" x="{x0+16}" y="114" width="0" height="7" fill="url(#goldv)" data-max="{W-32}"/>'
    seg=(W-28)/10
    for i in range(1,10):
        sx=x0+14+i*seg
        t+=f'<path d="M{sx:.1f} 112 V123" stroke="#5a5852"/><path d="M{sx-4:.1f} 111 L{sx:.1f} 105 L{sx+4:.1f} 111Z" fill="#7a7770"/>'
    hot('d','prog',x0+14,108,W-28,17,'Haladás','info')
    t+=f'<rect x="{x0+18}" y="128" width="228" height="60" fill="#0d0c0b" stroke="#55524c"/>'
    t+=f'<rect x="{x0+24}" y="133" width="216" height="17" fill="#050505" stroke="#3a3833"/>'
    t+=f'<text id="d2-stats-d" x="{x0+132}" y="145.5" text-anchor="middle" font-family="Cinzel,serif" font-size="11" fill="#e9c46a" letter-spacing=".8"></text>'
    for i,(n,l,hid) in enumerate([('book','Varázskönyv','spell'),('save','Mentés / Betöltés','save'),('scroll','Új kaland','new'),('bolt','Gyorsmentés','quick')]):
        bx=x0+24+i*54.5
        t+=rect_btn(bx,155,51,28,n); hot('d',hid,bx,155,51,28,l)
    t+=red_slot(x0+250,126,60,62,'eye','Szerencse','ex-only')
    t+=red_slot(x0+250,126,60,62,'sword','Kard','cb-only'); hot('d','luck',x0+250,126,60,62,'Szerencse','ex'); hot('d','attack',x0+250,126,60,62,'Kard','cb')
    cx=x0+314
    t+=f'<rect x="{cx}" y="124" width="58" height="66" fill="#16140f" stroke="#000"/><rect x="{cx}" y="124" width="58" height="66" fill="none" stroke="#5f5a50" stroke-width="5" filter="url(#carve)"/>'
    for dx,dy in ((6,130),(46,130),(6,178),(46,178)):
        t+=f'<circle cx="{cx+dx+3}" cy="{dy+3}" r="4" fill="#5f5a50" filter="url(#carve)"/>'
    t+=f'<rect x="{cx+13}" y="141" width="32" height="32" fill="url(#redslot)" stroke="#c9952f" stroke-width="1.5"/>'+icon('armor',cx+17,145,24)
    hot('d','inv',cx,124,58,66,'Leltár')
    t+=red_slot(x0+376,126,60,62,'book','Varázskönyv','ex-only')
    t+=red_slot(x0+376,126,60,62,'bolt','Varázslat','cb-only'); hot('d','spell2',x0+376,126,60,62,'Varázskönyv','ex'); hot('d','magic',x0+376,126,60,62,'Varázslat','cb')
    t+=belt_frames('d',x0+442,128,W-456,60)
    return t

def hud_desktop():
    t='<svg class="d2-hud-svg" viewBox="0 0 1565 195" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">'
    t+=gothic_panel(0)+gothic_panel(1565,flip=True)+centre_bar()
    t+=f'<g transform="translate(378,100)">{orb("hp","d2-hp-d")}{angel()}</g>'
    t+=f'<g transform="translate(1188,100)">{orb("mp","d2-mp-d")}{demon()}</g>'
    t+='<text id="d2-title-d" x="1540" y="186" text-anchor="end" font-family="Cinzel,serif" font-size="13" fill="#c9a24c" letter-spacing="1.5"></text>'
    for k,x in (('hp',378),('mp',1188)):
        t+=f'<text id="d2-{k}-d-txt" x="{x}" y="106" text-anchor="middle" font-family="Cinzel,serif" font-size="22" fill="#fff" stroke="#000" stroke-width="3" style="paint-order:stroke"></text>'
    hot('d','hp',308,30,140,140,'Életerő','info'); hot('d','mp',1118,30,140,140,'Varázserő','info')
    return t+'</svg>'

def hud_mobile():
    t='<svg class="d2-hud-svg" viewBox="0 0 390 206" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">'
    t+='<rect x="0" y="92" width="390" height="114" fill="url(#slab)"/><rect x="0" y="92" width="390" height="114" filter="url(#speck)" opacity=".5"/><rect x="0" y="92" width="390" height="114" fill="none" stroke="#6e6b65" stroke-width="4" filter="url(#carve)"/>'
    t+=f'<g transform="translate(94,62) scale(.5)">{orb("hp","d2-hp-m")}{angel()}</g>'
    t+=f'<g transform="translate(296,62) scale(.5)">{orb("mp","d2-mp-m")}{demon()}</g>'
    for k,x in (('hp',94),('mp',296)):
        t+=f'<text id="d2-{k}-m-txt" x="{x}" y="66" text-anchor="middle" font-family="Cinzel,serif" font-size="14" fill="#fff" stroke="#000" stroke-width="3" style="paint-order:stroke"></text>'
    hot('m','hp',59,27,70,70,'Életerő','info'); hot('m','mp',261,27,70,70,'Varázserő','info')
    t+=belt_frames('m',131,52,128,36)
    t+='<g class="ex-only">'
    for i,(n,l,hid) in enumerate([('armor','Leltár','inv'),('book','Varázskönyv','spell'),('save','Mentés','save'),('scroll','Új kaland','new'),('bolt','Gyorsmentés','quick')]):
        bx=8+i*75.6
        t+=rect_btn(bx,104,70,50,n); hot('m',hid,bx,104,70,50,l if l!='Mentés' else 'Mentés / Betöltés','ex')
    t+='</g><g class="cb-only">'
    t+=red_slot(8,104,118,50,'sword','Kard'); hot('m','attack',8,104,118,50,'Kard','cb')
    t+=red_slot(132,104,118,50,'bolt','Varázslat'); hot('m','magic',132,104,118,50,'Varázslat','cb')
    t+=rect_btn(256,104,60,50,'armor'); hot('m','inv',256,104,60,50,'Leltár','cb')
    t+=rect_btn(322,104,60,50,'book'); hot('m','spell',322,104,60,50,'Varázskönyv','cb')
    t+='</g>'
    t+='<rect x="8" y="164" width="374" height="32" fill="#050505" stroke="#3a3833"/>'
    t+='<text id="d2-stats-m" x="195" y="185" text-anchor="middle" font-family="Cinzel,serif" font-size="12" fill="#e9c46a" letter-spacing=".8"></text>'
    return t+'</svg>'

if __name__=='__main__':
    import json,os
    defs='<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>'+FILTERS+DOLL_DEFS+'</defs></svg>'
    d=hud_desktop(); m=hud_mobile()
    out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','d2r-art.js')
    js='// Generated by tools/d2r/hud_art.py — do not edit by hand.\n'
    js+='window.D2R_ART = '+json.dumps({'defs':defs,'desktop':d,'mobile':m,'hot':HOT,'vb':{'d':[1565,195],'m':[390,206]}},ensure_ascii=False)+';\n'
    open(out,'w').write(js)
    print('wrote',os.path.normpath(out),len(js))
    css=('/* Generated by tools/d2r/hud_art.py — do not edit by hand. */\n'
         ':root{--d2-frame:'+data_uri(frame_svg())+';--d2-stone:'+data_uri(stone_svg())+';}\n')
    cout=os.path.join(os.path.dirname(out),'d2r-frames.css')
    open(cout,'w').write(css); print('wrote',os.path.normpath(cout),len(css))
