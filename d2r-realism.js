/* d2r-realism.js | Original basalt, plate armour and glass artwork.
   Load after d2r-art.js and before d2r-hud.js. This module only replaces
   the local art payload. It creates no live nodes, listeners or game hooks. */
(function () {
  'use strict';
  const source = window.D2R_ART;
  if (!source || source.__basaltArt || !Array.isArray(source.hot) || !source.vb) return;
  const expected = { d:[1565,195], m:[390,206] };
  if (!Object.keys(expected).every(v => source.vb[v] && expected[v].every((n,i) => Number(source.vb[v][i]) === n))) return;

  const num = n => Number(n.toFixed(2));
  const repeat = (n, fn) => Array.from({length:n}, (_,i) => fn(i)).join('');
  const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/'/g,'&apos;');
  const paint = id => `url(#br-${id})`;
  const path = (d,fill='none',stroke='none',width=1,extra='') => `<path d='${d}' fill='${fill}' stroke='${stroke}' stroke-width='${width}' ${extra}/>`;
  const rect = (x,y,w,h,fill,stroke='none',sw=1,extra='') => `<rect x='${num(x)}' y='${num(y)}' width='${num(w)}' height='${num(h)}' fill='${fill}' stroke='${stroke}' stroke-width='${sw}' ${extra}/>`;
  const circle = (x,y,r,fill,stroke='none',sw=1,extra='') => `<circle cx='${num(x)}' cy='${num(y)}' r='${num(r)}' fill='${fill}' stroke='${stroke}' stroke-width='${sw}' ${extra}/>`;
  const group = (transform,body,extra='') => `<g transform='${transform}' ${extra}>${body}</g>`;
  const use = (id,transform='',extra='') => `<use href='#br-${id}'${transform ? ` transform='${transform}'` : ''} ${extra}/>`;
  const stops = list => list.map(([offset,color,opacity=1]) => `<stop offset='${offset}' stop-color='${color}' stop-opacity='${opacity}'/>`).join('');
  const linear = (id,list,xy="x1='0' y1='0' x2='0' y2='1'") => `<linearGradient id='br-${id}' ${xy}>${stops(list)}</linearGradient>`;
  const radial = (id,list,xy="cx='.5' cy='.5' r='.5'") => `<radialGradient id='br-${id}' ${xy}>${stops(list)}</radialGradient>`;
  const text = (x,y,size,fill,value='',extra='') => `<text x='${num(x)}' y='${num(y)}' text-anchor='middle' font-family='Cinzel, Georgia, serif' font-weight='500' font-size='${size}' fill='${fill}' stroke='#050606' stroke-width='2' stroke-linejoin='round' paint-order='stroke' ${extra}>${esc(value)}</text>`;
  function rng(seed) {
    let state = seed >>> 0;
    return () => { state = (Math.imul(state,1664525) + 1013904223) >>> 0; return state / 4294967296; };
  }
  function scratches(seed,w,h,count) {
    const random = rng(seed);
    let dark = '', light = '';
    for (let i=0;i<count;i++) {
      const x=num(random()*(w-8)+2), y=num(random()*(h-5)+2);
      const dx=num(1+random()*Math.min(7,w*.08)), dy=num((random()-.64)*3);
      dark += `M${x} ${y}l${dx} ${dy}`;
      if (i%3) light += `M${x} ${num(y+.63)}l${num(dx*.72)} ${num(dy*.72)}`;
    }
    return path(dark,'none','#020404',.62,"opacity='.66'")+path(light,'none','#ddd1b8',.42,"opacity='.25'");
  }
  function rivet(x,y,s=1) { return use('rivet',`translate(${num(x)} ${num(y)}) scale(${s})`); }
  function bevel(d,fill,edge='#8b897e',width=1) {
    return path(d,fill,'#060808',width*2.15,"stroke-linejoin='round'") + path(d,'none',edge,width*.64,"stroke-linejoin='round' opacity='.76' transform='translate(-.28 -.45)'");
  }
  function incision(d,w=1) {
    return path(d,'none','#070909',w*1.6,"stroke-linecap='round'") + path(d,'none','#bbb4a1',w*.55,"opacity='.43' transform='translate(0 .85)' stroke-linecap='round'");
  }

  const gradients = [
    linear('basalt',[[0,'#444540'],[.045,'#2d302e'],[.3,'#212524'],[.68,'#1b1e1e'],[.94,'#111414'],[1,'#292b28']]),
    linear('iron',[[0,'#77766d'],[.055,'#b1aa99'],[.12,'#66665d'],[.24,'#3f4240'],[.55,'#252928'],[.81,'#171a1a'],[.94,'#343734'],[1,'#111313']]),
    linear('blade',[[0,'#121616'],[.16,'#424844'],[.31,'#878a7f'],[.39,'#b4b1a2'],[.43,'#676b65'],[.61,'#373d3b'],[.82,'#1a201f'],[1,'#080b0c']],"x1='0' y1='.12' x2='1' y2='.23'"),
    linear('plate',[[0,'#15191a'],[.17,'#444a48'],[.31,'#767b74'],[.42,'#929287'],[.55,'#454c4a'],[.78,'#282d2c'],[1,'#101414']],"x1='.08' y1='0' x2='.88' y2='.97'"),
    linear('plateDark',[[0,'#555953'],[.25,'#363b39'],[.64,'#1c2121'],[.93,'#101313'],[1,'#41433e']],"x1='.15' y1='0' x2='.9' y2='1'"),
    linear('brass',[[0,'#d0b98b'],[.16,'#a99670'],[.45,'#756247'],[.8,'#443a2a'],[1,'#947c53']]),
    linear('inlay',[[0,'#e1cfaa'],[.35,'#c7b38c'],[.7,'#a5906d'],[1,'#78654a']]),
    linear('progress',[[0,'#ead2a2'],[.2,'#bda06b'],[.58,'#907343'],[.92,'#654c2a'],[1,'#b79b62']]),
    linear('leather',[[0,'#382923'],[.4,'#271b17'],[.8,'#161210'],[1,'#0b0c0c']]),
    linear('cape',[[0,'#4e3028'],[.38,'#35201d'],[.78,'#1c1211'],[1,'#100d0d']]),
    linear('shade',[[0,'#030607',0],[.57,'#030607',.08],[1,'#030607',.76]]),
    radial('stud',[[0,'#d2c9b2'],[.19,'#9b9481'],[.4,'#6e6b60'],[.72,'#393b36'],[1,'#101313']],"cx='.3' cy='.23' r='.8'"),
    radial('socket',[[0,'#202422'],[.65,'#131717'],[.93,'#080a0a'],[1,'#030505']]),
    radial('key',[[0,'#3e4240'],[.56,'#2a2e2d'],[1,'#141817']],"cx='.42' cy='.18' r='.89'"),
    radial('war',[[0,'#5b3026'],[.54,'#3a211d'],[1,'#1a1312']],"cx='.43' cy='.21' r='.88'"),
    radial('arcane',[[0,'#34434a'],[.55,'#232e33'],[1,'#101617']],"cx='.41' cy='.2' r='.89'"),
    radial('hp',[[0,'#d44e32'],[.2,'#b63322'],[.46,'#861d18'],[.69,'#5b0d10'],[.88,'#300609'],[1,'#130407']],"cx='.49' cy='.52' r='.53' fx='.38' fy='.79'"),
    radial('mp',[[0,'#6198ba'],[.2,'#3979a3'],[.46,'#24577e'],[.68,'#163854'],[.87,'#0b2037'],[1,'#040c18']],"cx='.5' cy='.52' r='.53' fx='.38' fy='.79'"),
    radial('void',[[0,'#202829'],[.48,'#12191b'],[.78,'#0b1012'],[1,'#040608']],"cx='.5' cy='.49' r='.53' fx='.34' fy='.25'"),
    radial('glass',[[0,'#020507',0],[.55,'#020507',.015],[.78,'#020507',.15],[.9,'#020507',.39],[.966,'#020507',.76],[1,'#010203',.97]]),
    radial('reflection',[[0,'#e0e9e9',.22],[.48,'#b8c8cb',.095],[1,'#9fb5bd',0]],"cx='.29' cy='.17' r='.53'"),
    linear('glint',[[0,'#dce6e6',.06],[.35,'#e5e9e6',.64],[.58,'#fffdf5',.86],[1,'#dae5e7',0]],"x1='0' y1='0' x2='1' y2='.25'"),
    linear('menHp',[[0,'#e98a60',0],[.18,'#efa17e',.65],[.52,'#ea7957',.93],[.8,'#b24130',.56],[1,'#f3a47b',0]],"x1='0' y1='0' x2='1' y2='0'"),
    linear('menMp',[[0,'#abdcf3',0],[.18,'#acd5e8',.67],[.52,'#9dcbe3',.9],[.8,'#699fc0',.62],[1,'#b0d9ed',0]],"x1='0' y1='0' x2='1' y2='0'")
  ].join('');

  function surfaces() {
    const random=rng(9817);
    let pits='', flecks='';
    for(let i=0;i<145;i++) {
      const x=num(random()*96),y=num(random()*96),r=num(.15+random()*.72);
      pits+=`M${x} ${y}l${r} ${num(-r*.45)} ${num(r*.7)} ${num(r*.8)} ${num(-r*1.1)} ${num(r*.4)}Z`;
      if (i%4===0) flecks+=`M${x} ${num(y+r)}l${num(r*1.4)} ${num(-r*.3)}`;
    }
    return `<filter id='br-rough' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'><feTurbulence type='fractalNoise' baseFrequency='.086 .13' numOctaves='4' stitchTiles='stitch' seed='37'/><feColorMatrix values='0 0 0 0 .02 0 0 0 0 .025 0 0 0 0 .025 2.8 0 0 0 -1.09'/></filter>
    <filter id='br-veins' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'><feTurbulence type='fractalNoise' baseFrequency='.023 .057' numOctaves='4' seed='71' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .02 0 0 0 0 .03 0 0 0 0 .04 2.5 0 0 0 -1.04'/></filter>
    <filter id='br-soft' x='-40%' y='-40%' width='180%' height='180%'><feGaussianBlur stdDeviation='1.25'/></filter>
    <pattern id='br-grain' patternUnits='userSpaceOnUse' width='96' height='96'>${rect(0,0,96,96,'#000','none',0,"filter='url(#br-rough)' opacity='.48'")}${path(pits,'#020404','none',0,"opacity='.59'")}${path(flecks,'none','#c4bca7',.45,"opacity='.32'")}${scratches(43,96,96,22)}</pattern>
    <pattern id='br-wear' patternUnits='userSpaceOnUse' width='79' height='53'>${scratches(783,79,53,64)}</pattern>
    <pattern id='br-mail' patternUnits='userSpaceOnUse' width='7' height='6'>${rect(0,0,7,6,'#101414')}<g fill='none' stroke-width='.85'><path d='M0 1q1.7 4 3.5 0T7 1M-1.75 4q1.75 4 3.5 0t3.5 0 3.5 0' stroke='#080a0b'/><path d='M0 .3q1.7 4 3.5 0T7 .3M-1.75 3.3q1.75 4 3.5 0t3.5 0 3.5 0' stroke='#555a54'/></g></pattern>
    <g id='br-rivet'>${circle(0,.6,3.8,'#050606')}${circle(0,0,3.1,paint('stud'),'#111311',.6)}${path('M-1.8 -.8Q-1.1 -2.2 .6 -2','none','#ded6bd',.65,"opacity='.65'")}</g>`;
  }

  /* A three-quarter sallet, articulated gorget, fluted pauldrons and mail.
     Local origin is the centre of the adjacent glass. The mirrored version
     shares geometry while the individual key-light accents remain separate. */
  function guard() {
    let a='';
    a+=path('M-175 92L-167 5Q-164 -28 -141 -42L-132 -58 -134 -76Q-122 -97 -94 -98L-80 -95 -67 -83 -63 -66 -68 -53 -73 -40Q-45 -30 -34 12L-16 94Z','#040606','#020303',3);
    a+=bevel('M-171 93Q-167 34 -156 -5L-134 -32 -90 -30 -62 7 -44 95Z',paint('cape'),'#5e5147');
    a+=path('M-166 90Q-158 32 -145 5L-147 47 -153 94M-130 1L-122 87 -112 93 -111 13Z','#0e1010','none',0,"opacity='.68'");
    a+=bevel('M-146 -23L-127 -46 -84 -52 -65 -28 -73 14 -129 20Z',paint('mail'),'#525650');
    a+=bevel('M-129 -67Q-131 -86 -112 -94Q-91 -101 -76 -86L-65 -69 -67 -56 -83 -44 -116 -43 -133 -52Z',paint('plate'));
    a+=path('M-128 -66Q-127 -89 -103 -94Q-120 -85 -117 -65L-112 -49 -131 -53Z',paint('plateDark'));
    a+=bevel('M-115 -93Q-101 -101 -89 -96L-74 -85 -65 -70 -72 -72Q-86 -88 -115 -93Z',paint('blade'),'#9a998d',.8);
    a+=path('M-122 -74Q-113 -92 -92 -91M-113 -86L-111 -88 -98 -91','none','#d2d0c0',.85,"opacity='.61'");
    a+=bevel('M-130 -65Q-111 -71 -95 -70L-64 -72 -59 -68 -68 -63 -98 -60 -119 -56 -136 -58Z',paint('iron'),'#9c9c90',.9);
    a+=path('M-112 -61Q-98 -66 -66 -66L-71 -60 -89 -58 -104 -56Z','#030404','#080909',1.2);
    a+=path('M-98 -62L-73 -64 -77 -62 -98 -60Z','#958e7b','none',0,"opacity='.48'");
    a+=bevel('M-109 -56L-91 -58 -70 -60 -64 -54 -75 -38 -89 -32 -107 -41Z',paint('blade'),'#737870',.95);
    a+=path('M-85 -57L-69 -59 -65 -54 -76 -38 -84 -36Z','#151a1a');
    a+=path('M-85 -57L-84 -37M-106 -54L-93 -44 -86 -42','none','#a0a297',.82,"opacity='.65'");
    a+=repeat(5,i=>path(`M${-102+i*4} ${-51+i*.13}l1.5 5`,'none','#0a0d0e',1.55,"stroke-linecap='round'"));
    a+=rivet(-113,-58,.86)+rivet(-125,-59,.48);
    a+=bevel('M-130 -42Q-105 -35 -89 -32L-72 -39 -64 -31Q-80 -15 -102 -18L-134 -28Z',paint('plateDark'));
    a+=bevel('M-137 -31Q-110 -18 -88 -22L-68 -32 -59 -22Q-77 -5 -98 -5L-139 -16Z',paint('iron'));
    a+=incision('M-131 -26Q-98 -10 -72 -25',.8);
    a+=bevel('M-127 -10Q-95 2 -71 -15L-39 18 -33 81 -69 94 -122 88 -142 35Z',paint('plate'));
    a+=path('M-91 4Q-80 32 -78 81L-65 86 -49 63 -61 14 -69 -6Z',paint('plateDark'));
    a+=incision('M-119 -4Q-102 10 -94 35L-88 80M-111 2Q-101 19 -98 42L-94 72M-75 -6Q-61 16 -57 40',1.05);
    a+=bevel('M-166 3Q-162 -22 -142 -26Q-121 -33 -105 -13L-98 5 -118 21 -158 20 -170 14Z',paint('plate'));
    a+=path('M-164 1Q-151 -24 -133 -22L-119 -17Q-141 -17 -151 5Z','#bcb7a3','none',0,"opacity='.18'");
    a+=incision('M-164 7Q-145 -9 -115 -5M-160 11Q-136 -2 -112 0',.75);
    for(let i=0;i<4;i++) {
      const y=13+i*14,x=-168+i*1.3;
      a+=bevel(`M${x} ${y}Q${x+24} ${y+7} ${x+47} ${y-4}L${x+51} ${y+9}Q${x+30} ${y+25} ${x+2} ${y+15}Z`,paint('iron'),'#73776d',.95);
      a+=path(`M${x+3} ${y+3}Q${x+22} ${y+9} ${x+43} ${y-1}`,'none','#cecab7',.7,"opacity='.42'");
      a+=rivet(x+6,y+8,.51)+rivet(x+40,y+6,.45);
    }
    a+=bevel('M-163 72Q-138 78 -118 66L-111 95H-167Z',paint('plateDark'));
    a+=bevel('M-143 92L-109 52 -89 67 -102 94Z',paint('leather'),'#6a5b45');
    a+=incision('M-136 91L-107 59M-129 92L-103 64',.7);
    a+=path('M-170 94L-165 6Q-160 -26 -135 -31L-128 -45 -133 -66Q-128 -91 -109 -94L-91 -96 -75 -85 -66 -71 -64 -53 -73 -40 -60 -30 -40 16 -32 93Z',paint('wear'),'none',0,"opacity='.62'");
    a+=path('M-169 94L-162 25 -124 33 -94 15 -47 31 -32 94Z',paint('shade'));
    a+=rivet(-154,-8,.64)+rivet(-113,4,.65)+rivet(-126,-18,.5);
    return `<g id='br-guard' stroke-linejoin='round'>${a}</g>`;
  }

  /* A concentric forged cradle. The upper and lower claws stop at the edge
     of the 140-unit glass aperture. */
  function cradle() {
    let a=circle(0,2,82,'#040606','#090b0a',2);
    a+=circle(0,0,80,paint('iron'),'#090a0a',1.8);
    a+=circle(0,0,78,'none','#88877b',.9);
    a+=circle(0,0,76,'none','#101313',2.4);
    a+=circle(0,0,74.6,'none','#5a574b',1.2);
    a+=circle(0,0,72.6,'none','#111312',2);
    a+=circle(0,0,71.2,'none','#a09479',.8);
    a+=circle(0,0,75.2,'none',paint('wear'),8.7,"opacity='.82'");
    a+=repeat(48,i=>group(`rotate(${i*7.5})`,path('M0 -77.2V-75.5','none',i%3===0?'#aaa18b':'#090b0b',i%3===0?.85:.64,"opacity='.72'")));
    a+=repeat(8,i=>group(`rotate(${22.5+i*45})`,rivet(0,-76,.57)));
    a+=path('M-68 -40A79 79 0 0 1 -11 -78M17 -77A79 79 0 0 1 53 -58','none','#ddd4bd',.93,"opacity='.52'");
    a+=path('M-50 61A79 79 0 0 0 37 70','none','#0a0b0b',2.4);
    const claw=bevel('M-12 -78L-8 -85 -3 -88 0 -91 3 -88 8 -85 12 -78 6 -73 0 -70 -6 -73Z',paint('blade'),'#86877c',.85)+path('M0 -88V-73L-6 -77 -4 -84Z',paint('brass'))+rivet(0,-80,.59);
    a+=claw+group('rotate(180)',claw);
    return `<g id='br-cradle'>${a}</g>`;
  }

  function orb(key,view,x,y,scale,flip) {
    const id=`d2-${key}-${view}`, clip=`br-${key}-${view}-clip`;
    const hp=key==='hp';
    const men=paint(hp?'menHp':'menMp');
    let b=use('guard',flip?'scale(-1 1)':'');
    b+=use('cradle');
    b+=`<clipPath id='${clip}' clipPathUnits='userSpaceOnUse'><circle r='70'/></clipPath>`;
    b+=`<g clip-path='url(#${clip})'>`;
    b+=circle(0,0,70,paint(key));
    b+=`<g class='d2-swirl'>${rect(-100,-100,200,200,'#000','none',0,"filter='url(#br-veins)' opacity='.34'")}`;
    b+=path('M-68 31Q-39 3 -17 22T33 12Q48 9 67 -1Q42 22 20 24T-24 30Q-45 21 -68 31Z',hp?'#ff8b57':'#9ed0e2','none',0,"opacity='.052'");
    b+='</g>';
    b+=path('M-56 34Q-28 66 8 61Q33 60 49 43Q29 69 -6 67Q-41 64 -56 34Z',hp?'#df6743':'#83bad6','none',0,"opacity='.27' filter='url(#br-soft)'");
    const rand=rng(hp?812:471);
    for(let i=0;i<21;i++) {
      const px=rand()*108-54,py=rand()*98-43,r=.25+rand()*.78;
      b+=circle(px,py,r,hp?'#f8b58c':'#b9dbe6','none',0,`opacity='${num(.09+rand()*.21)}'`);
    }
    /* The HUD writes height 0..140 and translates the meniscus by exactly
       that amount. Opaque empty glass prevents a false residual liquid level. */
    b+=`<rect id='${id}-empty' x='-70' y='-70' width='140' height='0' fill='${paint('void')}'/>`;
    b+=`<g id='${id}-men'>`;
    b+=path('M-70 -70Q-35 -67 0 -68.7T70 -70L70 -67Q28 -65 0 -66.5T-70 -67Z','#030709','none',0,"opacity='.53'");
    b+=path('M-70 -70Q-33 -67.7 0 -68.7T70 -70','none',men,1.35);
    b+=path('M-50 -69.1Q-28 -67.9 -12 -68.4','none','#f8eadd',.65,"opacity='.48'");
    b+='</g>';
    b+=circle(0,0,70,paint('glass'))+circle(0,0,70,paint('reflection'));
    b+=path('M-62 -15Q-55 -46 -28 -58Q-11 -64 8 -60Q-23 -60 -42 -42Q-55 -29 -62 -15Z',paint('glint'),'none',0,"opacity='.57' filter='url(#br-soft)'");
    b+=path('M-57 -29Q-42 -57 -15 -59L-23 -56Q-42 -49 -51 -33Z',paint('glint'),'none',0,"opacity='.71'");
    b+=path('M-46 -40Q-38 -50 -25 -53L-29 -48 -40 -42Z','#e7edeb','none',0,"opacity='.47'");
    b+=path('M-39 -47L-34 -50 -35 -47 -40 -44Z','#fffdf2','none',0,"opacity='.84'");
    b+=path('M-21 -57Q-1 -63 15 -57M-59 -19Q-62 -13 -62 -7','none','#e5ece8',.8,"opacity='.46' stroke-linecap='round'");
    b+=path('M58 16Q54 39 34 51M55 27L51 34','none',hp?'#e7a282':'#a7d1e4',1.1,"opacity='.38' stroke-linecap='round'");
    b+=path('M-34 51Q-9 65 15 59','none',hp?'#e08860':'#8cb8d3',1.1,"opacity='.35'");
    b+=circle(-33,-48,1.05,'#fff9e8','none',0,"opacity='.92'");
    b+='</g>';
    b+=circle(0,0,69.8,'none','#030505',1.45);
    b+=path('M-66 -17A68 68 0 0 1 13 -67','none','#c1c6be',.7,"opacity='.41'");
    return group(`translate(${x} ${y}) scale(${scale})`,b);
  }

  /* Recessed lancets and hand-cut voussoirs on the outer desktop panels. */
  function architecture() {
    let p=rect(0,0,300,195,paint('basalt'))+rect(0,0,300,195,paint('grain'));
    p+=rect(3,3,294,189,'none','#090b0b',5)+rect(6,6,288,183,'none','#565750',.9);
    p+=rect(13,12,270,169,'#101313','#080909',2)+rect(15,14,266,165,'none','#3d403b',1);
    for(let i=0;i<4;i++) {
      const x=22+i*61;
      const arch='M0 142V52Q0 21 25 0Q50 21 50 52V142Z';
      let q=path(arch,paint('socket'),'#050707',7);
      q+=path(arch,'none','#444741',4.2)+path(arch,'none','#171a19',2.4);
      q+=path('M2 141V52Q2 22 25 3Q42 18 47 38','none','#696a60',.85,"opacity='.74'");
      q+=path('M7 140V53Q7 30 25 12Q43 30 43 53V140Z',paint('mail'),'#080a0b',1.8);
      q+=path('M8 140V53Q8 30 25 13Q42 30 42 53V140Z',paint('shade'));
      q+=path('M25 14V140M7 64H43M7 102H43','none','#080909',4.1);
      q+=path('M24 16V140M7 63H43M7 101H43','none','#474b45',1.2);
      q+=path('M25 18L13 47 25 64 37 47Z','none','#111413',4.2);
      q+=path('M25 18L13 47 25 64 37 47Z','none','#5a5c55',1.05);
      q+=rivet(25,63,.58)+rivet(25,101,.58);
      q+=repeat(5,j=>path(`M${-2+j*4.9} ${48-j*8.3}l4 2.8M${52-j*4.9} ${48-j*8.3}l-4 2.8`,'none','#0a0c0c',1.05));
      q+=bevel('M19 0L25 -6 31 0 29 10 25 15 21 10Z',paint('iron'),'#67685f',.78);
      p+=group(`translate(${x} 26)`,q);
    }
    p+=rect(9,8,282,7,paint('iron'),'#090b0b',1);
    p+=rect(9,172,282,10,paint('iron'),'#070909',1.4);
    p+=rect(10,184,280,5,paint('plateDark'),'#0b0d0d',.9);
    p+=rect(0,0,300,195,paint('grain'),'none',0,"opacity='.49'");
    p+=path('M7 3H291M11 173H287','none','#8f8b7b',.65,"opacity='.62'");
    p+=repeat(5,i=>rivet(20+i*62,11,.59)+rivet(20+i*62,177,.6));
    p+=incision('M73 9L75 14 71 20 73 24M185 176L193 180 191 185M8 94L14 99 12 106',.85);
    return `<g id='br-architecture'>${p}</g>`;
  }

  /* Inventory figure uses the two IDs referenced by the existing dialog. */
  function knight() {
    let half='';
    half+=bevel('M81 79Q49 83 40 122L26 302 56 342 99 310V92Z',paint('cape'),'#54443a');
    half+=path('M55 118L34 294 49 319 54 220 70 130Z','#130f0f');
    half+=incision('M51 148L38 285M62 167L54 304',1.2);
    half+=bevel('M100 13Q76 14 75 40L78 62 86 76 100 80Z',paint('blade'));
    half+=path('M100 15Q84 22 83 42M90 19Q80 28 79 39','none','#b8b8ab',1,"opacity='.56'");
    half+=bevel('M75 41L100 35V43L78 49 72 46Z',paint('iron'));
    half+=path('M78 48L100 43V50L81 55Z','#050808');
    half+=bevel('M80 55L100 50V79L87 73Z',paint('plate'));
    half+=repeat(4,i=>path(`M${85+i*3.6} ${56-i*.5}l1.2 8`,'none','#0a0b0b',1.3));
    half+=rivet(79,45,.68);
    half+=path('M84 74H100V105L76 93Z',paint('mail'),'#080a0a',1);
    half+=bevel('M79 79L100 87V101L74 91Z',paint('iron'));
    half+=bevel('M73 93L100 105V215L79 208 65 158Z',paint('plate'));
    half+=incision('M76 105Q94 128 94 163L88 193M73 119Q88 143 85 169',1.1);
    half+=bevel('M72 169L100 185V201L74 191Z',paint('plateDark'));
    half+=bevel('M75 192L100 203V219L76 210Z',paint('iron'));
    half+=bevel('M41 126L62 119 58 193 42 200 36 174Z',paint('mail'));
    half+=bevel('M83 94Q58 75 39 95L30 119 39 130 72 118Z',paint('plate'));
    half+=incision('M36 116Q50 97 73 101M40 121Q55 106 71 108',1.1);
    half+=repeat(3,i=>bevel(`M${35+i} ${124+i*10}L${68-i*2} ${116+i*10}L${65-i*2} ${130+i*10}L${36+i} ${138+i*10}Z`,paint('iron'),'#77796e',.9));
    half+=rivet(40,127,.56)+rivet(48,99,.58)+rivet(61,131,.51);
    half+=bevel('M39 154L60 148 58 185 44 193Z',paint('blade'));
    half+=bevel('M38 182L54 179 65 193 53 207 37 200 32 192Z',paint('plate'));
    half+=rivet(43,192,.87);
    half+=bevel('M39 202L59 198 65 247 47 256Z',paint('blade'));
    half+=incision('M45 208L52 245M49 207L57 241',.77);
    half+=bevel('M43 248L65 242 68 258 48 267Z',paint('iron'));
    half+=bevel('M48 264L66 257 69 277 62 291 49 287 44 275Z',paint('plateDark'));
    half+=repeat(4,i=>incision(`M${49+i*4} 269l2 14`,.8));
    half+=bevel('M74 210L100 216V229L72 224Z',paint('leather'),'#66543e');
    half+=bevel('M91 214H100V228H91Z',paint('brass'),'#aa956d',.85);
    half+=path('M74 226H100V295L64 275Z',paint('mail'),'#0b0c0b',1);
    half+=repeat(4,i=>bevel(`M${73-i*2} ${225+i*12}L100 ${229+i*12}V${244+i*12}L${70-i*2} ${239+i*12}Z`,paint('iron'),'#74766b',.9));
    half+=bevel('M69 277L98 283 96 343 76 350 65 324Z',paint('blade'));
    half+=incision('M75 288L79 334M82 287L85 333',.9);
    half+=bevel('M67 341L85 335 98 345 96 363 80 372 66 361 61 351Z',paint('plate'));
    half+=rivet(72,351,.76);
    half+=bevel('M70 366L95 364 94 427 74 434 66 410Z',paint('blade'));
    half+=incision('M72 374L78 423M79 378L83 422',.88);
    half+=bevel('M72 426L94 424 99 448 94 460H54L52 451 63 443Z',paint('plateDark'));
    half+=repeat(3,i=>incision(`M${62+i*6} ${446-i*4}l16 5`,.88));
    half+=path('M55 456H96V461H54Z','#0b0d0c');
    return `<linearGradient id='d2steel' href='#br-plate'/><symbol id='d2-knight' viewBox='0 0 200 470'><g stroke-linejoin='round'><g id='br-knight-half'>${half}</g>${use('knight-half','translate(200 0) scale(-1 1)')}${path('M100 16V38M100 52V76M100 108V184','none','#b7b7ab',1,"opacity='.55'")}${path('M95 218H105V225H95Z',paint('brass'),'#080a09',.8)}</g></symbol>`;
  }

  function iconDefinitions() {
    const icons={
      inv:'M4 5L8 3Q12 8 16 3L20 5 22 10 18 12 18 20 12 22 6 20 6 12 2 10Z M7 6L9 11 12 13 15 11 17 6M12 13V20M7 16L12 18 17 16',
      spell:'M2.5 5Q7 3 12 6Q17 3 21.5 5V19Q17 17 12 20Q7 17 2.5 19Z M12 6V20M5.5 8Q8 7 10 9M5.5 11Q8 10 10 12M14 9Q16 7 19 8M14 12Q16 10 19 11',
      save:'M3 9Q3 4 7 4H17Q21 4 21 9V20H3Z M3 10H21M6 5V10M18 5V10M10 9H14V14H10ZM6 13V19M18 13V19',
      new:'M6 3H18Q22 3 20 7H17V18Q17 21 14 21H5Q2 21 3 17H13Q12 21 15 21M6 3Q3 3 4 7H7V17M9 8H15M9 11H14M9 14H13',
      dev:'M12 2L15 5 19 5 19 9 22 12 19 15 19 19 15 19 12 22 9 19 5 19 5 15 2 12 5 9 5 5 9 5Z M12 8A4 4 0 1 0 12 16A4 4 0 1 0 12 8Z',
      luck:'M2 12Q6 5 12 5T22 12Q18 19 12 19T2 12Z M12 8A4 4 0 1 0 12 16A4 4 0 1 0 12 8Z M12 10V14M10 12H14',
      attack:'M20 2L19 7 10 16 7 13 16 4Z M18 5L9 14M5 11L13 19M7 16L3 20 4 21 8 17M3 19L5 21',
      magic:'M13 2L5 13H11L9 22 19 10H13Z M5 3V7M3 5H7M19 16V20M17 18H21'
    };
    return Object.entries(icons).map(([id,d])=>`<g id='br-icon-${id}' fill='none' stroke-linejoin='round' stroke-linecap='round'>${path(d,'none','#050707',2.9,"transform='translate(0 .7)'")}${path(d,'none','currentColor',1.45)}</g>`).join('');
  }

  function panel(x,y,w,h) {
    return group(`translate(${x} ${y})`,
      rect(0,0,w,h,paint('basalt'),'#060808',2)+rect(0,0,w,h,paint('grain'))+
      rect(2,2,w-4,h-4,'none','#51534c',.85)+rect(4,4,w-8,h-8,'none','#0b0d0d',1.15)+
      rect(1,1,w-2,4,paint('iron'),'#060808',.65)+rect(1,h-6,w-2,5,paint('iron'),'#060808',.8)+
      path(`M4 1H${w-4}`,'none','#999588',.7,"opacity='.75'")+
      rivet(7,7,.6)+rivet(w-7,7,.6)+rivet(7,h-8,.6)+rivet(w-7,h-8,.6));
  }
  function well(x,y,w,h) {
    return rect(x,y,w,h,'#070909','#55574e',.95)+rect(x+1.6,y+1.6,w-3.2,h-3.2,paint('socket'),'#020303',1.1)+path(`M${x+2} ${y+h-1}h${w-4}`,'none','#747367',.55,"opacity='.58'");
  }
  function keycap(h,view) {
    const {id,x,y,w,h:height,mode}=h;
    const kind=id==='spell2'?'spell':id;
    const large=['luck','attack','magic','spell2'].includes(id);
    const central=view==='d'&&id==='inv';
    const war=id==='attack', cold=id==='magic';
    const fill=paint(war?'war':cold?'arcane':'key');
    const tint=war?'#e0a184':cold?'#adccda':large?'#d2bf98':'#c6b896';
    const cls=mode==='cb'?'cb-only':mode==='ex'?'ex-only':'';
    let a=rect(0,0,w,height,'#080a0a','#050707',1);
    a+=rect(1,1,w-2,height-2,paint('iron'),'#55564e',.65);
    a+=rect(3,3,w-6,height-6,fill,'#0b0d0d',1.3);
    a+=rect(3.6,3.6,w-7.2,height-7.2,paint('wear'),'none',0,"opacity='.53'");
    a+=path(`M4 ${height-4}V4H${w-4}`,'none',war?'#99604c':cold?'#657e88':'#65665c',.85);
    a+=path(`M4 ${height-4}H${w-4}V4`,'none','#080a0a',1);
    a+=path(`M6 3H${num(w*.32)}M${num(w*.7)} 3H${w-7}`,'none','#b3ad99',.52,"opacity='.67'");
    if(central) {
      a+=bevel('M29 7L48 16V37Q46 48 29 58Q12 48 10 37V16Z',paint('plateDark'),'#91856b');
      a+=path('M29 10V54L15 42 13 18Z',paint('plate'),'none',0,"opacity='.5'");
      a+=rivet(7,7,.67)+rivet(w-7,7,.67)+rivet(7,height-7,.67)+rivet(w-7,height-7,.67);
    } else if(large) {
      a+=path(`M6 12V6H12M${w-12} 6H${w-6}V12M6 ${height-12}V${height-6}H12M${w-12} ${height-6}H${w-6}V${height-12}`,'none',war?'#a56b51':'#80745a',.75);
    }
    const size=central?27:large?Math.min(w,height)*(view==='m'?.49:.52):Math.min(w,height)*.64;
    const iy=central?17:large?(view==='m'?5:7):(height-size)/2;
    a+=use('icon-'+kind,`translate(${num((w-size)/2)} ${num(iy)}) scale(${num(size/24)})`,`color='${tint}'`);
    if(large) {
      const label={luck:'Szerencse',attack:'Kard',magic:'Varázslat',spell2:'Varázskönyv'}[id];
      const compact=view==='d'&&id==='spell2';
      a+=text(w/2,height-6,view==='m'?11:compact?8.2:9.4,'#e4d7bd',label,compact?"textLength='51' lengthAdjust='spacingAndGlyphs'":'');
    }
    return group(`translate(${num(x)} ${num(y)})`,a,cls?`class='${cls}'`:'');
  }
  function belt(view) {
    const slots=source.hot.filter(h=>h.view===view&&/^belt[0-3]$/.test(h.id)).sort((a,b)=>a.x-b.x);
    const first=slots[0],last=slots[slots.length-1];
    const x=first.x-2,y=first.y-2,w=last.x+last.w+2-x,h=first.h+4;
    let a=rect(x,y,w,h,paint('leather'),'#050606',1.35);
    for(const slot of slots) {
      const sx=slot.x,sy=slot.y,sw=slot.w,sh=slot.h;
      a+=rect(sx,sy,sw,sh,paint('iron'),'#090a09',.85);
      a+=rect(sx+1.8,sy+1.8,sw-3.6,sh-3.6,paint('socket'),'#615b49',.75);
      a+=rect(sx+3,sy+3,sw-6,sh-6,paint('grain'),'none',0,"opacity='.65'");
      a+=path(`M${num(sx+3)} ${num(sy+sh-3)}h${num(sw-6)}`,'none','#66604f',.65);
      a+=text(sx+(view==='d'?8:5.7),sy+sh-4,view==='d'?12:8.5,'#aca38d',String(Number(slot.id.slice(-1))+1));
    }
    a+=bevel(`M${num(x+w/2-5)} ${y}L${num(x+w/2)} ${y-4}L${num(x+w/2+5)} ${y}Z`,paint('brass'),'#8f805f',.65);
    return a;
  }
  function controls(view) {
    return source.hot.filter(h=>h.view===view&&h.mode!=='info'&&!/^belt/.test(h.id)).map(h=>keycap(h,view)).join('');
  }
  function statText(view) {
    return view==='d' ? text(572,145.5,11,'#d0bd96','',"id='d2-stats-d' letter-spacing='.55'") : text(195,185,12,'#d0bd96','',"id='d2-stats-m' letter-spacing='.55'");
  }
  function values(view) {
    const mobile=view==='m';
    return ['hp','mp'].map((key,i)=>text(mobile?[94,296][i]:[378,1188][i],mobile?66:106,mobile?14:22,'#f1e8d8','',`id='d2-${key}-${view}-txt' style='paint-order:stroke;stroke-width:${mobile?2.45:3}px'`)).join('');
  }
  function root(view,body) {
    const [w,h]=source.vb[view];
    return `<svg xmlns='http://www.w3.org/2000/svg' class='d2-hud-svg br-art' viewBox='0 0 ${w} ${h}' preserveAspectRatio='xMidYMax meet' aria-hidden='true' focusable='false' pointer-events='none' overflow='hidden'>${body}</svg>`;
  }
  function desktop() {
    let a=rect(0,0,1565,195,'#080b0b');
    a+=rect(0,0,1565,195,paint('grain'),'none',0,"opacity='.36'");
    a+=use('architecture')+use('architecture','translate(1565 0) scale(-1 1)');
    a+=rect(287,176,990,19,paint('basalt'),'#080909',1)+rect(287,176,990,19,paint('grain'));
    a+=panel(440,104,685,91);
    a+=well(454,112,657,11);
    a+=`<rect id='d2-prog' x='456' y='114' width='0' height='7' fill='${paint('progress')}' data-max='653'/>`;
    a+=repeat(9,i=>{
      const x=num(454+(i+1)*65.7);
      return path(`M${x} 112V123`,'none','#111310',1.3)+path(`M${num(x+.8)} 114V121`,'none','#77715e',.54)+path(`M${num(x-2.8)} 111L${x} 107 ${num(x+2.8)} 111Z`,paint('brass'));
    });
    a+=well(458,128,228,60)+well(464,133,216,17)+statText('d');
    a+=orb('hp','d',378,100,1,false)+orb('mp','d',1188,100,1,true);
    a+=controls('d')+belt('d');
    a+=rect(1269,169,283,21,'#080b0b','none',0,"opacity='.86'");
    a+=path('M1273 169H1549','none','#5d5a4d',.8);
    a+=`<text id='d2-title-d' x='1540' y='186' text-anchor='end' font-family='Cinzel, Georgia, serif' font-size='13' font-weight='500' letter-spacing='1.1' fill='#c2b08b' stroke='#060707' stroke-width='2' paint-order='stroke'></text>`;
    return root('d',a+values('d'));
  }
  function mobile() {
    let a=rect(0,0,390,206,'#080b0b')+rect(0,0,390,206,paint('grain'),'none',0,"opacity='.35'");
    a+=panel(0,92,390,114);
    a+=path('M0 91H390M0 97H390','none','#080a0a',1.7);
    a+=path('M0 93H390','none','#77776c',.78);
    a+=orb('hp','m',94,62,.5,false)+orb('mp','m',296,62,.5,true);
    a+=belt('m')+controls('m');
    a+=well(8,164,374,32)+statText('m');
    a+=rivet(16,180,.7)+rivet(374,180,.7);
    return root('m',a+values('m'));
  }

  /* Validate the local artwork contract before publishing the replacement.
     Hot zones, labels, modes and viewBox arrays are shared unchanged. */
  function compatible() {
    const known=new Set(['hp','mp','prog','inv','spell','spell2','save','new','dev','luck','attack','magic','belt0','belt1','belt2','belt3']);
    if(!source.hot.every(h=>known.has(h.id)&&['d','m'].includes(h.view)&&['all','ex','cb','info'].includes(h.mode)&&[h.x,h.y,h.w,h.h].every(Number.isFinite))) return false;
    return ['d','m'].every(view=>['hp','mp','inv','spell','save','new','dev','attack','magic','belt0','belt1','belt2','belt3'].every(id=>source.hot.some(h=>h.view===view&&h.id===id)));
  }
  if(!compatible()) return;
  const defs=`<svg xmlns='http://www.w3.org/2000/svg' width='0' height='0' style='position:absolute;pointer-events:none' aria-hidden='true' focusable='false'><defs>${gradients}${surfaces()}${guard()}${cradle()}${architecture()}${knight()}${iconDefinitions()}</defs></svg>`;
  const d=desktop(),m=mobile();
  const combined=defs+d+m;
  const ids=Array.from(combined.matchAll(/\bid='([^']+)'/g),match=>match[1]);
  if(new Set(ids).size!==ids.length) return;
  const required=['d2-knight','d2steel','d2-prog','d2-title-d','d2-stats-d','d2-stats-m'];
  for(const view of ['d','m']) for(const key of ['hp','mp']) for(const part of ['empty','men','txt']) required.push(`d2-${key}-${view}-${part}`);
  if(!required.every(id=>ids.includes(id))) return;
  const art=Object.assign({},source,{defs,desktop:d,mobile:m});
  Object.defineProperty(art,'__basaltArt',{value:true});
  Object.defineProperty(art,'__originalArt',{value:source});
  window.D2R_ART=art;
})();
