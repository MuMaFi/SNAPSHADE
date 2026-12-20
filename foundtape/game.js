/* ======================================================================
   FOUND TAPE — SUBLEVEL 0   (mobile)
   Spielbare Fassung des Fundstücks: Camcorder, Bänder, Ausgang,
   und etwas, das die Gänge mit dir teilt.

   Aufbau dieser Datei
     1  Einstellungen, Qualität, Zufall
     2  Renderer, Texturen, Materialien
     3  Grundriss, Begehbarkeit, Wegfindung
     4  Aufbau der Halle (Wände, Licht, Requisiten, Fundstücke)
     5  Der nachgebaute Ort aus dem Originalfoto
     6  Die Gestalt
     7  Bild (Fischauge, Band, Nachtsicht) und Anzeige
     8  Ton
     9  Steuerung (Touch, Maus, Tastatur)
    10  Spielablauf
   ====================================================================== */
'use strict';

/* ============================ 1  Grundlagen ============================ */

const PARAMS = new URLSearchParams(location.search);
/* Die Zahl, die am meisten ausmacht, ist die erste. Das Bild wurde in 432
   Zeilen gerechnet und dann auf den Schirm gezogen: daher die weichen,
   treppigen Kanten, nach denen das Ganze aussah wie eine alte Konsole.
   Jetzt wird in voller Höhe gerechnet und bei 'hoch' sogar darüber, was
   beim Herunterrechnen die Kanten glättet — kostenloses Kantenglätten,
   das jede andere Verbesserung erst sichtbar macht.
   Dafür brennen weniger Leuchten gleichzeitig: in einem Durchgang kostet
   jede Lichtquelle jeden Bildpunkt, und vierzehn davon bei voller
   Auflösung wären der falsche Tausch. */
/* Was bis hierher die höchste Stufe war, ist jetzt die mittlere. Darüber
   steht eine, die bewusst mehr verlangt, als ein gewöhnliches Telefon
   hergibt: volle Auflösung mit anderthalbfacher Überabtastung, doppelt
   so viele gerechnete Leuchten, vier davon mit Schatten, Schattenkarten
   in vierfacher Fläche — und die Verdeckungsrechnung, die aus jeder
   Ecke, jeder Fuge und jedem Stuhlbein den Schatten holt, der dort
   tatsächlich hingehört. Wer sie einschaltet, wird gewarnt.
   `anzahl` staffelt, wie viel in der Halle steht: auf der untersten
   Stufe das Nötigste, ganz oben das Doppelte. */
/* chroma: wie viele Abtastungen der Farbtiefpass des Bandes bekommt.
   volum:  wie viele Schritte der Lichtkegel der Lampe durch die Luft
           marschiert. Null heisst: die Luft ist leer, man sieht nur,
           worauf das Licht faellt.
   tex:    Kantenlaenge der gerechneten Texturen. */
const QUALITY = {
  low:   { renderH:540,  ueber:1.0, lights:5,  shadows:false, schatten:0, dust:260,  aniso:4,
           fixtures:0.55, karte:768,  verdeck:false, anzahl:0.55, kabelSchatten:false,
           chroma:5,  volum:0,  tex:512,  saum:2 },
  mid:   { renderH:1080, ueber:1.25, lights:8, shadows:true,  schatten:2, dust:1200, aniso:16,
           fixtures:1.0,  karte:2048, verdeck:false, anzahl:1.0,  kabelSchatten:true,
           chroma:7,  volum:0,  tex:512,  saum:3 },
  ultra: { renderH:1440, ueber:1.5, lights:14, shadows:true,  schatten:4, dust:2600, aniso:16,
           fixtures:1.0,  karte:4096, verdeck:true,  anzahl:2.0,  kabelSchatten:true,
           chroma:11, volum:28, tex:1024, saum:3 }
};
/* Die alte mittlere Stufe gibt es nicht mehr; wer sie gespeichert hat,
   landet auf der neuen mittleren, und wer „hoch" gespeichert hat, auch —
   die oberste muss man jetzt ausdrücklich bestätigen. */
QUALITY.high = QUALITY.mid;
const IS_TOUCH = matchMedia('(hover: none)').matches || 'ontouchstart' in window;

const CFG = {
  seed:       +(PARAMS.get('seed') || (Math.random()*1e9|0)),
  grid:       20,
  cell:       4.2,
  wallH:      3.2,
  eye:        1.62,
  radius:     0.40,

  walk:       2.35,
  sprint:     4.65,
  staminaMax: 6.0,
  staminaRegen: 0.95,
  staminaFrei: 0.33,  // so voll muss der Balken sein, um wieder rennen zu dürfen

  tapes:      6,
  batteries:  5,

  monWalk:    1.45,   // streift umher
  monHunt:    3.35,   // jagt (langsamer als Sprint, schneller als Gehen)
  monCatch:   1.15,
  dirMin:     12,
  dirRnd:     8,
  verlier:    6.5,
  steigerung: 0.075,
  monSight:   26,
  monCone:    Math.cos(1.28),   // ~147° Sichtfeld

  drainIdle:  0.030,  // Akku %/s
  drainLampe: 0.085,  // die Lampe kostet ständig etwas, die Nachtsicht mehr
  drainNv:    0.62,
  batteryGain: 26,

  exposure:   0.55,
  lightPower: 26,
  fog:        0.055,
  vhs:        0.42,
  yellow:     PARAMS.has('yellow') ? +PARAMS.get('yellow') : 1.0,   // Gelbstich, 0 = aus, 1 = voll
  lens:       0.95   // Kruemmung der Linse; Fischauge, nicht Lupe
};

let quality = QUALITY[localStorage.getItem('ft_q') || 'mid'] || QUALITY.mid;

/* Schwierigkeitsgrade. Die Etage wird immer mit der größten Zahl an Fundstücken
   gebaut; überzählige werden beim Start abgeschaltet. So lässt sich der Grad
   noch im Menü wechseln, ohne alles neu zu erzeugen. */
const MAXTAPES = 8, MAXBATT = 7, MAXMANDEL = 3;
const DIFFS = {
  baby: {
    tapes:4, batts:6, hunt:2.75, sight:18, cone:Math.cos(1.00), fang:1.00,
    stamina:8.0, regen:1.30, drainNv:0.45, dirMin:20, dirRnd:12, verlier:4.5, steigerung:0.03
  },
  normal: {
    tapes:6, batts:5, hunt:3.35, sight:26, cone:Math.cos(1.28), fang:1.15,
    stamina:6.0, regen:0.95, drainNv:0.62, dirMin:12, dirRnd:8,  verlier:6.5, steigerung:0.075
  },
  extreme: {
    tapes:8, batts:4, hunt:3.95, sight:34, cone:Math.cos(1.55), fang:1.35,
    stamina:4.5, regen:0.70, drainNv:0.85, dirMin:7,  dirRnd:5,  verlier:9.0, steigerung:0.11
  }
};
let diffKey = localStorage.getItem('ft_diff') || 'normal';
if(!DIFFS[diffKey]) diffKey = 'normal';

/* Zufall mit Seed — dasselbe Band ergibt dieselbe Etage */
function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a);
  t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
let rnd = mulberry32(CFG.seed);
const ri = n => (rnd()*n)|0;
const pick = arr => arr[ri(arr.length)];
const clamp = (v,a,b) => v<a?a:(v>b?b:v);
const lerp = (a,b,t) => a+(b-a)*t;

const $ = id => document.getElementById(id);

/* Dateipfade laufen über diese Stelle. In der Einzeldatei-Fassung liegt in
   window.FT_ASSETS für jeden Pfad der eingebettete Inhalt. */
const A = u => (window.FT_ASSETS && window.FT_ASSETS[u]) || u;

/* Die Folgeebenen liegen als eigene Ordner neben dieser Seite. In der
   Einzeldatei-Fassung gibt es die nicht — dort bleiben sie zu. */
const EBENEN_DA = !window.FT_EINZELDATEI;

/* ====================== 2  Renderer und Material ====================== */

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias:false, powerPreference:'high-performance' });
renderer.setPixelRatio(1);
renderer.outputEncoding = THREE.sRGBEncoding;
/* Licht soll sich wie Licht verhalten. Ohne das hier rechnet three mit
   einem linearen Abfall bis zur eingestellten Reichweite — daraus wird ein
   Fleck mit Rand, kein Licht. Damit fällt es mit dem Quadrat der
   Entfernung ab: nah sehr hell, dann schnell weniger, und weit draußen
   immer noch ein Rest, der den Raum lesbar hält. Die Stärken stehen
   danach in Watt und Candela, nicht mehr in Hausnummern. */
renderer.physicallyCorrectLights = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = CFG.exposure;
renderer.shadowMap.enabled = quality.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
/* Die Tiefe läuft ins kalte Schwarz, nicht ins warme. Mit einem warmen
   Nebelton bleibt auch die Ferne gelb, und dann steht das Licht der
   Lampe gegen nichts mehr — der ganze Gegensatz, aus dem Nacht gemacht
   ist, fällt weg. */
const FOGCOL = 0x04050a;
scene.fog = new THREE.FogExp2(FOGCOL, CFG.fog);
scene.background = new THREE.Color(FOGCOL);

/* ---------- Umgebungslicht aus einem Raum ----------
   Das Entscheidende für Materialien. Bis hierher kam das Streulicht aus
   einer Himmelshalbkugel: eine einzige Farbe von oben, eine von unten,
   überall gleich. Damit sieht jede Oberfläche aus wie Papier — sie hat
   keine Auskunft darüber, was um sie herum steht, also kann sie auch
   nichts davon zurückwerfen, und genau dieses Zurückwerfen unterscheidet
   eine Fläche im Rechner von einer im Raum.
   Hier steht stattdessen ein winziger Raum als Umgebung: helle Decke mit
   zwei Leuchtfeldern, mittlere Wände, dunkler Boden. Daraus rechnet
   three eine Umgebungskarte, und jedes Material liest ab, was aus jeder
   Richtung kommt. Kostet einmal beim Start und danach nichts. */
{
  const u = new THREE.Scene();
  const flaeche = (b,h,t, x,y,z, farbe) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b,h,t),
      new THREE.MeshBasicMaterial({ color:farbe, side:THREE.BackSide }));
    m.position.set(x,y,z); u.add(m);
  };
  const leuchte = (b,t, x,y,z, farbe) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b,t),
      new THREE.MeshBasicMaterial({ color:farbe }));
    m.rotation.x = Math.PI/2; m.position.set(x,y,z); u.add(m);
  };
  /* Der Kasten ist von innen zu sehen, deshalb BackSide. Die Werte sind
     die eines Flurs mit Rasterdecke: oben hell, unten Teppich. */
  flaeche(12, 6, 12, 0, 0, 0, 0x14130f);
  // Decke und Boden getrennt, damit oben und unten verschieden hell sind
  const deckel = new THREE.Mesh(new THREE.PlaneGeometry(12,12),
    new THREE.MeshBasicMaterial({ color:0x3a382f }));
  deckel.rotation.x = Math.PI/2; deckel.position.y = 2.9; u.add(deckel);
  const grund = new THREE.Mesh(new THREE.PlaneGeometry(12,12),
    new THREE.MeshBasicMaterial({ color:0x0a0907 }));
  grund.rotation.x = -Math.PI/2; grund.position.y = -2.9; u.add(grund);
  leuchte(3.2, 3.2, -2.4, 2.86, -1.6, 0xb9b09a);
  leuchte(3.2, 3.2,  2.6, 2.86,  2.2, 0xb9b09a);
  const pm = new THREE.PMREMGenerator(renderer);
  pm.compileEquirectangularShader();
  scene.environment = pm.fromScene(u, 0.03).texture;
  pm.dispose();
  u.traverse(o => { if(o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
}

/* Das Objektiv ist ein Weitwinkel, und ein Weitwinkel kruemmt. Die
   Linse unten im Bandlauf zieht die Mitte auseinander und staucht den
   Rand; waere das Sichtfeld dabei so eng wie vorher, saehe man nach der
   Kruemmung deutlich weniger als zuvor. Also faengt die Kamera weiter
   an, und was das Fischauge am Rand wegnimmt, war vorher gar nicht da. */
const SICHT = 86;
const camera = new THREE.PerspectiveCamera(SICHT, 16/9, 0.06, 200);
camera.rotation.order = 'YXZ';

const ANISO = Math.min(quality.aniso, renderer.capabilities.getMaxAnisotropy());
/* Kantenlaenge der gerechneten Texturen. Auf der obersten Stufe doppelt
   so gross: aus einem halben Meter Abstand ist das der Unterschied
   zwischen einer Tapete und einem Verlauf. */
const TEX = quality.tex;

const loadMgr = new THREE.LoadingManager();
const texLoader = new THREE.TextureLoader(loadMgr);

function cv(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; }
function grain(ctx,w,h,amt){
  const im=ctx.getImageData(0,0,w,h), d=im.data;
  for(let i=0;i<d.length;i+=4){ const n=(Math.random()-0.5)*amt; d[i]+=n; d[i+1]+=n; d[i+2]+=n*0.8; }
  ctx.putImageData(im,0,0);
}
function blobs(ctx,w,h,n,col,r0,r1){
  for(let i=0;i<n;i++){
    const x=Math.random()*w, y=Math.random()*h, r=r0+Math.random()*(r1-r0);
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,col); g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,r,0,7); ctx.fill();
  }
}
function fromCanvas(c,rx,ry){
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry);
  t.encoding=THREE.sRGBEncoding; t.anisotropy=ANISO;
  return t;
}
function fromFile(url,rx,ry){
  const t=texLoader.load(url);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry);
  t.encoding=THREE.sRGBEncoding; t.anisotropy=ANISO;
  return t;
}

// Deckenplatten mit sichtbarem Raster
function ceilTex(){
  const s=512, c=cv(s,s), x=c.getContext('2d');
  x.fillStyle='#cfc9a8'; x.fillRect(0,0,s,s);
  for(let i=0;i<2200;i++){
    x.fillStyle='rgba('+(150+Math.random()*60|0)+','+(146+Math.random()*55|0)+',120,.10)';
    x.fillRect(Math.random()*s,Math.random()*s,3,2);
  }
  /* Keine Kleckse mehr. Zehn davon auf einer Kachel, die sich zwanzigmal
     wiederholt, ergeben ein Muster — und ein Muster sieht man sofort.
     Eine Rasterdecke ist ohnehin langweilig; das ist ihre ganze Wirkung. */
  x.strokeStyle='rgba(96,90,64,.62)'; x.lineWidth=4; x.strokeRect(0,0,s,s);
  x.beginPath(); x.moveTo(s/2,0); x.lineTo(s/2,s); x.moveTo(0,s/2); x.lineTo(s,s/2); x.stroke();
  x.strokeStyle='rgba(236,232,210,.42)'; x.lineWidth=2;
  x.beginPath(); x.moveTo(s/2+2.5,0); x.lineTo(s/2+2.5,s); x.moveTo(0,s/2+2.5); x.lineTo(s,s/2+2.5); x.stroke();
  grain(x,s,s,9);
  return c;
}
function ventTex(){
  const w=128,h=64,c=cv(w,h),x=c.getContext('2d');
  x.fillStyle='#1c1a13'; x.fillRect(0,0,w,h);
  x.fillStyle='#4a463a';
  for(let i=4;i<h-3;i+=6) x.fillRect(4,i,w-8,3);
  grain(x,w,h,20);
  return c;
}
function slatTex(){
  const w=256,h=256,c=cv(w,h),x=c.getContext('2d');
  x.fillStyle='#d9d2b0'; x.fillRect(0,0,w,h);
  for(let i=0;i<w;i+=7){
    x.fillStyle='rgba(120,112,80,0.28)'; x.fillRect(i,0,2,h);
    x.fillStyle='rgba(255,250,225,0.30)'; x.fillRect(i+3,0,2,h);
  }
  grain(x,w,h,14);
  return c;
}
function stainAlpha(){
  const s=192, c=cv(s,s), x=c.getContext('2d');
  x.fillStyle='#000'; x.fillRect(0,0,s,s);
  x.globalCompositeOperation='lighter';
  for(let i=0;i<14;i++){
    const px=s/2+(Math.random()-0.5)*s*0.34, py=s/2+(Math.random()-0.5)*s*0.34;
    const r=s*(0.16+Math.random()*0.2);
    const g=x.createRadialGradient(px,py,0,px,py,r);
    g.addColorStop(0,'rgba(255,255,255,0.55)');
    g.addColorStop(0.55,'rgba(255,255,255,0.28)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle=g; x.beginPath(); x.arc(px,py,r,0,7); x.fill();
  }
  return c;
}
/* Wasserlaeufer. Irgendwo oben ist etwas undicht, und was herunterlaeuft,
   nimmt den Staub der Wand mit. Oben tritt es aus einem breiten dunklen
   Saum aus, nach unten faechert es auf und wird blasser — daran erkennt
   das Auge, dass die Spur von oben kommt und nicht gemalt wurde. */
function laeuferAlpha(){
  const w=96, h=256, c=cv(w,h), x=c.getContext('2d');
  x.fillStyle='#000'; x.fillRect(0,0,w,h);
  x.globalCompositeOperation='lighter';
  x.lineCap='round';
  const g = x.createLinearGradient(0,0,0,h);
  g.addColorStop(0,   'rgba(255,255,255,0.60)');
  g.addColorStop(0.45,'rgba(255,255,255,0.32)');
  g.addColorStop(1,   'rgba(255,255,255,0)');
  for(let i=0, n=3+Math.floor(Math.random()*4); i<n; i++){
    let px = w*(0.25 + Math.random()*0.5);
    x.beginPath(); x.moveTo(px, 0);
    /* Ein Rinnsal laeuft nicht gerade: es sucht sich den Weg. */
    for(let y=0; y<h; y+=10){ px += (Math.random()-0.5)*2.8; x.lineTo(px, y); }
    x.strokeStyle = g; x.lineWidth = 2 + Math.random()*7; x.stroke();
  }
  const g2 = x.createLinearGradient(0,0,0,h*0.17);
  g2.addColorStop(0,'rgba(255,255,255,0.40)');
  g2.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle = g2; x.fillRect(0,0,w,h*0.17);
  return c;
}
/* Der Saum am Wandfuss: was vom Teppich hochzieht, und was tausend
   Schuhspitzen hinterlassen haben. Unten dicht, nach oben aus — und
   oben unregelmaessig, denn ein Saum, der ueberall gleich hoch ist,
   ist eine Leiste und kein Schmutz. */
function saumAlpha(){
  const w=256, h=64, c=cv(w,h), x=c.getContext('2d');
  const g = x.createLinearGradient(0,h,0,0);
  g.addColorStop(0,   'rgba(255,255,255,0.78)');
  g.addColorStop(0.35,'rgba(255,255,255,0.30)');
  g.addColorStop(1,   'rgba(255,255,255,0)');
  x.fillStyle='#000'; x.fillRect(0,0,w,h);
  x.fillStyle=g; x.fillRect(0,0,w,h);
  x.globalCompositeOperation='destination-out';
  for(let i=0;i<44;i++){
    const px=Math.random()*w, r=5+Math.random()*24;
    const gg=x.createRadialGradient(px,0,0,px,0,r);
    gg.addColorStop(0,'rgba(0,0,0,0.95)'); gg.addColorStop(1,'rgba(0,0,0,0)');
    x.fillStyle=gg; x.beginPath(); x.arc(px,0,r,0,7); x.fill();
  }
  return c;
}
/* Die dunkle Kante, wo der Boden an die Wand stoesst. Dort kommt kaum
   Licht hin, dort sammelt sich der Staub, und dort ist nie jemand
   gelaufen — in jedem Innenraum ist das die dunkelste Linie im Bild.
   Die Maske ist zur Mitte hin dicht und zu beiden Raendern aus: so
   liegt der Streifen mittig ueber der Wandlinie, egal von welcher
   Seite man kommt, und die Haelfte, die im Mauerwerk steckt, sieht
   ohnehin niemand. */
function kantenAlpha(){
  const w=64, h=128, c=cv(w,h), x=c.getContext('2d');
  x.fillStyle='#000'; x.fillRect(0,0,w,h);
  const g = x.createLinearGradient(0,0,0,h);
  g.addColorStop(0,    'rgba(255,255,255,0)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.52)');
  g.addColorStop(0.5,  'rgba(255,255,255,0.72)');
  g.addColorStop(0.58, 'rgba(255,255,255,0.52)');
  g.addColorStop(1,    'rgba(255,255,255,0)');
  x.fillStyle=g; x.fillRect(0,0,w,h);
  /* Nicht ueberall gleich: sonst ist es eine Leiste. */
  x.globalCompositeOperation='destination-out';
  for(let i=0;i<22;i++){
    const px=Math.random()*w, py=h/2+(Math.random()-0.5)*h*0.5, r=5+Math.random()*16;
    const gg=x.createRadialGradient(px,py,0,px,py,r);
    gg.addColorStop(0,'rgba(0,0,0,0.85)'); gg.addColorStop(1,'rgba(0,0,0,0)');
    x.fillStyle=gg; x.beginPath(); x.arc(px,py,r,0,7); x.fill();
  }
  return c;
}
function labelTex(){
  const w=256,h=160,c=cv(w,h),x=c.getContext('2d');
  x.fillStyle='#141210'; x.fillRect(0,0,w,h);
  x.fillStyle='#cfc6a4'; x.fillRect(16,18,w-32,64);
  x.fillStyle='#1a1712'; x.font='bold 26px "Courier New",monospace';
  x.fillText('SUBLEVEL 0', 26, 58);
  x.fillStyle='#2a2620'; x.fillRect(16,96,w-32,44);
  x.fillStyle='#8a8266'; x.font='16px "Courier New",monospace';
  x.fillText('VHS · SP · 120', 26, 126);
  grain(x,w,h,10);
  return c;
}

/* Die Wand eines Schachts. Aus Gehhoehe sieht man von einem Loch nur
   den obersten Meter — tiefer verdeckt die eigene Lochkante alles.
   Ueber Helligkeit ist in diesem einen Meter keine Tiefe zu zeigen;
   ueber Struktur schon. Also Schalungsfugen, alle siebzig Zentimeter
   eine: drei davon im Blick, perspektivisch zusammenlaufend, und man
   sieht sofort, dass es hinuntergeht und nicht bloss hinein. */
function schachtTex(){
  const w=64,h=256,c=cv(w,h),x=c.getContext('2d');
  x.fillStyle='#8e887b'; x.fillRect(0,0,w,h);
  for(let i=0;i<4;i++){
    const y = i*64;
    x.fillStyle='#4a453c'; x.fillRect(0, y, w, 3);        // die Fuge selbst
    x.fillStyle='#a49c8c'; x.fillRect(0, y+3, w, 2);      // die Kante darunter faengt Licht
    x.fillStyle='#6f6a5e'; x.fillRect(0, y+54, w, 10);    // und darueber liegt sie im Schatten
  }
  grain(x,w,h,14);
  return c;
}

/* Das Etikett einer Flasche Almond Water. Es wickelt sich einmal um den
   Zylinder, also steht die Schrift zweimal darauf — sonst sieht man von
   der falschen Seite nur weisses Plastik. Grau, nuechtern, mit der
   Objektnummer: so steht es in den Akten. */
function mandelTex(){
  const w=512,h=128,c=cv(w,h),x=c.getContext('2d');
  /* Dunkelgrau auf hellem Plastik. Hell auf hell verschwindet im
     Lampenkegel — und der Kegel ist genau der Ort, an dem man die
     Flasche finden soll. */
  x.fillStyle='#43443e'; x.fillRect(0,0,w,h);
  x.fillStyle='#2d2e2a'; x.fillRect(0,0,w,12); x.fillRect(0,h-12,w,12);
  for(let k=0;k<2;k++){
    const ox = k*256;
    x.fillStyle='#ddddd2'; x.font='bold 32px "Courier New",monospace';
    x.fillText('ALMOND', ox+20, 56);
    x.fillText('WATER',  ox+20, 90);
    x.fillStyle='#9a9b8e'; x.font='15px "Courier New",monospace';
    x.fillText('OBJECT 1', ox+152, 90);
    x.fillStyle='#8d8878'; x.fillRect(ox+152, 36, 86, 3);
  }
  grain(x,w,h,8);
  return c;
}

const CS = CFG.cell, G = CFG.grid, WH = CFG.wallH, SPAN = G*CS;

const ceilMap  = fromCanvas(ceilTex(), G, G);
/* ---------- Oberflächen ----------
   Bis hierher waren alle Oberflächen gezeichnet: eine Leinwand, ein paar
   Kleckse, fertig. Das sieht man. Jetzt liegen echte Aufnahmen darunter —
   Rasterdecke, Teppich und Tapete, jeweils mit Normalen und Rauheit, also
   mit der Auskunft, wie die Oberfläche auf Licht reagiert. Erst dadurch
   arbeitet streifendes Licht die Struktur heraus, statt sie abzubilden.
   Das Material ist gemeinfrei (ambientCG, CC0).
   Ein Satz sind drei Karten, die sich dasselbe Raster teilen. */
/* ---------- Rauhfaser ----------
   Eine Aufnahme gibt die Farbe, aber die Unebenheit, auf die es im
   Streiflicht ankommt, ist darin zu fein. Deshalb wird sie hier gerechnet:
   ein Feld aus kurzen Fasern, heller und dunkler durcheinander, daraus
   über die Steigung eine Normalenkarte. Genau das macht Rauhfaser aus —
   man sieht sie erst, wenn Licht flach darüber streicht, und dann sofort.
   Über die Kante hinaus gezeichnet und gekachelt wiederholt, damit keine
   Naht entsteht. */
function faserFeld(s, fasern, laenge, deckung){
  const c = cv(s,s), x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0,0,s,s);
  x.lineCap = 'round';
  /* Alles, was in Bildpunkten gemessen wird, waechst mit der Kante mit.
     Sonst ist dieselbe Tapete auf einer groesseren Karte eine andere
     Tapete: halb so grobe Fasern, doppelt so viele davon. Gemeint ist
     aber dieselbe Wand, nur genauer aufgeloest. */
  const ts = s/512;
  for(let i=0;i<fasern;i++){
    const px = Math.random()*s, py = Math.random()*s;
    const a = Math.random()*Math.PI*2;
    const l = laenge*(0.45 + Math.random());
    const hell = Math.random() < 0.5;
    x.strokeStyle = (hell ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + deckung + ')';
    x.lineWidth = (0.8 + Math.random()*1.4) * ts;
    for(const [ox,oy] of [[0,0],[s,0],[-s,0],[0,s],[0,-s]]){
      x.beginPath();
      x.moveTo(px+ox, py+oy);
      x.lineTo(px+ox + Math.cos(a)*l, py+oy + Math.sin(a)*l);
      x.stroke();
    }
  }
  return c;
}
function normalAus(hoehe, staerke){
  const s = hoehe.width;
  const q = hoehe.getContext('2d').getImageData(0,0,s,s).data;
  const z = cv(s,s), zx = z.getContext('2d');
  const bild = zx.createImageData(s,s);
  const h = (i,j) => q[((((j%s)+s)%s)*s + (((i%s)+s)%s))*4] / 255;
  for(let j=0;j<s;j++) for(let i=0;i<s;i++){
    const dx = (h(i+1,j) - h(i-1,j)) * staerke;
    const dy = (h(i,j+1) - h(i,j-1)) * staerke;
    const nx = -dx, ny = -dy;
    const l = Math.sqrt(nx*nx + ny*ny + 1);
    const k = (j*s+i)*4;
    bild.data[k]   = (nx/l*0.5 + 0.5)*255;
    bild.data[k+1] = (ny/l*0.5 + 0.5)*255;
    bild.data[k+2] = (1/l*0.5 + 0.5)*255;
    bild.data[k+3] = 255;
  }
  zx.putImageData(bild, 0, 0);
  return z;
}
/* s ist hier immer die Kantenlaenge des Entwurfs (512). Was die Stufe
   daraus macht, entscheidet TEX: Faserzahl im Quadrat, Laenge und
   Praegung linear — dann ist es dieselbe Wand, nur genauer. */
function faserNormal(s, fasern, laenge, deckung, staerke, rx, ry){
  const k = TEX/s;
  s = TEX; fasern = Math.round(fasern*k*k); laenge *= k; staerke *= k;
  const t = new THREE.CanvasTexture(normalAus(faserFeld(s, fasern, laenge, deckung), staerke));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.encoding = THREE.LinearEncoding;      // Normalen sind keine Farben
  t.anisotropy = ANISO;
  return t;
}

function satz(name, rx, ry){
  const f = n => fromFile(A('assets/tex/' + name + '_' + n + '.jpg'), rx, ry);
  const farbe = f('color'), normal = f('normal'), rauheit = f('rough');
  normal.encoding = THREE.LinearEncoding;      // Normalen sind keine Farben
  rauheit.encoding = THREE.LinearEncoding;
  return { farbe, normal, rauheit };
}
/* Eine Deckenplatte misst hier 2,10 m — eine Kachel der Aufnahme ist
   genau eine Platte. Damit sitzt das Raster der Textur auf dem Raster der
   Geometrie, ohne dass irgendwo etwas nachgerechnet werden muss. */
/* ---------- Die Deckenplatte ----------
   Die Aufnahme, die hier lag, brachte ihr eigenes Fugenkreuz mit. Seit
   das Raster als Körper an der Decke hängt, standen beide Raster
   übereinander: das echte an den Schienen, das gemalte quer durch jede
   Platte hindurch — ein schwarzes Pluszeichen in jedem Feld. Zwei
   Raster sind eins zu viel, und das gemalte ist das falsche.
   Deshalb kommt die Platte jetzt von hier: eine Mineralfaserplatte, wie
   sie in solchen Decken liegt. Was man von ihr sieht, sind die
   Nadelstiche — tausende kleine Löcher, die den Schall schlucken — und
   eine schwache Wolkigkeit vom Pressen. Keine Fuge, nirgends: die macht
   die Schiene. */
function plattenFeld(s){
  const c = cv(s,s), x = c.getContext('2d');
  x.fillStyle = '#e9e7df'; x.fillRect(0,0,s,s);
  /* Wolkig gepresst: weiche Flecken, kaum zu sehen, aber sie nehmen der
     Fläche das Papierne. */
  for(let i=0;i<70;i++){
    const px=Math.random()*s, py=Math.random()*s, r=s*(0.04+Math.random()*0.16);
    const g = x.createRadialGradient(px,py,0,px,py,r);
    const d = Math.random()<0.5 ? '0,0,0,' : '255,255,255,';
    g.addColorStop(0,'rgba('+d+(0.03+Math.random()*0.05)+')');
    g.addColorStop(1,'rgba('+d+'0)');
    x.fillStyle=g; x.beginPath(); x.arc(px,py,r,0,6.2832); x.fill();
  }
  /* Die Nadelstiche. Unregelmäßig gesetzt, verschieden tief — gerastert
     wie Druckpunkte sähen sie nach Stoff aus, nicht nach Platte.
     Und blass: ein Nadelstich ist ein Loch von einem Millimeter in einer
     weißen Platte. Von unten sieht man davon einen Hauch. Stand er zu
     dunkel da, lag an der Decke Schotter. */
  const ts = s/512;
  for(let i=0, n=Math.round(9000*ts*ts); i<n; i++){
    const px=Math.random()*s, py=Math.random()*s;
    const r = (0.6 + Math.random()*1.1) * ts;
    x.fillStyle = 'rgba(176,172,163,' + (0.10 + Math.random()*0.20) + ')';
    x.beginPath(); x.arc(px,py,r,0,6.2832); x.fill();
  }
  return c;
}
const DECKE = (() => {
  const s = TEX, feld = plattenFeld(s);
  /* Vier Platten je Kachel: so sind die Stiche klein genug, dass man
     einzelne erst erkennt, wenn man darunter steht. */
  const r = SPAN/(CS/2) / 2;
  const farbe = fromCanvas(feld, r, r);
  const normal = new THREE.CanvasTexture(normalAus(feld, 1.1*(s/512)));
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(r, r); normal.encoding = THREE.LinearEncoding;
  normal.anisotropy = ANISO;
  /* Mineralfaser spiegelt nichts: durchweg stumpf. */
  return { farbe, normal, rauheit: null };
})();
/* Die Kacheln waren beide gut anderthalb Meter groß. Das ist der Grund,
   warum die Wand aus einem halben Meter Abstand wie Rinde aussah und der
   Teppich wie Filz: alles, was in Wirklichkeit zwei Millimeter misst, war
   um das Hundertfache aufgeblasen. Eine Tapetenbahn ist einen halben
   Meter breit, eine Teppichschlinge noch viel kleiner. */
const WAND  = satz('wand', 6.0, 4.3);        // gut siebzig Zentimeter je Kachel
const BODEN = satz('boden', G*8, G*8);       // gut fünfzig
const wallMap  = WAND.farbe;
/* ---------- Holz ----------
   Eine Tischplatte aus einer einzigen Farbe ist das, woran man ein
   Spielmodell erkennt. Holz hat eine Richtung: die Jahresringe laufen
   quer über die Platte, und weil ein Stamm nicht rund gewachsen ist,
   laufen sie nicht gerade, sondern wellig. Dazwischen liegen die Poren
   als feine Striche in Faserrichtung. Beides wird hier gezeichnet statt
   geladen: so kachelt es nahtlos, und es kostet keine Datei.
   Der dunkle Teil eines Rings ist das Spätholz — schmal und scharf
   begrenzt —, der helle das Frühholz, breit und weich auslaufend.
   Genau diese Unsymmetrie ist das, was Holz aussehen lässt wie Holz. */
function holzFeld(s, dunkel){
  const c = cv(s, s), x = c.getContext('2d');
  const bild = x.createImageData(s, s);
  /* Sechsundzwanzig Ringe auf achtzig Zentimeter: so dicht stehen sie
     in einem Brett. Mit elf sah die Platte aus wie Wasser, nicht wie
     Holz — und die Wellung war ebenso um ein Vielfaches zu stark. Ein
     Brett ist aus einem Stamm gesägt, der krumm gewachsen ist, aber
     nicht geschlängelt. */
  const RINGE = 26;                 // ganzzahlig, damit die Kachel aufgeht
  for(let j=0;j<s;j++) for(let i=0;i<s;i++){
    const u = i/s, v = j/s;
    const kruemm = Math.sin(u*Math.PI*2)*0.13 + Math.sin(u*Math.PI*4 + 1.3)*0.055
                 + Math.sin(u*Math.PI*6 + 2.7)*0.022;
    /* Die Ringe stehen nicht gleich weit auseinander. Ein Baum wächst in
       einem Jahr schnell und im nächsten langsam, und ein Brett zeigt
       genau das: mal ein breiter Ring, dann drei schmale. Ohne diese
       Ungleichheit steht auf der Platte ein geriffeltes Blech. Der
       Zusatz verschwindet an beiden Kachelrändern, damit die Kachel
       aufgeht. */
    const vv = v + Math.sin(v*Math.PI*2)*0.052 + Math.sin(v*Math.PI*6 + 1.1)*0.017
                 + Math.sin(v*Math.PI*10 + 3.4)*0.006;
    let r = (vv*RINGE + kruemm) % 1; if(r < 0) r += 1;
    /* Spätholz: das letzte Fünftel des Rings, dunkel und schmal. */
    const spaet = Math.pow(Math.max(0, (r - 0.78)/0.22), 0.7);
    /* Frühholz: weicher Verlauf über den Rest. */
    const frueh = Math.pow(Math.max(0, 1 - r/0.78), 1.6)*0.35;
    /* Und ein Rest Unruhe in Faserrichtung, damit kein Ring dem
       anderen gleicht. */
    const un = Math.sin(u*Math.PI*2*23 + v*41)*0.5 + Math.sin(u*Math.PI*2*57 + 2.1)*0.5;
    let h = 0.64 + frueh - spaet*0.21 + un*0.028;
    h = Math.max(0, Math.min(1, h));
    const k = (j*s+i)*4;
    /* Die Farbe eines Holzes liegt nicht auf einer Grauachse: je dunkler
       die Stelle, desto röter wird sie. */
    bild.data[k]   = Math.round((dunkel ? 112 : 190) * h + 30);
    bild.data[k+1] = Math.round((dunkel ?  86 : 148) * h + 22);
    bild.data[k+2] = Math.round((dunkel ?  58 : 100) * h + 14);
    bild.data[k+3] = 255;
  }
  x.putImageData(bild, 0, 0);
  /* Die Poren: kurze Striche in Faserrichtung, über die Kante hinaus
     gezeichnet, damit die Kachel nahtlos bleibt. */
  x.lineCap = 'round';
  for(let i=0;i<2600;i++){
    const px = Math.random()*s, py = Math.random()*s;
    const l = 3 + Math.random()*22;
    x.strokeStyle = 'rgba(28,16,6,' + (0.05 + Math.random()*0.13) + ')';
    x.lineWidth = 0.7 + Math.random()*1.0;
    for(const [ox,oy] of [[0,0],[s,0],[-s,0],[0,s],[0,-s]]){
      x.beginPath(); x.moveTo(px+ox, py+oy); x.lineTo(px+ox+l, py+oy); x.stroke();
    }
  }
  return c;
}
const HOLZ = (() => {
  const feld = holzFeld(512, true);
  const farbe = fromCanvas(feld, 1, 1);
  /* Die Poren liegen tiefer als die Fläche — bei streifendem Licht ist
     das alles, was man von der Maserung körperlich sieht. */
  const normal = new THREE.CanvasTexture(normalAus(feld, 1.4));
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.encoding = THREE.LinearEncoding; normal.anisotropy = ANISO;
  return { farbe, normal };
})();

const wall2Map = fromFile(A('assets/wall2.jpg'), 1.2, 1.0);
const floorMap = BODEN.farbe;
const stainMap = new THREE.CanvasTexture(stainAlpha());
const laeuferMap = new THREE.CanvasTexture(laeuferAlpha());
const saumMap = new THREE.CanvasTexture(saumAlpha());
const kantenMap = new THREE.CanvasTexture(kantenAlpha());
/* Die Faserkarte darf dichter kacheln als die Farbe: eine Normalenkarte
   hat ihr eigenes Raster, und die Unebenheit soll fein sein, nicht so
   grob wie das Tapetenmuster. */
const RAUHFASER = faserNormal(512, 5200, 9.5, 0.22, 4.2, 6.0*2.2, 4.3*2.2);
/* ---------- Haut ----------
   Sie war bisher ein reines Schwarz, das kein Licht annimmt: eine flache
   Scherenschnitt-Silhouette, egal wie man hinleuchtet. Das ist genau
   das Gegenteil von dem, was eine Taschenlampe leisten soll — man will
   sehen, was man da anleuchtet, und erst dann wirklich erschrecken.
   Also eine Haut: fleckig, feucht, mit Adern und einer Körnung, die im
   Streiflicht steht. Dunkel bleibt sie trotzdem; aus der Entfernung ist
   es weiter eine Silhouette. */
function hautTex(){
  const s = 512, c = cv(s,s), x = c.getContext('2d');
  x.fillStyle = '#4a4038'; x.fillRect(0,0,s,s);
  blobs(x, s, s, 70, 'rgba(26,21,18,0.55)', 14, 90);
  blobs(x, s, s, 45, 'rgba(104,88,76,0.20)', 10, 46);
  /* Adern: dünne, verzweigte Linien dicht unter der Oberfläche. */
  x.lineCap = 'round';
  for(let i=0;i<120;i++){
    let px = Math.random()*s, py = Math.random()*s, a = Math.random()*6.28;
    x.strokeStyle = 'rgba(30,22,24,' + (0.10 + Math.random()*0.18) + ')';
    x.lineWidth = 0.6 + Math.random()*1.5;
    x.beginPath(); x.moveTo(px, py);
    for(let k=0;k<7;k++){
      a += (Math.random()-0.5)*1.1;
      px += Math.cos(a)*9; py += Math.sin(a)*9;
      x.lineTo(px, py);
    }
    x.stroke();
  }
  grain(x, s, s, 20);
  return c;
}
const HAUT_FARBE = fromCanvas(hautTex(), 1, 1);
const HAUT_NORMAL = faserNormal(512, 2600, 16, 0.30, 5.5, 2, 2);
const FLOR      = faserNormal(512, 13000, 5.0, 0.20, 4.6, G*8*1.6, G*8*1.6);

/* Wie stark ein Material die Umgebung annimmt. In einem Haus ohne Strom
   ist das wenig: die Umgebungskarte soll Oberflächen lesbar machen, nicht
   den Raum beleuchten. */
const UMG = 0.11;
const MAT = {
  /* Tapete. Rauheit und Prägung kommen aus der Aufnahme: sie glänzt
     nicht, aber streifendes Licht arbeitet das Muster heraus. */
  /* Die Prägung stand viel zu hoch. Raufaser ist einen Drittelmillimeter
     tief; mit der alten Stärke warf jede Faser bei flach einfallendem
     Licht einen Schatten wie eine Rinde, und die Wand sah aus wie ein
     Baumstamm. Was man von Raufaser sieht, ist ein Hauch. */
  wall:  new THREE.MeshStandardMaterial({ map:WAND.farbe, metalness:0,
                                          normalMap:RAUHFASER,
                                          normalScale:new THREE.Vector2(0.30, 0.30),
                                          roughnessMap:WAND.rauheit, roughness:1.0 ,
                                          envMapIntensity:UMG }),
  wall2: new THREE.MeshStandardMaterial({ map:wall2Map, roughness:0.95, metalness:0,
                                          normalMap:WAND.normal,
                                          normalScale:new THREE.Vector2(0.5, 0.5),
                                          envMapIntensity:UMG }),
  /* Teppich. Der spiegelt nichts — hier stand eine Weile ein gewischter
     Hartboden, und jede Leuchte zog einen Streifen hinein, der in einen
     Backrooms-Flur nicht gehört. */
  /* Teppich. Die Fasern stehen in der Normalenkarte; dadurch wandert der
     Lichtfleck über den Flor, statt auf einer glatten Platte zu liegen. */
  floor: new THREE.MeshStandardMaterial({ map:BODEN.farbe, metalness:0,
                                          normalMap:FLOR,
                                          normalScale:new THREE.Vector2(0.42, 0.42),
                                          roughnessMap:BODEN.rauheit, roughness:1.0,
                                          envMapIntensity:UMG*0.8 }),
  /* Eine Rasterdecke leuchtet nicht. Hier stand ein Eigenleuchten drin —
     in einer hellen Etage war das ein Hauch, in einer dunklen war es das
     Hellste im Bild, und die Decke stand da wie beleuchtet, während die
     Leuchten tot waren. Was Licht gibt, gibt Licht; alles andere nicht. */
  /* Rasterdecke, nicht Schnee: die Platten sind grau, nicht weiß. Mit
     weißem Rückwurf war die Decke dicht über dem Kopf die hellste Fläche
     im Bild, obwohl von dort nichts kam. */
  ceil:  new THREE.MeshStandardMaterial({ map:DECKE.farbe, color:0x8a887f, metalness:0,
                                          normalMap:DECKE.normal,
                                          normalScale:new THREE.Vector2(0.35, 0.35),
                                          roughness:1.0,
                                          envMapIntensity:UMG }),
  base:  new THREE.MeshStandardMaterial({ color:0xd8cd8e, roughness:0.55, metalness:0.05 }),
  /* Das Deckengerüst: lackiertes Blech, heller als die Platten und eine
     Spur glänzend — daran läuft streifendes Licht entlang. */
  schiene: new THREE.MeshStandardMaterial({ color:0x78756c, roughness:0.82, metalness:0.04,
                                          envMapIntensity:UMG }),
  /* Die Wanne innen: lackiertes Blech, matt, hell. */
  hous:  new THREE.MeshStandardMaterial({ color:0xcfcab4, roughness:0.62, metalness:0.1 }),
  /* Der Rahmen außen: dasselbe Blech, nur dunkler, damit die Kante gegen
     die Deckenplatte absetzt. */
  rahmen: new THREE.MeshStandardMaterial({ color:0x8d8877, roughness:0.55, metalness:0.2 }),
  /* Die Abdeckung einer Leuchte. Sie war ein unbeleuchtetes Material:
     was es zeigte, war allein das, was die Röhre dahinter hergab, und
     ohne Strom war das Schwarz. Dann hing in jedem zweiten Deckenfeld
     ein schwarzer Fleck, und zwar genau dort, wo in Wirklichkeit das
     Hellste im Raum sitzt — eine Scheibe aus milchigem Kunststoff, die
     jeden Lichtstrahl aufnimmt, der sie trifft, ob Strom da ist oder
     nicht. Jetzt ist sie genau das: weißer Kunststoff, der auf Licht
     reagiert, und das Leuchten kommt oben drauf. */
  tube:  new THREE.MeshStandardMaterial({ color:0xe6e2d6, roughness:0.42, metalness:0,
                                          emissive:0xfff6e0, emissiveIntensity:0,
                                          envMapIntensity:UMG, fog:true }),
  vent:  new THREE.MeshStandardMaterial({ map:fromCanvas(ventTex(),1,1), roughness:0.7, metalness:0.3 }),
  chair: new THREE.MeshStandardMaterial({ color:0x42381f, roughness:0.72, metalness:0.04,
                                          envMapIntensity:UMG }),
  /* Stahlrohr, pulverbeschichtet: kein Chrom, sonst sitzt in jedem
     Stuhlbein ein Spiegelstreifen und zieht das Auge an. */
  rohr:  new THREE.MeshStandardMaterial({ color:0x45443e, roughness:0.52, metalness:0.42,
                                          envMapIntensity:UMG }),
  /* Tischplatte: helles Schichtstoff-Laminat, glatt genug, dass eine
     Lampe darauf einen weichen Schein hinterlässt. */
  platte: new THREE.MeshStandardMaterial({ map:HOLZ.farbe, color:0xb4ab9c,
                                          normalMap:HOLZ.normal,
                                          normalScale:new THREE.Vector2(0.11, 0.11),
                                          roughness:0.38, metalness:0.0,
                                          envMapIntensity:UMG }),
  /* Gummikabel: fast schwarz, aber nicht ganz — und ein Rest Glanz, denn
     Gummi ist nie völlig stumpf. */
  kabel: new THREE.MeshStandardMaterial({ color:0x35363c, roughness:0.44, metalness:0.0,
                                          envMapIntensity:UMG }),
  /* Lackiertes Blech: Aktenschränke, Mülleimer, Heizkörper. Nicht blank
     — ein Büroschrank ist mattgrau gespritzt und hat nach zwanzig Jahren
     keinen Spiegelglanz mehr. Metalness bleibt niedrig, weil ein Lack
     auf Blech sich optisch wie Lack verhält und nicht wie Metall. */
  blech: new THREE.MeshStandardMaterial({ color:0x8d8a80, roughness:0.58, metalness:0.22,
                                          envMapIntensity:UMG }),
  /* Wellpappe: stumpf, warm, und überhaupt nicht glänzend. */
  pappe: new THREE.MeshStandardMaterial({ color:0x8a6f4b, roughness:0.94, metalness:0.0,
                                          envMapIntensity:UMG }),
  /* Lackblech, rot. In so einem Haus haengt an jeder zweiten Wand
     etwas Rotes — und in einem Flur, der sonst nur aus Gelb und Braun
     besteht, ist das der einzige Farbton, der auffaellt. */
  lack:  new THREE.MeshStandardMaterial({ color:0x7a2018, roughness:0.36, metalness:0.26,
                                          envMapIntensity:UMG }),
  /* Harter Kunststoff, vergilbt: Wasserspender, Telefon, Fernseher.
     Weiss war das einmal. */
  kunst: new THREE.MeshStandardMaterial({ color:0xb4aa88, roughness:0.44, metalness:0.0,
                                          envMapIntensity:UMG*1.6 }),
  /* Die Bildroehre. Dunkel und glatt — sie wirft das bisschen Licht
     zurueck, das sie trifft, und daran erkennt das Auge Glas. */
  glas:  new THREE.MeshStandardMaterial({ color:0x12141a, roughness:0.10, metalness:0.08,
                                          envMapIntensity:UMG*4.0 }),
  /* Papier: matt, vergilbt, und es schluckt alles. */
  papier: new THREE.MeshStandardMaterial({ color:0xa89b80, roughness:0.96, metalness:0.0,
                                          envMapIntensity:UMG*0.5 }),
  /* Das Loch in der Decke, aus dem es kommt. */
  loch:  new THREE.MeshBasicMaterial({ color:0x05050a, fog:true }),
  /* Wo eine Deckenplatte fehlt, sieht man in den Hohlraum darüber. Dort
     ist kein Licht, aber auch kein reines Schwarz — ein Rest Streulicht
     fällt von unten hinein und trifft auf Blech und Staub. */
  deckenloch: new THREE.MeshStandardMaterial({ color:0x0a0a0c, roughness:0.95,
                                          metalness:0.0, envMapIntensity:UMG*0.3 }),
  /* Die Wand des Schachts: roher Estrich, und die Lampe findet ihn
     auch. Man soll hinunterschauen und einen Tunnel sehen, keinen
     schwarzen Fleck. Dass er trotzdem kein Ende hat, macht nicht das
     Material, sondern die Farbe an den Ecken: sie laeuft nach unten
     gegen Null aus. Was weiter unten liegt, ist dann dunkel, egal wie
     hell man hineinleuchtet — auch mit Nachtsicht. */
  schacht: new THREE.MeshStandardMaterial({ color:0xa29a8c, roughness:0.97,
                                          map:fromCanvas(schachtTex(), 1, 9),
                                          normalMap:RAUHFASER,
                                          normalScale:new THREE.Vector2(0.65, 0.65),
                                          vertexColors:true,
                                          metalness:0.0, envMapIntensity:UMG*0.25 }),
  /* Der Dunst, der tief im Schacht steht. Ein paar waagerechte Lagen,
     einzeln kaum zu sehen, uebereinander dicht genug, dass darunter
     nichts mehr zu erkennen ist. Dass es ein Standardmaterial ist und
     kein Grundmaterial, ist der ganze Trick: der Dunst leuchtet nur
     auf, wenn man mit der Lampe hineinhaelt. */
  dunst: new THREE.MeshStandardMaterial({ color:0x8a857a, roughness:1.0, metalness:0,
                                          transparent:true, opacity:0.24,
                                          depthWrite:false, side:THREE.DoubleSide,
                                          envMapIntensity:UMG*0.4 }),
  /* Ganz unten der Abschluss, damit man an keiner Stelle aus dem
     Schacht hinaussieht. Zu Gesicht bekommt ihn niemand. */
  abgrund: new THREE.MeshBasicMaterial({ color:0x000000, fog:false }),
  /* Flecken, Ränder, Abriebspuren. In einer hellen Etage genügte ein
     Hauch; in einer dunklen sieht man sie nur im Lichtkegel, und dort
     müssen sie dann auch wirklich da sein. Ein Raum ohne Gebrauchsspuren
     liest sich sofort als gerechnet. */
  stain: new THREE.MeshStandardMaterial({ color:0x241d10, roughness:0.86, metalness:0,
                                          alphaMap:stainMap, transparent:true, opacity:1.0,
                                          depthWrite:false, polygonOffset:true,
                                          polygonOffsetFactor:-2, polygonOffsetUnits:-2 }),
  /* Was von oben herunterlaeuft, und was unten hochzieht. Beides sitzt
     eine Spur vor der Wand, sonst streiten sich die Tiefenwerte. */
  laeufer: new THREE.MeshStandardMaterial({ color:0x1c1810, roughness:0.90, metalness:0,
                                          alphaMap:laeuferMap, transparent:true,
                                          depthWrite:false, polygonOffset:true,
                                          polygonOffsetFactor:-3, polygonOffsetUnits:-3 }),
  saum:  new THREE.MeshStandardMaterial({ color:0x1a160e, roughness:0.92, metalness:0,
                                          alphaMap:saumMap, transparent:true,
                                          depthWrite:false, polygonOffset:true,
                                          polygonOffsetFactor:-3, polygonOffsetUnits:-3 }),
  /* Die Kante zwischen Boden und Wand, und die Bahnen, die das Gehen
     in den Teppich getreten hat. */
  kante: new THREE.MeshStandardMaterial({ color:0x15120b, roughness:0.95, metalness:0,
                                          alphaMap:kantenMap, transparent:true,
                                          depthWrite:false, polygonOffset:true,
                                          polygonOffsetFactor:-3, polygonOffsetUnits:-3 }),
  spur:  new THREE.MeshStandardMaterial({ color:0x1e1a11, roughness:0.98, metalness:0,
                                          alphaMap:stainMap, transparent:true, opacity:0.72,
                                          depthWrite:false, polygonOffset:true,
                                          polygonOffsetFactor:-2, polygonOffsetUnits:-2 }),
  slat:  new THREE.MeshStandardMaterial({ map:fromCanvas(slatTex(),4,1), roughness:0.85, metalness:0.05 }),
  rail:  new THREE.MeshStandardMaterial({ color:0xb99a52, roughness:0.5, metalness:0.1 }),
  rad:   new THREE.MeshStandardMaterial({ color:0xc9c2a4, roughness:0.6, metalness:0.3 }),
  plug:  new THREE.MeshStandardMaterial({ color:0xd8d2b4, roughness:0.6, metalness:0 }),
  black: new THREE.MeshBasicMaterial({ color:0x000000, fog:false }),
  /* Was man anleuchtet, soll man auch sehen. */
  haut:  new THREE.MeshStandardMaterial({ map:HAUT_FARBE, color:0x6a6058,
                                          normalMap:HAUT_NORMAL,
                                          normalScale:new THREE.Vector2(1.1, 1.1),
                                          roughness:0.52, metalness:0.0 }),
  dark:  new THREE.MeshBasicMaterial({ color:0x070605, fog:false }),
  tapeBody: new THREE.MeshStandardMaterial({ color:0x1a1712, roughness:0.55, metalness:0.1 }),
  tapeLbl:  new THREE.MeshStandardMaterial({ map:fromCanvas(labelTex(),1,1), roughness:0.7, metalness:0 }),
  batt:  new THREE.MeshStandardMaterial({ color:0x2a2a2e, roughness:0.5, metalness:0.4 }),
  /* Die Flasche: duennes, milchiges Plastik. Es laesst Licht durch, aber
     nicht hindurch — eine klare Flasche in einem Flur ohne Fenster waere
     einfach unsichtbar. */
  mandelF: new THREE.MeshStandardMaterial({ color:0xcfd4cc, roughness:0.28, metalness:0.0,
                                      transparent:true, opacity:0.80, envMapIntensity:UMG*2.4 }),
  mandelD: new THREE.MeshStandardMaterial({ color:0xb9c2ae, roughness:0.42, metalness:0.0,
                                          envMapIntensity:UMG*1.8 }),
  mandelL: new THREE.MeshStandardMaterial({ map:fromCanvas(mandelTex(),1,1), roughness:0.72, metalness:0 }),
  door:  new THREE.MeshStandardMaterial({ color:0x6d6a5c, roughness:0.45, metalness:0.6 }),
  signOn:  new THREE.MeshBasicMaterial({ color:0x39d15a, fog:false }),
  signOff: new THREE.MeshBasicMaterial({ color:0x3a1414, fog:false }),
  photo: new THREE.MeshStandardMaterial({ map:fromFile(A('assets/photo.jpg'),1,1), roughness:0.8, metalness:0 })
};
/* Jedes Material bekommt dieselbe Umgebungsstärke. Vorher stand sie nur
   bei Wand, Boden und Decke — alle anderen, also Sockelleisten,
   Leuchtenrahmen, Stühle, Heizkörper, bekamen den vollen Wert und damit
   das Neunfache. Darum glühten die Umrandungen im Dunkeln weiter, auch
   wenn kein Licht hinkam. Es reicht nicht, die großen Flächen zu
   bedienen; was einer bekommt, müssen alle bekommen. */
for(const m of Object.values(MAT)){
  if(m && m.isMeshStandardMaterial) m.envMapIntensity = UMG;
}

/* ---------- Streuung an der Kante ----------
   Leuchtet man eine Wand an, bleibt die Seitenfläche daneben stockdunkel:
   sie steht quer zum Licht, also trifft sie nichts. In einem echten Raum
   ist das nicht so — die angeleuchtete Fläche wirft zurück, und die
   Nachbarfläche bekommt davon einen Rest ab. Das vollständig zu rechnen
   heißt globale Beleuchtung und ist auf einem Handy nicht zu bezahlen.
   Billig und erstaunlich treffend ist, den Abfall zum Streifwinkel hin
   zu dehnen: Flächen bis weit über neunzig Grad bekommen noch einen
   kleinen Anteil. Es wird dadurch nicht alles hell — nur die Kante
   daneben hört auf, ein schwarzes Loch zu sein. */
function mitStreuung(mat, wrap){
  const w = wrap.toFixed(2);
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'float dotNL = saturate( dot( geometry.normal, directLight.direction ) );',
      'float dotNL = max( ( dot( geometry.normal, directLight.direction ) + ' + w +
        ' ) / ( 1.0 + ' + w + ' ), 0.0 );');
  };
  mat.customProgramCacheKey = () => 'streuung' + w;
}
for(const n of ['wall', 'wall2', 'floor', 'ceil', 'base', 'haut', 'chair', 'door', 'slat',
                'schiene', 'rohr', 'platte', 'kabel', 'blech', 'pappe'])
  if(MAT[n]) mitStreuung(MAT[n], 0.42);
MAT.floor.envMapIntensity = UMG*0.8;

const TUBECOL = new THREE.Color(2.15, 1.98, 1.6);

/* ================= 3  Grundriss, Begehbarkeit, Wegfindung ================= */

const idx = (x,y) => y*G + x;
const blocked = new Uint8Array(G*G);        // Pfeilerzellen
const wallV   = new Uint8Array((G+1)*G);    // Wand westlich von (x,y)
const wallHz  = new Uint8Array(G*(G+1));    // Wand nördlich von (x,y)
const vi = (x,y) => y*(G+1) + x;
const hi = (x,y) => y*G + x;

for(let y=0;y<G;y++){ wallV[vi(0,y)]=1; wallV[vi(G,y)]=1; }
for(let x=0;x<G;x++){ wallHz[hi(x,0)]=1; wallHz[hi(x,G)]=1; }

// Innenwände als lange Züge mit Durchgängen
const RUNS = Math.round(G*G/11);
for(let r=0;r<RUNS;r++){
  const horiz = rnd()<0.5;
  const len = 3 + ri(6);
  const x = 1 + ri(G-2), y = 1 + ri(G-2);
  const gap1 = ri(len), gap2 = ri(len);
  for(let k=0;k<len;k++){
    if(k===gap1 || k===gap2) continue;      // Türöffnung
    if(horiz){ const cx=x+k; if(cx<1||cx>=G-1) continue; wallHz[hi(cx,y)]=1; }
    else     { const cy=y+k; if(cy<1||cy>=G-1) continue; wallV[vi(x,cy)]=1; }
  }
}

// Pfeilerreihen prägen die großen Hallen
const PILLARS = [];
for(let r=0;r<Math.round(G/2.2);r++){
  const horiz = rnd()<0.5;
  const len = 3 + ri(5);
  const x = 2 + ri(G-4), y = 2 + ri(G-4);
  for(let k=0;k<len;k++){
    const cx = horiz ? x+k*2 : x, cy = horiz ? y : y+k*2;
    if(cx<1||cy<1||cx>=G-1||cy>=G-1) continue;
    blocked[idx(cx,cy)] = 1;
  }
}
for(let i=0;i<G*G;i++) if(!blocked[i] && rnd()<0.02) blocked[i]=1;

/* Der nachgebaute Ort aus dem Originalfoto bekommt einen freigeräumten Block */
const LM = { bx: 2 + ri(G-9), by: 2 + ri(G-9) };
for(let y=LM.by;y<LM.by+4;y++) for(let x=LM.bx;x<LM.bx+4;x++){
  blocked[idx(x,y)] = 0;
  if(x>LM.bx) wallV[vi(x,y)] = 0;
  if(y>LM.by) wallHz[hi(x,y)] = 0;
}
for(let y=LM.by;y<LM.by+4;y++){ wallV[vi(LM.bx,y)]=1; wallV[vi(LM.bx+4,y)]=1; }
for(let x=LM.bx;x<LM.bx+4;x++) wallHz[hi(x, LM.by+4)] = 1;
for(let x=LM.bx;x<LM.bx+4;x++) wallHz[hi(x, LM.by)] = (x === LM.bx+2) ? 0 : 1;   // ein Durchgang
LM.cell = idx(LM.bx+2, LM.by);
LM.vx = (LM.bx+2)*CS + CS/2;
LM.vz = LM.by*CS + CS/2;

/* ---------- Die Pitfalls ----------
   In den Berichten ueber diese Etage taucht immer wieder derselbe Ort
   auf: ein grosser leerer Saal, dessen Boden aus viereckigen Loechern
   besteht, zwischen denen nur schmale Stege stehen. Wohin sie fuehren,
   weiss niemand. Wer hineinfaellt, wird nicht wiedergesehen — das ist
   das Einzige, worin sich alle Berichte einig sind.
   Hier ist es ein grosser Saal je Etage, selten zwei: fuenf oder sechs
   Zellen im Quadrat, also ueber zwanzig Meter, und darin nicht acht
   Loecher, sondern vierundzwanzig oder achtundvierzig. Die einzelnen
   Felder sind klein, die Stege dazwischen schmaler als der Spieler
   breit ist, und bis zur Insel in der Mitte sind es zwei oder drei
   davon. Das ist der Punkt: nicht ein Loch umgehen, sondern den Weg
   ueber ein Netz aus Stegen finden und dabei jeden Schritt setzen.
   Innen ohne Wand und ohne Pfeiler. Auf die Insel kommt nur, wer
   aufpasst — und genau deshalb liegt dort etwas, das man haben will. */
const PF_MAX = 6;                    // so gross kann ein Saal werden
const PITFALLS  = [];
{
  const wieviele = 1 + (rnd() < 0.30 ? 1 : 0);
  for(let n=0; n<wieviele; n++){
    /* Das Raster ist immer ungerade, sonst gaebe es kein mittleres
       Feld und damit keine Insel. */
    const PF_ZELLEN = 5 + (rnd() < 0.5 ? 1 : 0);
    const PF_RASTER = rnd() < 0.5 ? 5 : 7;
    const PF_STEG   = 0.70 + rnd()*0.26;
    let bx = -1, by = -1;
    for(let v=0; v<400 && bx < 0; v++){
      const tx = 1 + ri(G - PF_MAX - 1), ty = 1 + ri(G - PF_MAX - 1);
      /* Nicht ueber die Landmarke und nicht ueber einen schon
         gewaehlten Saal — zwei Loecherfelder nebeneinander waeren
         keine Besonderheit mehr, sondern ein Muster. */
      if(Math.abs(tx - LM.bx) < 6 && Math.abs(ty - LM.by) < 6) continue;
      let gut = true;
      for(const p of PITFALLS)
        if(Math.abs(tx - p.bx) < PF_MAX + 3 && Math.abs(ty - p.by) < PF_MAX + 3) gut = false;
      if(gut){ bx = tx; by = ty; }
    }
    if(bx < 0) break;
    /* Innen ausraeumen: keine Pfeiler, keine Innenwaende. Die
       Aussenwaende bleiben, wie sie sind — der Saal soll Zugaenge
       haben, und wo keine Wand steht, geht man eben hinein. */
    for(let y=by; y<by+PF_ZELLEN; y++) for(let x=bx; x<bx+PF_ZELLEN; x++){
      blocked[idx(x,y)] = 0;
      if(x > bx) wallV[vi(x,y)] = 0;
      if(y > by) wallHz[hi(x,y)] = 0;
    }
    const x0 = bx*CS, z0 = by*CS, w = PF_ZELLEN*CS;
    /* N mal N Felder, N+1 Stege dazwischen. Das mittlere Feld ist kein
       Loch, sondern die Insel. */
    const L = (w - (PF_RASTER+1)*PF_STEG) / PF_RASTER;
    const mitte = (PF_RASTER-1)/2;
    const loecher = [];
    for(let j=0;j<PF_RASTER;j++) for(let i=0;i<PF_RASTER;i++){
      if(i === mitte && j === mitte) continue;
      const lx = x0 + PF_STEG + i*(L + PF_STEG), lz = z0 + PF_STEG + j*(L + PF_STEG);
      loecher.push([lx, lz, lx + L, lz + L]);
    }
    PITFALLS.push({ bx, by, x0, z0, x1: x0 + w, z1: z0 + w, L, steg: PF_STEG,
                    zellen: PF_ZELLEN, raster: PF_RASTER, loecher,
                    inselX: x0 + PF_STEG + mitte*(L + PF_STEG) + L/2,
                    inselZ: z0 + PF_STEG + mitte*(L + PF_STEG) + L/2 });
  }
}
/* Steht hier ein Fuss noch auf etwas? Geprueft wird der Mittelpunkt,
   nicht der ganze Spieler: ein Steg von knapp einem Meter ist schmaler
   als der Spieler breit ist, und wer auf einem Steg balanciert, haengt
   nun einmal ueber beiden Seiten. */
function istLoch(x, z){
  for(const p of PITFALLS){
    if(x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
    for(const l of p.loecher)
      if(x > l[0] && x < l[2] && z > l[1] && z < l[3]) return true;
  }
  return false;
}
/* Der Saal selbst, Stege und Insel eingeschlossen. Dort steht nichts:
   ein Pitfall-Saal ist leer, und zwar auffaellig leer — das ist das
   Erste, woran man merkt, dass dieser Raum anders gemeint ist als die
   dreihundert davor. */
function imSaal(x, z){
  for(const p of PITFALLS)
    if(x > p.x0 - 0.6 && x < p.x1 + 0.6 && z > p.z0 - 0.6 && z < p.z1 + 0.6) return true;
  return false;
}
/* Mit Rand: fuer alles, was nicht hineinfallen soll — die Gestalt,
   die Wegfindung, und die Frage, wo ein Fundstueck liegen darf. */
function lochNah(x, z, rand){
  const r = rand === undefined ? 0.45 : rand;
  for(const p of PITFALLS){
    if(x < p.x0 - r || x > p.x1 + r || z < p.z0 - r || z > p.z1 + r) continue;
    for(const l of p.loecher)
      if(x > l[0]-r && x < l[2]+r && z > l[1]-r && z < l[3]+r) return true;
  }
  return false;
}

/* ---------- Das Atrium und seine Empore ----------
   Vierhundert Zellen, alle gleich hoch, alle gleich flach: genau das ist
   es, was eine solche Halle nach zehn Minuten langweilig macht. Also gibt
   es einmal je Etage eine Stelle, an der die Rasterdecke fehlt und der
   Raum doppelt so hoch wird — und darin einen Klotz, auf den man hinauf
   kann. Oben liegt etwas, unten steht die Gestalt und kommt nicht nach.
   Gross wird die Karte davon nicht: vier mal vier Zellen, mitten in dem,
   was ohnehin schon da ist. Es ist kein zweites Stockwerk ueber der
   ganzen Etage — ein solches waere die doppelte Karte und am Ende
   dieselbe Halle zweimal —, sondern eine einzige Empore. Gerade deshalb
   faellt sie auf: es gibt sie genau einmal. */
const AT_Z = 4;                       // Kantenlaenge des Atriums in Zellen
const ATRIUM_H = WH*2;                // doppelt so hoch wie der Rest
const EMP_H = 2.60;                   // so hoch liegt die Empore
/* Zwei Meter sechzig breit, und das ist nicht grosszuegig gemeint: das
   Hindernisraster hat Felder von einem halben Meter und blaeht jeden
   Klotz bis zur naechsten Feldkante auf. Ein Schacht von anderthalb
   Metern war darin dicht — begehbar fuer den Spieler, der gegen die
   echten Kanten prueft, aber nicht fuer alles, was sich auf das Raster
   verlaesst. Breit ist hier also die Bedingung und nicht der Luxus. */
const TR_B = 2.60;                    // Breite des Treppenschachts
const TR_T = CS;                      // so weit schneidet er in den Klotz
let ATRIUM = null;
{
  for(let v=0; v<500 && !ATRIUM; v++){
    const bx = 1 + ri(G - AT_Z - 1), by = 1 + ri(G - AT_Z - 1);
    /* Nicht ueber die Landmarke, nicht ueber einen Pitfall-Saal: jede
       dieser Stellen ist fuer sich gemeint, und zwei davon
       uebereinander ergaeben keine dritte, sondern Matsch. */
    if(Math.abs(bx - LM.bx) < AT_Z + 2 && Math.abs(by - LM.by) < AT_Z + 2) continue;
    let gut = true;
    for(const p of PITFALLS)
      if(bx < p.bx + p.zellen + 1 && bx + AT_Z + 1 > p.bx &&
         by < p.by + p.zellen + 1 && by + AT_Z + 1 > p.by) gut = false;
    if(!gut) continue;
    const x0 = bx*CS, z0 = by*CS, w = AT_Z*CS;
    /* Der Klotz steht mittig und laesst rundherum eine ganze Zelle Gang
       frei — breit genug, dass man bequem um ihn herumkommt, schmal
       genug, dass er den Saal auch wirklich fuellt. */
    const kx0 = x0 + CS, kz0 = z0 + CS, kx1 = x0 + w - CS, kz1 = z0 + w - CS;
    ATRIUM = { bx, by, x0, z0, x1: x0 + w, z1: z0 + w,
               kx0, kz0, kx1, kz1,
               tx0: (kx0 + kx1)/2 - TR_B/2,
               tx1: (kx0 + kx1)/2 + TR_B/2,
               tz1: kz0 + TR_T };
  }
  if(ATRIUM){
    /* Innen ausraeumen, genau wie im Pitfall-Saal: ein Saal ist ein Saal
       und kein Gitter aus Kammern. Die Aussenwaende bleiben stehen,
       soweit das Labyrinth welche vorgesehen hat — wo keine steht, geht
       man eben hinein. */
    for(let y=ATRIUM.by; y<ATRIUM.by+AT_Z; y++) for(let x=ATRIUM.bx; x<ATRIUM.bx+AT_Z; x++){
      blocked[idx(x,y)] = 0;
      if(x > ATRIUM.bx) wallV[vi(x,y)] = 0;
      if(y > ATRIUM.by) wallHz[hi(x,y)] = 0;
    }
  }
}
/* Der Klotz, von oben gesehen. Der Treppenschacht gehoert nicht dazu:
   dort geht es hinunter, dort steht kein Mauerwerk. */
function imKlotz(x, z){
  const A = ATRIUM;
  if(!A) return false;
  if(x <= A.kx0 || x >= A.kx1 || z <= A.kz0 || z >= A.kz1) return false;
  return !(x > A.tx0 && x < A.tx1 && z < A.tz1);
}
/* Der ganze Saal mit etwas Rand — fuer alles, was an der Decke haengt:
   dort oben ist keine Decke, sondern erst drei Meter hoeher eine. */
function imAtrium(x, z){
  const A = ATRIUM;
  return !!A && x > A.x0 - 0.6 && x < A.x1 + 0.6 && z > A.z0 - 0.6 && z < A.z1 + 0.6;
}
/* Wie hoch liegt hier der Boden? Null fast ueberall, oben auf der Empore
   EMP_H, und im Treppenschacht dazwischen — linear, nicht in Stufen. Die
   Stufen sieht man; gehen tut man eine Rampe. Eine Treppe stufenweise
   abzubilden gibt bei jedem Schritt einen Ruck, den eine echte Treppe
   nicht hat, weil der Koerper ihn wegfedert. */
function hoeheBei(x, z){
  const A = ATRIUM;
  if(!A) return 0;
  if(x <= A.kx0 || x >= A.kx1 || z <= A.kz0 || z >= A.kz1) return 0;
  if(x > A.tx0 && x < A.tx1 && z < A.tz1)
    return EMP_H * clamp((z - A.kz0) / (A.tz1 - A.kz0), 0, 1);
  return EMP_H;
}
/* Auf welcher Ebene steht der Spieler gerade? Als Empore zaehlt erst das
   oberste Stueck der Treppe. Zaehlte sie schon ab der Haelfte, koennte
   man auf halber Hoehe seitlich aus dem Schacht treten und stuende mit
   einem Mal einen Meter hoeher. */
let EBENE = 0;

/* Die Wandzüge können Zellen komplett einmauern. Alles, was nicht am
   größten Bereich hängt, wird angebunden — sonst steht der Spieler in
   einer versiegelten Kammer und die Etage hat keine Bänder. */
function ensureConnected(){
  const comp = new Int32Array(G*G).fill(-1);
  const nb = [];
  const sizes = [];
  let nc = 0;
  for(let i=0;i<G*G;i++){
    if(blocked[i] || comp[i] >= 0) continue;
    const q=[i]; comp[i]=nc; let n=0;
    for(let h=0;h<q.length;h++){
      const c=q[h]; n++;
      for(const k of neighbours(c, nb)) if(comp[k] < 0){ comp[k]=nc; q.push(k); }
    }
    sizes.push(n); nc++;
  }
  if(nc <= 1) return;
  let main = 0;
  for(let k=1;k<nc;k++) if(sizes[k] > sizes[main]) main = k;

  const relabel = from => { for(let i=0;i<G*G;i++) if(comp[i] === from) comp[i] = main; };
  const openWall = (x,y,nx,ny) => {
    if(nx === x+1) wallV[vi(x+1,y)] = 0;
    else if(nx === x-1) wallV[vi(x,y)] = 0;
    else if(ny === y+1) wallHz[hi(x,y+1)] = 0;
    else wallHz[hi(x,y)] = 0;
  };

  for(let pass=0; pass<3; pass++){
    let open = false;
    for(let y=0;y<G;y++) for(let x=0;x<G;x++){
      const i = idx(x,y);
      if(blocked[i] || comp[i] < 0 || comp[i] === main) continue;
      const dirs = [[x+1,y],[x-1,y],[x,y+1],[x,y-1]];
      for(const d of dirs){
        const nx=d[0], ny=d[1];
        if(nx<0||ny<0||nx>=G||ny>=G) continue;
        const j = idx(nx,ny);
        if(blocked[j]){
          // Pfeiler dahinter: nur aufbrechen, wenn dahinter der Hauptbereich liegt
          const ax = nx + (nx-x), ay = ny + (ny-y);
          if(ax<0||ay<0||ax>=G||ay>=G) continue;
          if(comp[idx(ax,ay)] !== main) continue;
          blocked[j] = 0; comp[j] = main;
          openWall(x,y,nx,ny); openWall(nx,ny,ax,ay);
        } else if(comp[j] === main){
          openWall(x,y,nx,ny);
        } else continue;
        relabel(comp[i]);
        open = true;
        break;
      }
    }
    if(!open) break;
  }
}
ensureConnected();

for(let y=0;y<G;y++) for(let x=0;x<G;x++) if(blocked[idx(x,y)]) PILLARS.push([x,y]);

function canGo(x,y,nx,ny){
  if(nx<0||ny<0||nx>=G||ny>=G) return false;
  if(blocked[idx(nx,ny)]) return false;
  if(nx===x+1) return !wallV[vi(x+1,y)];
  if(nx===x-1) return !wallV[vi(x,y)];
  if(ny===y+1) return !wallHz[hi(x,y+1)];
  if(ny===y-1) return !wallHz[hi(x,y)];
  return false;
}
function neighbours(i, out){
  const x=i%G, y=(i/G)|0; out.length=0;
  if(canGo(x,y,x+1,y)) out.push(idx(x+1,y));
  if(canGo(x,y,x-1,y)) out.push(idx(x-1,y));
  if(canGo(x,y,x,y+1)) out.push(idx(x,y+1));
  if(canGo(x,y,x,y-1)) out.push(idx(x,y-1));
  return out;
}
const nbuf = [];
function bfs(start){
  const prev = new Int32Array(G*G).fill(-1);
  const dist = new Int32Array(G*G).fill(-1);
  dist[start]=0; const q=[start];
  for(let h=0; h<q.length; h++){
    const cur=q[h];
    for(const n of neighbours(cur, nbuf)) if(dist[n]<0){ dist[n]=dist[cur]+1; prev[n]=cur; q.push(n); }
  }
  return { prev, dist };
}
/* Die Zellensuche kennt nur Wandkanten und Pfeiler. Die frei stehenden Wände
   des nachgebauten Ortes stecken dagegen in SOLIDS — für die Gestalt muss die
   Verbindung zweier Zellen deshalb zusätzlich am Begehbarkeitsraster geprüft
   werden, sonst plant sie Wege quer durch diese Wände. */
function kanteOffen(x, y, nx, ny){
  if(!OCC_M) return true;
  const ax = x*CS+CS/2, az = y*CS+CS/2, bx = nx*CS+CS/2, bz = ny*CS+CS/2;
  for(let i=0;i<=8;i++){
    const t = i/8;
    if(!freeIn(OCC_M, ax+(bx-ax)*t, az+(bz-az)*t)) return false;
  }
  return true;
}
function nachbarnMon(i, out){
  const x=i%G, y=(i/G)|0; out.length=0;
  if(canGo(x,y,x+1,y) && kanteOffen(x,y,x+1,y)) out.push(idx(x+1,y));
  if(canGo(x,y,x-1,y) && kanteOffen(x,y,x-1,y)) out.push(idx(x-1,y));
  if(canGo(x,y,x,y+1) && kanteOffen(x,y,x,y+1)) out.push(idx(x,y+1));
  if(canGo(x,y,x,y-1) && kanteOffen(x,y,x,y-1)) out.push(idx(x,y-1));
  return out;
}
/* Weg für die Gestalt. Findet sich keiner (etwa weil sie in einer Nische
   steht), wird auf die grobe Suche zurückgefallen. */
function pathToMon(from, to){
  const prev = new Int32Array(G*G).fill(-1);
  const dist = new Int32Array(G*G).fill(-1);
  const buf = [];
  dist[from] = 0;
  const q = [from];
  for(let h=0; h<q.length; h++){
    const cur = q[h];
    if(cur === to) break;
    for(const n of nachbarnMon(cur, buf)) if(dist[n] < 0){ dist[n]=dist[cur]+1; prev[n]=cur; q.push(n); }
  }
  if(dist[to] < 0) return pathTo(from, to);
  const out = []; let c = to;
  while(c >= 0 && c !== from){ out.push(c); c = prev[c]; }
  out.reverse();
  return out;
}

// Weg als Liste von Zellen (start ausgenommen)
function pathTo(from, to){
  const { prev, dist } = bfs(from);
  if(dist[to] < 0) return null;
  const out=[]; let c=to;
  while(c>=0 && c!==from){ out.push(c); c=prev[c]; }
  out.reverse();
  return out;
}

/* Startzelle: möglichst mittig und frei */
let startCell = -1;
{
  let best = 1e9;
  for(let i=0;i<G*G;i++){
    if(blocked[i]) continue;
    const x=i%G, y=(i/G)|0;
    /* Nicht im Pitfall-Saal anfangen. Dessen Zellen sind frei, und die
       Mitte einer solchen Zelle liegt meistens genau ueber einem Loch —
       man waere gefallen, bevor das Band ueberhaupt laeuft. */
    if(imSaal(x*CS + CS/2, y*CS + CS/2)) continue;
    /* Und nicht im Atrium: dessen mittlere Zellen liegen unter dem
       Klotz, und dort stuende man im Mauerwerk. */
    if(imAtrium(x*CS + CS/2, y*CS + CS/2)) continue;
    const d = Math.abs(x-G/2) + Math.abs(y-G/2);
    if(d < best){ best=d; startCell=i; }
  }
}
const REACH = bfs(startCell).dist;
const FREE = [];
for(let i=0;i<G*G;i++) if(REACH[i] > 2) FREE.push(i);
if(!FREE.length) for(let i=0;i<G*G;i++) if(REACH[i] >= 0) FREE.push(i);
if(!FREE.length) FREE.push(startCell);

const cellCenter = (i, y) => new THREE.Vector3((i%G)*CS+CS/2, y||0, ((i/G)|0)*CS+CS/2);

/* --------- Begehbarkeitsraster: Wände um einen Radius aufgeblasen --------- */
const SUB = 8, SG = G*SUB, SC = CS/SUB;
const SOLIDS = [];   // zusätzliche Klötze (Landmarke, Tür): [cx, cz, halfX, halfZ]

function buildOcc(clear){
  const occ = new Uint8Array(SG*SG);
  const mark = (cx,cz,hw,hd) => {
    const x0=Math.max(0,Math.floor((cx-hw)/SC)), x1=Math.min(SG-1,Math.floor((cx+hw)/SC));
    const z0=Math.max(0,Math.floor((cz-hd)/SC)), z1=Math.min(SG-1,Math.floor((cz+hd)/SC));
    for(let z=z0;z<=z1;z++) for(let x=x0;x<=x1;x++) occ[z*SG+x]=1;
  };
  for(let y=0;y<G;y++) for(let x=0;x<=G;x++)
    if(wallV[vi(x,y)]) mark(x*CS, y*CS+CS/2, 0.12+clear, CS/2+0.05);
  for(let y=0;y<=G;y++) for(let x=0;x<G;x++)
    if(wallHz[hi(x,y)]) mark(x*CS+CS/2, y*CS, CS/2+0.05, 0.12+clear);
  for(const p of PILLARS) mark(p[0]*CS+CS/2, p[1]*CS+CS/2, 0.78+clear, 0.78+clear);
  for(const s of SOLIDS){
    /* Das Gelaender der Empore steht zweieinhalb Meter ueber dem Boden.
       Fuer alles, was auf dem Hallenboden gilt — Sichtlinien, die
       Gestalt, die Frage wo etwas stehen darf —, ist dort nichts. */
    if(s[4] === 2) continue;
    mark(s[0], s[1], s[2]+clear, s[3]+clear);
  }
  return occ;
}
/* Für den Spieler wird gegen die echten Klötze geprüft. Das Raster hat
   Stufen von einer halben Zelle — an einer Wand entlang zu rennen hat
   sich dadurch angefühlt, als hake man alle paar Schritte ein. */
const BOXES = [];
const BGRID = [];
function buildBoxes(){
  BOXES.length = 0;
  for(let y=0;y<G;y++) for(let x=0;x<=G;x++)
    if(wallV[vi(x,y)]) BOXES.push({x:x*CS, z:y*CS+CS/2, hx:0.12, hz:CS/2});
  for(let y=0;y<=G;y++) for(let x=0;x<G;x++)
    if(wallHz[hi(x,y)]) BOXES.push({x:x*CS+CS/2, z:y*CS, hx:CS/2, hz:0.12});
  for(const p of PILLARS) BOXES.push({x:p[0]*CS+CS/2, z:p[1]*CS+CS/2, hx:0.78, hz:0.78});
  for(const s of SOLIDS)  BOXES.push({x:s[0], z:s[1], hx:s[2], hz:s[3], nur:s[4]|0});

  BGRID.length = 0;
  for(let i=0;i<G*G;i++) BGRID.push(null);
  for(const b of BOXES){
    const x0=Math.max(0,Math.floor((b.x-b.hx-1)/CS)), x1=Math.min(G-1,Math.floor((b.x+b.hx+1)/CS));
    const z0=Math.max(0,Math.floor((b.z-b.hz-1)/CS)), z1=Math.min(G-1,Math.floor((b.z+b.hz+1)/CS));
    for(let z=z0;z<=z1;z++) for(let x=x0;x<=x1;x++){
      const i = idx(x,z);
      (BGRID[i] || (BGRID[i] = [])).push(b);
    }
  }
}
/* ---------- Blende ----------
   Ein Camcorder stellt sich auf das ein, was vor ihm liegt. Steht man
   dicht vor einer Wand, macht er zu; sieht man in eine leere Halle, macht
   er auf. Ohne das brennt jede nahe Fläche aus, und aus einer Handlampe
   wird ein Suchscheinwerfer.
   Gemessen wird nicht das fertige Bild — es vom Grafikspeicher
   zurückzulesen hielte jeden Takt an —, sondern die Entfernung zu dem,
   was der Kegel trifft. Dieselbe Auskunft, nur billig. */
function freiBei(x, z){
  const cx = clamp(Math.floor(x/CS), 0, G-1), cz = clamp(Math.floor(z/CS), 0, G-1);
  const l = BGRID[idx(cx,cz)];
  if(!l) return true;
  for(const b of l)
    if(Math.abs(x-b.x) < b.hx && Math.abs(z-b.z) < b.hz) return false;
  return true;
}
const _blickRi = new THREE.Vector3();
let BLENDE = 1;
let SICHTWEITE = 15;   // wie weit es vor der Linse weitergeht
function blendeSchritt(dt){
  camera.getWorldDirection(_blickRi);
  const l = Math.hypot(_blickRi.x, _blickRi.z) || 1;
  const dx = _blickRi.x/l, dz = _blickRi.z/l;
  /* Schrittweite deutlich unter der Wanddicke. Mit vierzig Zentimetern
     wurde eine Wand von vierundzwanzig regelmäßig übersprungen: die
     Messung meldete freie Sicht, die Blende riss auf, und man stand vor
     einer weiß ausgebrannten Fläche. */
  let d = 15;
  for(let t = 0.5; t <= 15; t += 0.11){
    if(!freiBei(S.pos.x + dx*t, S.pos.z + dz*t)){ d = t; break; }
  }
  SICHTWEITE = d;
  /* Bezug sind gut vier Meter — so weit steht in diesem Haus meistens die
     nächste Wand. Die Blende zieht träge nach, wie eine echte. */
  /* Ganz dicht an einer Wand macht eine echte Kamera weit zu — sonst ist
     das Bild nur noch eine weiße Fläche. Deshalb reicht die Automatik
     tief hinunter. */
  const ziel = clamp(Math.pow(d/4.4, 1.3), 0.17, 1.55);
  BLENDE += (ziel - BLENDE) * Math.min(dt*1.9, 1);
}

/* Schiebt einen Kreis aus allen Klötzen heraus, die er berührt. */
const _near = [];
function resolveCircle(px, pz, r){
  _near.length = 0;
  const cx0 = clamp(Math.floor(px/CS), 0, G-1), cz0 = clamp(Math.floor(pz/CS), 0, G-1);
  for(let z=cz0-1; z<=cz0+1; z++) for(let x=cx0-1; x<=cx0+1; x++){
    if(x<0||z<0||x>=G||z>=G) continue;
    const l = BGRID[idx(x,z)];
    if(l) for(const b of l) if(_near.indexOf(b) < 0) _near.push(b);
  }
  for(let pass=0; pass<2; pass++){
    for(const b of _near){
      /* Der Klotz unter der Empore sperrt nur den Hallenboden, das
         Gelaender nur die Empore. Alles andere gilt immer. */
      if((b.nur === 1 && EBENE === 1) || (b.nur === 2 && EBENE === 0)) continue;
      const dx = px-b.x, dz = pz-b.z;
      const nx = clamp(dx, -b.hx, b.hx), nz = clamp(dz, -b.hz, b.hz);
      const ox = dx-nx, oz = dz-nz;
      const d2 = ox*ox + oz*oz;
      if(d2 >= r*r) continue;
      if(d2 > 1e-9){
        const d = Math.sqrt(d2);
        px += ox/d*(r-d); pz += oz/d*(r-d);
      } else {                        // Mittelpunkt im Klotz: kürzesten Weg raus
        const ax = b.hx + r - Math.abs(dx), az = b.hz + r - Math.abs(dz);
        if(ax < az) px += (dx < 0 ? -ax : ax);
        else        pz += (dz < 0 ? -az : az);
      }
    }
  }
  return [px, pz];
}

let OCC_RAW, OCC_P, OCC_M;
function rebuildOcc(){
  buildBoxes();
  OCC_RAW = buildOcc(0.02);        // Sichtlinien
  OCC_P   = buildOcc(CFG.radius);  // Spieler
  OCC_M   = buildOcc(0.55);        // Gestalt
}
function freeIn(occ,x,z){
  const ix=Math.floor(x/SC), iz=Math.floor(z/SC);
  return ix>=0 && iz>=0 && ix<SG && iz<SG && !occ[iz*SG+ix];
}
const freeP = (x,z) => freeIn(OCC_P,x,z);
/* ---------- Was ist zu Fuß zu erreichen? ----------
   Frei zu stehen und hinzukommen ist nicht dasselbe. Seit in der Halle
   Schränke, Kartons und Eimer stehen, gibt es Stellen, die frei sind und
   trotzdem eingeschlossen — die Lücke hinter einem Schrank zum Beispiel.
   Wer dort ein Band ablegt, legt es aus dem Spiel. Also wird einmal, wenn
   alles steht, vom Startplatz aus durchgezählt. */
/* Eigenes, feines Raster. Das Belegungsraster des Spielers ist 0,525 m
   weit — grob genug, dass eine Flutfuellung darueber durch eine Luecke
   schluepft, die zu Fuss keine ist. Ein halb so weiter Schritt deckt sich
   mit dem, was der Spieler wirklich schafft. Die Freiheit kommt weiter
   aus OCC_P, das kostet nur einen Feldzugriff — 113000 Felder sind in
   wenigen Millisekunden durchgezaehlt. */
const EC = 0.25;
const EG = Math.ceil(SPAN/EC) + 2;
let ERREICHT = null;
function erreichbarVon(x0, z0){
  const e = new Uint8Array(EG*EG);
  /* Ueber ein Loch fuehrt kein Weg. Die Stege sind 0,95 m breit, also
     liegen quer darueber immer noch mindestens drei Felder dieses
     Rasters — die Flutfuellung kommt hinueber, der Spieler also auch,
     wenn er sich Muehe gibt. */
  /* Der Klotz ist fuer dieses Raster begehbar, obwohl er ein Kloetzchen
     ist: oben drauf laeuft man, und die Treppe fuehrt hinauf. Ohne das
     galte alles, was auf der Empore liegt, als aus dem Spiel gefallen. */
  const frei = (ix, iz) => (freeP(ix*EC, iz*EC) || imKlotz(ix*EC, iz*EC))
                        && !istLoch(ix*EC, iz*EC);
  const i0 = Math.round(x0/EC), j0 = Math.round(z0/EC);
  if(i0<0 || j0<0 || i0>=EG || j0>=EG || !frei(i0, j0)) return e;
  const q = [j0*EG+i0]; e[q[0]] = 1;
  for(let k=0; k<q.length; k++){
    const i = q[k], x = i%EG, z = (i/EG)|0;
    if(x+1 < EG && !e[i+1]  && frei(x+1, z)) { e[i+1]=1;  q.push(i+1); }
    if(x-1 >= 0 && !e[i-1]  && frei(x-1, z)) { e[i-1]=1;  q.push(i-1); }
    if(z+1 < EG && !e[i+EG] && frei(x, z+1)) { e[i+EG]=1; q.push(i+EG); }
    if(z-1 >= 0 && !e[i-EG] && frei(x, z-1)) { e[i-EG]=1; q.push(i-EG); }
  }
  return e;
}
function istErreichbar(x, z){
  if(!ERREICHT) return true;
  const ix = Math.round(x/EC), iz = Math.round(z/EC);
  return ix>=0 && iz>=0 && ix<EG && iz<EG && !!ERREICHT[iz*EG+ix];
}
/* Die Gestalt haelt grosszuegig Abstand von den Loechern. Sie koennte
   die Stege nicht treffen — sie ist breiter als der Spieler und laeuft
   stur auf ihn zu —, und eine Verfolgerin, die unterwegs in ein Loch
   faellt, nimmt dem Saal jeden Schrecken. Sie wartet dann eben am
   Rand. */
const freeM = (x,z) => freeIn(OCC_M,x,z) && !lochNah(x,z,0.9);
function losClear(ax,az,bx,bz){
  const dx=bx-ax, dz=bz-az, n=Math.ceil(Math.hypot(dx,dz)/0.28);
  for(let i=1;i<n;i++){ const t=i/n; if(!freeIn(OCC_RAW, ax+dx*t, az+dz*t)) return false; }
  return true;
}

/* ==================== 4  Aufbau der Halle ==================== */

/* ---------- Geometrien zusammenlegen ----------
   Viele kleine Teile zu einer Geometrie verschmelzen: ein Zeichenbefehl
   statt zwanzig. Jedes Teil bringt seine Lage als Matrix mit, und wer
   will, auch eine Farbe — die landet dann als Attribut an den Ecken und
   färbt genau dieses Teil ein. Das ist in dieser Fassung von three der
   einzige Weg zu einer Farbe je Stück: instanceColor erreicht das
   Fragment nicht, weil vColor dort nur bei USE_COLOR überhaupt
   deklariert wird, und der Renderer stolpert zusätzlich, sobald sich
   zwei Netze ein Material teilen und nur eines davon Instanzfarben hat.
   Eckenfarben haben keines dieser Probleme. */
function verschmelze(teile){
  let nV = 0, nI = 0, farbig = false;
  for(const [g, , f] of teile){ nV += g.attributes.position.count; nI += g.index.count; if(f) farbig = true; }
  const pos = new Float32Array(nV*3), nor = new Float32Array(nV*3), uvs = new Float32Array(nV*2);
  const col = farbig ? new Float32Array(nV*3) : null;
  const idx = (nV > 65535 ? new Uint32Array(nI) : new Uint16Array(nI));
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  let vo = 0, io = 0;
  for(const [g, m, f] of teile){
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    nm.getNormalMatrix(m);
    for(let i=0;i<P.count;i++){
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      pos[(vo+i)*3] = v.x; pos[(vo+i)*3+1] = v.y; pos[(vo+i)*3+2] = v.z;
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nor[(vo+i)*3] = v.x; nor[(vo+i)*3+1] = v.y; nor[(vo+i)*3+2] = v.z;
      if(U){ uvs[(vo+i)*2] = U.getX(i); uvs[(vo+i)*2+1] = U.getY(i); }
      if(col){ col[(vo+i)*3] = f ? f.r : 1; col[(vo+i)*3+1] = f ? f.g : 1; col[(vo+i)*3+2] = f ? f.b : 1; }
    }
    const I = g.index;
    for(let i=0;i<I.count;i++) idx[io+i] = I.getX(i) + vo;
    vo += P.count; io += I.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal',   new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv',       new THREE.BufferAttribute(uvs, 2));
  if(col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}
function lage(x, y, z, rx, ry, rz){
  const m = new THREE.Matrix4();
  m.makeRotationFromEuler(new THREE.Euler(rx||0, ry||0, rz||0, 'ZYX'));
  m.setPosition(x, y, z);
  return m;
}


const m4=new THREE.Matrix4(), qt=new THREE.Quaternion(), vv=new THREE.Vector3(), s1=new THREE.Vector3(1,1,1);
function place(mesh, i, x, y, z, rot){
  qt.setFromEuler(new THREE.Euler(0, rot, 0));
  vv.set(x,y,z);
  mesh.setMatrixAt(i, m4.compose(vv,qt,s1));
}

/* Ein Stueck Boden. Die Lage kommt aus der Welt, und die Textur auch:
   die Bahnen des Teppichs laufen ueber die ganze Etage durch, also darf
   das UV nicht bei jedem Teilstueck wieder bei null anfangen, sonst
   sieht man die Naht zwischen zwei Rechtecken sofort. */
function bodenFlaeche(x0, z0, x1, z1, y, unten){
  const g = new THREE.PlaneGeometry(x1-x0, z1-z0);
  g.rotateX(unten ? Math.PI/2 : -Math.PI/2);
  g.translate((x0+x1)/2, y||0, (z0+z1)/2);
  const P = g.attributes.position, U = g.attributes.uv;
  for(let i=0;i<U.count;i++) U.setXY(i, P.getX(i)/SPAN, P.getZ(i)/SPAN);
  return g;
}

/* Der Boden ist nicht mehr eine Platte, denn in den Pitfall-Saelen fehlt
   er stellenweise. Also wird die Etage in waagerechte Baender zerlegt:
   an jeder Lochkante faengt ein neues Band an, und in jedem Band bleibt
   vom Boden uebrig, was kein Loch ueberdeckt. Das ergibt exakt
   rechteckige Reste ohne Ueberlappung, egal wie die Loecher liegen. */
function rechteckeOhne(alle){
  const grenzen = new Set([0, SPAN]);
  for(const l of alle){ grenzen.add(l[1]); grenzen.add(l[3]); }
  const zl = [...grenzen].sort((a,b) => a-b);
  const teile = [];
  for(let k=0;k<zl.length-1;k++){
    const za = zl[k], zb = zl[k+1];
    if(zb - za < 1e-4) continue;
    const zm = (za+zb)/2;
    const quer = alle.filter(l => l[1] <= zm && l[3] >= zm)
                     .map(l => [l[0], l[2]])
                     .sort((a,b) => a[0]-b[0]);
    let x = 0;
    for(const [xa, xb] of quer){
      if(xa > x + 1e-4) teile.push([x, za, xa, zb]);
      if(xb > x) x = xb;
    }
    if(x < SPAN - 1e-4) teile.push([x, za, SPAN, zb]);
  }
  return teile;
}

const BODEN_LOECHER = [];
for(const p of PITFALLS) for(const l of p.loecher) BODEN_LOECHER.push(l);
const floorM = new THREE.Mesh(
  BODEN_LOECHER.length
    ? verschmelze(rechteckeOhne(BODEN_LOECHER)
        .map(t => [bodenFlaeche(t[0], t[1], t[2], t[3], 0), new THREE.Matrix4()]))
    : bodenFlaeche(0, 0, SPAN, SPAN, 0),
  MAT.floor);
floorM.receiveShadow = true; scene.add(floorM);

/* Unter jedem Loch ein Schacht, der nach unten offen bleibt: vier
   Waende mit Geschossabsaetzen, darunter ein paar Lagen Dunst, und
   ganz unten, viel zu tief fuer jedes Auge, ein Abschluss.
   Keine Oberseite — die waere beim Fallen ein Deckel ueber dem Kopf,
   und gerade das Loch ueber einem ist das, was man dort unten noch
   sieht: ein helles Viereck, das kleiner wird.
   Die Waende sind fein genug unterteilt, dass die Farbe an ihren Ecken
   einen Verlauf tragen kann: oben voll, bei sechzehn Metern bei Null.
   Deshalb sieht man einen Tunnel und trotzdem kein Ende. */
/* Der Verlauf faellt nicht gerade ab, sondern wie Nebel: schnell in
   den ersten Metern, danach immer langsamer, und nie ganz auf Null.
   Ein gerader Verlauf hat beide Male danebengelegen — mit flacher
   Neigung sah das Loch aus wie eine gemauerte Wanne, mit steiler wie
   ein zugeklebtes Rechteck. Was man will, ist das, was ein Blick in
   einen tiefen Schacht wirklich macht: die Wand ist an der Kante
   deutlich, zwei Meter tiefer ahnt man sie, und ab fuenf ist sie weg,
   ohne dass man sagen koennte, wo genau. */
/* Die obere Wand ist sechs Meter hoch, und die Fugentextur wiederholt
   sich darauf neunmal — das sind siebzig Zentimeter je Geschosslage.
   Der Verlauf laeuft etwas sanfter aus, sonst waere die zweite Fuge
   schon schwarz und die Flucht nicht zu sehen. Weiter unten braucht
   es weder Segmente noch Fugen: dort ist nichts mehr zu sehen, und
   bei achtundvierzig Loechern zahlt sich jedes gesparte Dreieck
   achtundvierzigmal aus. */
const SCHACHT_T = 45.0, OBEN_H = 6.0, DUNST_WEG = 1.30;
if(PITFALLS.length){
  const teile = [], weiss = new THREE.Color(1,1,1);
  const dunstT = [], grundT = [];
  for(const p of PITFALLS) for(const l of p.loecher){
    const b = l[2]-l[0], t = l[3]-l[1], mx = (l[0]+l[2])/2, mz = (l[1]+l[3])/2;
    /* Die Wand kommt in zwei Stuecken. Das obere ist zwoelf Meter hoch
       und fein unterteilt, denn dort passiert der Verlauf; das untere
       reicht bis ganz hinunter und braucht kein einziges Segment mehr,
       weil es ohnehin schwarz ist. Eine einzige Wand ueber
       hundertsechzig Meter haette Stufen von vier Metern gehabt — der
       Verlauf waere darin gar nicht vorgekommen. */
    const uH = SCHACHT_T - OBEN_H, uY = -OBEN_H - uH/2, oY = -OBEN_H/2;
    const seiten = [[b, mx, l[1], 0], [b, mx, l[3], Math.PI],
                    [t, l[0], mz, Math.PI/2], [t, l[2], mz, -Math.PI/2]];
    for(const [breite, sx, sz, ry] of seiten){
      const quer = (ry === 0 || ry === Math.PI);
      teile.push([new THREE.PlaneGeometry(breite, OBEN_H, 1, 20),
                  lage(quer ? sx : sx, oY, quer ? sz : sz, 0, ry, 0), weiss]);
      teile.push([new THREE.PlaneGeometry(breite, uH, 1, 1),
                  lage(sx, uY, sz, 0, ry, 0), weiss]);
    }
    /* Und der Dunst: vier Lagen, die sich von oben zu einer dichten
       Flaeche addieren und den Grund schlucken. */
    /* Der Dunst steht genau dort, wo die Wand sich verliert — tiefer
       waere er nie zu sehen, hoeher saehe er aus wie ein Deckel. */
    /* Drei Lagen statt fuenf: bei achtundvierzig Loechern kostet jede
       weitere Lage mehr, als sie an Dichte bringt. */
    for(let k=0; k<3; k++){
      const g = new THREE.PlaneGeometry(b-0.02, t-0.02); g.rotateX(-Math.PI/2);
      dunstT.push([g, lage(mx, -2.6 - k*1.15, mz)]);
    }
    const gg = new THREE.PlaneGeometry(b, t); gg.rotateX(-Math.PI/2);
    grundT.push([gg, lage(mx, -SCHACHT_T, mz)]);
  }
  const geo = verschmelze(teile);
  const P = geo.attributes.position, C = geo.attributes.color;
  for(let i=0;i<P.count;i++){
    const k = Math.exp(-Math.max(0, -P.getY(i) - 0.28) / DUNST_WEG);
    C.setXYZ(i, k, k, k);
  }
  const m = new THREE.Mesh(geo, MAT.schacht);
  m.name = 'schaechte'; m.castShadow = false; m.receiveShadow = quality.shadows;
  scene.add(m);

  const d = new THREE.Mesh(verschmelze(dunstT), MAT.dunst);
  d.name = 'dunst'; d.renderOrder = 2;
  d.castShadow = d.receiveShadow = false;
  scene.add(d);

  /* Der Abschluss ganz unten, schwarz und ohne Nebel: nur dafuer da,
     dass der Blick nirgends aus dem Schacht hinausfaellt. */
  const gr = new THREE.Mesh(verschmelze(grundT), MAT.abgrund);
  gr.name = 'schachtgrund'; gr.castShadow = gr.receiveShadow = false;
  scene.add(gr);
}

/* Ueber dem Atrium fehlt die Rasterdecke: dort geht der Raum weiter nach
   oben. Dieselbe Zerlegung wie beim Boden, nur ein einziges Loch. */
const DECKEN_LOCH = ATRIUM ? [[ATRIUM.x0, ATRIUM.z0, ATRIUM.x1, ATRIUM.z1]] : [];
const deckeHoehe = (x, z) => (ATRIUM && x > ATRIUM.x0 && x < ATRIUM.x1
                                     && z > ATRIUM.z0 && z < ATRIUM.z1) ? ATRIUM_H : WH;
const ceilM = new THREE.Mesh(
  DECKEN_LOCH.length
    ? verschmelze(rechteckeOhne(DECKEN_LOCH)
        .map(t => [bodenFlaeche(t[0], t[1], t[2], t[3], WH, true), new THREE.Matrix4()]))
    : bodenFlaeche(0, 0, SPAN, SPAN, WH, true),
  MAT.ceil);
/* Die Decke nimmt keine Schatten an, und das ist nicht gespart, sondern
   richtig: die Leuchten sitzen in ihrer eigenen Ebene. Eine Fläche kann
   von einem Licht, das in ihr liegt, nicht beleuchtet werden — also kann
   dort auch nichts Schatten werfen. Was an der Decke an Helligkeit zu
   sehen ist, kommt aus dem Raum zurück, und das kommt von überall. Die
   Schattenkarte zeichnete trotzdem die Wandoberkanten darauf, mit
   Treppenstufen, weil eine Punktleuchte ihre Karte auf sechs Seiten
   verteilen muss. Schwarze Zacken an jeder Wandkante, wo in Wirklichkeit
   gar nichts ist. */
ceilM.receiveShadow = false;
scene.add(ceilM);
/* Und drei Meter darueber die Decke des Atriums. */
if(ATRIUM){
  const ad = new THREE.Mesh(
    bodenFlaeche(ATRIUM.x0, ATRIUM.z0, ATRIUM.x1, ATRIUM.z1, ATRIUM_H, true), MAT.ceil);
  ad.receiveShadow = false; ad.name = 'atriumdecke';
  scene.add(ad);
}

/* ---------- Das Deckenraster ----------
   Bis hierher war die Decke eine glatte Platte mit aufgemaltem Raster.
   Das ist der Grund, warum sie wie eine Tapete an der Decke aussah und
   nicht wie eine Decke: ein echtes Rasterfeld hängt in einem Gerüst aus
   T-Schienen, die drei Zentimeter tiefer liegen als die Platten. Dieser
   eine Zentimeter Tiefe ist das, was das Auge als Decke erkennt — die
   Schienen fangen streifendes Licht ab, werfen jede ihren eigenen
   Schattenstrich, und auf einmal hat der Raum oben eine Richtung.
   Zwei Scharen langer, dünner Leisten, instanziert; Schatten werfen sie
   nicht, dafür sind sie zu dünn, aber sie nehmen Licht an. */
/* Eine Schiene, die quer durch das offene Atrium laeuft, haengt an
   nichts. Also wird jede Bahn am Atrium geteilt — zwei Stuecke aussen auf
   der unteren Decke, eines innen auf der oberen. Dafuer sind es jetzt
   verschmolzene Leisten statt Kopien: ein Zeichenbefehl fuer alle, und
   jede darf ihre eigene Laenge haben. */
const SCHIENE_B = 0.028, SCHIENE_H = 0.035;
{
  const teile = [];
  const bahn = (laenge, mx, my, mz, ry) => {
    if(laenge < 0.08) return;
    teile.push([new THREE.BoxGeometry(laenge, SCHIENE_H, SCHIENE_B),
                lage(mx, my, mz, 0, ry, 0)]);
  };
  const nRaster = Math.floor(SPAN/(CS/2)) + 1;
  const A = ATRIUM;
  for(let i=0;i<nRaster;i++){
    const o = i*(CS/2);
    // Bahn in x-Richtung, bei z = o
    if(A && o > A.z0 && o < A.z1){
      bahn(A.x0,          A.x0/2,            WH - SCHIENE_H/2,       o, 0);
      bahn(SPAN - A.x1,  (A.x1 + SPAN)/2,    WH - SCHIENE_H/2,       o, 0);
      bahn(A.x1 - A.x0,  (A.x0 + A.x1)/2,    ATRIUM_H - SCHIENE_H/2, o, 0);
    } else bahn(SPAN, SPAN/2, WH - SCHIENE_H/2, o, 0);
    // Bahn in z-Richtung, bei x = o
    if(A && o > A.x0 && o < A.x1){
      bahn(A.z0,          o, WH - SCHIENE_H/2,       A.z0/2,         Math.PI/2);
      bahn(SPAN - A.z1,   o, WH - SCHIENE_H/2,      (A.z1 + SPAN)/2, Math.PI/2);
      bahn(A.z1 - A.z0,   o, ATRIUM_H - SCHIENE_H/2,(A.z0 + A.z1)/2, Math.PI/2);
    } else bahn(SPAN, o, WH - SCHIENE_H/2, SPAN/2, Math.PI/2);
  }
  const rasterMesh = new THREE.Mesh(verschmelze(teile), MAT.schiene);
  rasterMesh.receiveShadow = false;      // dasselbe wie bei der Decke
  rasterMesh.name = 'deckenraster';
  scene.add(rasterMesh);
}

/* Liegt der Punkt in einer Zelle, die es gibt und in der kein Pfeiler
   steht? Das Begehbarkeitsraster OCC_RAW wäre genauer, aber es wird erst
   gebaut, wenn alles steht — wer es hier schon abfragt, liest in einem
   Feld, das es noch nicht gibt. Genau das hat beim ersten Versuch mit
   den Kabeln den ganzen Aufbau abgebrochen. */
function zelleFrei(x, z){
  const cx = Math.floor(x/CS), cz = Math.floor(z/CS);
  if(cx < 0 || cz < 0 || cx >= G || cz >= G) return false;
  return !blocked[idx(cx, cz)];
}
const segs = [];   // [x, z, rotY]
for(let y=0;y<G;y++) for(let x=0;x<=G;x++) if(wallV[vi(x,y)]) segs.push([x*CS, y*CS+CS/2, Math.PI/2]);
for(let y=0;y<=G;y++) for(let x=0;x<G;x++) if(wallHz[hi(x,y)]) segs.push([x*CS+CS/2, y*CS, 0]);

/* Die Waende rings um das Atrium sind doppelt so hoch, und wo keine
   steht, haengt stattdessen ein Sturz unter der oberen Decke. Beides
   passt nicht in die normale Liste — also raus damit. Nebenbei haelt das
   auch alles von diesen Waenden fern, was sich sonst an eine Wand
   haengt: ein Heizkoerper in sieben Metern Hoehe waere kein Fund,
   sondern ein Fehler. */
const AT_SEGS = [];
if(ATRIUM){
  const A = ATRIUM;
  const amRand = w => (w[2] !== 0
    ? (Math.abs(w[0]-A.x0) < 0.01 || Math.abs(w[0]-A.x1) < 0.01) && w[1] > A.z0 && w[1] < A.z1
    : (Math.abs(w[1]-A.z0) < 0.01 || Math.abs(w[1]-A.z1) < 0.01) && w[0] > A.x0 && w[0] < A.x1);
  for(let i=segs.length-1; i>=0; i--) if(amRand(segs[i])) AT_SEGS.push(segs.splice(i,1)[0]);
}

/* ---------- Jede Bahn ein anderer Ton ----------
   Die stärkste Ursache dafür, dass so eine Halle immer gleich aussieht,
   ist nicht die Form, sondern die Farbe: eine einzige Tapete über
   vierundachtzig Meter. In Wirklichkeit gibt es das nicht. Eine Wand
   steht in der Sonne und bleicht aus, die daneben steht im Schatten und
   bleibt satt; eine ist später gestrichen, eine hat Wasser gesehen. Das
   Auge liest diese Unterschiede, noch bevor es die Form liest.

   Erster Versuch war instanceColor — eine Farbe je Kopie, ein Byte je
   Wand. Das geht in dieser Fassung von three nicht, und zwar aus zwei
   Gründen, die beide erst beim Zeichnen auffallen: color_pars_fragment
   deklariert vColor nur bei USE_COLOR, die Farbe kommt im Fragment also
   nie an; und der Renderer prüft beim Materialwechsel zwar, ob ein Netz
   instanziert ist, nicht aber, ob es Instanzfarben hat — teilen sich
   zwei Netze ein Material und hat nur eines davon welche, behält er das
   zuerst übersetzte Programm und sucht danach ein Attribut, das am
   anderen Netz nicht existiert. Dasselbe gilt für das gemeinsame
   Tiefenmaterial der Schattenstufe. Ergebnis war ein Lesefehler auf
   null, bei jedem einzelnen Bild.
   Also ein paar Materialkopien statt einer Farbe je Wand: fünf Tonstufen,
   fünf Zeichenbefehle. Das ist nichts gegen die vierhundert, die ohnehin
   laufen, und es sieht genauso aus. */
/* Ein Material für alle Wände, aber eine Farbe je Wand: die Töne
   stecken als Eckenfarben in der verschmolzenen Geometrie. Ein eigenes
   Material je Ton hätte dasselbe Bild ergeben und ein Drittel mehr Zeit
   gekostet — fünf Programme, zwischen denen die Zeichenstufe bei jedem
   Bild hin- und herschaltet. */
function tonMaterial(mat, wrap){
  const m = mat.clone();
  m.vertexColors = true;
  /* clone() nimmt onBeforeCompile nicht mit — ohne das hier hätte die
     Kopie keine Streuung mehr und fiele sofort als andere Wand auf. */
  if(wrap) mitStreuung(m, wrap);
  return m;
}
/* Welcher Ton auf welche Wand? Fleckig über die Halle verteilt, nicht
   Wand für Wand zufällig: benachbarte Wände gehören meist zum selben
   Raum und sind dann auch gleich alt. */
const _ton = new THREE.Color();
function wandTon(x, z, spanne, fein){
  const gross = Math.sin(x*0.085) * Math.cos(z*0.071)
              + Math.sin((x+z)*0.041)*0.6;
  const b = 1 + gross*spanne + (rnd()-0.5)*(fein === undefined ? spanne : fein);
  /* Was ausbleicht, verliert zuerst das Gelb — deshalb wandert der helle
     Ton nach Grau und der dunkle nach Oliv. */
  return _ton.setRGB(b, b*(1 - (b-1)*0.22), b*(1 - (b-1)*0.55)).clone();
}
const MAT_WAND = tonMaterial(MAT.wall,  0.42);
const MAT_SOCK = tonMaterial(MAT.base,  0.42);
const MAT_PFEI = tonMaterial(MAT.wall2, 0.42);
const wandGeo = new THREE.BoxGeometry(CS, WH, 0.24);
const sockGeo = new THREE.BoxGeometry(CS, 0.13, 0.32);
let wallMesh = null, baseMesh = null;
{
  const w = [], b = [];
  for(const s of segs){
    const f = wandTon(s[0], s[1], 0.085, 0.085);
    w.push([wandGeo, lage(s[0], WH/2,  s[1], 0, s[2], 0), f]);
    b.push([sockGeo, lage(s[0], 0.065, s[1], 0, s[2], 0), f]);
  }
  wallMesh = new THREE.Mesh(verschmelze(w), MAT_WAND);
  baseMesh = new THREE.Mesh(verschmelze(b), MAT_SOCK);
  wallMesh.castShadow = wallMesh.receiveShadow = quality.shadows;
  baseMesh.receiveShadow = quality.shadows;
  scene.add(wallMesh, baseMesh);
}

/* ---------- Der Randwinkel ----------
   Dort, wo eine Wand an eine Rasterdecke stößt, sitzt immer ein Winkel
   aus lackiertem Blech: auf ihm liegt die äußerste Reihe Platten auf.
   Er ist zwei Zentimeter hoch und steht einen Zentimeter vor — und
   genau dieser Zentimeter ist das, was einen Raum gebaut aussehen lässt
   statt zusammengesteckt. Ohne ihn stößt die Wandfläche stumpf an die
   Deckenfläche, und man sieht die Naht als Strich, nicht als Kante. */
const winkelMesh = new THREE.InstancedMesh(
  new THREE.BoxGeometry(CS, 0.030, 0.24 + 0.030), MAT.schiene, segs.length);
segs.forEach((w,i)=> place(winkelMesh, i, w[0], WH - 0.045, w[1], w[2]));
winkelMesh.receiveShadow = quality.shadows;
scene.add(winkelMesh);

/* Die Kantenschatten sind raus. Ein Streifen, der um jede Wand
   herumläuft, ist kein Schatten: er liegt überall gleich, egal wo das
   Licht herkommt, und genau das sieht man. Was hier Schatten wirft,
   wirft sie jetzt richtig — von der Lampe, mit einer Schattenkarte. */

const PW = 1.55;
/* Auch die Pfeiler bekommen ihren Ton. Sie stehen einzeln im Raum und
   werden im Lichtkegel einer nach dem anderen sichtbar — stünde dort
   dreißigmal dieselbe Säule, merkte man das sofort. */
const pilGeo  = new THREE.BoxGeometry(PW, WH, PW);
const psokGeo = new THREE.BoxGeometry(PW+0.16, 0.13, PW+0.16);
if(PILLARS.length){
  const pm = [], pb = [];
  for(const p of PILLARS){
    const x=p[0]*CS+CS/2, z=p[1]*CS+CS/2;
    const f = wandTon(x, z, 0.080, 0.16);
    pm.push([pilGeo,  lage(x, WH/2,  z), f]);
    pb.push([psokGeo, lage(x, 0.065, z), f]);
  }
  const mp = new THREE.Mesh(verschmelze(pm), MAT_PFEI);
  const mb = new THREE.Mesh(verschmelze(pb), MAT_SOCK);
  mp.castShadow = mp.receiveShadow = quality.shadows;
  mb.receiveShadow = quality.shadows;
  scene.add(mp, mb);
}
/* Derselbe Winkel läuft oben um jeden Pfeiler. */
{
  const pw = new THREE.InstancedMesh(
    new THREE.BoxGeometry(PW + 0.060, 0.030, PW + 0.060), MAT.schiene,
    Math.max(1, PILLARS.length));
  PILLARS.forEach((p,i)=> place(pw, i, p[0]*CS+CS/2, WH - 0.045, p[1]*CS+CS/2, 0));
  pw.count = PILLARS.length;
  scene.add(pw);
}

/* ---------- Das Atrium: Waende, Klotz, Treppe, Empore ----------
   Alles, was diese eine Stelle von den anderen dreihundertvierundachtzig
   Zellen unterscheidet, steht hier beieinander. */
if(ATRIUM){
  const A = ATRIUM;
  /* --- Die Waende ringsum, doppelt hoch oder als Sturz --- */
  {
    const key = (x,z) => x.toFixed(2) + '|' + z.toFixed(2);
    const da = new Set(AT_SEGS.map(w => key(w[0], w[1])));
    const kanten = [];
    for(let k=0;k<AT_Z;k++){
      kanten.push([A.x0, (A.by+k)*CS + CS/2, Math.PI/2]);
      kanten.push([A.x1, (A.by+k)*CS + CS/2, Math.PI/2]);
      kanten.push([(A.bx+k)*CS + CS/2, A.z0, 0]);
      kanten.push([(A.bx+k)*CS + CS/2, A.z1, 0]);
    }
    /* Die Tapete muss mitwachsen. Eine Kachel ist gut siebzig Zentimeter
       hoch; auf einer doppelt hohen Wand braucht es also doppelt so
       viele, sonst ist das Muster gestreckt und die Wand sieht aus wie
       ein Foto, das jemand in die Hoehe gezogen hat. */
    const hochGeo  = new THREE.BoxGeometry(CS, ATRIUM_H, 0.24);
    const sturzGeo = new THREE.BoxGeometry(CS, ATRIUM_H - WH, 0.24);
    for(const g of [hochGeo, sturzGeo]){
      const U = g.attributes.uv, f = g.parameters.height / WH;
      for(let i=0;i<U.count;i++) U.setXY(i, U.getX(i), U.getY(i)*f);
    }
    const wT = [], sT = [];
    for(const k of kanten){
      const f = wandTon(k[0], k[1], 0.085, 0.085);
      if(da.has(key(k[0], k[1]))){
        wT.push([hochGeo, lage(k[0], ATRIUM_H/2, k[1], 0, k[2], 0), f]);
        sT.push([sockGeo, lage(k[0], 0.065,      k[1], 0, k[2], 0), f]);
      } else {
        /* Kein Mauerwerk, aber ein Sturz: ohne ihn saehe man an der Kante
           der unteren Decke in den Hohlraum dahinter, und das Atrium
           haette oben vier offene Schlitze. */
        wT.push([sturzGeo, lage(k[0], (WH + ATRIUM_H)/2, k[1], 0, k[2], 0), f]);
      }
    }
    const mw = new THREE.Mesh(verschmelze(wT), MAT_WAND);
    mw.castShadow = mw.receiveShadow = quality.shadows;
    mw.name = 'atriumwand';
    scene.add(mw);
    if(sT.length){
      const ms = new THREE.Mesh(verschmelze(sT), MAT_SOCK);
      ms.receiveShadow = quality.shadows;
      scene.add(ms);
    }
    /* Der Randwinkel sitzt oben, wo die obere Decke aufliegt. */
    const aw = new THREE.InstancedMesh(
      new THREE.BoxGeometry(CS, 0.030, 0.24 + 0.030), MAT.schiene, kanten.length);
    kanten.forEach((k,i)=> place(aw, i, k[0], ATRIUM_H - 0.045, k[1], k[2]));
    aw.receiveShadow = quality.shadows;
    scene.add(aw);
  }

  /* --- Der Klotz: vier Aussenflaechen, zwei Schachtflaechen ---
     Gebaut wird er aus Flaechen und nicht aus einem Kasten, weil eine
     Kastenseite ihre Tapete auf null bis eins abbildet, egal wie breit
     sie ist: ein acht Meter breiter Kasten traegt dieselben sechs
     Kacheln wie eine vier Meter breite Wand, und das sieht man sofort. */
  const wandFlaeche = (b, h) => {
    const g = new THREE.PlaneGeometry(b, h);
    const U = g.attributes.uv;
    for(let i=0;i<U.count;i++) U.setXY(i, U.getX(i)*(b/CS), U.getY(i)*(h/WH));
    return g;
  };
  {
    const t = [], so = [];
    const flaeche = (b, mx, mz, ry) => {
      if(b < 0.05) return;
      t.push([wandFlaeche(b, EMP_H), lage(mx, EMP_H/2, mz, 0, ry, 0),
              wandTon(mx, mz, 0.080, 0.16)]);
    };
    const sockel = (b, mx, mz, ry, raus) => {
      if(b < 0.05) return;
      const g = new THREE.BoxGeometry(b, 0.13, 0.10);
      const dx = Math.sin(ry) * 0.05 * raus, dz = Math.cos(ry) * 0.05 * raus;
      /* Die Farbe muss mit: MAT_SOCK liest sie aus den Ecken, und ein
         Teil ohne Farbattribut kaeme schwarz heraus. */
      so.push([g, lage(mx + dx, 0.065, mz + dz, 0, ry, 0),
               wandTon(mx, mz, 0.080, 0.16)]);
    };
    // vorn (nach -z), vom Treppenschacht geteilt
    flaeche(A.tx0 - A.kx0, (A.kx0 + A.tx0)/2, A.kz0, Math.PI);
    flaeche(A.kx1 - A.tx1, (A.tx1 + A.kx1)/2, A.kz0, Math.PI);
    sockel(A.tx0 - A.kx0, (A.kx0 + A.tx0)/2, A.kz0, Math.PI, 1);
    sockel(A.kx1 - A.tx1, (A.tx1 + A.kx1)/2, A.kz0, Math.PI, 1);
    // hinten (nach +z)
    flaeche(A.kx1 - A.kx0, (A.kx0 + A.kx1)/2, A.kz1, 0);
    sockel(A.kx1 - A.kx0, (A.kx0 + A.kx1)/2, A.kz1, 0, 1);
    // links (nach -x) und rechts (nach +x)
    flaeche(A.kz1 - A.kz0, A.kx0, (A.kz0 + A.kz1)/2, -Math.PI/2);
    flaeche(A.kz1 - A.kz0, A.kx1, (A.kz0 + A.kz1)/2,  Math.PI/2);
    sockel(A.kz1 - A.kz0, A.kx0, (A.kz0 + A.kz1)/2, -Math.PI/2, 1);
    sockel(A.kz1 - A.kz0, A.kx1, (A.kz0 + A.kz1)/2,  Math.PI/2, 1);
    // die beiden Waende des Treppenschachts, nach innen gewandt
    flaeche(A.tz1 - A.kz0, A.tx0, (A.kz0 + A.tz1)/2,  Math.PI/2);
    flaeche(A.tz1 - A.kz0, A.tx1, (A.kz0 + A.tz1)/2, -Math.PI/2);
    const mk = new THREE.Mesh(verschmelze(t), MAT_WAND);
    mk.castShadow = mk.receiveShadow = quality.shadows;
    mk.name = 'empore';
    scene.add(mk);
    const ms = new THREE.Mesh(verschmelze(so), MAT_SOCK);
    ms.receiveShadow = quality.shadows;
    scene.add(ms);
  }

  /* --- Die Empore selbst: derselbe Teppich, drei Rechtecke --- */
  {
    const t = [
      [A.kx0, A.kz0, A.tx0, A.kz1],
      [A.tx1, A.kz0, A.kx1, A.kz1],
      [A.tx0, A.tz1, A.tx1, A.kz1]
    ].map(r => [bodenFlaeche(r[0], r[1], r[2], r[3], EMP_H), new THREE.Matrix4()]);
    const m = new THREE.Mesh(verschmelze(t), MAT.floor);
    m.receiveShadow = true; m.name = 'emporeboden';
    scene.add(m);
  }

  /* --- Die Treppe: dreizehn Tritte, dreizehn Setzstufen ---
     Die Tritte tragen denselben Teppich wie die Halle und bekommen ihre
     Textur aus der Weltlage — so laeuft das Muster ueber die Treppe
     weiter, statt auf jeder Stufe neu anzufangen. Die Setzstufen sind
     lackiert und brauchen gar keine. */
  {
    const TR_N = 13;
    const stufe = EMP_H / TR_N, gang = (A.tz1 - A.kz0) / TR_N;
    const tritte = [], setz = [];
    for(let i=0;i<TR_N;i++){
      const y = (i+1)*stufe, za = A.kz0 + i*gang;
      tritte.push([bodenFlaeche(A.tx0, za, A.tx1, za + gang, y), new THREE.Matrix4()]);
      setz.push([new THREE.PlaneGeometry(A.tx1 - A.tx0, stufe),
                 lage((A.tx0 + A.tx1)/2, y - stufe/2, za, 0, Math.PI, 0),
                 wandTon(A.tx0, za, 0.060, 0.05)]);
    }
    const mt = new THREE.Mesh(verschmelze(tritte), MAT.floor);
    mt.receiveShadow = quality.shadows; mt.name = 'treppe';
    const msz = new THREE.Mesh(verschmelze(setz), MAT_SOCK);
    msz.receiveShadow = quality.shadows;
    scene.add(mt, msz);
  }

  /* --- Das Gelaender ---
     Es laeuft einmal um die Empore und einmal um den Treppenschacht, und
     es ist nicht Schmuck: ohne es koennte man im Dunkeln von der Empore
     treten oder seitlich in den Schacht, und beides waere ein Sturz ohne
     Ansage. Fallen soll man in dieser Etage nur in die Loecher, und die
     sieht man kommen. */
  {
    const H = 1.02, R = 0.045;
    const t = [];
    const laeufe = [
      [A.kx0 + 0.06, A.kz0,        A.kx0 + 0.06, A.kz1],
      [A.kx1 - 0.06, A.kz0,        A.kx1 - 0.06, A.kz1],
      [A.kx0,        A.kz1 - 0.06, A.kx1,        A.kz1 - 0.06],
      [A.kx0,        A.kz0 + 0.06, A.tx0,        A.kz0 + 0.06],
      [A.tx1,        A.kz0 + 0.06, A.kx1,        A.kz0 + 0.06],
      [A.tx0 - 0.06, A.kz0,        A.tx0 - 0.06, A.tz1],
      [A.tx1 + 0.06, A.kz0,        A.tx1 + 0.06, A.tz1]
    ];
    for(const l of laeufe){
      const dx = l[2]-l[0], dz = l[3]-l[1];
      const laenge = Math.hypot(dx, dz);
      if(laenge < 0.2) continue;
      const ry = Math.atan2(dx, dz) + Math.PI/2;   // Laengsachse des Kastens
      const mx = (l[0]+l[2])/2, mz = (l[1]+l[3])/2;
      for(const hy of [EMP_H + H, EMP_H + H*0.52])
        t.push([new THREE.BoxGeometry(laenge, R, R), lage(mx, hy, mz, 0, ry, 0)]);
      /* Pfosten etwa alle anderthalb Meter, und immer einer am Ende. */
      const nP = Math.max(2, Math.round(laenge/1.5) + 1);
      for(let i=0;i<nP;i++){
        const u = i/(nP-1);
        t.push([new THREE.BoxGeometry(R, H, R),
                lage(l[0] + dx*u, EMP_H + H/2, l[1] + dz*u)]);
      }
      /* Der Klotz, auf dem das Gelaender steht: nur oben im Weg. */
      SOLIDS.push([mx, mz, Math.abs(dx)/2 + 0.09, Math.abs(dz)/2 + 0.09, 2]);
    }
    const m = new THREE.Mesh(verschmelze(t), MAT.schiene);
    m.castShadow = quality.shadows; m.receiveShadow = quality.shadows;
    m.name = 'gelaender';
    scene.add(m);
  }

  /* --- Und der Klotz als Hindernis: unten mauert er, oben nicht ---
     Drei Rechtecke, weil der Treppenschacht ausgespart bleiben muss. */
  SOLIDS.push([(A.kx0 + A.tx0)/2, (A.kz0 + A.kz1)/2,
               (A.tx0 - A.kx0)/2, (A.kz1 - A.kz0)/2, 1]);
  SOLIDS.push([(A.tx1 + A.kx1)/2, (A.kz0 + A.kz1)/2,
               (A.kx1 - A.tx1)/2, (A.kz1 - A.kz0)/2, 1]);
  SOLIDS.push([(A.tx0 + A.tx1)/2, (A.tz1 + A.kz1)/2,
               (A.tx1 - A.tx0)/2, (A.kz1 - A.tz1)/2, 1]);
}

/* ---------- Deckenleuchten, mit toten Zonen ---------- */
/* Eine Deckenkachel ist hier 2,10 m groß (eine Rasterzelle von 4,20 m,
   in der Mitte geteilt). Eine Leuchte, die in eine Kachel gehört, ist
   also knapp zwei Meter lang — und sie sitzt in der Mitte einer Platte,
   nicht auf der Fuge. Vorher lagen alle Leuchten genau auf dem Kreuz der
   Fugen, und das sah schief aus, weil es schief war. */
const PLATTE = CS/2;                       // Kantenlänge einer Deckenplatte
/* Eine Deckenleuchte ist kein Stab, der an der Decke klebt. Sie ist eine
   Wanne, die statt einer Platte im Raster hängt: außen ein schmaler
   Rahmen, innen die milchige Scheibe, und zwischen beiden ein Stück
   Tiefe, das man an der Kante sieht. Drei Teile, die zusammen aussehen
   wie das, was in jedem Büro und jedem Supermarkt hängt. */
/* Eine Leuchte ist eine ganze Deckenplatte, von Schiene zu Schiene. So
   hängen sie in echten Rasterdecken: man nimmt eine Platte heraus und
   setzt die Leuchte an ihre Stelle. Deshalb quadratisch und deshalb
   genau so groß wie das Feld, in dem sie sitzt — alles andere sieht aus
   wie ein Stab, den jemand an die Decke geklebt hat. */
const tubeGeo  = new THREE.PlaneGeometry(PLATTE*0.92, PLATTE*0.92);   // die Scheibe
const panelGeo = tubeGeo;
const tubeHous = new THREE.BoxGeometry(PLATTE*0.92, 0.15, PLATTE*0.92);  // die Wanne
const panHous  = tubeHous;
/* Der Rahmen besteht aus vier Leisten, nicht aus einem Deckel: ein voller
   Kasten über der Scheibe verdeckt genau das, was leuchten soll. */
const RAHMEN_B = PLATTE*0.045;                       // Breite einer Leiste
const randGeo = new THREE.BoxGeometry(PLATTE*0.97, 0.045, RAHMEN_B);
const fixtures = [];
const housT = [], housP = [];
const randT = [], randP = [];

/* Auf dieser Etage ist der Strom weg. Es brennt nicht mehr das Licht mit
   ein paar dunklen Flecken darin, sondern umgekehrt: fast alles ist tot,
   und ein paar wenige Inseln hängen noch an einer Leitung. Nach denen
   läuft man, und zwischen ihnen hat man nur die Lampe am Gerät. */
const LICHTINSELN = [];
{
  /* Keine Insel in der Nähe des Starts. Man soll im Dunkeln anfangen und
     das Licht erst in der Ferne sehen — so steht es auch auf dem Vorbild:
     eine schwarze Halle, und ganz hinten ein heller Durchgang. */
  const st = cellCenter(startCell, 0);
  for(let i=0, schutz=0; i<6 && schutz<400; schutz++){
    const c = pick(FREE);
    const x = (c%G)*CS+CS/2, z = ((c/G)|0)*CS+CS/2;
    if(Math.hypot(x-st.x, z-st.z) < 26) continue;
    LICHTINSELN.push({ x, z, r:7.5+rnd()*5.5 });
    i++;
  }
  /* Ueber jedem Pitfall-Saal brennt etwas, aber nur ueber seiner Mitte.
     Das gibt dem Saal die Form, die er braucht: die Insel liegt im
     Licht, der Weg dorthin im Dunkeln, und wer faellt, sieht beim
     Hinabstuerzen das helle Viereck ueber sich kleiner werden. Ohne
     diese Leuchte waere der Sturz von der ersten Sekunde an einfach
     schwarz, und das waere kein Schrecken, sondern ein Bildausfall. */
  for(const p of PITFALLS) LICHTINSELN.push({ x:p.inselX, z:p.inselZ, r:8.0+rnd()*2.5 });
  /* Im Atrium brennt es. Eine doppelt hohe Halle im Dunkeln ist von einer
     normalen nicht zu unterscheiden — man sieht die Decke ohnehin nicht,
     und dann war die ganze Muehe umsonst. Also Licht, und zwar soviel,
     dass man das Ding schon aus dem Gang davor stehen sieht. */
  if(ATRIUM) LICHTINSELN.push({ x:(ATRIUM.x0+ATRIUM.x1)/2,
                                z:(ATRIUM.z0+ATRIUM.z1)/2, r:AT_Z*CS*0.62 });
}
const imLicht = (x,z) => LICHTINSELN.some(d => (x-d.x)**2 + (z-d.z)**2 < d.r*d.r);
/* Außerhalb der Inseln ist der Strom weg, und zwar ganz. Vorher glomm
   dort jede zwanzigste Röhre weiter — sie leuchtete hell, warf aber kein
   Licht in den Raum, weil die Leuchtstellen nur den nächsten paar Röhren
   folgen. Genau daran sieht man, dass etwas nicht stimmt: helle Lampen
   über einem dunklen Boden. Was leuchtet, leuchtet jetzt auch. */
const inDark = (x,z) => !imLicht(x,z);

function addFixture(geo, hg, cx, cz, rot, rg, hoehe){
  const HH = hoehe === undefined ? WH : hoehe;
  const m = new THREE.Mesh(geo, MAT.tube.clone());
  m.rotation.x = Math.PI/2; m.rotation.z = rot;
  /* Eine eingelassene Leuchte ist bündig: von unten sieht man die Scheibe
     und einen schmalen Rahmen, sonst nichts. Die Wanne steckt über der
     Decke. Hing sie darunter, sah die Leuchte aus wie ein Kasten, den
     jemand angeschraubt hat — genau der Eindruck, den sie nicht machen
     soll. */
  m.position.set(cx, HH-0.022, cz);
  scene.add(m);
  hg.push([cx, cz, rot, HH]);
  if(rg) rg.push([cx, cz, rot, HH]);
  const dead = inDark(cx,cz);
  /* Die Leuchtstelle hängt gut einen Meter unter der Decke, nicht knapp
     darunter. Eine Fläche kann von einem Licht in ihrer eigenen Ebene
     nicht beleuchtet werden: saß die Stelle dicht an der Decke, stand das
     Licht zu ihr fast im rechten Winkel, die Decke blieb dunkel — und die
     Wand zwei Meter weiter leuchtete. Genau dieser Bruch fiel auf. */
  fixtures.push({ pos:new THREE.Vector3(cx, HH-1.05, cz), mesh:m, dead:dead,
                  broken: !dead && rnd()<0.12, f:2+rnd()*7, ph:rnd()*6.28, on: dead?0:1 });
}
for(let y=0;y<G;y++) for(let x=0;x<G;x++){
  /* Mitte einer Deckenplatte, nicht Mitte der Rasterzelle: dort liegt die
     Fuge. */
  const cx = x*CS + PLATTE/2, cz = y*CS + PLATTE/2;
  if(imLicht(cx, cz)){
    /* Hier liegt die Leitung noch an. Dann hängt auch in jedem Feld eine
       Röhre, und der ganze Bereich steht im Licht — von weitem sieht man
       ein leuchtendes Stück Halle und läuft darauf zu. */
    addFixture(tubeGeo, housT, cx, cz, (x+y) % 2 ? 0 : Math.PI/2, randT,
               deckeHoehe(cx, cz));
    continue;
  }
  /* Außerhalb der Inseln hängt keine mehr. Vorher saß dort in jedem
     dritten Feld eine tote Leuchte, die vor sich hin glomm — gedacht
     als Stimmung, zu sehen als schwarzer Klecks an einer hellen Decke.
     Eine Etage ohne Strom braucht an der Decke nichts weiter als die
     Decke. */
}
function housingMesh(geo, list){
  if(!list.length) return;
  const im = new THREE.InstancedMesh(geo, MAT.hous, list.length);
  /* Die Wanne sitzt über der Deckenebene und ist von unten nicht zu
     sehen — sie gibt der Leuchte nur an der Kante ihre Tiefe. */
  list.forEach((h,i)=> place(im, i, h[0], h[3]+0.07, h[1], h[2]));
  scene.add(im);
}
housingMesh(tubeHous, housT);
housingMesh(panHous,  housP);

/* ---------- Fehlende und schiefe Platten ----------
   Eine Rasterdecke ist nie vollständig. Irgendwo hat jemand eine Platte
   herausgenommen, um an die Leitungen zu kommen, und sie schief wieder
   eingelegt; irgendwo fehlt sie ganz, und man sieht in den Hohlraum
   darüber. Das ist das Erste, was in einem leerstehenden Haus auffällt,
   und bis hierher war die Decke makellos — was sie sofort als gerechnet
   verriet.
   Die schiefen werden als eigene Platten eine Spur unter die Decke
   gelegt und gekippt; wo eine fehlt, kommt ein dunkles Feld in die
   Deckenebene, das den Hohlraum vertritt. */
{
  const n = Math.round(44 * quality.anzahl);
  const feld = CS/2;
  const plGeo = new THREE.BoxGeometry(feld*0.96, 0.018, feld*0.96);
  const schief = new THREE.InstancedMesh(plGeo, MAT.ceil, n);
  const lochGeo2 = new THREE.PlaneGeometry(feld*0.98, feld*0.98);
  lochGeo2.rotateX(Math.PI/2);
  const loecher = new THREE.InstancedMesh(lochGeo2, MAT.deckenloch, n);
  let a = 0, b = 0;
  for(let i=0; i<n*2 && (a<n || b<n); i++){
    const px = (ri(Math.floor(SPAN/feld)) + 0.5) * feld;
    const pz = (ri(Math.floor(SPAN/feld)) + 0.5) * feld;
    if(!zelleFrei(px, pz)) continue;
    /* Und nicht ueber dem Atrium: dort haengt in dieser Hoehe gar keine
       Decke, eine schiefe Platte haenge also in der Luft. */
    if(imAtrium(px, pz)) continue;
    /* Nicht dort, wo eine Leuchte sitzt. */
    if(fixtures.some(f => Math.abs(f.pos.x-px) < feld*0.6 && Math.abs(f.pos.z-pz) < feld*0.6)) continue;
    if(rnd() < 0.55 && a < n){
      /* Schief eingelegt: eine Ecke hängt durch. */
      const m = new THREE.Matrix4();
      m.makeRotationFromEuler(new THREE.Euler(
        (rnd()-0.5)*0.30, rnd()*6.28, (rnd()-0.5)*0.30, 'ZYX'));
      m.setPosition(px, WH - 0.055 - rnd()*0.07, pz);
      schief.setMatrixAt(a++, m);
    } else if(b < n){
      place(loecher, b++, px, WH - 0.004, pz, 0);
    }
  }
  schief.count = a; loecher.count = b;
  schief.name = 'schiefeplatte'; loecher.name = 'deckenloch';
  schief.castShadow = schief.receiveShadow = quality.shadows;
  scene.add(schief, loecher);
}
/* Vier Leisten je Leuchte, bündig in der Deckenebene. */
{
  const alle = randT.concat(randP);
  if(alle.length){
    const im = new THREE.InstancedMesh(randGeo, MAT.rahmen, alle.length*4);
    const d = PLATTE*0.97/2 - RAHMEN_B/2;
    let k = 0;
    for(const h of alle){
      for(const [ax, az, dreh] of [[0,-d,0],[0,d,0],[-d,0,Math.PI/2],[d,0,Math.PI/2]]){
        const c = Math.cos(h[2]), si = Math.sin(h[2]);
        place(im, k++, h[0] + ax*c - az*si, h[3]-0.012, h[1] + ax*si + az*c, h[2] + dreh);
      }
    }
    im.count = k;
    scene.add(im);
  }
}

/* ---------- Notausgangsschilder ----------
   Das einzige, was in einer Etage ohne Strom noch leuchtet. Ein solches
   Schild hat seinen eigenen Akku — deshalb hängt es nach Jahren immer
   noch grün in der Dunkelheit, während jede Röhne darüber tot ist. Das
   ist nicht nur stimmig, es ist auch das Einzige, woran man sich in
   einer schwarzen Halle ausrichten kann: man sieht in der Ferne ein
   kleines grünes Rechteck und geht darauf zu.
   Sie hängen in den toten Zonen — in einer beleuchteten Insel fielen
   sie gar nicht auf. */
const SCHILDER = [];
function schildTex(){
  const c = cv(128, 64), x = c.getContext('2d');
  x.fillStyle = '#0f8f3c'; x.fillRect(0,0,128,64);
  x.fillStyle = '#e8f6ea';
  /* Die laufende Gestalt: Kopf, Rumpf, Beine, Arm. Grob, aber auf
     zwanzig Meter ist genau das zu sehen. */
  x.beginPath(); x.arc(44, 18, 6.5, 0, 6.2832); x.fill();
  x.beginPath();
  x.moveTo(40,26); x.lineTo(52,30); x.lineTo(49,41); x.lineTo(57,52);
  x.lineTo(52,55); x.lineTo(42,45); x.lineTo(36,53); x.lineTo(31,50);
  x.lineTo(37,38); x.lineTo(34,30); x.closePath(); x.fill();
  /* Der Pfeil nach rechts. */
  x.beginPath();
  x.moveTo(76,32); x.lineTo(98,32); x.lineTo(98,24); x.lineTo(114,36);
  x.lineTo(98,48); x.lineTo(98,40); x.lineTo(76,40); x.closePath(); x.fill();
  /* Die Scheibe ist nicht makellos: Staub und ein Sprung. */
  x.fillStyle = 'rgba(0,0,0,0.16)';
  for(let i=0;i<90;i++) x.fillRect(Math.random()*128, Math.random()*64,
                                   1+Math.random()*4, 1+Math.random()*2);
  return c;
}
{
  const tex = fromCanvas(schildTex(), 1, 1);
  /* Ein Notzeichen ist eine Leuchte, keine angestrahlte Tafel. Seine
     Farbe liegt deshalb über eins: dann steht es nach dem Tonwertabgleich
     als Helles im Bild, statt mit der Blende mitzusinken. Und es
     durchläuft den Abgleich, damit es bei weit offener Blende wirklich
     blendet und bei geschlossener nur glimmt — wie alles andere auch. */
  const mat = new THREE.MeshBasicMaterial({ map:tex, fog:true, toneMapped:true,
                                            color:new THREE.Color(3.4, 3.4, 3.4) });
  const geo = new THREE.PlaneGeometry(0.42, 0.21);
  const kasten = new THREE.BoxGeometry(0.44, 0.23, 0.045);
  const kmat = new THREE.MeshStandardMaterial({ color:0x4a4c48, roughness:0.6,
                                                metalness:0.2, envMapIntensity:UMG });
  for(let versuch=0, n=0; versuch<400 && n<9; versuch++){
    const w = pick(segs);
    if(imLicht(w[0], w[1])) continue;
    const seite = rnd()<0.5 ? 1 : -1;
    const ab = 0.135 * seite;
    const hoch = WH - 0.42;
    const px = w[0] + (w[2]===0 ? (rnd()-0.5)*CS*0.5 : ab);
    const pz = w[1] + (w[2]===0 ? ab : (rnd()-0.5)*CS*0.5);
    const dreh = w[2] + (seite < 0 ? Math.PI : 0);
    const k = new THREE.Mesh(kasten, kmat);
    k.position.set(px, hoch, pz); k.rotation.y = dreh; scene.add(k);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px + Math.sin(dreh)*0.025, hoch, pz + Math.cos(dreh)*0.025);
    m.rotation.y = dreh;
    scene.add(m);
    const v = new THREE.Vector3(px, hoch, pz); v.dreh = dreh;
    SCHILDER.push(v);
    n++;
  }
}
/* Ein einziges grünes Licht, das dem nächstgelegenen Schild folgt. Ein
   Notzeichen wirft fast nichts in den Raum — aber eben nicht nichts,
   und eine Lampe, die leuchtet, ohne irgendwo anzukommen, ist genau
   der Fehler, den man sofort sieht. */
const SCHILDLICHT = new THREE.PointLight(0x3cff86, 0, 0, 2);
scene.add(SCHILDLICHT);
function schildlichtSchritt(){
  let nah = null, nd = 1e9;
  for(const v of SCHILDER){
    const q = v.distanceToSquared(camera.position);
    if(q < nd){ nd = q; nah = v; }
  }
  if(!nah || nd > 20*20){ SCHILDLICHT.intensity = 0; return; }
  SCHILDLICHT.position.copy(nah);
  SCHILDLICHT.intensity = 0.95;
}

for(let i=0;i<Math.round(G*G/26);i++){
  const x=1+ri(G-2), y=1+ri(G-2);
  const v=new THREE.Mesh(new THREE.PlaneGeometry(1.0,0.42), MAT.vent);
  v.rotation.x=Math.PI/2; v.rotation.z = rnd()<0.5?0:Math.PI/2;
  v.position.set(x*CS+CS/2, WH-0.02, y*CS+CS/2);
  scene.add(v);
}

/* ---------- Licht ---------- */
const rig = [];
for(let i=0;i<quality.lights;i++){
  const pl = new THREE.PointLight(0xffd894, 0, 0, 2);
  /* Die beiden nächsten Leuchten werfen Schatten. Das ist das, was in so
     einer Halle am meisten fehlt: unter jeder Trennwand gehört ein
     Schatten auf den Teppich, sonst stehen die Wände nicht, sondern
     schweben. Eine Punktleuchte braucht dafür sechs Ansichten, deshalb
     bleibt es bei zweien — und zwar bei denen, bei denen man steht. */
  if(quality.shadows && i < quality.schatten){
    pl.castShadow=true; /* Ein Punktlicht wirft in sechs Richtungen und zahlt seine Karte
       deshalb sechsfach. Mit der halben Kernauflösung kostete allein das
       mehr als alle neuen Requisiten zusammen — und zu sehen ist davon
       nichts, weil diese Lichter nur die nächsten paar Meter ausleuchten. */
    const k = Math.min(1024, Math.round(quality.karte*0.375));
    pl.shadow.mapSize.set(k, k);
    pl.shadow.bias=-0.004; pl.shadow.normalBias=0.03;
    pl.shadow.camera.near=0.4; pl.shadow.camera.far=22;
  }
  scene.add(pl); rig.push(pl);
}
/* ---------- Das Grundlicht einer Insel ----------
   Unter einer Decke voller brennender Leuchten ist ein Raum einfach
   hell — und zwar überall, auch an einer Wand fünf Meter weiter, denn
   jede Fläche gibt weiter, was sie abbekommt. Gerechnet wurden bisher
   nur die sechs bis acht Leuchten, bei denen man gerade steht; alles
   dahinter stand im Dunkeln, obwohl darüber zwanzig Röhren brannten.
   Das ist derselbe fehlende Rückwurf wie bei der Lampe, nur eine Etage
   größer. Eine weiche Leuchte in der Mitte jeder Insel, auf halber
   Raumhöhe, ohne Schatten, trägt ihn nach. Aktiv ist immer nur die
   nächstgelegene — mehr sieht man ohnehin nicht. */
const INSELLICHT = new THREE.PointLight(0xffe0ae, 0, 0, 2);
scene.add(INSELLICHT);
function insellichtSchritt(){
  let nah = null, nd = 1e9;
  for(const d of LICHTINSELN){
    const q = (d.x - camera.position.x)**2 + (d.z - camera.position.z)**2;
    if(q < nd){ nd = q; nah = d; }
  }
  if(!nah){ INSELLICHT.intensity = 0; return; }
  INSELLICHT.position.set(nah.x, WH*0.52, nah.z);
  /* Es reicht so weit wie die Insel und ein Stück darüber hinaus — am
     Rand läuft es aus, damit keine Kante im Raum steht. */
  const d = Math.sqrt(nd);
  INSELLICHT.intensity = 210 * clamp(1 - (d - nah.r)/14, 0, 1);
}
/* Fast nichts. Was man sieht, sieht man, weil man hinleuchtet. */
/* Kein Raum ist wirklich schwarz. Auch ohne Lampe wirft jede Fläche
   zurück, was sie abbekommt, und davon bleibt immer ein Rest in der Luft.
   Genau das macht den Unterschied zwischen einer dunklen Halle und einem
   schwarzen Bild mit einem Fleck darin: man liest den Raum noch, man sieht
   die Pfeiler und das Raster der Decke — nur eben kaum. */
/* So viel, dass der Raum nicht schwarz ist — und so wenig, dass ein
   beleuchteter Bereich am Ende der Halle noch als Licht auffällt. Zu viel
   davon und alles wird gleich hell: dann gibt es keine Dunkelheit mehr,
   auf die das Licht treffen könnte. */
/* Der untere Ton ist der Rückwurf vom Boden: in einem Raum mit Licht ist
   eine Decke vor allem von unten beleuchtet, nicht von den Leuchten, die
   in ihr stecken. Ohne das bleibt sie grau, während die Wände warm
   dastehen — und das sieht man sofort. */
/* So wenig, dass ein unbeleuchteter Teil der Etage wirklich dunkel ist.
   Vorher bekam auch dort jede Wand noch Streulicht ab und stand als
   helle Fläche vor dem Schwarz — es sah aus, als wäre sie beleuchtet,
   obwohl weit und breit keine Leuchte brannte. Der untere Ton ist der
   Rückwurf vom Boden: in einem Raum mit Licht ist die Decke vor allem
   von unten beleuchtet, nicht von den Leuchten, die in ihr stecken. */
/* Praktisch nichts. In einem Haus ohne Strom gibt es kein Grundlicht —
   es gibt die Lampe in deiner Hand und das, was weit hinten noch an
   einer Leitung hängt. Alles andere ist schwarz, und das ist nicht
   Sparsamkeit, sondern der ganze Punkt: man sieht nur, wohin man
   leuchtet, und das Haus endet drei Meter vor einem. */
scene.add(new THREE.HemisphereLight(0x2a3038, 0x14120e, 0.014));
scene.add(new THREE.AmbientLight(0x101216, 0.010));

// Nachtsicht-Aufheller am Camcorder
const nvLight = new THREE.PointLight(0xcfe4ff, 0, 0, 2);
scene.add(nvLight);

/* ---------- Die Lampe am Gerät ----------
   Seit der Strom weg ist, ist sie das Licht. Sie sitzt nicht in der Mitte,
   sondern etwas rechts unter der Linse — deshalb wandert der Kegel beim
   Gehen ein Stück gegen die Blickrichtung, und man sieht die eigene Hand
   im Bild arbeiten, ohne dass eine Hand zu sehen wäre. */
/* Kein Kreis auf einer Wand. Der Winkel ist so weit, dass der Rand aus
   dem Bild läuft, und der Saum geht über den ganzen Kegel — man sieht
   keine Kante, sondern nur, dass es nach außen hin weniger wird.
   Reichweite 0 heißt unbegrenzt; den Abfall besorgt das Quadratgesetz. */
/* Eine Taschenlampe ist nicht ein Fleck. Sie hat einen Kern — den
   scharf gebündelten Teil aus dem Reflektor — und darum herum einen weit
   größeren, viel schwächeren Hof aus dem Streulicht, das am Reflektor
   vorbeigeht. Genau dieses Verhältnis erkennt das Auge als Lampe; eine
   einzelne weiche Keule erkennt es als Aufhellung.
   Der Kern ist warm, wie eine Glühwendel: 2900 Kelvin, nicht weiß. */
/* Der Saum des Kerns war zu knapp: man sah eine Scheibe mit Rand auf der
   Wand stehen. Eine Glühwendel hat keine Kante — zwischen Kern und Hof
   liegt ein weiter Übergang. */
const LAMPE = new THREE.SpotLight(0xffe2ae, 46, 0, 0.40, 0.78, 2);
/* Der Hof: weit, schwach, und eine Spur kälter — am Reflektorrand
   gestreutes Licht verliert seine wärmsten Anteile. */
const HOF = new THREE.SpotLight(0xf4ecdc, 9, 0, 0.95, 1.0, 2);
scene.add(HOF); scene.add(HOF.target);
/* Beide Leuchten werfen Schatten, und das ist kein Luxus: der Kern
   deckt nur einen schmalen Kegel ab, der Hof dagegen fast alles, was man
   sieht. Warf nur der Kern Schatten, stand ein Gegenstand im Hoflicht
   ohne jeden Schatten da — und genau daran erkennt man ein Bild als
   gerechnet. Ein Punktstrahler braucht dafür nur eine Ansicht, nicht
   sechs wie eine Punktleuchte; das ist zu bezahlen. */
LAMPE.castShadow = true;   // auch auf der kleinsten Stufe: sie ist das Licht
HOF.castShadow = true;
/* Der Versatz muss zum Öffnungswinkel passen. Der Hof deckt über
   hundert Grad ab; auf derselben Karte liegt sein Bildpunkt damit um ein
   Vielfaches gröber als der des Kerns, und mit dem kleinen Versatz des
   Kerns verschattete sich jede Fläche selbst. Im Bild sah das aus wie
   Baumrinde auf der Tapete — ein Fehler, den man für Textur hält, bis
   man die Schatten einmal abschaltet und die Fläche glatt dasteht. */
for(const [l, gr, nb, bi] of [[LAMPE, quality.karte, 0.045, -0.0015],
                              [HOF, Math.round(quality.karte*0.75), 0.12, -0.004]]){
  l.shadow.mapSize.set(gr, gr);
  l.shadow.camera.near = 0.4; l.shadow.camera.far = 30;
  l.shadow.bias = bi; l.shadow.normalBias = nb;
}
/* Die beiden Ebenen dürfen nicht feststehen. Eine Schattenkarte verteilt
   ihre Genauigkeit zwischen Nah und Fern; steht Nah bei vierzig
   Zentimetern und Fern bei dreißig Metern, dann ist sie in jedem Meter
   dazwischen zu grob — und was näher steht als vierzig Zentimeter fällt
   ganz heraus und bekommt gar keinen Schatten, sondern Rauschen. Genau
   das war die vermeintliche Rinde an der Tapete, wenn man dicht davor
   stand. Beide Ebenen hängen deshalb an dem, was die Linse ohnehin
   schon misst: wie weit es nach vorn weitergeht. */
function schattenWeite(){
  const n = clamp(SICHTWEITE * 0.22, 0.06, 0.5);
  const f = clamp(SICHTWEITE * 3.2 + 3, 6, 30);
  for(const l of [LAMPE, HOF]){
    const c = l.shadow.camera;
    if(Math.abs(c.near - n) < 0.01 && Math.abs(c.far - f) < 0.4) continue;
    c.near = n; c.far = f; c.updateProjectionMatrix();
  }
}
scene.add(LAMPE); scene.add(LAMPE.target);
/* Jede Lampe streut auch zur Seite — ohne das steht man in einem
   schwarzen Loch mit einem Scheinwerfer in der Hand. */
const NAHLICHT = new THREE.PointLight(0xe8e0cc, 1.1, 0, 2);
scene.add(NAHLICHT);
/* ---------- Was die beleuchtete Fläche zurückwirft ----------
   Das Bild hatte bis hierher einen Fehler, den man nicht benennen kann,
   aber sofort sieht: eine hell angestrahlte Wand stand neben einem
   pechschwarzen Boden. So etwas gibt es nicht. Eine Wand, auf der
   dreihundert Lux liegen, ist selbst eine Leuchte — sie wirft den
   größten Teil davon in den Raum zurück, und in einem Haus mit hellen
   Wänden ist dieses Zweitlicht das meiste, was man überhaupt sieht.
   Fehlt es, sieht jede Taschenlampe aus wie ein Projektor: ein Fleck,
   und drumherum nichts.
   Richtig gerechnet wäre das eine Strahlungsbilanz über alle Flächen.
   Bezahlbar auf einem Telefon ist davon die erste Stufe: zwei
   Punktleuchten ohne Schatten, die dort sitzen, wo der Kegel auftrifft,
   und mit der Helligkeit leuchten, die dort tatsächlich ankommt. */
const RUECK_W = new THREE.PointLight(0xffe8c6, 0, 0, 2);   // von der Wand voraus
const RUECK_B = new THREE.PointLight(0xffe4bc, 0, 0, 2);   // vom Boden im Kegel
scene.add(RUECK_W); scene.add(RUECK_B);
/* Ein müder Kontakt: alle paar Sekunden setzt sie kurz aus. */
/* ---------- Der Kegel in der Luft ----------
   Das, was einen Lichtkegel echt aussehen lässt, ist nicht die Fläche,
   die er beleuchtet, sondern der Staub dazwischen. Ohne das sieht eine
   Taschenlampe im Dunkeln aus wie ein heller Fleck auf einer Wand; mit
   ihm sieht man, dass Licht durch den Raum geht.
   Gerechnet wird das als Mantel eines Kegels, der sich dort aufhellt, wo
   man schräg hindurchsieht — da liegt mehr Luft hinter dem Bildpunkt.
   Er wird addiert, nicht gemischt, und er wird von Wänden verdeckt wie
   alles andere: so endet der Kegel dort, wo er auftrifft. */
const KEGEL_L = 13;
const kegelGeo = new THREE.ConeGeometry(KEGEL_L*0.46, KEGEL_L, 28, 1, true);
kegelGeo.translate(0, -KEGEL_L/2, 0);        // Spitze in den Ursprung
kegelGeo.rotateX(-Math.PI/2);                 // Achse auf -z, wie der Blick
const kegelMat = new THREE.ShaderMaterial({
  uniforms: { uStaerke:{value:0}, uFarbe:{value:new THREE.Color(0xffdfae)} },
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide, fog: false,
  vertexShader: [
    'varying float vLang;',
    'varying vec3 vBlick;',
    'varying vec3 vNorm;',
    'void main(){',
    '  vLang = clamp(-position.z / ' + KEGEL_L.toFixed(1) + ', 0.0, 1.0);',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  vBlick = normalize(-mv.xyz);',
    '  vNorm = normalize(normalMatrix * normal);',
    '  gl_Position = projectionMatrix * mv;',
    '}'
  ].join('\n'),
  fragmentShader: [
    'uniform float uStaerke;',
    'uniform vec3 uFarbe;',
    'varying float vLang;',
    'varying vec3 vBlick;',
    'varying vec3 vNorm;',
    'void main(){',
    /* Schräg hindurch heißt: mehr Luft hinter dem Bildpunkt, also heller. */
    '  float schraeg = 1.0 - abs(dot(normalize(vNorm), normalize(vBlick)));',
    '  float rand = pow(clamp(schraeg, 0.0, 1.0), 2.2);',
    /* Vorne schwach, damit man nicht in den Ansatz sieht; hinten
       auslaufend, weil das Licht sich verteilt. */
    '  float lang = smoothstep(0.02, 0.22, vLang) * (1.0 - smoothstep(0.35, 1.0, vLang));',
    '  gl_FragColor = vec4(uFarbe * (rand * lang * uStaerke), 1.0);',
    '}'
  ].join('\n'),
});
const kegel = new THREE.Mesh(kegelGeo, kegelMat);
kegel.frustumCulled = false;
kegel.renderOrder = 3;
scene.add(kegel);

const LAMPENZUSTAND = { flacker: 1, naechster: 7 + Math.random()*14, dauer: 0 };
const _lRicht = new THREE.Vector3(), _lRechts = new THREE.Vector3(), _lPos = new THREE.Vector3();
/* `voll` setzt den Nahrueckzug aus. Beim Uebergriff steht die Gestalt
   eine Armlaenge vor der Linse — genau dann wuerde sich die Lampe auf
   ein Viertel herunterregeln, und man saehe das, was man sehen soll,
   als schwarzen Umriss. */
function lampeSchritt(dt, leer, voll){
  LAMPENZUSTAND.naechster -= dt;
  LAMPENZUSTAND.t = (LAMPENZUSTAND.t || 0) + dt;
  if(LAMPENZUSTAND.dauer > 0){
    /* Der Aussetzer: der Kontakt ist nicht sauber, sie stottert. */
    LAMPENZUSTAND.dauer -= dt;
    LAMPENZUSTAND.flacker = Math.random() < 0.45 ? 0.05 + Math.random()*0.2
                                                 : 0.5 + Math.random()*0.6;
    if(LAMPENZUSTAND.dauer <= 0) LAMPENZUSTAND.flacker = 1;
  } else if(LAMPENZUSTAND.naechster <= 0){
    LAMPENZUSTAND.naechster = 9 + Math.random()*22;
    LAMPENZUSTAND.dauer = 0.12 + Math.random()*0.55;
  } else {
    /* Und auch dazwischen steht sie nie ganz still: eine Batterie, die
       nicht mehr frisch ist, atmet. Kaum zu sehen, aber man merkt, dass
       das Licht nicht verlässlich ist. */
    const t = LAMPENZUSTAND.t;
    LAMPENZUSTAND.flacker = 1 + Math.sin(t*2.3)*0.035 + Math.sin(t*0.71)*0.045
                              + Math.sin(t*11.3)*0.012;
  }
  camera.getWorldDirection(_lRicht);
  _lRechts.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw));
  _lPos.copy(camera.position)
    .addScaledVector(_lRechts, 0.16)
    .addScaledVector(_lRicht, 0.10);
  _lPos.y -= 0.12;
  LAMPE.position.copy(_lPos);
  HOF.position.copy(_lPos);
  /* Sie zeigt ein Stück unter die Blickrichtung. So hält man eine Kamera
     mit Lampe — und so trifft der Kegel Boden und Wand statt Decke. */
  LAMPE.target.position.copy(_lPos).addScaledVector(_lRicht, 10);
  /* Der Versatz nach unten gilt fuer die Hand am Griff. Wer am Boden
     liegt und hinaufsieht, haelt nichts mehr — dann zeigt sie dorthin,
     wohin die Linse zeigt, sonst steht die Gestalt im Dunkeln und der
     Kegel liegt auf dem Teppich daneben. */
  LAMPE.target.position.y -= voll ? 0.35 : 1.5;
  HOF.target.position.copy(LAMPE.target.position);
  HOF.target.updateMatrixWorld();
  LAMPE.target.updateMatrixWorld();
  NAHLICHT.position.copy(camera.position);
  schattenWeite();
  insellichtSchritt();
  schildlichtSchritt();
  /* Leerer Akku heißt: kein Licht mehr. Dann bleibt nur die Nachtsicht,
     und wenn die auch aus ist, bleibt gar nichts. */
  /* Dicht vor einer Fläche nimmt sie sich zurück. Volle Leistung auf eine
     Wand in sechzig Zentimetern ergibt eine weiße Scheibe und sonst
     nichts — das kann auch keine Blende mehr auffangen. */
  const nah = voll ? 1 : clamp(SICHTWEITE/3.4, 0.14, 1);
  /* Beim Uebergriff darf sie nicht ausgerechnet jetzt aussetzen. Ein
     Rest Zucken bleibt, aber unter drei Viertel faellt sie nicht. */
  const fl = voll ? Math.max(LAMPENZUSTAND.flacker, 0.78) : LAMPENZUSTAND.flacker;
  const k = (leer ? 0 : fl) * nah;
  LAMPE.intensity = 46 * k;
  HOF.intensity = 9 * k;
  /* Beim Uebergriff geht der Kegel auf: sie steht eine Armlaenge vor
     der Linse und waere sonst zur Haelfte ausserhalb des Lichts — ein
     dunkler Umriss vor einer hell angestrahlten Wand. Und das Nahlicht
     zieht an, damit sie selbst leuchtet und nicht nur das, was hinter
     ihr steht. */
  const winkel = voll ? 0.62 : CFG.radius;
  if(Math.abs(LAMPE.angle - winkel) > 0.001){ LAMPE.angle = winkel; LAMPE.shadow.camera.updateProjectionMatrix(); }
  NAHLICHT.intensity = (voll ? 7.5 : 1.1) * k;
  /* Der Rückwurf. Die Beleuchtungsstärke auf der getroffenen Fläche
     fällt mit dem Quadrat der Entfernung; was sie zurückwirft, ist
     davon der Anteil, den ihre Farbe nicht schluckt — bei dieser
     Tapete gut die Hälfte. Beides zusammen ergibt die Stärke der
     Zweitleuchte. Sie wird gedeckelt, sonst steht man vor einer Wand
     in einem halben Meter in einer Lichtkugel. */
  const dW = Math.max(SICHTWEITE, 0.6);
  /* Nicht auf die getroffene Fläche setzen. Dort malt sie denselben
     Fleck ein zweites Mal, und man sieht zwei Lichter übereinander —
     daran erkennt man sofort, dass gerechnet wurde. Was eine Wand
     zurückwirft, geht in den Raum, also steht die Zweitleuchte auf
     halber Strecke und leuchtet von dort aus nach allen Seiten. */
  RUECK_W.position.copy(_lPos).addScaledVector(_lRicht, dW * 0.5);
  RUECK_W.position.y -= dW * 0.05;
  RUECK_W.intensity = Math.min(5.0, 9 / (dW*dW)) * k;
  /* Der Boden bekommt den Kegel fast immer ab, weil die Lampe nach
     unten zeigt. Dieser Fleck ist es, der Decke und Seitenwände
     aufhellt — und das ist der Unterschied zwischen einem Raum und
     einem Loch. Teppich schluckt mehr als Tapete, also schwächer. */
  const dB = Math.min(dW, 3.4);
  RUECK_B.position.copy(_lPos).addScaledVector(_lRicht, dB * 0.45);
  /* Nicht auf den Teppich legen: dicht über einer Fläche beleuchtet eine
     Punktleuchte nur einen engen Kreis und macht denselben Fleck noch
     einmal. Der Rückwurf einer Fläche kommt aus der ganzen Fläche, also
     sitzt er auf halber Mannshöhe und reicht weit. */
  RUECK_B.position.y = 0.85;
  RUECK_B.intensity = Math.min(2.2, 6 / (dB*dB)) * k;
  /* Der Kegel sitzt auf der Lampe und zeigt, wohin sie zeigt. */
  kegel.position.copy(_lPos);
  kegel.quaternion.copy(camera.quaternion);
  kegelMat.uniforms.uStaerke.value = 0.85 * k;
}

let sortT = 0;
function updateLights(dt, t, danger){
  for(const f of fixtures){
    let v;
    if(f.dead){
      /* Aus ist aus. Die Scheibe bleibt sichtbar — sie ist Kunststoff
         und nimmt das Licht der Lampe an wie jede andere Fläche —, aber
         von innen kommt nichts mehr. */
      v = 0;
    }
    else if(f.broken){
      const s = Math.sin(t*f.f + f.ph) + Math.sin(t*f.f*2.6 + f.ph*1.7);
      v = s > 0.75 ? 1 : (Math.random()<0.28 ? 0.45 : 0.02);
    } else {
      v = 0.96 + Math.sin(t*118 + f.ph)*0.04;
      if(Math.random() < 0.0035) v = 0.28;
    }
    if(danger > 0 && Math.random() < 0.25*danger) v *= 0.12;
    if(SCARE.blitz > 0) v = Math.min(2.4, v + 1.6);        // eine Röhre platzt
    f.on = v;
    /* Nicht mehr die Grundfarbe herunterdrehen — die ist der Kunststoff
       und bleibt, wie er ist. Was sich ändert, ist allein das, was von
       innen kommt. */
    f.mesh.material.emissiveIntensity = v * 2.1;
  }
  sortT -= dt;
  if(sortT <= 0){
    sortT = 0.25;
    fixtures.sort((a,b)=> a.pos.distanceToSquared(camera.position) - b.pos.distanceToSquared(camera.position));
  }
  for(let i=0;i<rig.length;i++){
    const f = fixtures[i], pl = rig[i];
    if(!f){ pl.intensity = 0; continue; }
    pl.position.copy(f.pos);
    /* Das Glimmen einer toten Röhre wirft kein Licht in den Raum — es ist
       nur zu sehen. Sonst stünde wieder eine helle Lampe über einem
       dunklen Boden. */
    pl.intensity = f.dead ? 0 : CFG.lightPower * f.on;
    pl.color.setHex(danger > 0.5 ? 0xff6a34 : 0xffd894);
  }
}

/* ---------- Requisiten ----------
   Ein Stuhl besteht aus zwei Dutzend Rohrstücken; stünde jedes als
   eigenes Netz in der Szene, kostete ein Dutzend Stühle mehr
   Zeichenbefehle als die ganze übrige Halle. Verschmolzen (siehe
   verschmelze weiter oben) sind es zwei, und alle Stühle zusammen
   lassen sich dann als Kopien einer Vorlage zeichnen. */

/* ---------- Der Stuhl ----------
   Er bestand aus sechs Kästen: eine Platte, eine Lehne, vier Pfosten.
   Das liest man im Lichtkegel sofort als Spielzeug. Ein wirklicher
   Stapelstuhl ist etwas anderes: pro Seite ein Bügel aus Stahlrohr —
   Vorderbein hoch, über eine Rundung in den Sitzholm, über die zweite
   Rundung ins Hinterbein —, daran die Lehnenstütze, dazwischen drei
   Querstreben, und darauf zwei gewölbte Schalen. Die Rundungen sind
   das, woran man so einen Stuhl erkennt; gerade Pfosten im rechten
   Winkel gibt es daran nirgends. */
const RR = 0.0145;                      // Rohrstärke
const BR = 0.045;                       // Biegeradius an den Ecken
const SH = 0.440;                       // Sitzhöhe (Oberkante Holm)
const ST = 0.205;                       // halbe Sitzbreite
const rohrGer = (len, r) => new THREE.CylinderGeometry(r||RR, r||RR, len, 8, 1);
function rohrBogen(hin){
  /* Ein Viertelkreis in der Ebene quer zur Sitzbreite. Nach der Drehung
     läuft er von senkrecht in waagerecht — genau die Biegung, die ein
     Rohrbieger macht. */
  const g = new THREE.TorusGeometry(BR, RR, 7, 9, Math.PI/2);
  g.rotateY(hin ? -Math.PI/2 : Math.PI/2);
  return g;
}
/* Eine Schale, keine Platte: eine Sitzfläche ist in der Mitte tiefer als
   am Rand. Diese Mulde fängt Licht anders ein als eine ebene Fläche, und
   daran erkennt das Auge, dass da jemand gesessen hat. */
function schaleGeo(b, t, d, woelb, kante){
  const g = new THREE.BoxGeometry(b, d, t, 9, 1, 9);
  const p = g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const u = x/(b/2), v = z/(t/2);
    p.setY(i, y + (u*u + v*v) * woelb);
    /* Der Rand läuft dünner aus — eine Schale hat keine scharfe Kante. */
    if(y < 0){
      const k = 1 - kante*Math.max(u*u, v*v);
      p.setX(i, x*k); p.setZ(i, z*k);
    }
  }
  g.computeVertexNormals();
  return g;
}
const STUHL_ROHR = (() => {
  const t = [];
  const bein = rohrGer(0.400), holm = rohrGer(0.320), stuetze = rohrGer(0.480);
  const strebe = rohrGer(2*ST - 2*RR, 0.011);
  const gleiter = new THREE.CylinderGeometry(0.019, 0.016, 0.018, 9);
  for(const sx of [-ST, ST]){
    /* Beine: senkrecht, bis unter die Biegung. */
    t.push([bein, lage(sx, 0.200,  0.205)]);
    t.push([bein, lage(sx, 0.200, -0.205)]);
    /* Die beiden Biegungen. Ihr Mittelpunkt liegt um den Biegeradius
       nach innen und nach unten versetzt. */
    t.push([rohrBogen(true),  lage(sx, SH-BR,  0.205-BR)]);
    t.push([rohrBogen(false), lage(sx, SH-BR, -0.205+BR)]);
    /* Der Sitzholm zwischen den Biegungen, liegend. */
    t.push([holm, lage(sx, SH, 0, Math.PI/2)]);
    /* Die Lehnenstütze: setzt am Hinterbein an und steht leicht
       zurückgeneigt. */
    t.push([stuetze, lage(sx, 0.628, -0.240, -0.115)]);
    for(const sz of [0.205, -0.205]) t.push([gleiter, lage(sx, 0.009, sz)]);
  }
  /* Drei Querstreben. Ohne sie fällt so ein Stuhl auseinander, und das
     sieht man ihm an. */
  t.push([strebe, lage(0, 0.165, -0.205, 0, 0, Math.PI/2)]);
  t.push([strebe, lage(0, 0.410,  0.190, 0, 0, Math.PI/2)]);
  t.push([strebe, lage(0, 0.845, -0.266, 0, 0, Math.PI/2)]);
  return verschmelze(t);
})();
const STUHL_SCHALE = (() => {
  /* Die Wölbung war viel zu tief: die Schale stand mit ihren Rändern
     sechs Zentimeter über dem Holm in der Luft. Eine Sitzschale ist in
     der Mitte etwa zwei Zentimeter tiefer als am Rand, nicht mehr —
     alles darüber liest sich als Schüssel. */
  const sitz = schaleGeo(0.430, 0.420, 0.022, 0.012, 0.22);
  /* Die Lehne wird liegend gebaut und dann aufgestellt: so wölbt sie
     sich zur Seite, wie ein Rücken es braucht, und nicht nach hinten. */
  const lehne = schaleGeo(0.405, 0.340, 0.020, 0.016, 0.26);
  return verschmelze([
    /* Sie liegt auf dem Holm auf, nicht darüber. Der Holm trägt sie bei
       x gleich plus/minus der halben Sitzbreite; dort hebt die Wölbung
       die Unterseite schon um gut einen Zentimeter an, und wer das
       vergisst, lässt die Schale in der Luft schweben — genau das war
       zu sehen. Also wird von der Oberkante des Holms aus gerechnet und
       die Wölbung an der Auflagestelle wieder abgezogen. */
    [sitz,  lage(0, SH + RR - 0.011 - 0.012*(0.205/0.215)*(0.205/0.215), 0.000)],
    [lehne, lage(0, 0.666, -0.262, Math.PI/2 - 0.115)]
  ]);
})();

/* ---------- Der Tisch ----------
   Ein runder Bistrotisch: Platte mit abgerundeter Kante, eine Säule, und
   unten ein Kreuzfuß mit vier Armen, die nach außen flacher und schmaler
   werden. Die Arme sind der Grund, warum so ein Tisch nicht umfällt, und
   das sieht man ihnen an — deshalb laufen sie aus und enden nicht als
   Klotz. */
const TARM_GEO = (() => {
  const g = new THREE.BoxGeometry(0.300, 0.055, 0.085, 1, 1, 1);
  const p = g.attributes.position;
  for(let i=0;i<p.count;i++){
    if(p.getX(i) > 0){ p.setY(i, p.getY(i)*0.36 - 0.013); p.setZ(i, p.getZ(i)*0.55); }
  }
  g.computeVertexNormals();
  g.translate(0.165, 0.028, 0);
  return g;
})();
const TISCH_ROHR = (() => {
  const t = [[new THREE.CylinderGeometry(0.042, 0.052, 0.690, 16), lage(0, 0.379, 0)],
             [new THREE.CylinderGeometry(0.075, 0.062, 0.030, 16), lage(0, 0.052, 0)]];
  const fuss = new THREE.CylinderGeometry(0.022, 0.026, 0.014, 9);
  for(let i=0;i<4;i++){
    const a = i*Math.PI/2;
    t.push([TARM_GEO, lage(0, 0, 0, 0, a)]);
    t.push([fuss, lage(Math.cos(a)*0.295, 0.007, -Math.sin(a)*0.295)]);
  }
  return verschmelze(t);
})();
const TISCH_PLATTE = (() => {
  const kante = new THREE.TorusGeometry(0.405, 0.013, 7, 30);
  kante.rotateX(Math.PI/2);
  return verschmelze([
    [new THREE.CylinderGeometry(0.405, 0.405, 0.026, 30), lage(0, 0.737, 0)],
    [kante, lage(0, 0.737, 0)]
  ]);
})();

/* ---------- Noch fünf Sorten Zeug ----------
   Bis hierher standen in der Halle Stühle und Tische, sonst nichts. Das
   fällt nach einer Minute auf: man erkennt dieselben zwei Umrisse wieder
   und weiß, dass dahinter eine Liste mit zwei Einträgen steht. Ein
   leerstehendes Bürogeschoss hat mehr dagelassen — Schränke an den
   Wänden, Kartons vom Auszug, Eimer, Heizkörper, und auf dem Teppich
   die Platten, die oben fehlen. */

/* Dreht eine Geometrie um: Normalen kehren sich um und die Dreiecke
   laufen andersherum. Damit bekommt ein offener Zylinder eine Innenwand,
   die man auch sieht — sonst schaut man in einen Mülleimer und sieht
   durch ihn hindurch. */
function umgestuelpt(g){
  const h = g.clone();
  const n = h.attributes.normal;
  for(let i=0;i<n.count;i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  const I = h.index, a = I.array;
  for(let i=0;i<a.length;i+=3){ const x = a[i]; a[i] = a[i+2]; a[i+2] = x; }
  return h;
}

/* Aktenschrank: ein Korpus, vier bündige Schubladenfronten, dazwischen
   die Fuge, und auf jeder Front ein Bügelgriff. Die Fugen sind das
   Einzige, woran man so ein Ding von einem Klotz unterscheidet, deshalb
   sitzen die Fronten eine Spur vor dem Korpus und nicht in ihm. */
const SCHRANK_B = 0.470, SCHRANK_H = 1.330, SCHRANK_T = 0.620;
const SCHRANK_GEO = (() => {
  const t = [[new THREE.BoxGeometry(SCHRANK_B, SCHRANK_H, SCHRANK_T), lage(0, SCHRANK_H/2, 0)]];
  const front = new THREE.BoxGeometry(SCHRANK_B - 0.016, 0.296, 0.014);
  const griff = new THREE.BoxGeometry(0.165, 0.020, 0.026);
  const halter = new THREE.BoxGeometry(0.016, 0.020, 0.022);
  for(let i=0;i<4;i++){
    const y = 0.034 + i*0.322 + 0.148;
    t.push([front, lage(0, y, SCHRANK_T/2 + 0.006)]);
    t.push([griff, lage(0, y + 0.075, SCHRANK_T/2 + 0.030)]);
    for(const sx of [-0.082, 0.082]) t.push([halter, lage(sx, y + 0.075, SCHRANK_T/2 + 0.019)]);
  }
  /* Der Sockel ist zurückgesetzt — sonst steht der Schrank wie ein
     Würfel auf dem Teppich. */
  t.push([new THREE.BoxGeometry(SCHRANK_B - 0.05, 0.034, SCHRANK_T - 0.05), lage(0, 0.017, 0)]);
  return verschmelze(t);
})();
/* Eine herausgezogene Schublade. Sie wird nicht in den Schrank
   hineingebaut, sondern daneben gesetzt — dann kann jeder zweite Schrank
   sie haben und jeder andere nicht. */
const LADE_GEO = (() => {
  const w = SCHRANK_B - 0.040, h = 0.255, d = 0.520;
  const t = [[new THREE.BoxGeometry(w, 0.012, d), lage(0, 0.006, 0)]];
  for(const sx of [-(w/2), w/2]) t.push([new THREE.BoxGeometry(0.010, h, d), lage(sx, h/2, 0)]);
  t.push([new THREE.BoxGeometry(w, h, 0.010), lage(0, h/2, -d/2)]);
  t.push([new THREE.BoxGeometry(SCHRANK_B - 0.016, 0.296, 0.014), lage(0, 0.130, d/2 + 0.007)]);
  t.push([new THREE.BoxGeometry(0.165, 0.020, 0.026), lage(0, 0.205, d/2 + 0.031)]);
  return verschmelze(t);
})();

/* Umzugskarton. Die beiden oberen Deckelklappen stehen leicht offen —
   daran erkennt man einen Karton, der schon einmal auf war, und so sieht
   er nicht aus wie eine Kiste. */
const KARTON_B = 0.520, KARTON_H = 0.380, KARTON_T = 0.420;
const KARTON_GEO = (() => {
  const klappe = new THREE.BoxGeometry(KARTON_B/2 - 0.004, 0.012, KARTON_T - 0.010);
  return verschmelze([
    [new THREE.BoxGeometry(KARTON_B, KARTON_H, KARTON_T), lage(0, KARTON_H/2, 0)],
    [klappe, lage(-KARTON_B/4, KARTON_H + 0.014, 0, 0, 0,  0.20)],
    [klappe, lage( KARTON_B/4, KARTON_H + 0.014, 0, 0, 0, -0.20)]
  ]);
})();

/* Mülleimer: ein Konus, oben ein Rand, innen eine Wand. Ohne die
   Innenwand ist er ein Loch mit Umriss. */
const EIMER_GEO = (() => {
  const aussen = new THREE.CylinderGeometry(0.178, 0.138, 0.580, 14, 1, true);
  const innen  = new THREE.CylinderGeometry(0.170, 0.132, 0.566, 14, 1, true);
  const rand = new THREE.TorusGeometry(0.178, 0.011, 6, 14); rand.rotateX(Math.PI/2);
  return verschmelze([
    [aussen, lage(0, 0.290, 0)],
    [umgestuelpt(innen), lage(0, 0.297, 0)],
    [rand, lage(0, 0.580, 0)],
    [new THREE.CylinderGeometry(0.132, 0.132, 0.010, 14), lage(0, 0.019, 0)]
  ]);
})();

/* Heizkörper: eine Platte mit senkrechten Rippen, zwei Anschlussrohre
   nach unten und ein Ventil. Er hängt an der Wand, nicht im Raum — und
   genau deshalb lohnt er sich: er sagt dem Auge, wo die Wand ist, auch
   wenn sie selbst im Dunkeln liegt. */
const HEIZ_GEO = (() => {
  const t = [[new THREE.BoxGeometry(1.060, 0.580, 0.058), lage(0, 0.290, 0)]];
  const rippe = new THREE.BoxGeometry(0.030, 0.560, 0.022);
  for(let i=0;i<17;i++) t.push([rippe, lage(-0.500 + i*0.0625, 0.290, 0.038)]);
  /* Oben und unten ein Abschluss, damit die Rippen nicht in der Luft
     enden. */
  for(const y of [0.012, 0.568])
    t.push([new THREE.BoxGeometry(1.060, 0.024, 0.078), lage(0, y, 0.010)]);
  const rohr = new THREE.CylinderGeometry(0.013, 0.013, 0.300, 8);
  for(const sx of [-0.440, 0.440]) t.push([rohr, lage(sx, -0.150, 0.000)]);
  t.push([new THREE.CylinderGeometry(0.024, 0.024, 0.060, 10), lage(0.440, 0.030, 0.000)]);
  return verschmelze(t);
})();

/* Heruntergefallene Deckenplatten. Oben fehlen sie — unten müssen sie
   liegen, sonst hat jemand sie weggeräumt, und das passt nicht zu einem
   Haus, in dem seit Jahren niemand war. */
const PLATTE_LIEGT = new THREE.BoxGeometry(PLATTE*0.92, 0.016, PLATTE*0.92);

/* ====== Noch mehr Zeug ======
   Ein Flur, in dem immer dieselben fuenf Dinge stehen, liest sich nach
   drei Ecken wie eine Tapete. Was hier dazukommt, ist bewusst Alltag:
   nichts davon ist eine Sehenswuerdigkeit, aber zusammen ergibt es ein
   Haus, in dem einmal gearbeitet wurde. */

/* --- Wasserspender. Das Moebelstueck des Flurs schlechthin. --- */
const WSP_H = 0.96;
const WSP_FUSS = (() => {
  const t = [[new THREE.BoxGeometry(0.330, WSP_H, 0.330), lage(0, WSP_H/2, 0)]];
  /* Die Mulde oben, in der die Flasche sitzt. */
  t.push([new THREE.CylinderGeometry(0.145, 0.118, 0.070, 14), lage(0, WSP_H + 0.030, 0)]);
  /* Zwei Haehne, einer blau, einer rot — hier beide aus demselben
     Blech, der Unterschied faellt im Dunkeln ohnehin nicht auf. */
  for(const sx of [-0.062, 0.062]){
    t.push([new THREE.BoxGeometry(0.044, 0.060, 0.040), lage(sx, 0.690, 0.186)]);
    t.push([new THREE.CylinderGeometry(0.009, 0.009, 0.055, 7), lage(sx, 0.645, 0.196)]);
  }
  /* Die Auffangschale darunter, immer verkalkt. */
  t.push([new THREE.BoxGeometry(0.210, 0.014, 0.080), lage(0, 0.560, 0.190)]);
  t.push([new THREE.BoxGeometry(0.330 - 0.04, 0.030, 0.330 - 0.04), lage(0, 0.015, 0)]);
  return verschmelze(t);
})();
const WSP_FLASCHE = (() => {
  const t = [[new THREE.CylinderGeometry(0.132, 0.132, 0.330, 16), lage(0, WSP_H + 0.230, 0)]];
  t.push([new THREE.CylinderGeometry(0.052, 0.132, 0.130, 16), lage(0, WSP_H + 0.460, 0)]);
  t.push([new THREE.CylinderGeometry(0.044, 0.044, 0.050, 10), lage(0, WSP_H + 0.545, 0)]);
  return verschmelze(t);
})();

/* --- Rollwagen. Zwei Boeden, vier Rollen, ein Griff. --- */
const WAGEN_B = 0.760, WAGEN_T = 0.450;
const WAGEN_ROHR = (() => {
  const t = [];
  const holm = new THREE.CylinderGeometry(0.014, 0.014, 0.880, 8);
  for(const sx of [-WAGEN_B/2+0.03, WAGEN_B/2-0.03])
    for(const sz of [-WAGEN_T/2+0.03, WAGEN_T/2-0.03])
      t.push([holm, lage(sx, 0.470, sz)]);
  /* Der Schiebegriff steht an einer Seite ueber — daran schiebt man. */
  const quer = new THREE.CylinderGeometry(0.014, 0.014, WAGEN_B - 0.06, 8);
  quer.rotateZ(Math.PI/2);
  t.push([quer, lage(0, 0.910, -WAGEN_T/2 + 0.03)]);
  /* Rollen. Zwei davon stehen schief, so wie Rollen immer stehen. */
  const rolle = new THREE.CylinderGeometry(0.032, 0.032, 0.020, 10);
  rolle.rotateZ(Math.PI/2);
  let i = 0;
  for(const sx of [-WAGEN_B/2+0.03, WAGEN_B/2-0.03])
    for(const sz of [-WAGEN_T/2+0.03, WAGEN_T/2-0.03])
      t.push([rolle, lage(sx, 0.032, sz, 0, (i++ % 3) * 0.7, 0)]);
  return verschmelze(t);
})();
const WAGEN_BODEN = (() => {
  const brett = new THREE.BoxGeometry(WAGEN_B, 0.016, WAGEN_T);
  const rand  = new THREE.BoxGeometry(WAGEN_B, 0.030, 0.012);
  const t = [];
  for(const y of [0.300, 0.820]){
    t.push([brett, lage(0, y, 0)]);
    for(const sz of [-WAGEN_T/2+0.006, WAGEN_T/2-0.006]) t.push([rand, lage(0, y + 0.015, sz)]);
  }
  return verschmelze(t);
})();

/* --- Anlehnleiter. Sie steht nie da, wo sie gebraucht wurde. --- */
const LEITER_H = 2.30;
const LEITER_GEO = (() => {
  const t = [];
  const holm = new THREE.BoxGeometry(0.042, LEITER_H, 0.026);
  for(const sx of [-0.190, 0.190]) t.push([holm, lage(sx, LEITER_H/2, 0)]);
  const sprosse = new THREE.BoxGeometry(0.380, 0.020, 0.034);
  for(let i=0;i<8;i++) t.push([sprosse, lage(0, 0.180 + i*0.280, 0)]);
  return verschmelze(t);
})();

/* --- Feuerloescher. Haengt an der Wand, wo sonst nichts haengt. --- */
const LOESCHER_GEO = (() => {
  const t = [[new THREE.CylinderGeometry(0.072, 0.072, 0.390, 14), lage(0, 0.195, 0)]];
  t.push([new THREE.CylinderGeometry(0.052, 0.072, 0.070, 14), lage(0, 0.425, 0)]);
  t.push([new THREE.CylinderGeometry(0.018, 0.018, 0.060, 8),  lage(0, 0.482, 0)]);
  /* Der Griff oben und das Rohr, das vorn heraussteht. */
  t.push([new THREE.BoxGeometry(0.110, 0.016, 0.028), lage(0.030, 0.520, 0)]);
  const schlauch = new THREE.CylinderGeometry(0.011, 0.011, 0.260, 7);
  schlauch.rotateZ(0.85);
  t.push([schlauch, lage(0.100, 0.330, 0.050)]);
  /* Zwei Baender, mit denen er am Mauerwerk haengt. */
  for(const y of [0.120, 0.300]) t.push([new THREE.BoxGeometry(0.020, 0.052, 0.170), lage(0, y, -0.062)]);
  return verschmelze(t);
})();

/* --- Wandtelefon. Der Hoerer haengt noch, die Schnur baumelt. --- */
const TELEFON_GEO = (() => {
  const t = [[new THREE.BoxGeometry(0.175, 0.260, 0.085), lage(0, 0, 0)]];
  /* Der Hoerer liegt quer in der Gabel. */
  t.push([new THREE.BoxGeometry(0.058, 0.055, 0.052), lage(0, 0.082, 0.072)]);
  t.push([new THREE.BoxGeometry(0.058, 0.055, 0.052), lage(0, -0.072, 0.072)]);
  t.push([new THREE.BoxGeometry(0.044, 0.112, 0.034), lage(0, 0.005, 0.064)]);
  /* Die Wahlscheibe, flach ins Gehaeuse gesetzt. */
  t.push([new THREE.CylinderGeometry(0.052, 0.052, 0.010, 14), lage(0.000, -0.010, 0.046, Math.PI/2, 0, 0)]);
  /* Und die Schnur, die niemand mehr aufgewickelt hat. */
  const glied = new THREE.CylinderGeometry(0.007, 0.007, 0.075, 6);
  for(let i=0;i<5;i++) t.push([glied, lage(Math.sin(i*1.7)*0.035, -0.160 - i*0.070, 0.050, 0, 0, Math.sin(i*2.1)*0.35)]);
  return verschmelze(t);
})();

/* --- Lueftungsgitter in der Wand. --- */
const GITTER_GEO = (() => {
  const t = [[new THREE.BoxGeometry(0.420, 0.270, 0.016), lage(0, 0, 0)]];
  const lamelle = new THREE.BoxGeometry(0.392, 0.026, 0.020);
  lamelle.rotateX(-0.42);
  for(let i=0;i<7;i++) t.push([lamelle, lage(0, -0.105 + i*0.035, 0.014)]);
  return verschmelze(t);
})();

/* --- Roehrenfernseher. Steht auf dem Teppich, ohne Kabel. --- */
const TV_KORPUS = (() => {
  const t = [[new THREE.BoxGeometry(0.450, 0.370, 0.400), lage(0, 0.185, 0)]];
  /* Die Blende rund um die Scheibe. */
  for(const [sx, sy, bw, bh] of [[-0.205,0,0.040,0.330],[0.205,0,0.040,0.330],
                                 [0,0.170,0.450,0.040],[0,-0.170,0.450,0.040]])
    t.push([new THREE.BoxGeometry(bw, bh, 0.030), lage(sx, 0.185 + sy, 0.204)]);
  /* Der Knopfstreifen rechts unten. */
  for(let i=0;i<3;i++)
    t.push([new THREE.CylinderGeometry(0.014, 0.014, 0.018, 8),
            lage(0.150, 0.055 + i*0.034, 0.210, Math.PI/2, 0, 0)]);
  return verschmelze(t);
})();
/* Die Scheibe sitzt vorn im Gehaeuse, also muss die Geometrie dorthin
   verschoben werden — sie wird mit denselben Lagen gezeichnet wie der
   Korpus und kann sich nicht selbst versetzen. */
const TV_ROEHRE = (() => {
  const g = new THREE.BoxGeometry(0.350, 0.270, 0.020);
  g.translate(0, 0.185, 0.198);
  return g;
})();

/* --- Papierstapel. Akten, die niemand mehr holt. --- */
const PAPIER_GEO = (() => {
  const t = [];
  let y = 0;
  for(let i=0;i<4;i++){
    const h = 0.018 + (i%3)*0.012;
    t.push([new THREE.BoxGeometry(0.230, h, 0.310), lage((i%2?1:-1)*0.012, y + h/2, (i%3-1)*0.010, 0, i*0.19, 0)]);
    y += h + 0.002;
  }
  return verschmelze(t);
})();

/* --- Palette. Wo Kartons stehen, liegt auch eine Palette. --- */
const PALETTE_GEO = (() => {
  const t = [];
  const klotz = new THREE.BoxGeometry(0.100, 0.075, 0.800);
  for(const sx of [-0.350, 0, 0.350]) t.push([klotz, lage(sx, 0.037, 0)]);
  const brett = new THREE.BoxGeometry(0.800, 0.018, 0.098);
  for(let i=0;i<7;i++) t.push([brett, lage(0, 0.084, -0.350 + i*0.1167)]);
  for(const sz of [-0.350, 0, 0.350]) t.push([new THREE.BoxGeometry(0.800, 0.018, 0.098), lage(0, 0.009, sz)]);
  return verschmelze(t);
})();

/* --- Eine angebrochene Kiste Almond Water. Irgendwer hat hier einmal
       eingelagert, was in den Akten als Object 1 gefuehrt wird, und
       dann war es ihm offenbar nicht mehr wichtig. Dass man das Zeug
       auch so in der Halle herumstehen sieht, ist der eigentliche
       Zweck: dann erkennt man die Flasche wieder, die auf der Insel
       liegt, und weiss, dass sie etwas taugt. --- */
const KISTE_KARTON = (() => {
  const t = [];
  t.push([new THREE.BoxGeometry(0.46, 0.145, 0.33), lage(0, 0.0725, 0)]);
  /* Die aufgeklappten Laschen: zwei stehen hoch, eine haengt. */
  t.push([new THREE.BoxGeometry(0.46, 0.125, 0.012), lage(0, 0.205, -0.165)]);
  t.push([new THREE.BoxGeometry(0.012, 0.115, 0.33), lage(0.230, 0.200, 0)]);
  t.push([new THREE.BoxGeometry(0.46, 0.012, 0.115), lage(0, 0.147, 0.222, -0.38, 0, 0)]);
  return verschmelze(t);
})();
const KISTE_FLASCHEN = (() => {
  const t = [];
  const fl = new THREE.CylinderGeometry(0.034, 0.036, 0.152, 10);
  const hals = new THREE.CylinderGeometry(0.015, 0.030, 0.052, 8);
  /* Zwei Reihen zu drei, und eine fehlt — angebrochen eben. */
  let k = 0;
  for(let j=0;j<2;j++) for(let i=0;i<3;i++){
    if(++k === 5) continue;
    const x = -0.152 + i*0.152, z = -0.082 + j*0.164;
    t.push([fl,   lage(x, 0.145 + 0.076, z)]);
    t.push([hals, lage(x, 0.145 + 0.152 + 0.026, z)]);
  }
  return verschmelze(t);
})();

/* --- Schalter und Dosen. Einzeln unscheinbar, aber sie sagen dem Auge,
       dass die Wand eine Wand ist und keine Flaeche. --- */
const SCHALTER_GEO = (() => {
  return verschmelze([
    [new THREE.BoxGeometry(0.082, 0.082, 0.012), lage(0, 0, 0)],
    [new THREE.BoxGeometry(0.046, 0.058, 0.008), lage(0, 0, 0.009)]
  ]);
})();

/* ====== Gegenden ======
   Eine Etage, auf der ueberall dasselbe steht, liest sich nach drei
   Ecken wie eine Tapete. Also bekommt sie Gegenden: ein Lager, einen
   Burotrakt, eine Ecke, in der die Decke herunterkommt, und Strecken,
   auf denen fast nichts steht. Die leeren Strecken sind dabei das
   Wichtigste — sie sind der Grund, warum die vollen auffallen.
   Die Zuordnung laeuft ueber den naechsten Mittelpunkt und nicht ueber
   ein Raster: so haben die Gegenden krumme Grenzen, und man sieht
   ihnen nicht an, dass sie gerechnet wurden. */
const ZONEN = [];
for(const art of ['lager', 'buero', 'verfall', 'leer', 'buero', 'lager', 'leer', 'verfall'])
  ZONEN.push({ x: rnd()*SPAN, z: rnd()*SPAN, art });
function zoneBei(x, z){
  let art = 'leer', bd = 1e9;
  for(const o of ZONEN){
    const d = (o.x-x)*(o.x-x) + (o.z-z)*(o.z-z);
    if(d < bd){ bd = d; art = o.art; }
  }
  return art;
}
/* Wie oft etwas in welcher Gegend steht. Ueber eins heisst: hier immer,
   darunter: nur manchmal. Die Gesamtzahl bleibt gleich — was in der
   einen Gegend abgelehnt wird, landet in der anderen. */
const MISCHUNG = {
  lager:   { schrank:0.35, karton:2.60, eimer:0.50, heizung:0.70, platte:0.70,
             palette:2.60, wagen:1.70, leiter:1.40, papier:0.70, spender:0.30,
             tv:0.30, loescher:0.80, telefon:0.30, gitter:0.80, stuhl:0.30, tisch:0.25 },
  buero:   { schrank:2.30, karton:0.55, eimer:1.70, heizung:1.30, platte:0.50,
             palette:0.10, wagen:0.60, leiter:0.25, papier:2.00, spender:1.90,
             tv:1.30, loescher:1.20, telefon:1.90, gitter:1.10, stuhl:2.40, tisch:2.10 },
  verfall: { schrank:0.70, karton:0.50, eimer:0.80, heizung:0.90, platte:2.80,
             palette:0.30, wagen:0.35, leiter:0.90, papier:1.30, spender:0.40,
             tv:0.70, loescher:0.60, telefon:0.50, gitter:1.30, stuhl:0.80, tisch:0.60 },
  leer:    { schrank:0.25, karton:0.20, eimer:0.40, heizung:0.80, platte:0.45,
             palette:0.10, wagen:0.20, leiter:0.20, papier:0.25, spender:0.30,
             tv:0.15, loescher:0.70, telefon:0.40, gitter:0.90, stuhl:0.30, tisch:0.25 }
};
/* Der Klotz mitsamt Treppenschacht, mit etwas Rand: dort steht nichts.
   Im Mauerwerk waere es unsichtbar, auf der Treppe im Weg. */
function imKlotzVoll(x, z){
  const A = ATRIUM;
  return !!A && x > A.kx0 - 0.4 && x < A.kx1 + 0.4
             && z > A.kz0 - 0.4 && z < A.kz1 + 0.4;
}
function zonePasst(x, z, art){
  if(imSaal(x, z) || imKlotzVoll(x, z)) return false;
  const g = MISCHUNG[zoneBei(x, z)][art];
  return g >= 1 || rnd() < g;
}

const props = new THREE.Group(); scene.add(props);
/* Die Lagen der Möbel werden gesammelt und am Ende als Kopien einer
   Vorlage gezeichnet — ein Zeichenbefehl für alle Stühle statt einer je
   Rohrstück. */
const STUHL_LAGEN = [], TISCH_LAGEN = [];
function stuhlSetzen(x,y,z, ry, rx, rz){ STUHL_LAGEN.push(lage(x,y,z, rx,ry,rz)); }
function tischSetzen(x,y,z, ry, rx, rz){ TISCH_LAGEN.push(lage(x,y,z, rx,ry,rz)); }
for(let i=0;i<G*G;i++){
  if(blocked[i] || rnd() > 0.115*quality.anzahl) continue;
  const cx=(i%G)*CS+CS/2, cz=((i/G)|0)*CS+CS/2;
  if(!zonePasst(cx, cz, 'stuhl')) continue;
  const ox=(rnd()-0.5)*2.2, oz=(rnd()-0.5)*2.2;
  const k = rnd(), dreh = rnd()*6.28;
  if(k<0.20){
    /* Umgekippt: auf der Seite, und der Rahmen liegt dann auf dem
       Teppich auf, nicht in ihm. */
    stuhlSetzen(cx+ox, 0.215, cz+oz, dreh, 0, Math.PI/2);
  } else if(k<0.30){
    /* Gestapelt. Ein Stapelstuhl sinkt beim Stapeln ein, deshalb der
       kleine Höhenabstand und kein ganzer Stuhl. */
    const n = 2+ri(3);
    for(let g=0; g<n; g++)
      stuhlSetzen(cx+ox+(rnd()-.5)*0.06, g*0.098, cz+oz+(rnd()-.5)*0.06,
                  dreh+(rnd()-.5)*0.12);
  } else if(k<0.36){
    stuhlSetzen(cx+ox, WH-0.02, cz+oz, dreh, Math.PI);
  } else {
    stuhlSetzen(cx+ox, 0, cz+oz, dreh, 0, (rnd()-0.5)*0.05);
  }
}
/* Tische, und zwar halb in der Wand. Das ist kein Versehen: an so einem
   Ort stimmt mit den Dingen etwas nicht, und ein Tisch, der zur Hälfte
   im Mauerwerk steckt, sagt das deutlicher als jedes Geräusch. Die
   Hälfte steht ordentlich im Raum — sonst wäre es ein Effekt und keine
   Beobachtung. */
for(let gesetzt=0, zTische=Math.round(18*quality.anzahl), v=0; gesetzt<zTische && v<600; v++){
  if(rnd() < 0.55 && segs.length){
    /* In der Wand: quer zur Wandebene um ein halbes Tischmaß versetzt,
       mal nach der einen, mal nach der anderen Seite. Nichts davon hängt
       im rechten Winkel. */
    const w = pick(segs);
    const tief = (0.16 + rnd()*0.34) * (rnd()<0.5 ? 1 : -1);
    const laengs = (rnd()-0.5)*CS*0.7;
    const tx = w[0] + (w[2]===0 ? laengs : tief), tz = w[1] + (w[2]===0 ? tief : laengs);
    if(imSaal(tx, tz) || imKlotzVoll(tx, tz)) continue;
    tischSetzen(tx, -rnd()*0.06, tz, rnd()*6.28, 0, (rnd()-0.5)*0.10);
  } else {
    const c = pick(FREE);
    const cx = (c%G)*CS+CS/2 + (rnd()-0.5)*2.4, cz = ((c/G)|0)*CS+CS/2 + (rnd()-0.5)*2.4;
    if(imSaal(cx, cz) || imKlotzVoll(cx, cz)) continue;
    const um = rnd() < 0.18;
    tischSetzen(cx, um ? 0.41 : 0, cz, rnd()*6.28, 0, um ? Math.PI*0.52 : 0);
  }
  gesetzt++;
}
/* Und jetzt alles auf einmal in die Szene. */
for(const [geo, mat, lagen] of [[STUHL_ROHR, MAT.rohr, STUHL_LAGEN],
                                [STUHL_SCHALE, MAT.chair, STUHL_LAGEN],
                                [TISCH_ROHR, MAT.rohr, TISCH_LAGEN],
                                [TISCH_PLATTE, MAT.platte, TISCH_LAGEN]]){
  if(!lagen.length) continue;
  const im = new THREE.InstancedMesh(geo, mat, lagen.length);
  lagen.forEach((m,i)=> im.setMatrixAt(i, m));
  im.castShadow = im.receiveShadow = quality.shadows;
  props.add(im);
}
for(let i=0;i<Math.round(G*G/3.2*quality.anzahl);i++){   // mehr Spuren: man sieht nur, was im Kegel liegt
  const r0=0.5+rnd()*1.1;
  const px = rnd()*SPAN, pz = rnd()*SPAN;
  /* Ein Fleck, der ueber einem Loch schwebt, verraet die ganze Masche. */
  if(lochNah(px, pz, r0)) continue;
  const st=new THREE.Mesh(new THREE.PlaneGeometry(r0*2, r0*2*(0.7+rnd()*0.6)), MAT.stain);
  st.rotation.x=-Math.PI/2; st.rotation.z=rnd()*6.28;
  st.position.set(px, 0.012, pz);
  props.add(st);
}
/* ---------- Was an den Waenden herunter- und hochlaeuft ----------
   Eine Tapete, die ueberall gleich sauber ist, liest sich als Flaeche.
   Erst die Spuren machen daraus eine Wand, an der zwanzig Jahre lang
   etwas passiert ist. Beide Sorten werden verschmolzen: zweihundert
   einzelne Rechtecke waeren zweihundert Zeichenbefehle. */
{
  const laeuferT = [], saumT = [];
  for(let i=0, n=Math.round(46*quality.anzahl); i<n; i++){
    const w = pick(segs);
    const hoch = 1.05 + rnd()*1.95;
    const seite = rnd()<0.5 ? 0.145 : -0.145;
    const quer = (w[2] === 0);
    laeuferT.push([new THREE.PlaneGeometry(0.22 + rnd()*0.72, hoch),
      lage(w[0] + (quer ? (rnd()-0.5)*CS*0.75 : seite),
           WH - hoch/2 - rnd()*0.14,
           w[1] + (quer ? seite : (rnd()-0.5)*CS*0.75),
           0, w[2] + (seite<0 ? Math.PI : 0), 0)]);
  }
  for(let i=0, n=Math.round(78*quality.anzahl); i<n; i++){
    const w = pick(segs);
    const hoch = 0.28 + rnd()*0.46;
    const seite = rnd()<0.5 ? 0.145 : -0.145;
    const quer = (w[2] === 0);
    saumT.push([new THREE.PlaneGeometry(1.3 + rnd()*2.5, hoch),
      lage(w[0] + (quer ? (rnd()-0.5)*CS*0.5 : seite),
           0.135 + hoch/2,
           w[1] + (quer ? seite : (rnd()-0.5)*CS*0.5),
           0, w[2] + (seite<0 ? Math.PI : 0), 0)]);
  }
  /* Die dunkle Linie am Wandfuss. Ein Streifen je Wandstueck, mittig
     auf der Wandlinie — die Haelfte steckt im Mauerwerk und wird davon
     verdeckt, also stimmt es von beiden Seiten. */
  const kantenT = [];
  for(const w of segs){
    const g = new THREE.PlaneGeometry(CS + 0.04, 1.15);
    g.rotateX(-Math.PI/2);
    kantenT.push([g, lage(w[0], 0.007, w[1], 0, w[2], 0)]);
  }
  /* Und die Bahnen, die das Gehen in den Teppich getreten hat: breit,
     weich, in der Mitte der Gaenge. */
  const spurT = [];
  for(let i=0, n=Math.round(60*quality.anzahl); i<n; i++){
    const c = pick(FREE);
    const px = (c%G)*CS + CS/2 + (rnd()-0.5)*2.6;
    const pz = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*2.6;
    if(imSaal(px, pz)) continue;
    const g = new THREE.PlaneGeometry(1.8 + rnd()*2.6, 1.8 + rnd()*2.6);
    g.rotateX(-Math.PI/2);
    spurT.push([g, lage(px, 0.009, pz, 0, rnd()*6.28, 0)]);
  }
  for(const [teile, mat, name] of [[laeuferT, MAT.laeufer, 'laeufer'],
                                   [saumT,    MAT.saum,    'saum'],
                                   [kantenT,  MAT.kante,   'kante'],
                                   [spurT,    MAT.spur,    'spur']]){
    if(!teile.length) continue;
    const m = new THREE.Mesh(verschmelze(teile), mat);
    m.name = name; m.renderOrder = 1;
    props.add(m);
  }
}

for(let i=0, zFlecken=Math.round(95*quality.anzahl); i<zFlecken; i++){
  const s = pick(segs);
  const st=new THREE.Mesh(new THREE.PlaneGeometry(0.7+rnd()*1.6, 0.5+rnd()*1.5), MAT.stain);
  const side = rnd()<0.5 ? 0.14 : -0.14;
  st.position.set(s[0] + (s[2]===0 ? (rnd()-0.5)*CS*0.6 : side),
                  0.3+rnd()*1.9,
                  s[1] + (s[2]===0 ? side : (rnd()-0.5)*CS*0.6));
  st.rotation.y = s[2] + (side<0 ? Math.PI : 0);
  props.add(st);
}


/* ---------- Und jetzt das Zeug in die Halle ----------
   Alles, was an einer Wand steht, wird auch an eine Wand gestellt: ein
   Aktenschrank mitten im Raum sieht aus wie hingerechnet, an der Wand
   sieht er aus wie stehengelassen. Die Seite, auf der er steht, wird
   geprüft — sonst steht die Hälfte der Schränke außerhalb des Hauses. */
{
  const SCHRANK_LAGEN = [], LADE_LAGEN = [], KARTON_LAGEN = [],
        EIMER_LAGEN = [], HEIZ_LAGEN = [], PLIEGT_LAGEN = [],
        WSP_LAGEN = [], WAGEN_LAGEN = [], LEITER_LAGEN = [], LOESCH_LAGEN = [],
        TEL_LAGEN = [], GITTER_LAGEN = [], TV_LAGEN = [], PAPIER_LAGEN = [],
        PALETTE_LAGEN = [], SCHALT_LAGEN = [];

  /* Gibt Lage und Drehung für etwas, das an Wandstück w steht: quer zur
     Wandebene um 'ab' versetzt, die Vorderseite vom Mauerwerk weg. */
  function anDerWand(w, ab, laengs){
    const seite = rnd() < 0.5 ? 1 : -1;
    const quer = (w[2] === 0);
    const x = w[0] + (quer ? laengs : ab*seite);
    const z = w[1] + (quer ? ab*seite : laengs);
    if(!zelleFrei(x, z)) return null;
    return { x, z, ry: w[2] + (seite > 0 ? 0 : Math.PI), quer };
  }

  /* --- Aktenschränke --- */
  for(let n=0, ziel=Math.round(14*quality.anzahl), v=0; n<ziel && v<900; v++){
    const w = pick(segs);
    const o = anDerWand(w, 0.12 + SCHRANK_T/2 + 0.012, (rnd()-0.5)*CS*0.45);
    if(!o || !zonePasst(o.x, o.z, 'schrank')) continue;
    /* Keiner steht ganz gerade an der Wand — einer steht immer schief. */
    const ry = o.ry + (rnd()-0.5)*0.10;
    SCHRANK_LAGEN.push(lage(o.x, 0, o.z, 0, ry, 0));
    SOLIDS.push([o.x, o.z,
                 (o.quer ? SCHRANK_B : SCHRANK_T)/2,
                 (o.quer ? SCHRANK_T : SCHRANK_B)/2]);
    /* Bei jedem dritten steht eine Schublade offen. */
    if(rnd() < 0.34){
      const raus = 0.33 + rnd()*0.10;
      LADE_LAGEN.push(lage(o.x + Math.sin(ry)*raus,
                           0.034 + ri(4)*0.322,
                           o.z + Math.cos(ry)*raus, 0, ry, 0));
    }
    n++;
  }

  /* --- Umzugskartons, meist zu zweit oder zu dritt gestapelt --- */
  for(let n=0, ziel=Math.round(26*quality.anzahl), v=0; n<ziel && v<1200; v++){
    const anWand = rnd() < 0.6;
    let x, z;
    if(anWand){
      const o = anDerWand(pick(segs), 0.12 + KARTON_T/2 + 0.04, (rnd()-0.5)*CS*0.5);
      if(!o) continue;
      x = o.x; z = o.z;
    } else {
      const c = pick(FREE);
      x = (c%G)*CS + CS/2 + (rnd()-0.5)*2.0;
      z = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*2.0;
      if(!zelleFrei(x, z)) continue;
    }
    if(!zonePasst(x, z, 'karton')) continue;
    const hoch = 1 + ri(3);
    const dreh = rnd()*6.28;
    for(let g=0; g<hoch; g++)
      KARTON_LAGEN.push(lage(x + (rnd()-0.5)*0.07, g*(KARTON_H + 0.004), z + (rnd()-0.5)*0.07,
                             0, dreh + (rnd()-0.5)*0.5, 0));
    SOLIDS.push([x, z, 0.33, 0.33]);
    n++;
  }

  /* --- Mülleimer --- */
  for(let n=0, ziel=Math.round(12*quality.anzahl), v=0; n<ziel && v<800; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.22, (rnd()-0.5)*CS*0.6);
    if(!o || !zonePasst(o.x, o.z, 'eimer')) continue;
    if(rnd() < 0.30){
      /* Umgekippt: er liegt auf der Seite, der Rand auf dem Teppich. */
      EIMER_LAGEN.push(lage(o.x, 0.178, o.z, 0, rnd()*6.28, Math.PI/2));
      SOLIDS.push([o.x, o.z, 0.30, 0.30]);
    } else {
      EIMER_LAGEN.push(lage(o.x, 0, o.z, 0, rnd()*6.28, 0));
      SOLIDS.push([o.x, o.z, 0.19, 0.19]);
    }
    n++;
  }

  /* --- Heizkörper. Sie hängen an der Wand und brauchen keinen eigenen
         Klotz: das Mauerwerk steht dem Spieler ohnehin im Weg. --- */
  for(let n=0, ziel=Math.round(16*quality.anzahl), v=0; n<ziel && v<800; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.045, (rnd()-0.5)*CS*0.25);
    if(!o || !zonePasst(o.x, o.z, 'heizung')) continue;
    HEIZ_LAGEN.push(lage(o.x, 0.300 + rnd()*0.06, o.z, 0, o.ry, 0));
    n++;
  }

  /* --- Die Platten, die oben fehlen, liegen hier unten --- */
  for(let n=0, ziel=Math.round(30*quality.anzahl), v=0; n<ziel && v<900; v++){
    const c = pick(FREE);
    const x = (c%G)*CS + CS/2 + (rnd()-0.5)*2.8;
    const z = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*2.8;
    if(!zelleFrei(x, z) || !zonePasst(x, z, 'platte')) continue;
    /* Eine Platte, die zwei Meter tief gefallen ist, liegt nicht flach —
       sie liegt schief, oft an etwas angelehnt, und manchmal ist sie
       durchgebrochen. */
    const m = lage(x, 0.010 + rnd()*0.012, z, (rnd()-0.5)*0.18, rnd()*6.28, (rnd()-0.5)*0.18);
    if(rnd() < 0.35) m.scale(new THREE.Vector3(1, 1, 0.40 + rnd()*0.3));
    PLIEGT_LAGEN.push(m);
    n++;
  }

  /* --- Wasserspender. Das Moebelstueck des Flurs schlechthin. --- */
  for(let n=0, ziel=Math.round(8*quality.anzahl), v=0; n<ziel && v<700; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.19, (rnd()-0.5)*CS*0.5);
    if(!o || !zonePasst(o.x, o.z, 'spender')) continue;
    WSP_LAGEN.push(lage(o.x, 0, o.z, 0, o.ry + (rnd()-0.5)*0.14, 0));
    SOLIDS.push([o.x, o.z, 0.22, 0.22]);
    n++;
  }

  /* --- Rollwagen. Einer steht quer im Gang, wo er niemanden mehr
         stoert. --- */
  for(let n=0, ziel=Math.round(10*quality.anzahl), v=0; n<ziel && v<700; v++){
    const c = pick(FREE);
    const x = (c%G)*CS + CS/2 + (rnd()-0.5)*2.4;
    const z = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*2.4;
    if(!zelleFrei(x, z) || !zonePasst(x, z, 'wagen')) continue;
    WAGEN_LAGEN.push(lage(x, 0, z, 0, rnd()*6.28, 0));
    SOLIDS.push([x, z, 0.42, 0.42]);
    n++;
  }

  /* --- Leitern, an die Wand gelehnt. Jemand wollte an die Decke und
         ist nicht fertig geworden. --- */
  for(let n=0, ziel=Math.round(7*quality.anzahl), v=0; n<ziel && v<700; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.30, (rnd()-0.5)*CS*0.6);
    if(!o || !zonePasst(o.x, o.z, 'leiter')) continue;
    /* Nach hinten gekippt, also gegen das Mauerwerk. In der Ordnung
       ZYX wirkt die Neigung vor dem Gieren — sie kippt deshalb immer
       zur eigenen Rueckseite, ganz gleich, an welcher Wand sie steht. */
    LEITER_LAGEN.push(lage(o.x, 0, o.z, 0.21 + rnd()*0.05, o.ry + (rnd()-0.5)*0.22, 0));
    SOLIDS.push([o.x, o.z, 0.26, 0.26]);
    n++;
  }

  /* --- Feuerloescher. Das einzige Rote im ganzen Haus. --- */
  for(let n=0, ziel=Math.round(13*quality.anzahl), v=0; n<ziel && v<800; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.075, (rnd()-0.5)*CS*0.7);
    if(!o || !zonePasst(o.x, o.z, 'loescher')) continue;
    LOESCH_LAGEN.push(lage(o.x, 0.80 + rnd()*0.12, o.z, 0, o.ry, 0));
    n++;
  }

  /* --- Wandtelefone. Der Hoerer haengt noch in der Gabel. --- */
  for(let n=0, ziel=Math.round(8*quality.anzahl), v=0; n<ziel && v<800; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.045, (rnd()-0.5)*CS*0.7);
    if(!o || !zonePasst(o.x, o.z, 'telefon')) continue;
    TEL_LAGEN.push(lage(o.x, 1.34 + rnd()*0.10, o.z, 0, o.ry, 0));
    n++;
  }

  /* --- Lueftungsgitter, hoch oben in der Wand. --- */
  for(let n=0, ziel=Math.round(15*quality.anzahl), v=0; n<ziel && v<800; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.010, (rnd()-0.5)*CS*0.7);
    if(!o || !zonePasst(o.x, o.z, 'gitter')) continue;
    GITTER_LAGEN.push(lage(o.x, 2.42 + rnd()*0.26, o.z, 0, o.ry, 0));
    n++;
  }

  /* --- Kisten Almond Water --- */
  const KISTE_LAGEN = [];
  for(let n=0, ziel=Math.round(9*quality.anzahl), v=0; n<ziel && v<700; v++){
    const x = rnd()*SPAN, z = rnd()*SPAN;
    if(!zelleFrei(x, z) || !zonePasst(x, z, 'karton')) continue;
    KISTE_LAGEN.push(lage(x, 0, z, 0, rnd()*6.28, 0));
    SOLIDS.push([x, z, 0.26, 0.20]);
    n++;
  }

  /* --- Schalter und Dosen. Einzeln unscheinbar, aber sie sagen dem
         Auge, dass die Wand eine Wand ist und keine Flaeche. --- */
  for(let n=0, ziel=Math.round(34*quality.anzahl), v=0; n<ziel && v<900; v++){
    const o = anDerWand(pick(segs), 0.12 + 0.007, (rnd()-0.5)*CS*0.8);
    if(!o) continue;
    SCHALT_LAGEN.push(lage(o.x, rnd() < 0.45 ? 0.32 : 1.16, o.z, 0, o.ry, 0));
    n++;
  }

  /* --- Roehrenfernseher. Steht da, ohne Kabel, ohne Grund. --- */
  for(let n=0, ziel=Math.round(7*quality.anzahl), v=0; n<ziel && v<700; v++){
    const amBoden = rnd() < 0.7;
    let x, z;
    if(amBoden){
      const c = pick(FREE);
      x = (c%G)*CS + CS/2 + (rnd()-0.5)*2.4;
      z = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*2.4;
      if(!zelleFrei(x, z)) continue;
    } else {
      const o = anDerWand(pick(segs), 0.12 + 0.24, (rnd()-0.5)*CS*0.5);
      if(!o) continue;
      x = o.x; z = o.z;
    }
    if(!zonePasst(x, z, 'tv')) continue;
    TV_LAGEN.push(lage(x, 0, z, 0, rnd()*6.28, 0));
    SOLIDS.push([x, z, 0.26, 0.26]);
    n++;
  }

  /* --- Papierstapel. Akten, die niemand mehr holt. Sie liegen flach
         genug, um kein Hindernis zu sein. --- */
  for(let n=0, ziel=Math.round(28*quality.anzahl), v=0; n<ziel && v<900; v++){
    const c = pick(FREE);
    const x = (c%G)*CS + CS/2 + (rnd()-0.5)*3.0;
    const z = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*3.0;
    if(!zelleFrei(x, z) || !zonePasst(x, z, 'papier')) continue;
    PAPIER_LAGEN.push(lage(x, 0.004, z, 0, rnd()*6.28, 0));
    n++;
  }

  /* --- Paletten, einzeln oder zu zweit uebereinander. --- */
  for(let n=0, ziel=Math.round(14*quality.anzahl), v=0; n<ziel && v<800; v++){
    const c = pick(FREE);
    const x = (c%G)*CS + CS/2 + (rnd()-0.5)*2.4;
    const z = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*2.4;
    if(!zelleFrei(x, z) || !zonePasst(x, z, 'palette')) continue;
    const dreh = rnd()*6.28, hoch = rnd() < 0.42 ? 2 + ri(2) : 1;
    for(let g=0; g<hoch; g++)
      PALETTE_LAGEN.push(lage(x + (rnd()-0.5)*0.05, g*0.102, z + (rnd()-0.5)*0.05,
                              0, dreh + (rnd()-0.5)*0.14, 0));
    if(hoch > 1) SOLIDS.push([x, z, 0.44, 0.44]);
    n++;
  }

  /* Nicht jedes Blech hat dieselbe Farbe. Ein Schrank ist hellgrau, der
     nächste beige, der dritte war mal weiß. Das geht wie bei den Wänden
     über die Ecken: ein Material, eine verschmolzene Geometrie, und
     trotzdem jedes Stück in seinem eigenen Ton. */
  const MAT_BLECH = tonMaterial(MAT.blech, 0.42);
  const MAT_PAPPE = tonMaterial(MAT.pappe, 0.42);
  const MAT_DPLAT = tonMaterial(MAT.ceil,  0.42);
  const MAT_LACK  = tonMaterial(MAT.lack,  0.42);
  const MAT_KUNST = tonMaterial(MAT.kunst, 0.42);
  const MAT_GLAS  = tonMaterial(MAT.glas,  0.42);
  const MAT_PAPIER= tonMaterial(MAT.papier,0.42);
  const MAT_HOLZ  = tonMaterial(MAT.platte,0.42);
  const MAT_ROHR  = tonMaterial(MAT.rohr,  0.42);
  const MAT_PLUG  = tonMaterial(MAT.plug,  0.42);
  const f = new THREE.Color();
  const ton = (spanne) => {
    const b = 1 + (rnd()-0.5)*2*spanne;
    return f.setRGB(b, b*(1 - (b-1)*0.12), b*(1 - (b-1)*0.32)).clone();
  };
  for(const [geo, mat, lagen, schatten, name, spanne] of [
        [SCHRANK_GEO,  MAT_BLECH, SCHRANK_LAGEN, true,  'schrank', 0.17],
        [LADE_GEO,     MAT_BLECH, LADE_LAGEN,    true,  'lade',    0.17],
        [KARTON_GEO,   MAT_PAPPE, KARTON_LAGEN,  true,  'karton',  0.15],
        [EIMER_GEO,    MAT_BLECH, EIMER_LAGEN,   true,  'eimer',   0.17],
        [HEIZ_GEO,     MAT_BLECH, HEIZ_LAGEN,    true,  'heizung', 0.10],
        [PLATTE_LIEGT, MAT_DPLAT, PLIEGT_LAGEN,  false, 'platte',  0.10],
        [WSP_FUSS,     MAT_BLECH, WSP_LAGEN,     true,  'spender', 0.13],
        [WSP_FLASCHE,  MAT_KUNST, WSP_LAGEN,     true,  'flasche', 0.10],
        [WAGEN_ROHR,   MAT_ROHR,  WAGEN_LAGEN,   true,  'wagen',   0.14],
        [WAGEN_BODEN,  MAT_BLECH, WAGEN_LAGEN,   true,  'wagenbr', 0.14],
        [LEITER_GEO,   MAT_HOLZ,  LEITER_LAGEN,  true,  'leiter',  0.16],
        [LOESCHER_GEO, MAT_LACK,  LOESCH_LAGEN,  true,  'loescher',0.14],
        [TELEFON_GEO,  MAT_KUNST, TEL_LAGEN,     true,  'telefon', 0.12],
        [GITTER_GEO,   MAT_BLECH, GITTER_LAGEN,  false, 'gitter',  0.12],
        [TV_KORPUS,    MAT_KUNST, TV_LAGEN,      true,  'tv',      0.14],
        [TV_ROEHRE,    MAT_GLAS,  TV_LAGEN,      false, 'roehre',  0.06],
        [PAPIER_GEO,   MAT_PAPIER,PAPIER_LAGEN,  false, 'papier',  0.16],
        [PALETTE_GEO,  MAT_HOLZ,  PALETTE_LAGEN, true,  'palette', 0.18],
        [KISTE_KARTON, MAT_PAPPE, KISTE_LAGEN,   true,  'kiste',   0.14],
        [KISTE_FLASCHEN,MAT_KUNST,KISTE_LAGEN,    true,  'kistefl', 0.07],
        [SCHALTER_GEO, MAT_PLUG,  SCHALT_LAGEN,  false, 'schalter',0.10]]){
    if(!lagen.length) continue;
    const m = new THREE.Mesh(verschmelze(lagen.map(l => [geo, l, ton(spanne)])), mat);
    m.name = name;
    m.castShadow = schatten && quality.shadows;
    m.receiveShadow = quality.shadows;
    props.add(m);
  }
  /* Für die Prüfung: wie viel von was steht da eigentlich? */
  var NEUE_SACHEN = { schrank:SCHRANK_LAGEN, lade:LADE_LAGEN, karton:KARTON_LAGEN,
                      eimer:EIMER_LAGEN, heizung:HEIZ_LAGEN, platte:PLIEGT_LAGEN,
                      spender:WSP_LAGEN, wagen:WAGEN_LAGEN, leiter:LEITER_LAGEN,
                      loescher:LOESCH_LAGEN, telefon:TEL_LAGEN, gitter:GITTER_LAGEN,
                      tv:TV_LAGEN, papier:PAPIER_LAGEN, palette:PALETTE_LAGEN,
                      schalter:SCHALT_LAGEN, kiste:KISTE_LAGEN };
}


/* ---------- Kabel, die von der Decke hängen ----------
   Ein hängendes Kabel ist die einzige Sache in so einer Halle, die sich
   von allein bewegt. Und es bewegt sich auf eine Art, die man nicht
   nachstellen kann, indem man etwas hin- und herschwingen lässt: es ist
   eine Kette von Massen, jede zieht an der nächsten, und was unten
   ankommt, läuft erst eine Weile die Kette hinauf und wieder herunter.
   Deshalb wird hier wirklich gerechnet, und zwar nach Verlet: jeder
   Punkt merkt sich, wo er im Schritt davor war, und die Differenz ist
   seine Geschwindigkeit. Danach werden die Abstände zwischen
   benachbarten Punkten wieder auf die Gliedlänge gezogen, ein paar Mal
   hintereinander. Das ist die ganze Physik, sie kostet fast nichts, und
   sie schwingt richtig — auch dann, wenn man im Vorbeigehen daran
   stößt. */
const KABEL = [];
const KABEL_GLIED = 13;                     // Punkte je Kabel
const KABEL_R = 0.017;      // gut anderthalb Zentimeter: dünner verschwindet es
const KABEL_N = Math.round(26 * quality.anzahl);
{
  /* Acht Flächen statt sechs: bei sechs war die abgewandte Kante eine
     gestrichelte Linie, weil jede Facette sechzig Grad breit war. */
  const geo = new THREE.CylinderGeometry(KABEL_R, KABEL_R, 1, 8, 1, true);
  geo.translate(0, 0.5, 0);                 // Ansatz im Ursprung
  var kabelMesh = new THREE.InstancedMesh(geo, MAT.kabel, KABEL_N*(KABEL_GLIED-1));
  kabelMesh.frustumCulled = false;
  kabelMesh.castShadow = quality.kabelSchatten;
  scene.add(kabelMesh);
  /* Das Loch, aus dem es kommt: ohne das hängt das Kabel an der Decke,
     als wäre es angeklebt. */
  const lochGeo = new THREE.CircleGeometry(0.075, 10);
  lochGeo.rotateX(Math.PI/2);
  var lochMesh = new THREE.InstancedMesh(lochGeo, MAT.loch, KABEL_N);
  scene.add(lochMesh);
}
{
  let n = 0;
  for(let versuch=0; versuch<400 && n<KABEL_N; versuch++){
    /* Aus den freien Feldern wählen: das Hindernisraster wird erst
       später gebaut, wenn alles steht. */
    const c = pick(FREE);
    const x = (c%G)*CS + CS/2 + (rnd()-0.5)*2.6;
    const z = ((c/G)|0)*CS + CS/2 + (rnd()-0.5)*2.6;
    /* Nicht im Atrium: ein Kabel, das drei Meter ueber dem Boden im
       Nichts endet, haengt an nichts. */
    if(imAtrium(x, z)) continue;
    /* Nicht dort, wo eine Leuchte hängt. */
    if(fixtures.some(f => Math.abs(f.pos.x-x) < 1.3 && Math.abs(f.pos.z-z) < 1.3)) continue;
    const L = (0.9 + rnd()*1.7) / (KABEL_GLIED-1);     // Gliedlänge
    const p = [], q = [];
    for(let i=0;i<KABEL_GLIED;i++){
      p.push(new THREE.Vector3(x, WH - 0.02 - i*L, z));
      q.push(new THREE.Vector3(x, WH - 0.02 - i*L, z));
    }
    KABEL.push({ p, q, L, basis:n, ph: rnd()*6.28, ruht:0 });
    place(lochMesh, n, x, WH - 0.012, z, rnd()*6.28);
    n++;
  }
  lochMesh.count = n;
  kabelMesh.count = n*(KABEL_GLIED-1);
}
const _kA = new THREE.Vector3(), _kB = new THREE.Vector3(), _kQ = new THREE.Quaternion();
const _kY = new THREE.Vector3(0,1,0), _kS = new THREE.Vector3();
let kabelRest = 0;
function kabelSchritt(dt, t){
  /* Fester Schritt: Verlet mit schwankender Schrittweite pumpt Energie in
     die Kette, und dann schlackert das Kabel, statt zu schwingen. */
  const H = 1/60;
  kabelRest = Math.min(kabelRest + dt, 0.25);
  let schritte = 0;
  while(kabelRest >= H && schritte < 4){ kabelRest -= H; schritte++; }
  const px = camera.position.x, pz = camera.position.z;
  for(const k of KABEL){
    const dx0 = k.p[0].x - px, dz0 = k.p[0].z - pz;
    const weit = dx0*dx0 + dz0*dz0;
    /* Was man nicht sehen kann, muss auch nicht rechnen. */
    if(weit > 26*26){ k.ruht = 1; continue; }
    if(k.ruht){ k.ruht = 0; for(let i=0;i<KABEL_GLIED;i++) k.q[i].copy(k.p[i]); }
    for(let s=0;s<schritte;s++){
      /* Ein Hauch Zug in der Luft — so still steht Luft in einem Haus
         nirgends. Jedes Kabel hat seine eigene Phase, sonst schwingen
         alle im Gleichtakt und es sieht aus wie ein Vorhang. */
      const wx = Math.sin(t*0.37 + k.ph)*0.055 + Math.sin(t*1.13 + k.ph*2.1)*0.022;
      const wz = Math.cos(t*0.29 + k.ph*1.7)*0.055 + Math.cos(t*0.97 + k.ph)*0.022;
      /* Und wer daran vorbeigeht, stößt es an. */
      let sx = 0, sz = 0;
      if(weit < 2.6*2.6){
        const d = Math.sqrt(weit) || 1e-4;
        const f = (1 - d/2.6) * 2.4 * Math.min(1, 0.35 + S.speed*0.9);
        sx = dx0/d * f; sz = dz0/d * f;
      }
      for(let i=1;i<KABEL_GLIED;i++){
        const p = k.p[i], q = k.q[i];
        const vx = (p.x-q.x)*0.986, vy = (p.y-q.y)*0.986, vz = (p.z-q.z)*0.986;
        q.copy(p);
        const unten = i/(KABEL_GLIED-1);       // unten weht es stärker
        p.x += vx + (wx*unten + sx) * H*H * 60;
        p.y += vy - 9.81 * H*H;
        p.z += vz + (wz*unten + sz) * H*H * 60;
      }
      /* Die Glieder wieder auf Länge ziehen. Dreimal reicht für ein
         Kabel; ein Seil, das straff gespannt sein muss, bräuchte mehr. */
      for(let it=0; it<3; it++){
        for(let i=1;i<KABEL_GLIED;i++){
          const a = k.p[i-1], b = k.p[i];
          const dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z;
          const d = Math.sqrt(dx*dx+dy*dy+dz*dz) || 1e-6;
          const f = (d - k.L)/d;
          if(i === 1){ b.x -= dx*f; b.y -= dy*f; b.z -= dz*f; }
          else {
            a.x += dx*f*0.5; a.y += dy*f*0.5; a.z += dz*f*0.5;
            b.x -= dx*f*0.5; b.y -= dy*f*0.5; b.z -= dz*f*0.5;
          }
        }
      }
    }
    /* Aus der Punktkette die Glieder bauen: jedes ist ein Zylinder, der
       vom einen Punkt zum nächsten zeigt. */
    for(let i=0;i<KABEL_GLIED-1;i++){
      _kA.copy(k.p[i]); _kB.copy(k.p[i+1]).sub(_kA);
      const len = _kB.length() || 1e-6;
      _kQ.setFromUnitVectors(_kY, _kB.divideScalar(len));
      _kS.set(1, len, 1);
      kabelMesh.setMatrixAt(k.basis*(KABEL_GLIED-1) + i,
        m4.compose(_kA, _kQ, _kS));
    }
  }
  kabelMesh.instanceMatrix.needsUpdate = true;
}

/* ---------- Staub ---------- */
const dustN = quality.dust;
const dustGeo = new THREE.BufferGeometry();
const dpos = new Float32Array(dustN*3);
for(let i=0;i<dustN;i++){
  dpos[i*3]   = (Math.random()-0.5)*30;
  dpos[i*3+1] =  Math.random()*WH;
  dpos[i*3+2] = (Math.random()-0.5)*30;
}
dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos,3));
/* Staub in der Luft. Früher waren das kräftige helle Punkte — in einer
   hellen Etage Atmosphäre, in einer dunklen las es sich als Rauschen über
   dem ganzen Bild. Jetzt so schwach, dass man ihn nur im Lichtkegel
   bemerkt, und da gehört er hin. */
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
  color:0xffeec4, size:0.026, sizeAttenuation:true, transparent:true,
  opacity:0.10, depthWrite:false, fog:true }));
dust.frustumCulled = false;
scene.add(dust);

/* ============ 5  Der nachgebaute Ort aus dem Originalfoto ============ */
{
  const vx = LM.vx, vz = LM.vz;
  const parts = [
    ['wall',  vx+1.75, 1.6,  vz+1.10,  0.25, 3.2, 5.00],
    ['wall',  vx-2.35, 1.6,  vz+0.50,  0.25, 3.2, 3.80],
    ['wall',  vx-2.95, 1.6,  vz+13.50, 11.10, 3.2, 0.25],
    ['pil',   vx-6.30, 1.6,  vz+5.60,  1.55, 3.2, 1.55],
    ['base',  vx-2.95, 0.065, vz+13.35, 11.10, 0.13, 0.33],
    ['base',  vx+1.60, 0.065, vz+1.10,  0.33, 0.13, 5.00],
    ['base',  vx-2.20, 0.065, vz+0.50,  0.33, 0.13, 3.80],
    ['rad',   vx-4.20, 0.26, vz+13.22,  4.80, 0.52, 0.26],
    ['rail',  vx-2.21, 1.05, vz+0.50,   0.06, 0.09, 3.80],
    ['plug',  vx+1.61, 0.34, vz+1.60,   0.03, 0.13, 0.09]
  ];
  const M = { wall:MAT.wall, pil:MAT.wall2, base:MAT.base, rad:MAT.rad, rail:MAT.rail, plug:MAT.plug };
  for(const p of parts){
    const m = new THREE.Mesh(new THREE.BoxGeometry(p[4],p[5],p[6]), M[p[0]]);
    m.position.set(p[1],p[2],p[3]);
    m.castShadow = m.receiveShadow = quality.shadows;
    scene.add(m);
  }
  const q = new THREE.Mesh(new THREE.PlaneGeometry(3.80, 2.10), MAT.slat);
  q.position.set(vx-4.30, 1.35, vz+13.34); q.rotation.y = Math.PI;
  scene.add(q);

  for(let k=0;k<5;k++){
    addFixture(tubeGeo, [], vx-0.50, vz+3.0+k*2.6, Math.PI/2);
    addFixture(tubeGeo, [], vx-5.40, vz+3.4+k*2.6, Math.PI/2);
  }
  // die Trennwände blockieren den Weg
  SOLIDS.push([vx+1.75, vz+1.10, 0.13, 2.50],
              [vx-2.35, vz+0.50, 0.13, 1.90],
              [vx-2.95, vz+13.50, 5.55, 0.13],
              [vx-6.30, vz+5.60, 0.78, 0.78]);
  LM.view = new THREE.Vector3(vx, 1.50, vz);
}

/* ==================== 6  Ausgang und Fundstücke ==================== */

// Ausgang: freie Randzelle möglichst weit weg vom Start
const EXIT = {};
{
  let best=-1, bestD=-1, side=0;
  for(let i=0;i<G*G;i++){
    if(blocked[i] || REACH[i] < 0) continue;
    const x=i%G, y=(i/G)|0;
    const isEdge = (x===0||y===0||x===G-1||y===G-1);
    if(!isEdge) continue;
    if(REACH[i] > bestD){ bestD=REACH[i]; best=i; side = x===0?0 : x===G-1?1 : y===0?2:3; }
  }
  if(best < 0){ best = FREE[FREE.length-1]; side = 0; }
  if(best === undefined) best = startCell;
  const x=best%G, y=(best/G)|0;
  EXIT.cell = best;
  EXIT.pos = new THREE.Vector3(x*CS+CS/2, 0, y*CS+CS/2);
  // Position und Ausrichtung in der Außenwand
  if(side===0){ EXIT.pos.x = 0.18;        EXIT.rot = Math.PI/2; }
  if(side===1){ EXIT.pos.x = SPAN-0.18;   EXIT.rot = -Math.PI/2; }
  if(side===2){ EXIT.pos.z = 0.18;        EXIT.rot = 0; }
  if(side===3){ EXIT.pos.z = SPAN-0.18;   EXIT.rot = Math.PI; }

  const g = new THREE.Group();
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.15, 0.10), MAT.door);
  door.position.y = 1.075; g.add(door);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.42, 0.06), MAT.base);
  frame.position.set(0, 1.21, -0.04); g.add(frame);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.07,0.28,0.07), MAT.rail);
  handle.position.set(0.42, 1.05, 0.09); g.add(handle);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.28), MAT.signOff);
  sign.position.set(0, 2.62, 0.06); g.add(sign);
  EXIT.sign = sign;
  g.position.copy(EXIT.pos);
  g.rotation.y = EXIT.rot;
  scene.add(g);
  EXIT.group = g;
  // Der Türblock steht ein Stück in den Raum
  EXIT.door = door;
}

rebuildOcc();
/* Jetzt, wo jeder Klotz steht, einmal durchzählen: was ist vom Startplatz
   aus zu Fuß zu erreichen? Danach richtet sich, wo Bänder und Batterien
   liegen dürfen. */
{
  const st = cellCenter(startCell, 0);
  ERREICHT = erreichbarVon(st.x, st.z);
}

/* ---------- Fundstücke verteilen ---------- */
function spreadCells(count, minSteps, minFromStart){
  const out = [];
  let cand = FREE.filter(i => REACH[i] >= minFromStart && i !== EXIT.cell);
  if(cand.length < 2) cand = FREE.slice();
  for(let n=0; n<count; n++){
    let best=-1, bestScore=-1;
    for(let t=0;t<220;t++){
      const c = pick(cand);
      const cx=c%G, cy=(c/G)|0;
      let near = 1e9;
      for(const o of out) near = Math.min(near, Math.abs(cx-o%G) + Math.abs(cy-(o/G|0)));
      if(near < minSteps) continue;
      const score = near + rnd()*3;
      if(score > bestScore){ bestScore=score; best=c; }
    }
    if(best<0) best = cand.length ? pick(cand) : pick(FREE);
    out.push(best);
  }
  return out;
}

const items = [];      // { kind, obj, pos, taken }
function addItem(kind, obj, pos){
  obj.position.copy(pos);
  scene.add(obj);
  items.push({ kind, obj, pos:pos.clone(), taken:false, spin: rnd()*6.28 });
}
function tapeMesh(){
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.032, 0.105), MAT.tapeBody);
  g.add(body);
  const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.085), MAT.tapeLbl);
  lbl.rotation.x = -Math.PI/2; lbl.position.y = 0.0175;
  g.add(lbl);
  return g;
}
function battMesh(){
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.055, 0.16), MAT.batt);
  g.add(b);
  const led = new THREE.Mesh(new THREE.PlaneGeometry(0.04,0.012), MAT.signOn);
  led.rotation.x = -Math.PI/2; led.position.set(0, 0.029, 0.05);
  g.add(led);
  return g;
}
/* Almond Water, Object 1. Eine halbliter-Flasche mit Schraubdeckel und
   einem Etikett, das einmal herumgeht. Wer sie trinkt, haelt laenger
   durch — in den Akten steht, die graue Sorte wirke wie ein
   Energydrink, und das ist hier woertlich genommen. */
function mandelMesh(){
  const g = new THREE.Group();
  /* Eine Literflasche, nicht die kleine: auf dem Boden einer dunklen
     Halle geht alles unter, was kleiner ist als eine Hand. Das Band
     liegt flach und faengt den Kegel mit der ganzen Flaeche, eine
     schmale Flasche hat nur ihre Silhouette. */
  const H = 0.285;
  const koerper = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.050, H*0.74, 16, 1, true), MAT.mandelF);
  koerper.position.y = H*0.37; g.add(koerper);
  const schulter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.047, H*0.16, 16, 1, true), MAT.mandelF);
  schulter.position.y = H*0.82; g.add(schulter);
  const hals = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, H*0.07, 12, 1, true), MAT.mandelF);
  hals.position.y = H*0.935; g.add(hals);
  const deckel = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.026, 14), MAT.mandelD);
  deckel.position.y = H*0.985; g.add(deckel);
  const boden = new THREE.Mesh(new THREE.CircleGeometry(0.050, 16), MAT.mandelF);
  boden.rotation.x = Math.PI/2; boden.position.y = 0.0005; g.add(boden);
  const etikett = new THREE.Mesh(new THREE.CylinderGeometry(0.0505, 0.0515, H*0.42, 18, 1, true), MAT.mandelL);
  etikett.position.y = H*0.33; g.add(etikett);
  return g;
}

/* Ein Platz in dieser Zelle, an den der Spieler auch herankommt. Bis
   hierher genügte die Zellenmitte als Rückfall, weil in der Halle nichts
   stand, was im Weg war. Seit Schränke, Kartons und Eimer eigene Klötze
   haben, liegt ab und zu ein Band mitten in einem Schrank — in zwei von
   fünf geprüften Hallen war genau das der Fall, und ein Band, das man
   nicht aufheben kann, kann ein Band sein, das zum Gewinnen fehlt.
   Deshalb wird jetzt wirklich gesucht: erst der gewürfelte Platz, dann
   die Mitte, dann ein Ring darum. */
function freierPlatz(c, y, streu){
  const m = cellCenter(c, y);
  const p = m.clone();
  p.x += (rnd()-0.5)*streu; p.z += (rnd()-0.5)*streu;
  /* Frei genügt nicht — man muss auch hinkommen. */
  /* Und nicht auf die Treppe oder auf die Empore: ein Band liegt flach
     auf dem Boden, der dort zweieinhalb Meter hoeher ist — es laege im
     Mauerwerk. Was oben liegen soll, wird eigens hingelegt. */
  const taugt = (q) => freeP(q.x, q.z) && istErreichbar(q.x, q.z)
                    && !lochNah(q.x, q.z, 0.8) && !imKlotzVoll(q.x, q.z);
  if(taugt(p)) return p;
  if(taugt(m)) return m;
  for(let r = 0.5; r <= CS*0.45; r += 0.35){
    for(let i=0;i<12;i++){
      const a = i/12*Math.PI*2 + r;
      const q = new THREE.Vector3(m.x + Math.cos(a)*r, y, m.z + Math.sin(a)*r);
      if(taugt(q)) return q;
    }
  }
  /* In dieser Zelle ist nichts frei — dann eben in der nächsten. Ohne
     diesen letzten Ausweg landete in einer von fünf geprüften Hallen eine
     Batterie in einer zugestellten Ecke und war nicht mehr aufzuheben. */
  if(ERREICHT){
    let best = null, bd = 1e9;
    for(let iz=0; iz<EG; iz++) for(let ix=0; ix<EG; ix++){
      if(!ERREICHT[iz*EG+ix]) continue;
      const qx = ix*EC, qz = iz*EC;
      if(lochNah(qx, qz, 0.8) || imKlotzVoll(qx, qz)) continue;
      const d = (qx-m.x)*(qx-m.x) + (qz-m.z)*(qz-m.z);
      if(d < bd){ bd = d; best = [qx, qz]; }
    }
    if(best) return new THREE.Vector3(best[0], y, best[1]);
  }
  return m;
}
{
  const tapeCells = spreadCells(MAXTAPES, 4, 4);
  for(const c of tapeCells){
    const m = tapeMesh(); m.rotation.y = rnd()*6.28;
    addItem('tape', m, freierPlatz(c, 0.045, 1.8));
  }
  const battCells = spreadCells(MAXBATT, 3, 3);
  for(const c of battCells){
    const m = battMesh(); m.rotation.y = rnd()*6.28;
    addItem('batt', m, freierPlatz(c, 0.03, 1.6));
  }
  const mandelCells = spreadCells(MAXMANDEL, 5, 5);
  for(const c of mandelCells){
    const m = mandelMesh(); m.rotation.y = rnd()*6.28;
    addItem('mandel', m, freierPlatz(c, 0.0, 1.6));
  }
  /* Und auf der Insel in der Mitte jedes Pitfall-Saals das, wofuer man
     hingegangen ist. Hier wird nicht gesucht und nicht geprueft: die
     Insel ist frei, das ist der ganze Sinn der Stege. Wer es bis hierher
     schafft, soll es auch vorfinden. */
  for(const p of PITFALLS){
    const b = battMesh(); b.rotation.y = rnd()*6.28;
    addItem('batt', b, new THREE.Vector3(p.inselX - 0.34, 0.03, p.inselZ + 0.18));
    const w = mandelMesh(); w.rotation.y = rnd()*6.28;
    addItem('mandel', w, new THREE.Vector3(p.inselX + 0.30, 0.0, p.inselZ - 0.22));
  }
  /* Und oben auf der Empore. Eine Treppe, die hinauffuehrt und oben
     nichts hat, geht man einmal — und danach weiss man, dass es sich
     nicht lohnt. Also liegt dort ein Band: nicht eines der sechs, die
     man braucht, sondern eines der acht, die es gibt. Wer hinaufgeht,
     spart sich dafuer anderswo einen Weg. Mitten auf dem hinteren
     Stueck, weit genug von jeder Kante, dass man es nicht von unten
     durch den Boden aufhebt. */
  if(ATRIUM){
    const mx = (ATRIUM.kx0 + ATRIUM.kx1)/2, mz = (ATRIUM.tz1 + ATRIUM.kz1)/2;
    const t = tapeMesh(); t.rotation.y = rnd()*6.28;
    addItem('tape', t, new THREE.Vector3(mx - 0.26, EMP_H + 0.045, mz + 0.22));
    const b = battMesh(); b.rotation.y = rnd()*6.28;
    addItem('batt', b, new THREE.Vector3(mx + 0.30, EMP_H + 0.030, mz - 0.26));
  }
  // Das Originalfoto liegt am nachgebauten Ort
  const ph = new THREE.Group();
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.225), MAT.photo);
  card.rotation.x = -Math.PI/2; ph.add(card);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.006, 0.245), MAT.base);
  back.position.y = -0.006; ph.add(back);
  const pp = new THREE.Vector3(LM.vx-0.6, 0.03, LM.vz+2.4);
  ph.rotation.y = 0.4;
  addItem('photo', ph, pp);
}

/* ======================== 7  Die Gestalt ======================== */

function fallbackMonster(){
  const g=new THREE.Group(), D=MAT.haut;
  const put=(w,h,d,y)=>{ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),D); m.position.y=y; g.add(m); return m; };
  put(.52,1.25,.30, 1.75); put(.40,.34,.30, 1.02); put(.16,.30,.16, 2.50); put(.30,.40,.30, 2.78);
  const limb=(w,h,px,py)=>{ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,w),D);
    m.geometry.translate(0,-h/2,0); m.position.set(px,py,0); g.add(m); return m; };
  limb(.10,1.35,-.33,2.32); limb(.10,1.35,.33,2.32);
  limb(.13,1.05,-.14,1.02); limb(.13,1.05,.14,1.02);
  return g;
}

const MON = {
  group: new THREE.Group(),
  body:  null,
  pos:   new THREE.Vector3(),
  dir:   new THREE.Vector3(0,0,1),
  state: 'roam',
  path:  null,
  pathIdx: 0,
  repath: 0,
  lastSeen: new THREE.Vector3(),
  seenT: -99,
  searchT: 0,
  stuck: 0,
  dirT: 12,
  sndT: 2,
  height: 2.55
};
MON.group.visible = false;
scene.add(MON.group);

{
  const fb = fallbackMonster();
  MON.group.add(fb); MON.body = fb;
  const loader = new THREE.GLTFLoader(loadMgr);
  loader.load(A('assets/monster.glb'), gl => {
    const m = gl.scene;
    const box = new THREE.Box3().setFromObject(m), sz = new THREE.Vector3();
    box.getSize(sz);
    m.scale.setScalar(MON.height / (sz.y || 1));
    box.setFromObject(m);
    m.position.y = -box.min.y;
    /* Und sie wirft einen Schatten. Das ist in einem Spiel mit einer
       Taschenlampe die halbe Miete: man sieht ihn an der Wand, bevor man
       sie selbst sieht. */
    m.traverse(o => { if(o.isMesh){ o.material = MAT.haut; o.frustumCulled = false;
                                    o.castShadow = quality.shadows; } });
    MON.group.remove(fb);
    MON.group.add(m);
    MON.body = m;
  }, undefined, () => { /* Notfigur bleibt stehen */ });
}

// Startpunkt: möglichst weit weg vom Spieler
{
  let far=-1, farD=-1;
  for(const i of FREE){
    if(i === EXIT.cell || REACH[i] <= farD) continue;
    const c = cellCenter(i);
    if(!freeM(c.x, c.z)) continue;          // zu eng für die Gestalt
    farD = REACH[i]; far = i;
  }
  if(far < 0) for(const i of FREE){ const c = cellCenter(i); if(freeM(c.x,c.z)){ far=i; break; } }
  if(far < 0) far = startCell;
  const p = cellCenter(far, 0);
  MON.pos.copy(p);
  MON.group.position.copy(p);
}

const cellOf = (x,z) => idx(clamp(Math.floor(x/CS),0,G-1), clamp(Math.floor(z/CS),0,G-1));

function monSetPath(toCell){
  const from = cellOf(MON.pos.x, MON.pos.z);
  const p = pathToMon(from, toCell);
  MON.path = (p && p.length) ? p : null;
  MON.pathIdx = 0;
}
function monRoam(){
  let c = pick(FREE), t=0;
  while(t++ < 12 && cellCenter(c).distanceTo(MON.pos) < 12) c = pick(FREE);
  MON.state = 'roam';
  monSetPath(c);
}

const _mv = new THREE.Vector3();
function monUnstick(){
  if(freeM(MON.pos.x, MON.pos.z)) return;
  const c = cellCenter(cellOf(MON.pos.x, MON.pos.z));
  if(freeM(c.x, c.z)){ MON.pos.set(c.x, 0, c.z); MON.path=null; return; }
  for(const i of FREE){
    const p = cellCenter(i);
    if(freeM(p.x, p.z)){ MON.pos.set(p.x, 0, p.z); MON.path=null; return; }
  }
}

/* Etwas hat die Gestalt aufmerksam gemacht — sie geht der Stelle nach. */
function monAlert(x, z, lange){
  MON.lastSeen.set(x, 0, z);
  if(MON.state === 'hunt') return;
  MON.state = 'search';
  MON.searchT = Math.max(MON.searchT, lange ? 16 : 11);
  MON.repath = 0;
}

function updateMonster(dt, player, noiseRadius){
  monUnstick();
  const toP = _mv.set(player.x - MON.pos.x, 0, player.z - MON.pos.z);
  const distP = toP.length();
  const sees = distP < CFG.monSight &&
               (distP < 6 || toP.clone().normalize().dot(MON.dir) > CFG.monCone) &&
               losClear(MON.pos.x, MON.pos.z, player.x, player.z);

  if(sees){
    MON.seenT = 0;
    MON.lastSeen.set(player.x, 0, player.z);
    if(MON.state !== 'hunt'){ MON.state = 'hunt'; MON.repath = 0; onMonsterSpots(); }
  } else {
    MON.seenT += dt;
  }
  // Lärm: rennende Schritte tragen weit
  if(!sees && noiseRadius > 0 && distP < noiseRadius){
    MON.lastSeen.set(player.x, 0, player.z);
    if(MON.state === 'roam'){ MON.state = 'search'; MON.searchT = 12; MON.repath = 0; }
    else if(MON.state === 'search'){ MON.searchT = Math.max(MON.searchT, 10); MON.repath = Math.min(MON.repath, 0.2); }
  }

  /* Regie: die Gestalt darf nicht ewig am anderen Ende der Etage kreisen.
     Zieht sie zu lange ihre Bahnen, wandert sie in die Gegend des Spielers —
     nah genug für eine Begegnung, ohne dass sie direkt auf ihn zuläuft. */
  MON.dirT -= dt;
  if(MON.dirT <= 0){
    MON.dirT = CFG.dirMin + Math.random()*CFG.dirRnd;
    if(MON.state === 'roam' && distP > 26){
      const pc = cellOf(player.x, player.z), px = pc%G, py = (pc/G)|0;
      for(let t=0;t<40;t++){
        const cx = clamp(px + (Math.random()*15|0) - 7, 0, G-1);
        const cy = clamp(py + (Math.random()*15|0) - 7, 0, G-1);
        const c = idx(cx,cy);
        if(blocked[c] || REACH[c] < 0) continue;
        const ring = Math.abs(cx-px) + Math.abs(cy-py);
        if(ring < 3 || ring > 8) continue;      // in die Gegend, nicht auf den Schoß
        monSetPath(c);
        break;
      }
    }
  }

  // Schwere Schritte, sobald sie in Hörweite ist — das kündigt sie an
  MON.sndT -= dt;
  if(MON.sndT <= 0){
    const hear = MON.state === 'hunt' ? 26 : 17;
    if(distP < hear){
      const nah = 1 - distP/hear;
      MON.sndT = MON.state === 'hunt' ? 0.42 : 0.9 + Math.random()*0.5;
      burst(0.16, 120 + nah*90, 0.05 + nah*0.20);
    } else MON.sndT = 1.5;
  }

  MON.repath -= dt;
  if(MON.state === 'hunt'){
    if(MON.seenT > CFG.verlier){ MON.state='search'; MON.searchT=12; MON.repath=0; }
    else if(MON.repath <= 0){ MON.repath = 0.55; monSetPath(cellOf(MON.lastSeen.x, MON.lastSeen.z)); }
  } else if(MON.state === 'search'){
    MON.searchT -= dt;
    if(MON.searchT <= 0) monRoam();
    else if(MON.repath <= 0 || !MON.path){
      MON.repath = 2.5;
      const base = cellOf(MON.lastSeen.x, MON.lastSeen.z);
      const bx = clamp((base%G) + ri(5)-2, 0, G-1), by = clamp(((base/G)|0) + ri(5)-2, 0, G-1);
      monSetPath(blocked[idx(bx,by)] ? base : idx(bx,by));
    }
  } else if(!MON.path || MON.pathIdx >= MON.path.length){
    monRoam();
  }

  // Bewegung entlang des Weges
  const hunted = CFG.monHunt + (S.tapes || 0)*CFG.steigerung;   // mit jedem Band wird sie zäher
  const speed = MON.state==='hunt' ? hunted : (MON.state==='search' ? CFG.monWalk*1.6 : CFG.monWalk*1.15);
  let tx, tz;
  if(MON.state === 'hunt' && distP < 7 && losClear(MON.pos.x, MON.pos.z, player.x, player.z)){
    tx = player.x; tz = player.z;                       // in Sichtweite direkt drauf zu
  } else if(MON.path && MON.pathIdx < MON.path.length){
    const c = MON.path[MON.pathIdx];
    tx = (c%G)*CS+CS/2; tz = ((c/G)|0)*CS+CS/2;
    if((MON.pos.x-tx)**2 + (MON.pos.z-tz)**2 < 0.55){ MON.pathIdx++; MON.stuck = 0; }
  } else { monRoam(); return distP; }

  const dx = tx-MON.pos.x, dz = tz-MON.pos.z, dl = Math.hypot(dx,dz) || 1;
  const step = speed*dt;
  const nx = MON.pos.x + dx/dl*step, nz = MON.pos.z + dz/dl*step;
  let moved = false;
  if(freeM(nx,nz)){ MON.pos.x=nx; MON.pos.z=nz; moved=true; }
  else if(freeM(nx, MON.pos.z)){ MON.pos.x=nx; moved=true; }
  else if(freeM(MON.pos.x, nz)){ MON.pos.z=nz; moved=true; }
  if(!moved){
    MON.stuck += dt;
    if(MON.stuck > 0.7){ MON.stuck=0; MON.repath=0; if(MON.state==='roam') monRoam(); }
  }

  // Ausrichtung weich nachziehen
  const want = Math.atan2(dx, dz);
  const cur = MON.group.rotation.y;
  let d = want - cur;
  while(d >  Math.PI) d -= Math.PI*2;
  while(d < -Math.PI) d += Math.PI*2;
  MON.group.rotation.y = cur + d*Math.min(dt*4.5, 1);
  MON.dir.set(Math.sin(MON.group.rotation.y), 0, Math.cos(MON.group.rotation.y));

  // schwerer Gang
  const w = performance.now()*0.001 * (MON.state==='hunt' ? 11 : 5.5);
  MON.group.position.set(MON.pos.x, Math.abs(Math.sin(w))*0.11, MON.pos.z);
  if(MON.body){
    MON.body.rotation.z = Math.sin(w)*0.05;
    MON.body.rotation.x = 0.06 + Math.sin(w*2)*0.028;
  }
  MON.group.visible = distP < 42;
  return distP;
}

/* ---------- Eine Gestalt am Gangende, die verschwindet ---------- */
const glimpse = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 1.98), MAT.dark);
glimpse.visible = false;
glimpse.position.y = 0.99;
scene.add(glimpse);

const SCARE = { t: 22 + Math.random()*18, glimpseT: 0, blitz: 0 };

/* Sucht einen Platz im Blickfeld, auf den freie Sicht besteht. */
function platzImBlick(minD, maxD){
  for(let v=0; v<26; v++){
    const ab = (Math.random()-0.5) * 0.9;                  // bis ±26° zur Blickachse
    const d  = minD + Math.random()*(maxD-minD);
    const y  = S.yaw + ab;
    const x  = S.pos.x - Math.sin(y)*d, z = S.pos.z - Math.cos(y)*d;
    if(!freeP(x, z)) continue;
    if(!losClear(S.pos.x, S.pos.z, x, z)) continue;
    return { x, z, d };
  }
  return null;
}

/* Regie für die kleinen Schrecken zwischendurch. Sie greift nur, wenn die
   Gestalt gerade nicht ohnehin hinter einem her ist. */
function scareTick(dt){
  // Die Gestalt am Gangende wieder einsammeln
  if(glimpse.visible){
    SCARE.glimpseT -= dt;
    glimpse.lookAt(camera.position.x, 0.99, camera.position.z);
    const nah = camera.position.distanceTo(glimpse.position) < 7;
    if(SCARE.glimpseT <= 0 || nah){
      glimpse.visible = false;
      if(nah) burst(0.20, 900, 0.10, 'highpass');          // ein Rascheln, dann weg
    }
  }
  if(SCARE.blitz > 0) SCARE.blitz -= dt;

  if(MON.state === 'hunt') return;
  SCARE.t -= dt;
  if(SCARE.t > 0) return;
  SCARE.t = 28 + Math.random()*34;

  const wahl = Math.random();
  if(wahl < 0.45){
    // Jemand steht am Ende des Ganges
    const p = platzImBlick(11, 24);
    if(p){
      glimpse.position.set(p.x, 0.99, p.z);
      glimpse.visible = true;
      SCARE.glimpseT = 1.1 + Math.random()*1.3;
      burst(0.5, 220, 0.10);
      S.glitch = Math.max(S.glitch, 0.55);
    }
  } else if(wahl < 0.78){
    // Eine Röhre platzt
    let f = null, best = 1e9;
    for(const k of fixtures){
      if(k.dead) continue;
      const d = k.pos.distanceTo(camera.position);
      if(d < 3 || d > 16) continue;
      if(!losClear(S.pos.x, S.pos.z, k.pos.x, k.pos.z)) continue;
      if(d < best){ best = d; f = k; }
    }
    if(f){
      f.dead = true;
      SCARE.blitz = 0.12;
      burst(0.10, 5200, 0.34, 'highpass');                 // Knall
      setTimeout(() => burst(0.7, 300, 0.16), 90);          // Nachhall
      S.glitch = Math.max(S.glitch, 0.8);
      if(navigator.vibrate) navigator.vibrate(45);
    }
  } else {
    // Irgendwo fällt etwas um
    burst(0.7, 170, 0.30);
    setTimeout(() => burst(0.35, 120, 0.18), 260);
    S.glitch = Math.max(S.glitch, 0.45);
  }
}

/* ============ 8  Bild: Fischauge, Bandfehler, Nachtsicht ============ */

let RT_W = 640, RT_H = 360;
const rt = new THREE.WebGLRenderTarget(RT_W, RT_H, {
  minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter, format:THREE.RGBAFormat });
rt.texture.encoding = THREE.sRGBEncoding;
/* Auf der obersten Stufe wird die Tiefe mitgeschrieben. Daraus holt sich
   die Verdeckungsrechnung ihre Auskunft: wie viel Himmel ein Punkt noch
   sieht. In einer Zimmerecke ist das wenig, mitten auf dem Boden viel —
   und genau dieser Unterschied ist das, was in jedem Foto da ist und in
   einem gerechneten Bild fehlt, wenn man ihn nicht nachträgt. */
if(quality.verdeck){
  rt.depthTexture = new THREE.DepthTexture(RT_W, RT_H);
  /* Vierundzwanzig Bit, nicht sechzehn. Die Nahebene steht bei sechs
     Zentimetern, und ein Tiefenpuffer verteilt seine Genauigkeit fast
     vollständig dort vorn: mit sechzehn Bit lag der Abstand zwischen
     zwei unterscheidbaren Tiefen auf zehn Metern schon bei mehr als
     einem Meter. Die Verdeckung vergleicht Abstände von anderthalb
     Zentimetern bis einem halben Meter — auf so einem Puffer vergleicht
     sie Rauschen und verdunkelt das halbe Bild. */
  rt.depthTexture.type = THREE.UnsignedIntType;
}

let HUD_W = 640, HUD_H = 360;
const hudC = cv(HUD_W, HUD_H), hudX = hudC.getContext('2d');
const hudTex = new THREE.CanvasTexture(hudC);
hudTex.minFilter = THREE.LinearFilter;

/* ---------- Die Kette ----------
   Ein Bild geht hier durch zwei Hände, so wie es bei einem Band auch
   durch zwei geht: erst durch die Kamera, dann durch das Laufwerk.

   rt      <- die Szene, ueberabgetastet
   rtBand  <- Aufnahme: Linse, Verdeckung, Lichtsaum, Farbgebung. Das ist
              das, was die Kamera sieht, bevor irgendetwas davon auf Band
              steht.
   Schirm  <- Wiedergabe: aus dem, was auf Band steht, wird wieder ein
              Bild. Hier passiert alles, was ein Band und ein Laufwerk
              dem Bild antun — und das ist der eigentliche Punkt: Es ist
              kein Filter ueber dem Bild, es ist ein Signalweg. Deshalb
              sind Helligkeit und Farbe getrennt, deshalb ist die Farbe
              breit verschmiert und die Helligkeit nicht, deshalb laeuft
              jede Zeile ein kleines Stueck fuer sich. */
const rtBand = new THREE.WebGLRenderTarget(RT_W, RT_H, {
  minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter, format:THREE.RGBAFormat });

const postScene = new THREE.Scene();
const bandScene = new THREE.Scene();
const postCam = new THREE.OrthographicCamera(-1,1,1,-1,0,1);

/* Beide Stufen teilen sich ein einziges Uniform-Buendel. Jede liest
   daraus, was in ihrem Quelltext vorkommt, und was nicht vorkommt,
   ruehrt three.js nicht an. So bleibt postMat.uniforms.<name> fuer
   alles, was im Spiel daran schreibt, genau das, was es vorher war. */
const U = {
  tDiffuse:{value:rt.texture}, tBand:{value:rtBand.texture}, tHud:{value:hudTex},
  uTime:{value:0}, uGlitch:{value:0.06}, uStatic:{value:0}, uFade:{value:0},
  uRed:{value:0}, uNv:{value:0}, uVhs:{value:CFG.vhs}, uLens:{value:CFG.lens},
  uYellow:{value:CFG.yellow},
  uRes:{value:new THREE.Vector2(RT_W,RT_H)},
  tTiefe:{value: quality.verdeck ? rt.depthTexture : null},
  uNah:{value:camera.near}, uFern:{value:camera.far},
  uVerdeck:{value: quality.verdeck ? 1.0 : 0.0},
  // Das Korn gehört auf den Bildschirm, nicht in den Bildspeicher: sonst
  // wird jedes Korn beim Hochskalieren zum Klotz.
  uAus:{value:new THREE.Vector2(RT_W,RT_H)},
  /* Zeilen des Bandes. Ein PAL-Halbbild hat 288 sichtbare — und genau
     diese Zahl bestimmt beides: wie dick die Zeilen auf dem Schirm
     liegen und, viel wichtiger, in welchen Einheiten das Laufwerk
     zittert. Zittert es pro Bildschirmzeile, sieht man Rauschen;
     zittert es pro Bandzeile, sieht man ein Band. */
  uKorn:{value:0.95},                       // Kornstaerke, 0 = aus (zum Messen)
  uZeil:{value:288.0},
  /* Schrittweite des Farbtiefpasses. Der Farbtraeger eines VHS-Bandes
     traegt 0,4 MHz, die Helligkeit 3 MHz — die Farbe ist also rund
     siebenmal gröber als das Bild, das sie einfaerbt. Das ist der
     Grund, warum ein rotes Schild auf einem Band nach rechts ausblutet.
     Die Gesamtbreite des Kerns bleibt gleich, egal wie viele
     Abtastungen die Stufe sich leisten kann. */
  uCs:{value: 0.030/(quality.chroma-1)},
  /* Schrittweite der Helligkeit: ein Bildpunkt des Bandes, also rund
     ein Zweihundertvierzigstel der Breite. */
  uLs:{value: 1.0/240.0},
  /* ---- Der Kegel in der Luft ----
     Was die Lampe beleuchtet, sieht man; was sie durchleuchtet,
     bisher nicht. Dabei ist genau das der Kegel, den jeder kennt: die
     Luft in einem solchen Haus ist nicht leer, sie steht voll Staub,
     und ein gebuendeltes Licht wird darin sichtbar. Dafuer braucht die
     Stufe die Schattenkarte der Lampe selbst — dann faellt nicht nur
     ein Kegel in die Luft, sondern ein Kegel mit Luecken darin, wo
     etwas davorsteht. */
  tSchatten:{value:null},
  uSchattenM:{value:new THREE.Matrix4()},
  uInvVP:{value:new THREE.Matrix4()},
  uCamPos:{value:new THREE.Vector3()},
  uCamVor:{value:new THREE.Vector3(0,0,-1)},
  uLampePos:{value:new THREE.Vector3()},
  uLampeDir:{value:new THREE.Vector3(0,0,-1)},
  uLampeFarbe:{value:new THREE.Vector3(1,0.886,0.682)},
  // cos des inneren und aeusseren Saums des Kerns
  uCosIn:{value:Math.cos(0.40*0.78)}, uCosAus:{value:Math.cos(0.40)},
  uDichte:{value:0.0}
};

/* ============ Aufnahme: was die Kamera sieht ============ */
const bandMat = new THREE.ShaderMaterial({
  uniforms:U,
  vertexShader:'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:[
    'uniform sampler2D tDiffuse;',
    'uniform float uTime,uGlitch,uRed,uNv,uVhs,uLens,uYellow;',
    'uniform vec2 uRes, uAus;',
    'varying vec2 vUv;',
    'float rand(vec2 c){ return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453); }',
    // Weiches Rauschen: zwischen den Stützstellen wird überblendet. Hartes
    // Punktrauschen sieht aus wie ein Fehler im Bildspeicher, nicht wie Korn.
    'float weich(vec2 p){',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f*f*(3.0-2.0*f);',
    '  float a = rand(i), b = rand(i+vec2(1.0,0.0));',
    '  float c2 = rand(i+vec2(0.0,1.0)), d = rand(i+vec2(1.0,1.0));',
    '  return mix(mix(a,b,f.x), mix(c2,d,f.x), f.y);',
    '}',
/* ---------- Verdeckung ----------
   Nur auf der obersten Stufe. Für jeden Bildpunkt wird die Tiefe der
   Nachbarschaft abgefragt: liegt ringsum etwas näher an der Linse als
   der Punkt selbst, dann steht er in einer Ecke, einer Fuge oder unter
   einem Möbelstück, und dorthin kommt weniger Licht. Die Richtungen
   werden pro Bildpunkt verdreht, damit kein Muster entsteht. Der Radius
   schrumpft mit der Entfernung, sonst wandert der Schatten mit der
   Kamera.
   Das ist nicht gratis — deshalb steht es dort, wo es hingehört. */
    /* Nur wenn die Stufe sie will, steht sie überhaupt im Quelltext.
       Eine Abfrage auf eine Uniform hätte genügt, um die Tiefenabfragen
       zu überspringen — aber der übersetzte Shader wäre trotzdem der
       große, und unter einem weichen Rasterer kostet allein das messbar
       Zeit. Was nicht gebraucht wird, wird nicht übersetzt. */
    ...(quality.verdeck ? [
      'uniform sampler2D tTiefe;',
      'uniform float uNah; uniform float uFern; uniform float uVerdeck;',
      'float tiefeBei(vec2 p){',
      '  float z = texture2D(tTiefe, clamp(p,0.001,0.999)).x;',
      '  return (2.0*uNah*uFern) / (uFern + uNah - (z*2.0-1.0)*(uFern-uNah));',
      '}',
      'float verdeckung(vec2 p){',
      '  if(uVerdeck < 0.5) return 0.0;',
      '  float d0 = tiefeBei(p);',
      '  if(d0 > 42.0) return 0.0;',
      /* Erst die Neigung der Fläche bestimmen, und zwar aus der Tiefe
         selbst: wie viel ändert sie sich von einem Bildpunkt zum
         nächsten? Ohne das verdunkelt sich jede schräg stehende Fläche
         selbst — Boden, Decke, jede Wand, die nicht genau frontal steht.
         Genau das war im ersten Versuch zu sehen: nicht Ecken wurden
         dunkler, sondern das halbe Bild. An einer Kante ist eine der
         beiden Seiten ein Sprung, deshalb zählt die flachere. */
      '  vec2 pk = 1.0/uRes;',
      '  float ax = tiefeBei(p + vec2(pk.x,0.0)) - d0, bx = d0 - tiefeBei(p - vec2(pk.x,0.0));',
      '  float ay = tiefeBei(p + vec2(0.0,pk.y)) - d0, by = d0 - tiefeBei(p - vec2(0.0,pk.y));',
      '  float gx = abs(ax) < abs(bx) ? ax : bx;',
      '  float gy = abs(ay) < abs(by) ? ay : by;',
      '  float dreh = rand(p*vec2(443.0,751.0))*6.2832;',
      '  float c = cos(dreh), s2 = sin(dreh);',
      '  mat2 M = mat2(c, -s2, s2, c);',
      /* Der Radius in Bildpunkten nimmt mit der Entfernung ab: ein halber
         Meter ist nah am Auge viel Bildfläche und weit weg fast keine. */
      '  float r = clamp(0.40/d0, 0.004, 0.055);',
      '  float summe = 0.0;',
      /* Zwoelf Richtungen in drei Ringen statt sechs in zweien. Mit
         wenigen Abtastungen muss man das Ergebnis hochziehen, damit man
         ueberhaupt etwas sieht, und was hochgezogen ist, flackert; mit
         sechsunddreissig steht es ruhig und braucht kein Hochziehen. */
      '  for(int i=0;i<12;i++){',
      '    float a = float(i)*0.5236;',
      '    vec2 ri = M * vec2(cos(a), sin(a));',
      '    for(int k=0;k<3;k++){',
      '      float f = 0.33 + float(k)*0.335;',
      '      vec2 o = ri * r * f * vec2(1.0, uRes.x/uRes.y);',
      '      float d = tiefeBei(p + o);',
      /* Wo läge die Fläche an dieser Stelle, wenn sie eben weiterliefe?
         Nur was davor liegt, verdeckt wirklich. */
      '      float eben = d0 + gx*o.x*uRes.x + gy*o.y*uRes.y;',
      '      float diff = eben - d;',
      /* Nur Nachbarn, die wirklich davor liegen, und nur bis zu einem
         halben Meter — sonst verdunkelt eine ferne Wand den Vordergrund. */
      '      summe += step(0.015, diff) * (1.0 - smoothstep(0.0, 0.80, diff));',
      '    }',
      '  }',
      '  return pow(clamp(summe/36.0, 0.0, 1.0), 0.65);',
      '}',
    ] : ['float verdeckung(vec2 p){ return 0.0; }']),
    /* Nur auf der obersten Stufe, und nur dort steht es ueberhaupt im
       uebersetzten Shader. */
    ...(quality.volum ? [
      'uniform sampler2D tSchatten;',
      'uniform mat4 uSchattenM, uInvVP;',
      'uniform vec3 uCamPos, uCamVor, uLampePos, uLampeDir, uLampeFarbe;',
      'uniform float uCosIn, uCosAus, uDichte;',
      /* Die Schattenkarte von three.js traegt ihre Tiefe nicht als Zahl,
         sondern auf vier Kanaele verteilt — anders bekaeme man aus acht
         Bit keine brauchbare Genauigkeit. Hier wird sie wieder
         zusammengesetzt, mit denselben Faktoren, die sie zerlegt haben. */
      'const vec4 AUSP = (255.0/256.0) / vec4(256.0*256.0*256.0, 256.0*256.0, 256.0, 1.0);',
      'float schattenTiefe(vec2 p){ return dot(texture2D(tSchatten, p), AUSP); }',
      /* Wie hell leuchtet die Luft an dieser Stelle? Nur, wenn sie im
         Kegel steht UND die Lampe sie von dort aus auch wirklich sieht. */
      'float imKegel(vec3 p){',
      '  vec3 zu = uLampePos - p;',
      '  float d2 = max(dot(zu, zu), 0.55);',
      '  vec3 l = zu * inversesqrt(d2);',
      '  float kegel = smoothstep(uCosAus, uCosIn, dot(-l, uLampeDir));',
      '  if(kegel <= 0.0) return 0.0;',
      '  vec4 sc = uSchattenM * vec4(p, 1.0);',
      '  sc.xyz /= sc.w;',
      '  if(sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 0.0;',
      '  float frei = step(sc.z - 0.0022, schattenTiefe(sc.xy));',
      '  return kegel * frei / d2;',
      '}',
      /* Staub streut nach vorn: schaut man in die Lampe hinein, steht
         der Kegel hell, schaut man quer, ist er kaum zu sehen. Das ist
         die Phasenfunktion — ohne sie leuchtet die Luft von jeder Seite
         gleich, und das sieht nach Nebelmaschine aus, nicht nach Staub
         in einem Lichtstrahl. */
      'float streuung(float cosT){',
      '  const float g = 0.55;',
      '  float d = 1.0 + g*g - 2.0*g*cosT;',
      '  float hg = (1.0 - g*g) / (12.566 * d * sqrt(max(d, 1e-4)));',
      /* Reine Vorwaertsstreuung reicht nicht. Wer die Lampe selbst
         haelt, schaut ihr nach, nicht in sie hinein — und bekommt
         damit genau die Richtung, in der eine reine Phasenfunktion am
         wenigsten hergibt. Das ist auch so: den eigenen Kegel sieht man
         schwaecher als einen, der einem entgegenkommt. Aber man sieht
         ihn, und zwar durch das Licht, das im Staub mehrfach gestreut
         hat. Mehrfach gestreutes Licht hat seine Richtung vergessen,
         es kommt aus allen Richtungen gleich — und dieser Anteil ist in
         einer staubigen Luft der groessere. */
      '  return hg*0.42 + 0.0796*0.58;',
      '}',
      'vec3 luft(vec2 p, float tiefe){',
      '  if(uDichte <= 0.0001) return vec3(0.0);',
      /* Vom Bildpunkt zurueck in den Raum: die Ecke des Sichtkoerpers
         ganz hinten gibt die Richtung des Strahls. */
      '  vec4 h = uInvVP * vec4(p*2.0-1.0, 1.0, 1.0);',
      '  vec3 strahl = normalize(h.xyz/h.w - uCamPos);',
      /* Die Tiefentextur misst entlang der Sichtachse, der Strahl laeuft
         schraeg dazu — also umrechnen, sonst endet der Marsch am Rand
         des Bildes zu frueh. */
      '  float weit = min(tiefe / max(dot(strahl, uCamVor), 0.30), 13.0);',
      /* Die Lampe sitzt eine Handbreit neben der Linse, die Kamera steht
         also selbst in ihrem Kegel. Die ersten Zentimeter Luft vor dem
         Glas liegen deshalb fast in der Lampe drin, und weil die
         Helligkeit mit dem Quadrat des Abstands faellt, haengen sie dem
         ganzen Bild einen gleichmaessigen Schleier vor — kein Kegel,
         sondern Milchglas. Ein halber Meter Abstand ist ohnehin das,
         was die Schattenkarte der Lampe nach vorn hin kann. */
      '  float t0 = 0.50;',
      '  if(weit <= t0) return vec3(0.0);',
      '  const int N = ' + quality.volum + ';',
      '  float dt = (weit - t0) / float(N);',
      /* Ein fester Start setzt N gleichmaessige Ringe in die Luft. Mit
         einem Versatz, der pro Bildpunkt wuerfelt, werden daraus
         Koerner, und Koerner sieht man nicht. */
      '  float ver = rand(p*vec2(311.0, 577.0) + fract(uTime)*7.0);',
      '  float cosT = dot(strahl, -uLampeDir);',
      '  float ph = streuung(cosT);',
      '  float summe = 0.0;',
      '  for(int i=0;i<' + quality.volum + ';i++){',
      '    float t = t0 + (float(i) + ver) * dt;',
      '    summe += imKegel(uCamPos + strahl*t);',
      '  }',
      '  return uLampeFarbe * (summe * dt * ph * uDichte);',
      '}',
    ] : ['vec3 luft(vec2 p, float tiefe){ return vec3(0.0); }']),
/* Der Lichtschein um helle Stellen. Er stand bisher bei einer Schwelle
   von 0,88 und einem Radius von acht Bildpunkten — damit bekam nur das
   etwas, was schon fast weiß war, und auch das nur einen engen Saum.
   Durch eine Linse geht Licht weiter: Eine Deckenleuchte hat einen Hof,
   der mehrere ihrer eigenen Breiten misst und nach außen hin ganz weich
   ausläuft. Deshalb drei Ringe statt zwei, der äußerste siebenmal so
   weit, und eine Schwelle, die auch eine Röhre erfasst, die nicht
   ausgebrannt ist. */
    'vec3 hi(vec2 p){ return max(texture2D(tDiffuse, clamp(p,0.002,0.998)).rgb - 0.82, 0.0); }',
    'vec3 bloom(vec2 p){',
    '  vec2 r = vec2(0.007,0.010);',
    '  vec3 s = (hi(p+vec2(r.x,0.))+hi(p-vec2(r.x,0.))+hi(p+vec2(0.,r.y))+hi(p-vec2(0.,r.y))',
    '        + hi(p+r*0.7)+hi(p-r*0.7)+hi(p+vec2(r.x,-r.y)*0.7)+hi(p+vec2(-r.x,r.y)*0.7)) * 1.00;',
    '  vec2 w = r*2.9;',
    '  s += (hi(p+vec2(w.x,0.))+hi(p-vec2(w.x,0.))+hi(p+vec2(0.,w.y))+hi(p-vec2(0.,w.y))',
    '     + hi(p+w*0.7)+hi(p-w*0.7)+hi(p+vec2(w.x,-w.y)*0.7)+hi(p+vec2(-w.x,w.y)*0.7)) * 0.62;',
    '  vec2 x2 = r*7.4;',
    '  s += (hi(p+vec2(x2.x,0.))+hi(p-vec2(x2.x,0.))+hi(p+vec2(0.,x2.y))+hi(p-vec2(0.,x2.y))',
    '     + hi(p+x2*0.7)+hi(p-x2*0.7)) * 0.30;',
    '  return s/16.4;',
    '}',
    'void main(){',
    '  float V = uVhs;',
    '  vec2 cc = vUv-0.5;',
    '  float r2 = dot(cc,cc);',
    /* Tonnenverzeichnung: aussen wird weiter aussen abgetastet, also
       draengt sich dort mehr Bild zusammen und gerade Kanten biegen
       sich zur Mitte. Der Nenner ist nur der Massstab — er haelt das
       Bildfeld gleich gross, waehrend der Zaehler es kruemmt. */
    '  vec2 uv = 0.5 + cc*(1.0 + uLens*r2)/(1.0 + uLens*0.42);',
    '  uv = clamp(uv, 0.002, 0.998);',
    /* Farbquerfehler der Linse: Rot und Blau werden um ein Haar
       unterschiedlich stark vergroessert, also faellt der Saum nach
       aussen hin auf und in der Bildmitte gar nicht. Vorher stand hier
       ein fester Versatz nach rechts — der war ueberall gleich stark,
       auch genau in der Mitte, und sah deshalb nach Druckfehler aus.
       Je Farbe zwei Radien: ein echter Saum ist nicht nur verschoben,
       sondern am Rand auch verwaschen, weil die Linse die Randfarben
       gar nicht erst auf einen Punkt zieht. */
    '  float caL = 0.0020 + uLens*0.010;',
    '  vec2 e = uv - 0.5;',
    '  vec3 col;',
    '  col.r = 0.5*(texture2D(tDiffuse, clamp(0.5 + e*(1.0+caL),      0.002, 0.998)).r',
    '            +  texture2D(tDiffuse, clamp(0.5 + e*(1.0+caL*0.55), 0.002, 0.998)).r);',
    '  col.g = texture2D(tDiffuse, uv).g;',
    '  col.b = 0.5*(texture2D(tDiffuse, clamp(0.5 + e*(1.0-caL),      0.002, 0.998)).b',
    '            +  texture2D(tDiffuse, clamp(0.5 + e*(1.0-caL*0.55), 0.002, 0.998)).b);',
    /* Was in der Ecke steht, bekommt weniger ab — und zwar zuerst in den
       kühlen Anteilen, denn das Licht, das dort noch hinkommt, ist das
       warme von der nächsten Fläche. */
    ...(quality.verdeck ? [
      '  float vd = verdeckung(uv);',
      '  col *= mix(vec3(1.0), vec3(0.42, 0.36, 0.31), vd * 0.80);'] : []),
    /* Die Luft kommt vor dem Lichtsaum: der Kegel ist hell, also soll
       er selbst einen Hof bekommen, so wie alles Helle einen bekommt. */
    ...(quality.volum ? ['  col += luft(uv, tiefeBei(uv));'] : []),
    '  col += bloom(uv) * vec3(1.0,0.95,0.80) * 0.86;',
    '  float lum = dot(col, vec3(0.299,0.587,0.114));',
    '  col = mix(col, vec3(lum), 0.10*V);',
    '  col *= mix(vec3(1.0), vec3(1.06,1.0,0.86), V);',
    // Farbgebung nach dem Vorbild der Aufnahmen: beleuchtete Flächen warm und
    // kräftig, die Tiefe dahinter schwarz, die Röhren bleiben weiß ausgebrannt.
    '  if(uYellow > 0.001){',
    '    float ly = dot(col, vec3(0.32,0.55,0.13));',
    '    col = max(col - 0.030, 0.0);',                 // Schwarzpunkt: Ecken laufen zu
    '    col = pow(col, vec3(1.16));',                  // Mitten runter, mehr Kontrast
    // Vorher lief Blau auf 0.14 — damit wurde aus allem, was die Lampe trifft,
    // eine einzige gelbe Fläche ohne Zeichnung. Jetzt bleibt genug Blau
    // stehen, dass man die Tapete im Kegel noch sieht.
    '    vec3 warm = vec3(ly*1.08, ly*0.99, ly*0.70);',
    // Nur was die Lampe wirklich trifft, wird warm. Der Rest bleibt kalt und
    // dunkel — sonst färbt sich auch das Nichts gelb.
    '    float lit  = smoothstep(0.030, 0.22, ly);',
    // Gerechnet wird in 8 Bit, alles über 1 ist längst abgeschnitten. Die Röhren
    // erkennt man deshalb an ihrer Helligkeit, nicht an einem Wert über 1.
    '    float blow = smoothstep(0.72, 0.95, ly);',     // Lampen bleiben weiß
    '    col = mix(col, warm, uYellow * 0.52 * lit * (1.0 - blow));',
    '    col *= 1.0 + 0.08*uYellow*lit*(1.0 - blow);',
    // Schattenkühlung. Das Entscheidende an nächtlichem Licht ist nicht,
    // dass es dunkel ist, sondern dass zwei Farben gegeneinander stehen:
    // das warme Licht, das man mitbringt, und die kalte Umgebung, in die
    // es fällt. Ohne diesen Gegensatz liest das Auge "abgedunkelt", mit
    // ihm liest es "Nacht". Nur der Schattenbereich wird gekippt, das
    // Licht selbst bleibt warm.
    '    float kalt = 1.0 - smoothstep(0.015, 0.26, ly);',
    '    col = mix(col, col * vec3(0.58, 0.86, 1.62), kalt * 0.78);',
    // Ein Hauch Blau obendrauf, aber nur dort, wo überhaupt etwas steht:
    // in echtem Schwarz bleibt es schwarz, sonst grauer Schleier.
    '    col += vec3(0.004, 0.010, 0.023) * kalt * smoothstep(0.004, 0.07, ly);',
    '  }',
    // Nachtsicht: alles ins Grüne, dunkle Bereiche hochgezogen
    '  if(uNv > 0.001){',
    '    float en = 1.0 - exp(-lum*3.6);',
    '    float g = pow(en, 0.85) * 1.04 + 0.02;',
    '    g += (weich(vUv*uAus*0.12 + fract(uTime)*37.1)-0.5)*0.10;',
    '    vec3 nv = vec3(g*0.20, g*1.06, g*0.34);',
    '    col = mix(col, nv, uNv);',
    '  }',
    '  col = mix(col, vec3(0.9,0.15,0.1)*lum*1.6, uRed);',
    '  gl_FragColor = vec4(max(col, 0.0), 1.0);',
    '}'
  ].join('\n')
});
bandScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2), bandMat));

/* ============ Wiedergabe: was vom Band zurueckkommt ============
   Alles hier unten ist der Weg vom Band zum Schirm, in der Reihenfolge,
   in der ein Laufwerk ihn geht. */
const postMat = new THREE.ShaderMaterial({
  uniforms:U,
  vertexShader:'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader:[
    'uniform sampler2D tBand, tHud;',
    'uniform float uTime,uGlitch,uStatic,uFade,uNv,uVhs;',
    'uniform float uZeil, uCs, uLs, uKorn;',
    'uniform vec2 uRes, uAus;',
    'varying vec2 vUv;',
    'float rand(vec2 c){ return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453); }',
    'float weich(vec2 p){',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f*f*(3.0-2.0*f);',
    '  float a = rand(i), b = rand(i+vec2(1.0,0.0));',
    '  float c2 = rand(i+vec2(0.0,1.0)), d = rand(i+vec2(1.0,1.0));',
    '  return mix(mix(a,b,f.x), mix(c2,d,f.x), f.y);',
    '}',
    'vec3 band(vec2 p){ return texture2D(tBand, clamp(p, 0.0015, 0.9985)).rgb; }',
    'float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }',
    'void main(){',
    '  float V = uVhs;',
    /* Fuenfundzwanzig Bilder in der Sekunde. Das Zittern des Laufwerks
       steht innerhalb eines Bildes still und springt dazwischen — wer
       es stattdessen stetig laufen laesst, bekommt Wabern statt eines
       Bandes. */
    '  float bild  = floor(uTime*25.0);',
    '  float zeile = floor(vUv.y*uZeil);',
    /* ---- Zeitbasisfehler ----
       Jede Zeile wird einzeln vom Band gelesen, und das Band laeuft nie
       ganz gleichmaessig. Zwei Rauschquellen uebereinander, damit kein
       erkennbarer Takt entsteht, dazu zwei langsame Wellen, die ueber
       das ganze Bild wandern: das eine ist der Antrieb, das andere der
       gedehnte Kunststoff. */
    /* Der Antrieb aendert seine Geschwindigkeit nicht innerhalb von
       vierundsechzig Mikrosekunden — benachbarte Zeilen wandern also
       gemeinsam. Deshalb traegt den Hauptanteil ein weiches Rauschen mit
       einer Stuetzstelle alle drei Zeilen; nur der kleine Rest ist von
       Zeile zu Zeile unabhaengig, und das ist das Rauschen der
       Zeilensynchronisation selbst. Mit lauter unabhaengigen Zeilen
       bekommt jede senkrechte Kante einen Saegezahn, und ein Saegezahn
       ist kein Band. */
    '  float j1 = weich(vec2(zeile*0.34, bild*1.7)) - 0.5;',
    '  float j2 = rand(vec2(zeile*0.37 + 11.0, bild*0.61)) - 0.5;',
    '  float ver = (j1*1.25 + j2*0.22) * 0.0019 * V * (1.0 + uGlitch*7.0);',
    '  ver += sin(vUv.y*8.0  + uTime*1.15)*0.00085*V;',
    '  ver += sin(vUv.y*29.0 - uTime*2.30)*0.00040*V;',
    /* ---- Spurband ----
       Der Kopf trifft die Spur nicht ganz; die Stoerung wandert langsam
       durchs Bild, weil Band- und Kopfdrehzahl nicht exakt passen. */
    '  float spur = fract(uTime*0.068);',
    '  float nahSpur = smoothstep(0.050, 0.0, abs(vUv.y - spur));',
    '  ver += nahSpur * (rand(vec2(zeile, bild*1.7))-0.5) * 0.020 * (0.35+uGlitch*1.5) * V;',
    /* ---- Kopfumschaltung ----
       Das verlaesslichste Erkennungszeichen eines VHS-Bandes: ganz unten,
       in den letzten Zeilen, wechselt das Laufwerk den Kopf. Dort ist
       keine Spur mehr, dort reisst das Bild seitlich weg. Ein echter
       Rekorder verdeckt diesen Streifen knapp — ein abgespieltes Band
       auf einem Schirm, der das ganze Bild zeigt, nicht. */
    '  float ks = smoothstep(0.038, 0.0, vUv.y);',
    '  float kss = rand(vec2(zeile*3.1, bild)) - 0.5;',
    '  ver += ks * (0.0110 + kss*0.034) * V;',
    /* ---- Aussetzer ----
       Eine Stelle, an der die Beschichtung fehlt. Der Kopf findet dort
       nichts und schreibt, was er zuletzt hatte: einen kurzen hellen
       Strich mitten in der Zeile. Nicht gleichmaessig verteilt — sie
       kommen in Schueben, deshalb haengt die Schwelle am Bild. */
    '  float az = rand(vec2(zeile*0.73, bild));',
    '  float aktiv = step(0.9992 - uGlitch*0.010, az);',
    '  float a0 = rand(vec2(zeile, bild+3.0))*0.88;',
    '  float al = 0.010 + rand(vec2(zeile*1.9, bild*0.3))*0.040;',
    '  float ausf = aktiv * step(a0, vUv.x) * step(vUv.x, a0+al);',
    '  vec2 uv = vUv + vec2(ver, 0.0);',
    /* ---- Helligkeit ----
       Drei Abtastungen in einer Reihe. Die mittlere traegt das Bild, die
       beiden anderen tun zweierlei: sie begrenzen die Bandbreite — ein
       Band kann keine Kante, die schmaler ist als sein eigener
       Bildpunkt — und sie liefern das Ueberschwingen. Ein VHS-Rekorder
       hebt die Helligkeit vor dem Aufnehmen an und senkt sie beim
       Abspielen wieder; was dabei uebrig bleibt, ist der helle Saum
       rechts neben jeder dunklen Kante. Nach rechts, nicht nach beiden
       Seiten: das Signal laeuft in der Zeit, und die Zeit laeuft nur
       vorwaerts. */
    '  float y0 = luma(band(uv));',
    '  float yl = luma(band(uv - vec2(uLs, 0.0)));',
    '  float yr = luma(band(uv + vec2(uLs, 0.0)));',
    '  float yl2 = luma(band(uv - vec2(uLs*2.3, 0.0)));',
    '  float Y = y0*0.58 + yl*0.22 + yr*0.20;',
    '  Y += (y0 - yl) * 0.52 * V;',
    '  Y -= (yl - yl2) * 0.26 * V;',
    /* ---- Farbe ----
       Der Farbtraeger liegt weit unter der Helligkeit und wird breit
       verschmiert gelesen. Gemittelt wird das ganze Bild; was davon als
       Farbe uebrig bleibt, ist die Differenz zu seiner eigenen
       Helligkeit. Die Mitte des Kerns liegt ein Stueck rechts von der
       Helligkeit, denn der Farbteil des Signals kommt verspaetet — das
       ist der Grund, warum Farbe auf einem Band aus ihren Kanten
       herauslaeuft. */
    '  vec2 uvC = uv + vec2(uCs*1.7, 0.0);',
    '  vec3 cm = vec3(0.0); float cw = 0.0;',
    '  for(int i=0;i<' + quality.chroma + ';i++){',
    '    float t = float(i) - ' + ((quality.chroma-1)/2).toFixed(1) + ';',
    '    float w = 1.0 - abs(t)/' + (((quality.chroma-1)/2)+1).toFixed(1) + ';',
    '    cm += band(uvC + vec2(t*uCs, 0.0)) * w; cw += w;',
    '  }',
    '  cm /= cw;',
    '  vec3 chroma = cm - luma(cm);',
    /* Die Saettigung schwankt von Zeile zu Zeile, weil die Regelung des
       Farbtraegers der Zeile hinterherlaeuft. */
    '  chroma *= 1.0 + (rand(vec2(zeile*0.21, bild*0.47))-0.5)*0.12*V;',
    '  vec3 col = vec3(Y) + chroma;',
    /* ---- Geisterbild ----
       Ein schwacher, nach rechts versetzter Abdruck. Bei einer Kopie
       einer Kopie steht er im Bild, weil das Signal auf dem Weg
       mehrfach reflektiert wurde. */
    '  col += band(uv - vec2(0.0065, 0.0)) * 0.050 * V;',
    /* ---- Bandrauschen ----
       Waagerecht gestreckt, nicht punktfoermig: der Kopf liest die Zeile
       der Laenge nach, also ist das Rauschen entlang der Zeile
       zusammenhaengend und quer dazu nicht. Genau das unterscheidet
       Bandrauschen von dem Pixelgries, den ein Zufallsgenerator pro
       Bildpunkt erzeugt. In dunklen Partien steht es hoeher ueber dem
       Signal, also sieht man es dort. */
    '  float ns = weich(vec2(uv.x*uAus.x*0.30, zeile*1.7) + vec2(uTime*53.0, uTime*11.0));',
    '  float lum = luma(col);',
    '  col += (ns-0.5) * 0.034 * V * (0.35 + 0.65*(1.0 - smoothstep(0.0, 0.45, lum)));',
    /* Der Aussetzer steht ueber allem: er ist kein Bild, er ist die
       Abwesenheit von Bild. */
    '  col = mix(col, vec3(0.80,0.82,0.86), ausf*0.88);',
    /* In der Spur und unter dem Kopfwechsel reisst die Farbe zuerst ab —
       Farbe braucht mehr Signal als Helligkeit. */
    '  col = mix(col, vec3(luma(col)), clamp(nahSpur*0.55 + ks*0.75, 0.0, 1.0) * V);',
    /* ---- Zeilen ----
       Erst ganz am Ende, auf dem Schirm, nicht im Signal. Wenn eine
       Zeile weniger als zwei Bildpunkte hoch ist, wird sie
       ausgeblendet: zwei feine Gitter uebereinander ergeben Moire, und
       Moire sieht nach nichts aus. */
    '  float zdick = uAus.y/uZeil;',
    '  float zm = 0.5 - 0.5*cos(vUv.y*uZeil*6.28319);',
    '  col *= 1.0 - 0.13*V*smoothstep(1.4, 2.8, zdick)*zm;',
    /* Gehobenes Schwarz. Ein Band hat keins: der Sockel des Signals
       liegt ueber null, deshalb ist das Dunkel auf einem Band nie
       schwarz, sondern ein sehr dunkles Grau mit einem Stich. */
    '  col = col*(1.0 - 0.030*V) + vec3(0.009, 0.011, 0.015)*V;',
    /* ---- Filmkorn ----
       Das Band ist von Film abgefilmt, also traegt es dessen Korn. Korn
       ist keine Stoerung ueber dem Bild, sondern das Bild selbst: die
       Schwaerzung besteht aus einzelnen Silberkoernern, deren Dichte
       schwankt. Deshalb multiplikativ und nicht addiert.
       Zwei Oktaven — feines Korn und die groberen Klumpen, zu denen es
       sich zusammenlegt. Gerechnet wird in Bildhoehen, nicht in
       Bildpunkten: sonst waere das Korn auf einem grossen Schirm
       feiner als auf einem kleinen, und im Kino ist es das auch nicht.
       Die Glocke ueber der Helligkeit: im Schwarz ist kein Silber
       entwickelt, im Weiss alles, nur dazwischen schwankt es. */
    '  vec2 kp = vUv * vec2(uAus.x/uAus.y, 1.0) * 260.0;',
    '  vec2 kz = vec2(bild*17.13, bild*29.71);',
    '  float korn = (weich(kp + kz) - 0.5) * 0.66',
    '             + (weich(kp*0.47 + kz*1.7) - 0.5) * 0.34;',
    '  float lk = clamp(luma(col), 0.0, 1.0);',
    '  col *= 1.0 + korn * sqrt(lk) * (1.0-lk) * uKorn * (0.60 + 0.40*V);',
    '  float vig = dot(vUv-0.5, vUv-0.5);',
    '  col *= 1.0 - vig*(1.05+0.60*V);',
    '  float ca = (0.0010 + uGlitch*0.004)*(0.4+V*0.6);',
    '  vec4 hud = texture2D(tHud, vUv + vec2(ca,0.0));',
    '  col = mix(col, hud.rgb*(1.0-uNv*0.35), hud.a*0.95);',
    // Beim Zurückspulen reißt das Bild in Streifen, statt in Punkte zu
    // zerfallen: ein Laufwerk verliert die Spur, es rauscht nicht.
    '  if(uStatic > 0.001){',
    '    float sb = floor(uv.y*uRes.y/3.0);',
    '    float sv = weich(vec2(sb*0.21, uTime*7.0));',
    '    vec3 streif = vec3(0.06 + 0.5*step(0.62, sv));',
    '    col = mix(col, streif, uStatic);',
    '  }',
    '  gl_FragColor = vec4(max(col,0.0)*uFade, 1.0);',
    '}'
  ].join('\n')
});
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2), postMat));

/* ==================== 9  Anzeige im Sucher ==================== */

const HUDS = { tapes:0, battery:100, stamina:1, signal:0, nv:false, time:0, exit:null };
function drawHud(){
  const W = HUD_W, H = HUD_H;
  hudX.clearRect(0,0,W,H);
  const F = Math.round(H*0.048), PAD = Math.round(H*0.062);
  hudX.textBaseline = 'top';
  hudX.shadowColor = 'rgba(0,0,0,0.8)'; hudX.shadowBlur = Math.max(3, F*0.28);
  hudX.font = 'bold ' + F + 'px "Courier New",monospace';

  /* --- oben links: Aufnahme --- */
  if(Math.sin(HUDS.time*3.2) > 0){
    hudX.fillStyle = 'rgba(206,52,42,0.96)';
    hudX.beginPath(); hudX.arc(PAD+F*0.42, PAD+F*0.5, F*0.30, 0, 7); hudX.fill();
    hudX.fillStyle = 'rgba(244,242,232,0.96)';
    hudX.fillText('REC', PAD+F*1.05, PAD);
  }
  hudX.fillStyle = 'rgba(238,234,214,0.86)';
  hudX.fillText(HUDS.nv ? 'NIGHTSHOT' : 'SP', PAD, PAD + F*1.3);

  /* --- oben rechts: Datum und Zeitcode (Platz für die Pausentaste) --- */
  const sec = HUDS.time + 42.7;
  const hh = String(11 + ((sec/3600)|0)).padStart(2,'0'),
        mm = String((13 + ((sec/60|0)%60))%60).padStart(2,'0'),
        ss = String(sec%60|0).padStart(2,'0'),
        ff = String(Math.floor((sec%1)*30)).padStart(2,'0');
  const rightPad = PAD + Math.round(W*0.085);
  hudX.fillStyle = 'rgba(248,246,236,0.94)';
  const d1 = '10/17/1989', d2 = hh+':'+mm+':'+ss+':'+ff;
  hudX.fillText(d1, W-rightPad-hudX.measureText(d1).width, PAD);
  hudX.fillText(d2, W-rightPad-hudX.measureText(d2).width, PAD + F*1.3);

  /* --- unten links: Bänder, Signal, Ausdauer, Akku --- */
  const bw = Math.round(W*0.17), bh = Math.round(F*0.60);
  const bx = PAD, by = H - PAD - bh;
  hudX.strokeStyle = 'rgba(232,226,200,0.8)'; hudX.lineWidth = 2;
  hudX.strokeRect(bx, by, bw, bh);
  hudX.fillStyle = 'rgba(232,226,200,0.8)';
  hudX.fillRect(bx+bw+2, by+bh*0.28, 4, bh*0.44);
  const lvl = clamp(HUDS.battery/100, 0, 1);
  hudX.fillStyle = lvl > 0.25 ? 'rgba(230,224,196,0.9)'
                 : (Math.sin(HUDS.time*7) > 0 ? 'rgba(220,74,56,0.95)' : 'rgba(90,30,24,0.6)');
  hudX.fillRect(bx+3, by+3, Math.max(0,(bw-6)*lvl), bh-6);
  hudX.font = 'bold ' + Math.round(F*0.68) + 'px "Courier New",monospace';
  hudX.fillStyle = 'rgba(226,220,192,0.8)';
  hudX.fillText(Math.round(HUDS.battery) + '%', bx + bw + 12, by + bh*0.10);

  const sy = by - F*0.62;                        // Ausdauer
  hudX.fillStyle = 'rgba(150,142,110,0.34)'; hudX.fillRect(bx, sy, bw, 4);
  // Wer rennen will, aber nicht mehr kann, sieht den Balken blinken
  const leer = HUDS.ausgepustet && Math.sin(HUDS.time*14) > 0;
  hudX.fillStyle = leer ? 'rgba(226,90,60,0.95)'
                 : (HUDS.stamina > 0.2 ? 'rgba(206,196,156,0.75)' : 'rgba(206,120,80,0.8)');
  hudX.fillRect(bx, sy, bw*Math.max(clamp(HUDS.stamina,0,1), leer ? 0.12 : 0), 4);

  if(HUDS.signal > 0.01){                        // Bandsignal
    const gy = sy - F*0.72;
    hudX.fillStyle = 'rgba(150,142,110,0.30)'; hudX.fillRect(bx, gy, bw, 5);
    hudX.fillStyle = 'rgba(228,208,132,0.9)';   hudX.fillRect(bx, gy, bw*clamp(HUDS.signal,0,1), 5);
    hudX.fillStyle = 'rgba(228,214,164,0.7)';
    hudX.fillText('SIGNAL', bx + bw + 12, gy - F*0.22);
  }
  hudX.font = 'bold ' + F + 'px "Courier New",monospace';
  hudX.fillStyle = 'rgba(242,236,206,0.92)';
  hudX.fillText('BÄNDER ' + HUDS.tapes + '/' + CFG.tapes, bx, by - F*2.6);

  /* --- oben Mitte: Richtung zum Ausgang, sobald das Foto gefunden ist --- */
  if(HUDS.exit !== null && HUDS.exit !== undefined){
    const cx = W/2, cy = PAD + F*0.95, R = F*0.8;
    hudX.save();
    hudX.translate(cx, cy);
    hudX.rotate(HUDS.exit);
    hudX.fillStyle = 'rgba(228,208,132,0.78)';
    hudX.beginPath();
    hudX.moveTo(0,-R); hudX.lineTo(R*0.52, R*0.5); hudX.lineTo(0, R*0.18); hudX.lineTo(-R*0.52, R*0.5);
    hudX.closePath(); hudX.fill();
    hudX.restore();
    hudX.font = 'bold ' + Math.round(F*0.62) + 'px "Courier New",monospace';
    hudX.fillStyle = 'rgba(228,208,132,0.6)';
    const lab = 'AUSGANG';
    hudX.fillText(lab, cx - hudX.measureText(lab).width/2, cy + F*0.95);
  }
  hudTex.needsUpdate = true;
}

/* ========================== 10  Ton ========================== */

const SND = { on:true, ctx:null };
function initAudio(){
  if(SND.ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if(!AC) { SND.on = false; return; }
  const ac = new AC();
  SND.ctx = ac;
  SND.master = ac.createGain(); SND.master.gain.value = 1; SND.master.connect(ac.destination);

  // Netzbrummen
  const g = ac.createGain(); g.gain.value = 0.05; g.connect(SND.master);
  [50,100,150].forEach((f,i)=>{
    const o=ac.createOscillator(); o.type='sawtooth'; o.frequency.value=f;
    const gg=ac.createGain(); gg.gain.value=0.35/(i+1);
    const lp=ac.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=300;
    o.connect(gg); gg.connect(lp); lp.connect(g); o.start();
  });
  SND.hum = g;

  // Bandrauschen
  const buf = ac.createBuffer(1, ac.sampleRate*2, ac.sampleRate), d = buf.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i] = (Math.random()*2-1)*0.5;
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const hg = ac.createGain(); hg.gain.value = 0.030;
  const hp = ac.createBiquadFilter(); hp.type='highpass'; hp.frequency.value = 2400;
  src.connect(hp); hp.connect(hg); hg.connect(SND.master); src.start();
  SND.hiss = hg;

  // Bedrohung
  const o2 = ac.createOscillator(); o2.type='sawtooth'; o2.frequency.value = 41;
  const dg = ac.createGain(); dg.gain.value = 0;
  const lp2 = ac.createBiquadFilter(); lp2.type='lowpass'; lp2.frequency.value = 190;
  o2.connect(lp2); lp2.connect(dg); dg.connect(SND.master); o2.start();
  SND.drone = dg;
  SND.noiseBuf = buf;
}
function burst(dur, cut, vol, type){
  const ac = SND.ctx;
  if(!ac || !SND.on) return;
  const n = Math.floor(ac.sampleRate*dur);
  const b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for(let i=0;i<n;i++) d[i] = (Math.random()*2-1)*Math.pow(1-i/n, 3);
  const s = ac.createBufferSource(); s.buffer = b;
  const f = ac.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = cut;
  const g = ac.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(SND.master); s.start();
}
function beep(freq, dur, vol, type){
  const ac = SND.ctx;
  if(!ac || !SND.on) return;
  const o = ac.createOscillator(); o.type = type || 'square'; o.frequency.value = freq;
  const g = ac.createGain(); g.gain.value = 0;
  g.gain.setTargetAtTime(vol, ac.currentTime, 0.005);
  g.gain.setTargetAtTime(0, ac.currentTime + dur*0.5, dur*0.25);
  o.connect(g); g.connect(SND.master); o.start(); o.stop(ac.currentTime + dur + 0.3);
}
const sndStep    = () => burst(0.11, 520, 0.20);
const sndRunStep = () => burst(0.13, 700, 0.30);
const sndClunk   = () => burst(0.5, 190, 0.26);
const sndPickup  = () => { beep(880, 0.06, 0.08); setTimeout(()=>beep(1320,0.09,0.07), 70); };
const sndDenied  = () => beep(180, 0.16, 0.09, 'sawtooth');
const sndTick    = () => beep(2100, 0.02, 0.035, 'square');
const sndDoor    = () => { burst(0.7, 260, 0.30); setTimeout(()=>burst(0.35,150,0.22), 320); };
function sndScream(){
  const ac = SND.ctx; if(!ac || !SND.on) return;
  const o = ac.createOscillator(); o.type='sawtooth';
  o.frequency.setValueAtTime(320, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(70, ac.currentTime+0.9);
  const g = ac.createGain(); g.gain.value = 0.0;
  g.gain.setTargetAtTime(0.22, ac.currentTime, 0.02);
  g.gain.setTargetAtTime(0.0, ac.currentTime+0.5, 0.25);
  const dist = ac.createBiquadFilter(); dist.type='bandpass'; dist.frequency.value=420; dist.Q.value=1.4;
  o.connect(dist); dist.connect(g); g.connect(SND.master); o.start(); o.stop(ac.currentTime+1.6);
  burst(0.8, 900, 0.18, 'bandpass');
}
/* ---------- Titelmusik ----------
   Selbst gerechnet, keine Datei. Vorher lag hier ein Stück aus dem
   Backrooms-Film; das war fremdes Material und hatte in einem Spiel, das
   man weitergibt, nichts zu suchen. Jetzt entsteht die Musik im Gerät:
   drei verstimmte Flächen auf einem Moll-Dreiklang, darüber alle paar
   Sekunden ein einzelner Ton aus derselben Leiter, und über allem ein
   Bandlaufen — eine langsame Schwankung in der Tonhöhe, wie sie ein
   Laufwerk hat, dessen Riemen nicht mehr frisch ist.
   Es ist absichtlich wenig: ein Stück, das nicht zu Ende geht, sondern
   einfach weiter da ist, solange man im Menü steht. */
const MUSIC = {
  vol: 0, base: 0.40, gain: null, knoten: null, naechsterTon: 0,
  on: localStorage.getItem('ft_music') !== '0'
};
/* a-Moll, weil die kleine Terz die halbe Arbeit macht. Die Grundfläche
   liegt zwei Oktaven tiefer als der Ton darüber. */
const MUSIK_GRUND = [110.00, 130.81, 164.81];                 // a, c, e
const MUSIK_TOENE = [220.00, 261.63, 293.66, 329.63, 392.00,  // a c d e g
                     440.00, 523.25, 587.33];

function musikBauen(){
  const ac = SND.ctx;
  if(!ac || MUSIC.knoten) return;
  const aus = ac.createGain(); aus.gain.value = 0;
  aus.connect(SND.master);
  MUSIC.gain = aus;

  /* Ein Filter über allem: das Band hat oben nie viel übertragen. */
  const deckel = ac.createBiquadFilter();
  deckel.type = 'lowpass'; deckel.frequency.value = 1700; deckel.Q.value = 0.6;
  deckel.connect(aus);

  /* Bandlaufen: eine langsame und eine schnellere Schwankung, die auf die
     Tonhöhe aller Stimmen geht. Ohne das klingt es nach Synthesizer,
     mit ihm nach Aufnahme. */
  const wow = ac.createOscillator(); wow.type = 'sine'; wow.frequency.value = 0.27;
  const wowG = ac.createGain(); wowG.gain.value = 5.5;        // in Cent
  wow.connect(wowG); wow.start();
  const flattern = ac.createOscillator(); flattern.type='sine'; flattern.frequency.value = 5.9;
  const flatG = ac.createGain(); flatG.gain.value = 1.6;
  flattern.connect(flatG); flattern.start();

  const stimmen = [];
  MUSIK_GRUND.forEach((f, n) => {
    /* Zwei leicht gegeneinander verstimmte Stimmen je Ton — davon kommt
       das Schweben, das eine Fläche erst zur Fläche macht. */
    for(const ab of [-6, 6]){
      const o = ac.createOscillator();
      o.type = n === 0 ? 'triangle' : 'sine';
      o.frequency.value = f;
      o.detune.value = ab;
      wowG.connect(o.detune); flatG.connect(o.detune);
      const g = ac.createGain();
      g.gain.value = (n === 0 ? 0.16 : 0.085);
      /* Jede Stimme atmet in ihrem eigenen Takt, keine im Gleichschritt. */
      const atem = ac.createOscillator(); atem.type='sine';
      atem.frequency.value = 0.035 + n*0.017 + (ab>0?0.009:0);
      const atemG = ac.createGain(); atemG.gain.value = g.gain.value*0.55;
      atem.connect(atemG); atemG.connect(g.gain); atem.start();
      o.connect(g); g.connect(deckel); o.start();
      stimmen.push(o);
    }
  });
  MUSIC.knoten = { deckel, wow, flattern, wowG, flatG, stimmen };
}

/* Ein einzelner Ton, weich angeschlagen und lange ausklingend. */
function musikTon(){
  const ac = SND.ctx, K = MUSIC.knoten;
  if(!ac || !K) return;
  const jetzt = ac.currentTime;
  const f = MUSIK_TOENE[Math.floor(Math.random()*MUSIK_TOENE.length)];
  const o = ac.createOscillator();
  o.type = Math.random() < 0.4 ? 'sine' : 'triangle';
  o.frequency.value = f;
  K.wowG.connect(o.detune); K.flatG.connect(o.detune);
  const bp = ac.createBiquadFilter();
  bp.type = 'lowpass'; bp.frequency.value = 900 + Math.random()*900; bp.Q.value = 1.1;
  const g = ac.createGain(); g.gain.value = 0;
  const laut = 0.055 + Math.random()*0.05;
  g.gain.setTargetAtTime(laut, jetzt, 0.35);                  // kein Anschlag, ein Aufgehen
  g.gain.setTargetAtTime(0.0001, jetzt + 1.6, 1.5);
  o.connect(bp); bp.connect(g); g.connect(K.deckel);
  o.start(jetzt); o.stop(jetzt + 7.5);
}

function musikAn(){
  if(!SND.ctx) return;
  musikBauen();
  MUSIC.naechsterTon = 1.5;
}

function setzeLautstaerke(v){
  if(MUSIC.gain && SND.ctx)
    MUSIC.gain.gain.setTargetAtTime(v, SND.ctx.currentTime, 0.08);
}

function musicUpdate(dt, danger, ausblenden){
  if(!SND.ctx) return;
  const aus = (!MUSIC.on || ausblenden || !SND.on);
  if(!aus && !MUSIC.knoten) musikBauen();
  const ziel = aus ? 0 : MUSIC.base * (1 + danger*0.30);
  MUSIC.vol += (ziel - MUSIC.vol) * Math.min(dt * (aus ? 3.2 : 0.55), 1);
  if(aus && MUSIC.vol < 0.004) MUSIC.vol = 0;
  setzeLautstaerke(MUSIC.vol);
  if(aus || MUSIC.vol < 0.02) return;
  MUSIC.naechsterTon -= dt;
  if(MUSIC.naechsterTon <= 0){
    MUSIC.naechsterTon = 2.6 + Math.random()*5.5;
    musikTon();
  }
}

/* Hart anhalten: im Spiel läuft keine Musik, und zwar sofort. */
function musikStopp(){
  MUSIC.vol = 0;
  MUSIC.naechsterTon = 2;
  if(MUSIC.gain && SND.ctx) MUSIC.gain.gain.setValueAtTime(0, SND.ctx.currentTime);
}

function setMusic(on){
  MUSIC.on = on;
  localStorage.setItem('ft_music', on ? '1' : '0');
  if(!on) musicUpdate(1.0, 0, true);
}

function setSound(on){
  SND.on = on;
  if(!SND.ctx) return;
  SND.master.gain.setTargetAtTime(on?1:0, SND.ctx.currentTime, 0.05);
}

/* ======================= 11  Steuerung ======================= */

const IN = { mx:0, mz:0, dyaw:0, dpitch:0, run:false, nv:false, use:false };
/* Empfindlichkeit des Umsehens. Wird über alle Bänder hinweg gemerkt und
   im Pausenbild eingestellt. */
let EMPF = clamp(parseFloat(localStorage.getItem('ft_empf')) || 1, 0.3, 2.5);
const KEY = {};

const elHud   = $('hud');
const elStick = $('stick'), elKnob = $('knob');
const zMove = $('zoneMove'), zLook = $('zoneLook');
const bRun = $('bRun'), bNv = $('bNv'), bUse = $('bUse'), bMenu = $('bMenu');

let moveId = null, moveOx = 0, moveOy = 0;
let lookId = null, lookLx = 0, lookLy = 0;
const STICK_R = 52;

zMove.addEventListener('pointerdown', e => {
  if(moveId !== null) return;
  moveId = e.pointerId; moveOx = e.clientX; moveOy = e.clientY;
  elStick.style.left = e.clientX + 'px';
  elStick.style.top  = e.clientY + 'px';
  elStick.classList.add('on');
  zMove.setPointerCapture(e.pointerId);
  e.preventDefault();
});
zMove.addEventListener('pointermove', e => {
  if(e.pointerId !== moveId) return;
  let dx = e.clientX - moveOx, dy = e.clientY - moveOy;
  const l = Math.hypot(dx,dy);
  if(l > STICK_R){ dx = dx/l*STICK_R; dy = dy/l*STICK_R; }
  elKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  IN.mx = dx/STICK_R;
  IN.mz = dy/STICK_R;
  /* Rennen hängt allein am Knopf. Vorher löste auch ein weit
     durchgedrückter Knüppel aus — beim Ausweichen in eine Ecke rannte man
     dann ungewollt los, und das kostet in diesem Spiel Puste, macht Lärm
     und zieht die Gestalt an. Wer rennen will, sagt es ausdrücklich. */
  IN.run = bRun.classList.contains('held');
  e.preventDefault();
});
function endMove(e){
  if(e.pointerId !== moveId) return;
  moveId = null; IN.mx = IN.mz = 0; IN.run = bRun.classList.contains('held');
  elKnob.style.transform = 'translate(0,0)';
  elStick.classList.remove('on');
}
zMove.addEventListener('pointerup', endMove);
zMove.addEventListener('pointercancel', endMove);

zLook.addEventListener('pointerdown', e => {
  if(lookId !== null) return;
  lookId = e.pointerId; lookLx = e.clientX; lookLy = e.clientY;
  zLook.setPointerCapture(e.pointerId);
  e.preventDefault();
});
zLook.addEventListener('pointermove', e => {
  if(e.pointerId !== lookId) return;
  IN.dyaw   -= (e.clientX - lookLx) * 0.0042 * EMPF;
  IN.dpitch -= (e.clientY - lookLy) * 0.0034 * EMPF;
  lookLx = e.clientX; lookLy = e.clientY;
  e.preventDefault();
});
function endLook(e){ if(e.pointerId === lookId) lookId = null; }
zLook.addEventListener('pointerup', endLook);
zLook.addEventListener('pointercancel', endLook);

function holdBtn(el, on, off){
  el.addEventListener('pointerdown', e => { el.classList.add('held'); on(); e.preventDefault(); });
  ['pointerup','pointercancel','pointerleave'].forEach(t =>
    el.addEventListener(t, () => { if(el.classList.contains('held')){ el.classList.remove('held'); off(); } }));
}
holdBtn(bRun, ()=>IN.run=true, ()=>IN.run=false);

/* Wer mit gehaltener Umschalttaste das Fenster wechselt, bekam sie nie wieder
   los: keyup geht an das andere Fenster, KEY.ShiftLeft blieb wahr, und nach
   der Rückkehr rannte die Figur von allein, bis die Luft weg war. Beim
   Fokusverlust und in der Pause geht deshalb alles auf null. */
function steuerungLoslassen(){
  for(const k in KEY) KEY[k] = false;
  IN.run = false; IN.use = false;
  IN.mx = IN.mz = 0; IN.dyaw = IN.dpitch = 0;
  bRun.classList.remove('held');
  moveId = null; lookId = null;
  elKnob.style.transform = 'translate(0,0)';
  elStick.classList.remove('on');
}
addEventListener('blur', steuerungLoslassen);

/* Ein Knopf muss auch dann gehen, wenn schon ein Finger auf dem Stick liegt.
   Android schickt bei einer zweiten Berührung kein click mehr - deshalb hängt
   die Auslösung an pointerdown; click bleibt für Maus und Tastatur daneben. */
function tapBtn(el, fn){
  let zuletzt = 0;
  const ausloesen = e => {
    const jetzt = performance.now();
    if(jetzt - zuletzt < 350) return;      // nicht doppelt zählen
    zuletzt = jetzt;
    if(e.cancelable) e.preventDefault();
    e.stopPropagation();
    fn();
  };
  el.addEventListener('pointerdown', ausloesen);
  el.addEventListener('click', ausloesen);
}
tapBtn(bNv,   () => toggleNv());
tapBtn(bUse,  () => { IN.use = true; });
tapBtn(bMenu, () => pauseGame());

addEventListener('keydown', e => {
  KEY[e.code] = true;
  const k = e.key.toLowerCase();
  if(k === 'f') toggleNv();
  if(k === 'e') IN.use = true;
  if(k === 'm') setSound(!SND.on);
  if(e.code === 'Escape') { if(S.phase==='play') pauseGame(); }
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].indexOf(e.code) >= 0) e.preventDefault();
});
addEventListener('keyup', e => { KEY[e.code] = false; });

// Maussteuerung am Rechner
canvas.addEventListener('click', () => {
  if(S.phase === 'play' && !IS_TOUCH && document.pointerLockElement !== canvas)
    canvas.requestPointerLock && canvas.requestPointerLock();
});
addEventListener('mousemove', e => {
  if(document.pointerLockElement !== canvas) return;
  IN.dyaw   -= e.movementX * 0.0022 * EMPF;
  IN.dpitch -= e.movementY * 0.0020 * EMPF;
});

function toggleNv(){
  IN.nv = !IN.nv;
  bNv.classList.toggle('act', IN.nv);
  beep(IN.nv ? 1400 : 700, 0.05, 0.05);
}

/* ======================= 12  Spielablauf ======================= */

const S = {
  phase: 'menu',
  t: 0, endT: 0,
  yaw: 0, pitch: 0, yawT: 0, pitchT: 0, swing: 0, tilt: 0,
  pos: new THREE.Vector3(),
  bob: 0, lastStep: 0, speed: 0, gait: 0, eyeY: CFG.eye, pusteLos: false,
  stamina: CFG.staminaMax, erschoepft: false,
  mandel: 0,            // wie viele Flaschen Almond Water intus sind
  battery: 100,
  tapes: 0,
  hasPhoto: false,
  exitOpen: false,
  danger: 0,
  glitch: 0.06,
  heart: 0,
  tick: 0,
  clunk: 6,
  nearDoor: false,
  fallT: 0, fallY: 0, fallTon: 0,
  deathDir: new THREE.Vector3()
};
S.pos.copy(cellCenter(startCell, CFG.eye));
if(!freeP(S.pos.x, S.pos.z) || lochNah(S.pos.x, S.pos.z, 0.9)){
  outer:
  for(let r=1;r<6;r++) for(let a=0;a<12;a++){
    const x = S.pos.x + Math.cos(a/12*6.283)*r*0.5, z = S.pos.z + Math.sin(a/12*6.283)*r*0.5;
    if(freeP(x,z) && !lochNah(x, z, 0.9)){ S.pos.x=x; S.pos.z=z; break outer; }
  }
}
S.yaw = S.yawT = rnd()*6.28;

/* Setzt einen Schwierigkeitsgrad. Überzählige Fundstücke verschwinden,
   die Werte der Gestalt und des Camcorders wandern in CFG. */
function applyDifficulty(key){
  if(!DIFFS[key]) key = 'normal';
  diffKey = key;
  localStorage.setItem('ft_diff', key);
  const d = DIFFS[key];

  CFG.tapes = d.tapes;       CFG.batteries = d.batts;
  CFG.monHunt = d.hunt;      CFG.monSight = d.sight;
  CFG.monCone = d.cone;      CFG.monCatch = d.fang;
  CFG.staminaMax = d.stamina;CFG.staminaRegen = d.regen;
  /* Was schon getrunken ist, bleibt getrunken — sonst verliert, wer
     mitten im Spiel die Schwierigkeit umstellt, seine Flaschen. */
  CFG.staminaMax   += (S.mandel || 0) * 4.0;
  CFG.staminaRegen += (S.mandel || 0) * 0.22;
  CFG.drainNv = d.drainNv;
  CFG.dirMin = d.dirMin;     CFG.dirRnd = d.dirRnd;
  CFG.verlier = d.verlier;   CFG.steigerung = d.steigerung;
  S.stamina = d.stamina; S.erschoepft = false;

  let t = 0, b = 0;
  for(const it of items){
    if(it.kind === 'tape'){
      const an = t++ < d.tapes;
      it.taken = !an; it.obj.visible = an;
    } else if(it.kind === 'batt'){
      const an = b++ < d.batts;
      it.taken = !an; it.obj.visible = an;
    }
  }
  const ziel = $('tapeGoal');
  if(ziel) ziel.textContent = d.tapes;
}

const toastEl = $('toast');
let toastT = 0;
function toast(msg, secs){
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  toastT = secs || 2.6;
}

function onMonsterSpots(){
  sndScream();
  toast('ES HAT DICH GESEHEN', 2.2);
  if(SND.drone && SND.ctx) SND.drone.gain.setTargetAtTime(0.22, SND.ctx.currentTime, 0.4);
  if(navigator.vibrate) navigator.vibrate([60,40,120]);
}

/* ---------- Bildschirmgröße ---------- */
function resize(){
  const w = Math.max(320, window.innerWidth), h = Math.max(240, window.innerHeight);
  /* Der Nachbearbeitungsschritt läuft in voller Fenstergröße; nur das
     Rohbild darunter darf kleiner sein. */
  const scale = Math.min(1, (quality.renderH*1.9) / h);
  renderer.setSize(Math.round(w*scale), Math.round(h*scale), false);
  camera.aspect = w/h;
  camera.updateProjectionMatrix();
  /* Über eins heißt: größer rechnen als anzeigen und beim Lesen wieder
     herunterrechnen. Das ist die einfachste Art Kantenglättung, die es
     gibt, und die einzige, die hier ohne Umbau zu haben ist. */
  RT_H = Math.min(Math.round(h * quality.ueber), Math.round(quality.renderH * quality.ueber));
  RT_W = Math.round(RT_H * (w/h));
  rt.setSize(RT_W, RT_H);
  rtBand.setSize(RT_W, RT_H);
  /* Die Tiefe wandert bei setSize mit, aber der Verweis im Shader zeigt
     noch auf die alte Textur. */
  if(rt.depthTexture) postMat.uniforms.tTiefe.value = rt.depthTexture;
  postMat.uniforms.tBand.value = rtBand.texture;
  postMat.uniforms.uRes.value.set(RT_W, RT_H);
  {
    const a = new THREE.Vector2();
    renderer.getDrawingBufferSize(a);
    postMat.uniforms.uAus.value.copy(a);
  }
  // Die Anzeige bekommt dasselbe Seitenverhältnis, sonst zieht sie die Schrift breit
  HUD_H = 360;
  HUD_W = clamp(Math.round(HUD_H * (w/h)), 200, 900);
  if(hudC.width !== HUD_W || hudC.height !== HUD_H){
    hudC.width = HUD_W; hudC.height = HUD_H;
    hudTex.needsUpdate = true;
  }
  drawHud();
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 300));
resize();

/* ---------- Bewegung mit Wandgleiten ---------- */
function movePlayer(dt, fwd, strafe, speed){
  const sy = Math.sin(S.yaw), cy = Math.cos(S.yaw);
  // Blickrichtung: -z in Kameraraum
  let dx = (-sy*fwd) + (cy*strafe);
  let dz = (-cy*fwd) - (sy*strafe);
  const l = Math.hypot(dx,dz);
  if(l > 0.0001){ dx/=l; dz/=l; } else { dx=0; dz=0; }

  const x0 = S.pos.x, z0 = S.pos.z;
  const step = speed*dt;
  let px = x0 + dx*step, pz = z0 + dz*step;
  const out = resolveCircle(px, pz, CFG.radius);
  S.pos.x = clamp(out[0], 0.3, SPAN-0.3);
  S.pos.z = clamp(out[1], 0.3, SPAN-0.3);
  return Math.hypot(S.pos.x-x0, S.pos.z-z0);
}

/* ---------- Fundstücke ---------- */
function checkItems(dt){
  let bestSignal = 0;
  for(const it of items){
    if(it.taken) continue;
    const dx = it.pos.x - S.pos.x, dz = it.pos.z - S.pos.z;
    const d2 = dx*dx + dz*dz;
    if(it.kind === 'tape'){
      const d = Math.sqrt(d2);
      bestSignal = Math.max(bestSignal, clamp((24-d)/24, 0, 1));
    }
    it.spin += dt*0.9;
    it.obj.rotation.y = it.spin;
    it.obj.position.y = it.pos.y + Math.sin(it.spin*1.6)*0.012;
    if(d2 < 1.1){
      it.taken = true;
      it.obj.visible = false;
      sndPickup();
      if(navigator.vibrate) navigator.vibrate(35);
      if(it.kind === 'tape'){
        S.tapes++;
        monAlert(S.pos.x, S.pos.z, true);   // das hat sie gehört
        if(S.tapes >= CFG.tapes){
          S.exitOpen = true;
          EXIT.sign.material = MAT.signOn;
          toast('ALLE BÄNDER GEFUNDEN\nDER AUSGANG IST ENTRIEGELT', 4.5);
        } else {
          toast('BAND ' + S.tapes + '/' + CFG.tapes + ' GEFUNDEN', 2.2);
        }
      } else if(it.kind === 'batt'){
        S.battery = Math.min(100, S.battery + CFG.batteryGain);
        toast('AKKU +' + CFG.batteryGain + '%', 2.0);
      } else if(it.kind === 'mandel'){
        /* Es fuellt die Puste nicht nur auf, es macht den Behaelter
           groesser — sonst waere eine Flasche hinter einer so muehsamen
           Passage nur ein zweiter Akku mit anderem Modell. Zwei Drittel
           mehr Ausdauer je Flasche, und sie kommt auch schneller
           zurueck; nach drei Flaschen ist Schluss, sonst rennt man am
           Ende dauerhaft und die Gestalt hat keine Rolle mehr. */
        if(S.mandel < 3){
          S.mandel++;
          CFG.staminaMax += 4.0;
          CFG.staminaRegen += 0.22;
        }
        S.stamina = CFG.staminaMax;
        S.erschoepft = false;
        toast('ALMOND WATER\nDIE PUSTE REICHT JETZT WEITER', 3.2);
      } else if(it.kind === 'photo'){
        S.hasPhoto = true;
        toast('FOTO GEFUNDEN\nDER AUSGANG STEHT AUF DER RÜCKSEITE', 4.2);
      }
    }
  }
  return bestSignal;
}

/* ---------- Tür ---------- */
function checkDoor(){
  const d = Math.hypot(EXIT.pos.x - S.pos.x, EXIT.pos.z - S.pos.z);
  S.nearDoor = d < 2.6;
  bUse.classList.toggle('on', S.nearDoor && S.phase === 'play');
  bUse.textContent = S.exitOpen ? 'TÜR ÖFFNEN' : 'VERSCHLOSSEN';
  if(IN.use){
    IN.use = false;
    if(S.nearDoor){
      if(S.exitOpen){ sndDoor(); win(); }
      else { sndDenied(); toast('VERSCHLOSSEN — ' + (CFG.tapes-S.tapes) + ' BÄNDER FEHLEN', 2.6); }
    }
  }
}

/* ---------- Zustandswechsel ---------- */
const scPause = $('scPause'), scEnd = $('scEnd');
let wakeLock = null;

async function goFullscreen(){
  try{
    if(IS_TOUCH && document.documentElement.requestFullscreen && !document.fullscreenElement)
      await document.documentElement.requestFullscreen({ navigationUI:'hide' });
    if(screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
  }catch(e){}
  try{ if('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); }catch(e){}
}

function startGame(){
  initAudio();
  if(SND.ctx && SND.ctx.state === 'suspended') SND.ctx.resume();
  goFullscreen();
  for(const m of MENUS) if(m) m.classList.add('hidden');
  elHud.classList.remove('hidden');
  musikStopp();                      // im Spiel läuft keine Musik
  S.phase = 'play';
  clock.getDelta();
  toast('BAND LÄUFT', 2.0);
}
function pauseGame(){
  if(S.phase !== 'play') return;
  S.phase = 'pause';
  steuerungLoslassen();
  if(document.pointerLockElement) document.exitPointerLock();
  $('pauseStats').innerHTML =
    'BÄNDER ' + S.tapes + '/' + CFG.tapes + '<br>AKKU ' + Math.round(S.battery) + '%' +
    '<br>ZEIT ' + fmtTime(S.t) + '<br>SEED ' + CFG.seed;
  scPause.classList.remove('hidden');
}
function resumeGame(){
  scPause.classList.add('hidden');
  S.phase = 'play';
  clock.getDelta();
  tonWecken();
}
/* Android hängt den Tonzweig ab, sobald die App in den Hintergrund geht,
   und weckt ihn nicht von selbst wieder auf. Darum kümmert sich
   tonWecken(), weiter unten bei der ersten Berührung definiert. */
function fmtTime(sec){
  const m = String(Math.floor(sec/60)).padStart(2,'0'), s = String(Math.floor(sec%60)).padStart(2,'0');
  return m + ':' + s;
}
function endScreen(title, text){
  $('endTitle').textContent = title;
  $('endText').innerHTML = text;
  $('endStats').innerHTML =
    'BÄNDER ' + S.tapes + '/' + CFG.tapes + ' &nbsp;·&nbsp; ZEIT ' + fmtTime(S.t) +
    '<br>SEED ' + CFG.seed;
  scEnd.classList.remove('hidden');
  elHud.classList.add('hidden');
  bUse.classList.remove('on');
  if(document.pointerLockElement) document.exitPointerLock();
}
/* Der Schrei im Moment des Zugriffs: mehrere Lagen übereinander, laut. */
function jumpscareTon(){
  const ac = SND.ctx;
  if(!ac || !SND.on) return;
  burst(0.06, 9000, 0.55, 'highpass');                     // harter Anschlag
  burst(1.1, 700, 0.34);                                   // Rauschwand
  const kreisch = ac.createOscillator(); kreisch.type = 'sawtooth';
  kreisch.frequency.setValueAtTime(1750, ac.currentTime);
  kreisch.frequency.exponentialRampToValueAtTime(220, ac.currentTime + 0.7);
  const g1 = ac.createGain(); g1.gain.value = 0;
  g1.gain.setTargetAtTime(0.30, ac.currentTime, 0.004);
  g1.gain.setTargetAtTime(0.0, ac.currentTime + 0.35, 0.18);
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8;
  kreisch.connect(bp); bp.connect(g1); g1.connect(SND.master);
  kreisch.start(); kreisch.stop(ac.currentTime + 1.4);

  const tief = ac.createOscillator(); tief.type = 'square';
  tief.frequency.setValueAtTime(90, ac.currentTime);
  tief.frequency.exponentialRampToValueAtTime(28, ac.currentTime + 1.0);
  const g2 = ac.createGain(); g2.gain.value = 0;
  g2.gain.setTargetAtTime(0.34, ac.currentTime, 0.01);
  g2.gain.setTargetAtTime(0.0, ac.currentTime + 0.6, 0.3);
  tief.connect(g2); g2.connect(SND.master);
  tief.start(); tief.stop(ac.currentTime + 1.8);
}

/* Der Arm trifft: kurz, trocken, nah am Mikrofon. Kein Nachhall —
   in einem ausgelegten Flur gibt es keinen. */
function schlagTon(){
  const ac = SND.ctx;
  if(!ac || !SND.on) return;
  burst(0.085, 2400, 0.50, 'bandpass');
  const o = ac.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(210, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(48, ac.currentTime + 0.22);
  const g = ac.createGain(); g.gain.value = 0;
  g.gain.setTargetAtTime(0.42, ac.currentTime, 0.004);
  g.gain.setTargetAtTime(0.0, ac.currentTime + 0.07, 0.10);
  o.connect(g); g.connect(SND.master);
  o.start(); o.stop(ac.currentTime + 0.6);
}

/* Der Aufprall auf dem Teppich: viel Tiefe, wenig Biss, und das
   Mikrofon im Gehaeuse schlaegt mit an. */
function aufprallTon(){
  const ac = SND.ctx;
  if(!ac || !SND.on) return;
  burst(0.26, 170, 0.42);
  const o = ac.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(66, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(21, ac.currentTime + 0.5);
  const g = ac.createGain(); g.gain.value = 0;
  g.gain.setTargetAtTime(0.48, ac.currentTime, 0.006);
  g.gain.setTargetAtTime(0.0, ac.currentTime + 0.13, 0.17);
  o.connect(g); g.connect(SND.master);
  o.start(); o.stop(ac.currentTime + 1.0);
}

function die(){
  if(S.phase !== 'play') return;
  S.phase = 'dead'; S.endT = 0; S.todTon = 0;
  // Der Blick springt sofort auf sie - kein Nachziehen, kein Suchen
  const dx = MON.pos.x - S.pos.x, dz = MON.pos.z - S.pos.z;
  S.yaw = S.yawT = Math.atan2(-dx, -dz);
  S.pitch = S.pitchT = 0.12;
  musikStopp();
  /* Was gerade eingeblendet war, hat hier nichts mehr zu suchen. */
  toastT = 0; toastEl.classList.remove('on');
  /* Und sie wirft jetzt keinen Schatten mehr. Eine Gestalt, die dicht
     vor einer Lampe steht, die fast in der Linse sitzt, verschattet in
     der groben Schattenkarte vor allem sich selbst — man saehe eine
     schwarze Flaeche, wo das Gesicht sein sollte. */
  MON.group.traverse(o => { if(o.isMesh) o.castShadow = false; });
  jumpscareTon();
  /* Das Muster folgt der Folge: Satz, Schlag, Sturz, und was sich
     danach herunterbeugt. */
  if(navigator.vibrate) navigator.vibrate([0,70, 50,170, 620,260, 480,90]);
  if(SND.ctx && SND.on){
    /* Die Folge laeuft gut vier Sekunden — das Rauschen und der
       Grundton muessen so lange tragen, sonst steht man ab Sekunde
       zwei in der Stille und es wirkt, als sei schon Schluss. */
    SND.hiss.gain.setTargetAtTime(0.34, SND.ctx.currentTime, 0.05);
    SND.hiss.gain.setTargetAtTime(0.0,  SND.ctx.currentTime+3.4, 0.5);
    SND.hum.gain.setTargetAtTime(0.0,   SND.ctx.currentTime+0.3, 0.3);
    SND.drone.gain.setTargetAtTime(0.5, SND.ctx.currentTime, 0.05);
    SND.drone.gain.setTargetAtTime(0.22, SND.ctx.currentTime+1.3, 0.4);
    SND.drone.gain.setTargetAtTime(0.0, SND.ctx.currentTime+3.2, 0.5);
  }
}
/* ---------- Der Sturz ----------
   Was unter den Loechern liegt, steht in keiner Akte. Deshalb endet das
   Band hier auch nicht mit einem Aufprall, sondern mit dem Fallen
   selbst: die Decke entfernt sich, das Licht der Lampe findet keine
   Wand mehr, und irgendwann ist nur noch Rauschen. */
function sturz(){
  if(S.phase !== 'play') return;
  S.phase = 'faellt'; S.fallT = 0; S.fallY = S.eyeY; S.fallTon = 0;
  musikStopp();
  toastT = 0; toastEl.classList.remove('on');
  if(navigator.vibrate) navigator.vibrate([0, 40, 60, 900]);
  sturzTon();
}
/* Zehn Sekunden. Das ist lang fuer ein Spiel und kurz fuer das, was
   hier passiert: wer faellt, faellt nicht in einen Keller, sondern in
   etwas, das keinen Grund hat. Deshalb kommt kein Aufprall — das Band
   hoert einfach irgendwann auf mitzuschreiben. */
const FALL = { kippen: 0.32, dreh: 1.15, dunkel: 7.40, riss: 8.60, ende: 10.20 };
function fallStep(dt){
  S.fallT += dt;
  const t = S.fallT;
  /* Die erste Sekunde faellt man langsam — nicht aus Physik, sondern
     damit das Loch ueber einem lange genug gross bleibt, um es zu
     erkennen. Danach steigt die Geschwindigkeit weiter, lange nachdem
     ohnehin nichts mehr zu sehen ist. Man hoert sie. */
  const v = t < 1.0 ? t*4.2 : Math.min(4.2 + (t-1.0)*9.5, 32.0);
  S.fallY -= v*dt;

  const schreck = clamp(t/FALL.kippen, 0, 1);
  const dreht   = clamp((t-FALL.kippen)/FALL.dreh, 0, 1);
  const weich   = dreht*dreht*(3 - 2*dreht);
  const taumel  = Math.min(0.35 + t*0.42, 2.4);

  /* Erst reisst es den Blick nach unten, dann dreht einen das Fallen
     auf den Ruecken — und dort oben steht noch das Loch, durch das man
     gekommen ist. Es wird kleiner. Das ist das Letzte, was zu sehen
     ist, und es soll zu sehen sein. */
  const nick = clamp(S.pitch - schreck*0.92 + weich*1.95, -1.42, 1.34);

  camera.position.set(S.pos.x + Math.sin(t*1.9)*0.07*taumel, S.fallY,
                      S.pos.z + Math.cos(t*1.5)*0.07*taumel);
  camera.rotation.set(nick + Math.sin(t*1.25)*0.055*taumel,
                      S.yaw + t*0.21 + Math.sin(t*0.7)*0.18*taumel,
                      Math.sin(t*1.7)*0.26*taumel);
  camera.fov = SICHT + Math.min(t*4.5, 19);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  /* Die Lampe faellt mit und findet nichts mehr. Dass sie noch an ist,
     merkt man nur daran, dass trotzdem alles schwarz bleibt. */
  lampeSchritt(dt, false);
  updateLights(dt, S.t, 1);

  if(S.fallTon < 1 && t > 2.2){ S.fallTon = 1; if(navigator.vibrate) navigator.vibrate([0, 2600]); }
  if(S.fallTon < 2 && t > 6.0){ S.fallTon = 2; if(navigator.vibrate) navigator.vibrate([0, 2000]); }

  /* Das Band haelt den Sturz nicht aus: je laenger er dauert, desto
     mehr zerfaellt das Bild. Ohne das waeren sieben Sekunden Schwarz
     nicht gruselig, sondern einfach nichts. */
  S.glitch = 0.12 + Math.min(t*0.11, 0.80);
  postMat.uniforms.uRed.value = Math.max(0, 0.22 - t*0.5);
  postMat.uniforms.uStatic.value =
      t < 0.14 ? 0.45
    : t > FALL.riss ? Math.min((t-FALL.riss)*1.2, 1)
    : Math.min(Math.max(0, t-3.0)*0.045, 0.22);
  postMat.uniforms.uFade.value = t > FALL.dunkel
      ? Math.max(0, 1 - (t-FALL.dunkel)*0.84)
      : Math.min(1, postMat.uniforms.uFade.value + dt*3);
  if(t > FALL.ende && scEnd.classList.contains('hidden')){
    endScreen('KEIN BODEN',
      'Das Band laeuft weiter und nimmt nichts mehr auf.<br>Wohin die Loecher fuehren, hat niemand aufgeschrieben — und niemand ist zurueckgekommen, um es zu sagen.');
  }
}
/* Fallgeraeusch: der Luftzug, der mit der Tiefe lauter wird, und
   darunter ein Ton, der abwaerts wandert und nicht ankommt. */
function sturzTon(){
  const ac = SND.ctx;
  if(!ac || !SND.on) return;
  /* Der Luftzug wird nicht leiser, er wird lauter — zehn Sekunden
     lang, und dann hoert er mittendrin auf. */
  burst(9.6, 430, 0.34);
  const o = ac.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(205, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(14, ac.currentTime + 9.4);
  const g = ac.createGain(); g.gain.value = 0;
  g.gain.linearRampToValueAtTime(0.26, ac.currentTime + 0.3);
  g.gain.linearRampToValueAtTime(0.40, ac.currentTime + 6.5);
  g.gain.setTargetAtTime(0.0, ac.currentTime + 8.8, 0.45);
  o.connect(g); g.connect(SND.master);
  o.start(); o.stop(ac.currentTime + 10.4);
  SND.hiss.gain.setTargetAtTime(0.26, ac.currentTime + 0.4, 0.8);
  SND.hiss.gain.setTargetAtTime(0.44, ac.currentTime + 5.0, 1.6);
  SND.hiss.gain.setTargetAtTime(0.0,  ac.currentTime + 9.2, 0.5);
  SND.hum.gain.setTargetAtTime(0.0,   ac.currentTime + 0.2, 0.4);
  SND.drone.gain.setTargetAtTime(0.0, ac.currentTime + 0.2, 0.6);
}

function win(){
  if(S.phase !== 'play') return;
  S.phase = 'won'; S.endT = 0;
  if(SND.ctx && SND.on){
    SND.drone.gain.setTargetAtTime(0.0, SND.ctx.currentTime, 0.3);
    SND.hiss.gain.setTargetAtTime(0.22, SND.ctx.currentTime+0.6, 0.4);
  }
}

/* ---------- Hauptschleife ---------- */
const clock = new THREE.Clock();
let hudAcc = 0;

function step(dt){
  S.t += dt;

  /* Blick: der Finger bewegt das Ziel, die Kamera zieht weich nach und
     schwingt beim Schwenk leicht nach — ein Camcorder in der Hand steht nie
     ganz still und dreht sich nicht auf den Punkt. */
  S.yawT += IN.dyaw; IN.dyaw = 0;
  S.pitchT = clamp(S.pitchT + IN.dpitch, -1.15, 1.15); IN.dpitch = 0;
  const folge = 1 - Math.exp(-dt*11);
  const dYaw = (S.yawT - S.yaw) * folge;
  S.yaw   += dYaw;
  S.pitch += (S.pitchT - S.pitch) * folge;
  const schwenk = dYaw / Math.max(dt, 0.0001);              // rad/s
  S.swing += (clamp(schwenk*0.030, -0.20, 0.20) - S.swing) * Math.min(dt*5.0, 1);
  S.tilt  += (clamp(schwenk*0.012, -0.09, 0.09) - S.tilt)  * Math.min(dt*3.5, 1);

  // Gehen
  let fwd = 0, strafe = 0;
  if(KEY.KeyW || KEY.ArrowUp)    fwd += 1;
  if(KEY.KeyS || KEY.ArrowDown)  fwd -= 1;
  if(KEY.KeyD || KEY.ArrowRight) strafe += 1;
  if(KEY.KeyA || KEY.ArrowLeft)  strafe -= 1;
  fwd += -IN.mz; strafe += IN.mx;
  let mag = Math.hypot(fwd, strafe);
  if(mag > 1){ fwd/=mag; strafe/=mag; mag = 1; }

  /* RENNEN verlangte bisher, dass der Stick über 45 % ausgeschlagen ist. Wer
     den Daumen nur ein Stück bewegt, hielt den Knopf und ging trotzdem im
     Schritt — der Knopf wirkte kaputt. Jetzt genügt eine Bewegungsabsicht,
     und der Knopf schiebt den Ausschlag selbst auf Anschlag. */
  const willRennen = (IN.run || KEY.ShiftLeft || KEY.ShiftRight) && mag > 0.12;

  /* Ausdauer mit Sperre. Vorher hieß die Bedingung `S.stamina > 0.05`: leer
     gelaufen, wurde sie schon nach drei Bildern wieder wahr, und gedrückt
     gehaltenes Rennen flatterte danach dauerhaft zwischen Gehen und Sprint —
     Tempo pendelte um 3,5, der Ausdauerbalken strobte, und auf richtiges
     Tempo kam man nie wieder. Wer leer ist, geht jetzt, bis der Balken zu
     einem Drittel voll ist. */
  if(S.stamina <= 0) S.erschoepft = true;
  else if(S.stamina >= CFG.staminaMax * CFG.staminaFrei) S.erschoepft = false;

  const wantRun = willRennen && !S.erschoepft;
  if(wantRun && mag < 1){ fwd /= mag; strafe /= mag; mag = 1; }
  S.pusteLos = willRennen && !wantRun;        // gedrückt, aber die Luft ist weg

  /* Tempo weich nachziehen. Vorher sprang es hart zwischen Gehen und
     Rennen, und mit ihm Wippen, Blickwinkel und Schrittakt — das hat sich
     angefühlt, als ruckle man vorwärts. */
  const wanted = (wantRun ? CFG.sprint : CFG.walk) * mag;
  S.speed += (wanted - S.speed) * Math.min(dt*7, 1);
  /* Erst die Ebene, dann der Schritt: davon haengt ab, welche Kloetze
     ueberhaupt im Weg stehen. */
  EBENE = hoeheBei(S.pos.x, S.pos.z) > EMP_H - 0.30 ? 1 : 0;
  const moved = S.speed > 0.03 ? movePlayer(dt, fwd, strafe, S.speed) : 0;
  const real  = dt > 0 ? moved/dt : 0;            // was tatsächlich zurückgelegt wurde

  /* Unter dem Mittelpunkt ist nichts mehr. Geprueft wird nur dieser eine
     Punkt und nicht der ganze Umfang: ein Steg ist 0,95 m breit, der
     Spieler mit seinem Radius 0,80 m — wer darueber geht, haengt immer
     ueber beiden Seiten, und wer bei jedem Ueberhang fiele, kaeme nie
     bis zur Insel. */
  if(istLoch(S.pos.x, S.pos.z)){ sturz(); return; }

  /* Der Verbrauch hing an `moved`: wer im Sprint frontal gegen eine Wand
     lief, kam auf 0 Bewegung — und füllte den Balken bei vollem Sprinttempo
     wieder auf. Es zählt jetzt die Absicht, nicht der Erfolg. */
  if(wantRun) S.stamina = Math.max(0, S.stamina - dt);
  else S.stamina = Math.min(CFG.staminaMax, S.stamina + dt*CFG.staminaRegen);

  // Schrittakt hängt am echten Tempo, nicht an einer Stufe — und wird gedämpft,
  // damit ein Streifen an der Wand das Wippen nicht abwürgt.
  S.gait += (real - S.gait) * Math.min(dt*5, 1);
  const g = clamp(S.gait / CFG.walk, 0, 2.1);
  S.bob += dt * 3.35 * Math.max(S.gait, 0.001);
  const bobY = Math.sin(S.bob) * (0.020 + 0.006*g) * Math.min(g, 1.3);
  let noise = 0;
  if(g > 0.15){
    noise = g > 1.35 ? 20 : 9;
    if(Math.sin(S.bob) < -0.9 && S.t - S.lastStep > 0.19){
      S.lastStep = S.t;
      g > 1.35 ? sndRunStep() : sndStep();
    }
  }

  // Augenhöhe zusätzlich dämpfen, das nimmt dem Wippen die Härte
  /* Die Augenhoehe liegt ueber dem Boden, und der Boden liegt nicht
     ueberall auf Null. Die Daempfung darunter erledigt die Treppe gleich
     mit: sie laeuft weich an und weich aus. */
  const eyeTarget = hoeheBei(S.pos.x, S.pos.z)
                  + CFG.eye + bobY + Math.sin(S.t*0.5)*0.010;
  S.eyeY += (eyeTarget - S.eyeY) * Math.min(dt*16, 1);
  // ruhiges Wandern der Hand, damit das Bild nie einrastet
  const driftY = Math.sin(S.t*0.37)*0.009 + Math.sin(S.t*0.91)*0.0035;
  const driftP = Math.sin(S.t*0.53 + 1.7)*0.007;
  camera.position.set(S.pos.x, S.eyeY, S.pos.z);
  camera.rotation.set(S.pitch + driftP + S.tilt + Math.sin(S.bob*0.5)*0.005*Math.min(g,1),
                      S.yaw + driftY,
                      -S.swing + Math.cos(S.bob*0.5)*0.007*Math.min(g,1.4));
  camera.fov = SICHT + Math.min(g,2)*1.1;
  camera.updateProjectionMatrix();

  // Akku und Nachtsicht
  if(IN.nv && S.battery <= 0){ IN.nv = false; bNv.classList.remove('act'); toast('AKKU LEER', 2.2); }
  S.battery = Math.max(0, S.battery - dt*(CFG.drainIdle + CFG.drainLampe + (IN.nv ? CFG.drainNv : 0)));
  const nvTarget = IN.nv ? 1 : 0;
  postMat.uniforms.uNv.value += (nvTarget - postMat.uniforms.uNv.value) * Math.min(dt*6, 1);
  nvLight.position.copy(camera.position);
  nvLight.intensity = postMat.uniforms.uNv.value * 70;

  // Fundstücke und Tür
  const signal = checkItems(dt);
  checkDoor();

  scareTick(dt);

  // Die Gestalt
  let distP = updateMonster(dt, S.pos, noise);
  if(!isFinite(distP)) distP = 999;
  /* Der Abstand ist flach gerechnet, und das ist fast immer richtig —
     nur nicht an der Empore. Dort stuende sie unten an der Wand und
     bekaeme den Spieler, der zweieinhalb Meter ueber ihr steht, durch
     den Boden zu fassen. */
  if(distP < CFG.monCatch && hoeheBei(S.pos.x, S.pos.z) < 0.6) die();

  const near = clamp((24 - distP)/24, 0, 1);
  const dangerTarget = near * (MON.state === 'hunt' ? 1 : (MON.state === 'search' ? 0.5 : 0.3));
  S.danger += (dangerTarget - S.danger) * Math.min(dt*2.2, 1);

  // Stimmung
  blendeSchritt(dt);
  lampeSchritt(dt, S.battery <= 0);
  kabelSchritt(dt, S.t);
  updateLights(dt, S.t, S.danger);
  postMat.uniforms.uRed.value = MON.state === 'hunt' ? S.danger*0.20 : 0;
  renderer.toneMappingExposure = CFG.exposure * BLENDE * (1 - S.danger*0.12);
  scene.fog.density = CFG.fog + S.danger*0.010 - postMat.uniforms.uNv.value*0.008;

  let gl = 0.04 + Math.max(0, Math.sin(S.t*0.37))*0.04 + S.danger*0.42;
  if(Math.random() < 0.006) gl += 0.45;
  S.glitch += (gl - S.glitch) * Math.min(dt*9, 1);

  // Ton
  if(SND.ctx && SND.on){
    SND.drone.gain.value = 0.02 + S.danger*0.34;
    SND.hiss.gain.value  = 0.030 + S.danger*0.02 + postMat.uniforms.uNv.value*0.02;
  }
  S.heart -= dt;
  if(S.danger > 0.32 && S.heart <= 0){
    S.heart = lerp(1.15, 0.42, clamp((S.danger-0.32)/0.68, 0, 1));
    burst(0.10, 90, 0.16 + S.danger*0.2);
    setTimeout(()=>burst(0.08, 80, 0.10 + S.danger*0.14), 150);
  }
  S.tick -= dt;
  if(signal > 0.06 && S.tick <= 0){ S.tick = lerp(1.7, 0.14, signal); sndTick(); }
  S.clunk -= dt;
  if(S.clunk <= 0){ S.clunk = 11 + Math.random()*16; sndClunk(); }

  // Staub um die Kamera halten
  const dp = dustGeo.attributes.position.array;
  for(let i=0;i<dustN;i++){
    const j=i*3;
    dp[j+1] += Math.sin(S.t*0.7 + i)*0.0016;
    if(dp[j+1] > WH) dp[j+1] = 0.1;
    const dx = dp[j] + dust.position.x - camera.position.x;
    const dz = dp[j+2] + dust.position.z - camera.position.z;
    if(dx >  15) dp[j] -= 30; else if(dx < -15) dp[j] += 30;
    if(dz >  15) dp[j+2] -= 30; else if(dz < -15) dp[j+2] += 30;
  }
  dust.position.set(camera.position.x, 0, camera.position.z);
  dustGeo.attributes.position.needsUpdate = true;

  postMat.uniforms.uFade.value = Math.min(S.t*0.8, 1);

  HUDS.tapes = S.tapes; HUDS.battery = S.battery; HUDS.time = S.t;
  HUDS.stamina = S.stamina/CFG.staminaMax; HUDS.signal = signal; HUDS.nv = IN.nv;
  HUDS.ausgepustet = S.pusteLos;
  bRun.classList.toggle('leer', S.erschoepft || S.stamina < CFG.staminaMax*0.25);
  // Der Pfeil erscheint mit dem Foto — und spätestens, wenn alle Bänder da sind
  HUDS.exit = (S.hasPhoto || S.exitOpen)
    ? (Math.atan2(EXIT.pos.x - S.pos.x, -(EXIT.pos.z - S.pos.z)) + S.yaw) : null;

  if(toastT > 0){ toastT -= dt; if(toastT <= 0) toastEl.classList.remove('on'); }
}

/* ---------- Der Uebergriff ----------
   Sechs Abschnitte, die ineinander laufen: der Satz nach vorn, der
   Schlag, das Kippen, der Aufprall, das Beugen und erst dann der Riss
   im Band. Vorher war nach gut zwei Sekunden Schluss, und die Kamera
   sank dabei ganze dreissig Zentimeter — es sah aus, als sei das Band
   mitten in der Bewegung gerissen, nicht als sei etwas geschehen. */
const TOD = {
  satz:   0.17,   // sie ist heran, der Kopf fuellt das Bild
  schlag: 0.38,   // der Arm trifft, der Blick reisst weg
  sturz:  1.22,   // man schlaegt auf dem Boden auf
  beugen: 2.05,   // sie kommt herunter, ueber den Liegenden
  riss:   3.10,   // das Laufwerk verliert die Spur
  ende:   4.20    // Abspann
};

function deathStep(dt){
  /* Die Pruefung haelt die Folge an und springt an eine Stelle; im
     Spiel ist S.todFest nie gesetzt und die Uhr laeuft normal. */
  if(!S.todFest) S.endT += dt;
  const t = S.endT;

  /* Fortschritt der einzelnen Abschnitte, jeder fuer sich auf 0..1. So
     laesst sich jede Groesse aus dem lesen, was gerade geschieht, statt
     aus einer einzigen Uhr. */
  const rein  = clamp(t/TOD.satz, 0, 1);
  const hieb  = clamp((t-TOD.satz)/(TOD.schlag-TOD.satz), 0, 1);
  const kippt = clamp((t-TOD.schlag)/(TOD.sturz-TOD.schlag), 0, 1);
  const beugt = clamp((t-TOD.sturz)/(TOD.beugen-TOD.sturz), 0, 1);
  const liegt = clamp((t-TOD.beugen)/(TOD.riss-TOD.beugen), 0, 1);

  /* --- der Kopf des Traegers ---
     Der Schlag reisst den Blick zur Seite und laesst ihn dort. Danach
     kippt der Koerper, und ein kippender Koerper faellt nicht
     gleichmaessig: die ersten Zentimeter dauern laenger als der
     letzte halbe Meter. Am Boden liegt man schraeg und sieht hinauf. */
  const fall   = kippt*kippt;
  const yawAb  = hieb*0.66 + kippt*0.22;
  /* Nicht ganz auf die Seite: bei einem Dreiviertel-Rechtwinkel steht
     das Bild quer, und was senkrecht vor einem steht, laeuft dann
     waagerecht aus dem Bild heraus. Fuenfunddreissig Grad reichen, um
     zu zeigen, dass man liegt. */
  const roll   = hieb*0.22 + fall*0.42;
  const nickAb = hieb*(-0.22) + fall*0.88;              // erst weg, dann hinauf zu ihr

  /* --- die Gestalt ---
     Erst der Satz nach vorn, dann weicht sie beim Schlag einen Schritt
     zurueck — der Arm ist ausgestreckt, der Koerper nicht —, und wenn
     man liegt, kommt sie herunter.
     Sie folgt dabei dem Blick: waehrend man zu Boden geht, tritt sie um
     einen herum. Stuende sie weiter in der Richtung, in die man vor dem
     Schlag gesehen hat, laege man am Ende allein auf dem Teppich und
     saehe eine Wand — der Schlag hat den Kopf ja um ein halbes
     Rechtwinkel weggerissen. */
  const folgt = clamp((t-TOD.schlag)/(TOD.beugen-TOD.schlag), 0, 1);
  const gier  = S.yaw + yawAb*folgt;
  /* Beim Fallen entfernt man sich von ihr, beim Beugen kommt sie
     zurueck. Zu dicht darf sie nicht: eine Gestalt von zweieinhalb
     Metern in einem Meter Abstand ist nur noch eine dunkle Flaeche. */
  const d  = lerp(2.5, 0.92, rein*rein) + kippt*0.62 - beugt*0.79 - liegt*0.20;
  const gx = S.pos.x - Math.sin(gier)*d, gz = S.pos.z - Math.cos(gier)*d;
  MON.group.visible = true;
  /* Solange man steht, muss ihr Kopf auf Augenhoehe herunter. Liegt
     man, steht sie in voller Groesse ueber einem und kommt dann ins
     Bild — von unten gesehen ist sie um einiges groesser. */
  /* Der Koerper sitzt bei gut einem Meter ueber ihrem Fusspunkt — der
     Rest sind Glieder. Also muss der Koerper auf die Blickachse, sonst
     sieht man nur Beine und dahinter die Wand. */
  MON.group.position.set(gx, lerp(-0.72, 0.0, kippt) - beugt*0.37, gz);
  MON.group.rotation.order = 'YXZ';
  MON.group.rotation.y = Math.atan2(S.pos.x - gx, S.pos.z - gz);
  MON.group.rotation.x = -beugt*0.50 - liegt*0.12;      // neigt sich herunter
  MON.group.rotation.z = Math.sin(t*2.3)*0.035*beugt;   // sie steht nicht still

  let hoehe = lerp(CFG.eye, 0.34, fall);
  /* Aufprall: der Kopf federt einmal nach, dann liegt er. */
  const seitPrall = Math.max(0, t - TOD.sturz);
  if(t >= TOD.sturz) hoehe += Math.exp(-seitPrall*9.5)*Math.sin(seitPrall*27.0)*0.052;

  /* Erschuetterung: beim Schlag am staerksten, beim Aufprall noch
     einmal, danach nur noch das Zittern dessen, der am Boden liegt. */
  const beben = Math.exp(-Math.max(0, t-TOD.satz)*4.0)*1.0
              + Math.exp(-Math.abs(t-TOD.sturz)*11.0)*0.85;
  const zuck  = beugt * (0.030 + 0.022*Math.sin(t*15.0)) * (1-liegt*0.5);
  const w     = beben*0.11 + zuck;

  camera.position.set(
    S.pos.x + (Math.random()-0.5)*w*0.9,
    hoehe   + (Math.random()-0.5)*w,
    S.pos.z + (Math.random()-0.5)*w*0.9);
  camera.rotation.set(
    S.pitch + nickAb + (Math.random()-0.5)*w*1.1,
    S.yaw   + yawAb  + (Math.random()-0.5)*w*1.1,
    roll             + (Math.random()-0.5)*w*1.8);

  /* Die Linse: beim Satz reisst sie auf, beim Liegen zieht sie wieder
     zu — man kommt ihr nicht naeher, sie kommt einem naeher. */
  camera.fov = clamp(lerp(SICHT, SICHT+29, rein) - kippt*13 - beugt*9 + liegt*3, SICHT-12, SICHT+29);
  camera.updateProjectionMatrix();

  /* Die Lampe muss mit. Sie lief bisher nur in der Spielschleife, blieb
     also beim Tod stehen, wo sie beim letzten Schritt war, und zeigte in
     die alte Richtung — das Bild wurde schwarz, kaum dass es losging.
     Und sie brennt weiter, auch mit leerem Akku: ein Ueberfall, den man
     nicht sieht, ist keiner. */
  camera.updateMatrixWorld();
  lampeSchritt(dt, false, true);
  updateLights(dt, S.t, 1);

  /* --- Ton an den beiden Marken --- */
  if(S.todTon < 1 && t >= TOD.satz){     S.todTon = 1; schlagTon(); }
  if(S.todTon < 2 && t >= TOD.sturz){    S.todTon = 2; aufprallTon(); }

  /* --- was das Band daraus macht ---
     Rot steht fuer den Schlag, nicht fuer den ganzen Tod: zweimal kurz,
     nicht durchgehend. Das Rauschen kommt am Schnitt, beim Aufprall und
     am Ende — dazwischen soll man sehen, was geschieht. */
  S.glitch = Math.max(0.35, 1 - liegt*0.3);
  postMat.uniforms.uRed.value =
      Math.max(0, 0.62 - Math.max(0, t-TOD.satz)*2.6)
    + Math.max(0, 0.40 - Math.abs(t-TOD.sturz)*3.2);
  postMat.uniforms.uStatic.value =
      t < 0.09                       ? 1
    : Math.abs(t-TOD.sturz) < 0.09   ? 0.62
    : t > TOD.riss                   ? Math.min((t-TOD.riss)*1.6, 1)
    :                                  0;
  /* Bis zum Riss steht das Bild offen. Wer frueh stirbt, erwischt sonst
     die Einblendung des Spielanfangs und sieht die Folge durch einen
     halb geschlossenen Vorhang. */
  if(t > TOD.riss+0.45) postMat.uniforms.uFade.value = Math.max(0, 1-(t-TOD.riss-0.45)*1.5);
  else postMat.uniforms.uFade.value = Math.min(1, postMat.uniforms.uFade.value + dt*2.5);
  if(t > TOD.ende && scEnd.classList.contains('hidden')){
    endScreen('END OF TAPE', 'Das Band bricht an dieser Stelle ab.<br>Was danach kommt, hat niemand gesehen.');
  }
}

function winStep(dt){
  S.endT += dt;
  S.glitch = Math.min(1, S.endT*0.8);
  postMat.uniforms.uStatic.value = S.endT > 0.6 ? Math.min((S.endT-0.6)*2, 1) : 0;
  if(S.endT > 1.1) postMat.uniforms.uFade.value = Math.max(0, 1-(S.endT-1.1)*1.8);
  if(S.endT > 2.0 && scEnd.classList.contains('hidden')){
    endScreen('AUSGESTIEGEN',
      'Die Tür fällt hinter dir zu.<br>' + CFG.tapes + ' Bänder, ein Foto und ein Treppenhaus ins Nichts.' +
      (S.hasPhoto ? '' : '<br>Das Foto liegt noch da unten.') +
      (EBENEN_DA ? '<br><br>Das Treppenhaus geht nur nach unten. Unten steht Wasser.' : ''));
    /* Wer Ebene 0 geschafft hat, kommt hier weiter — der Knopf steht nur
       nach einem Ausstieg da, nicht nach einem Tod. */
    if(EBENEN_DA){
      localStorage.setItem('ft_ebene1', '1');      // Band 2 ist jetzt gelesen
      const weiter = $('bWeiterPool');
      if(weiter) weiter.style.display = '';
    }
  }
}

function render(){
  postMat.uniforms.uTime.value = S.t;
  postMat.uniforms.uGlitch.value = S.glitch;
  /* Drei Schritte: die Szene, die Aufnahme, die Wiedergabe. */
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  if(quality.volum) luftUniforms();
  renderer.setRenderTarget(rtBand);
  renderer.render(bandScene, postCam);
  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);
}

/* Alles, was der Kegel in der Luft wissen muss, und zwar jedes Bild
   neu: wo die Lampe steht, wohin sie zeigt, wie weit ihr Saum reicht,
   und vor allem ihre Schattenkarte. Die gibt es erst, nachdem die Szene
   gezeichnet wurde — deshalb steht dieser Aufruf zwischen den beiden
   Schritten und nicht davor. */
const _vpInv = new THREE.Matrix4(), _lZiel = new THREE.Vector3();
function luftUniforms(){
  const sm = LAMPE.shadow.map;
  U.tSchatten.value = sm ? sm.texture : null;
  U.uSchattenM.value.copy(LAMPE.shadow.matrix);
  _vpInv.copy(camera.projectionMatrix).invert
      ? _vpInv.copy(camera.projectionMatrix).invert()
      : _vpInv.getInverse(camera.projectionMatrix);
  U.uInvVP.value.multiplyMatrices(camera.matrixWorld, _vpInv);
  U.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
  camera.getWorldDirection(U.uCamVor.value);
  U.uLampePos.value.setFromMatrixPosition(LAMPE.matrixWorld);
  _lZiel.setFromMatrixPosition(LAMPE.target.matrixWorld);
  U.uLampeDir.value.subVectors(_lZiel, U.uLampePos.value).normalize();
  U.uCosAus.value = Math.cos(LAMPE.angle);
  U.uCosIn.value  = Math.cos(LAMPE.angle * (1 - LAMPE.penumbra));
  /* Die Dichte haengt an der Lampe selbst: ist sie aus, steht nichts in
     der Luft. Beim Flackern atmet der Kegel mit, und das ist genau das,
     was man in einem staubigen Raum sieht. Der Betrag ist klein — mehr
     waere Nebel, und Nebel ist etwas anderes als Staub. */
  U.uDichte.value = (LAMPE.intensity/46) * 2.60 * CFG.vhs;
}

function frame(){
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  if(S.phase === 'play') step(dt);
  else if(S.phase === 'dead') deathStep(dt);
  else if(S.phase === 'faellt') fallStep(dt);
  else if(S.phase === 'won')  winStep(dt);
  else if(S.phase === 'menu' || S.phase === 'pause') return;   // Bild einfrieren, Akku sparen
  hudAcc += dt;
  if(hudAcc > 0.08){ hudAcc = 0; drawHud(); }
  render();
}

applyDifficulty(diffKey);        // gespeicherte Wahl gilt sofort

/* ---------- Menüfluss: Vorspann, Titel, Schwierigkeit, Briefing ---------- */
const scSplash = $('scSplash'), scTitle = $('scTitle'), scDiff = $('scDiff'), scBrief = $('scBrief');
const MENUS = [scSplash, scTitle, scDiff, scBrief, scPause, scEnd];
function zeige(el){
  for(const m of MENUS) if(m) m.classList.add('hidden');
  if(el) el.classList.remove('hidden');
}

// Der Vorspann läuft einmal je Sitzung; nach einem Neuladen wegen der
// Bildqualität soll man nicht wieder davorsitzen.
let vorspannLaeuft = sessionStorage.getItem('ft_intro') !== '1';
if(!vorspannLaeuft) zeige(scTitle);
else {
  sessionStorage.setItem('ft_intro', '1');
  setTimeout(() => { if(!scSplash.classList.contains('hidden')) zeige(scTitle); }, 3200);
  scSplash.addEventListener('click', () => zeige(scTitle));
}

/* Die oberste Stufe ist keine, die man versehentlich einschaltet: auf
   einem gewöhnlichen Gerät ruckelt sie oder bricht ab. Deshalb eine
   Rückfrage, und erst danach wird neu geladen. */
{
  /* Die Rückfrage steht am Ende des Dokuments, dieses Skript aber weiter
     oben — zur Zeit, in der diese Zeilen laufen, gibt es sie also noch
     gar nicht. Deshalb wird sie erst nachgeschlagen, wenn sie gebraucht
     wird. Beim ersten Anlauf war sie hier eine Konstante, und das hieß:
     null, und die ganze Rückfrage tat nichts. */
  const hol = (id) => document.getElementById(id);
  let offen = null;
  const setzen = (q) => {
    localStorage.setItem('ft_q', q);
    location.search = '?seed=' + CFG.seed;
  };
  document.querySelectorAll('.chip[data-q]').forEach(el => {
    el.addEventListener('click', () => {
      if(el.dataset.q === 'ultra' && localStorage.getItem('ft_q') !== 'ultra'){
        offen = 'ultra';
        const w = hol('qWarn');
        if(w) w.classList.remove('hidden');
        return;
      }
      setzen(el.dataset.q);
    });
  });
  document.addEventListener('click', (e) => {
    const z = e.target && e.target.closest ? e.target.closest('#qJa, #qNein') : null;
    if(!z) return;
    if(z.id === 'qJa'){ if(offen) setzen(offen); return; }
    offen = null;
    const w = hol('qWarn');
    if(w) w.classList.add('hidden');
  });
  /* Ein alter Eintrag heißt noch 'high' und meint die Stufe, die jetzt
     die Mitte ist — sonst stünde nach dem Umbau kein Knopf auf
     ausgewählt. */
  const cur = ({ high:'mid' })[localStorage.getItem('ft_q')]
            || localStorage.getItem('ft_q') || 'mid';
  document.querySelectorAll('.chip[data-q]').forEach(
    el => el.classList.toggle('sel', el.dataset.q === cur));
}

document.querySelectorAll('.diff[data-diff]').forEach(el => {
  el.classList.toggle('sel', el.dataset.diff === diffKey);
  el.addEventListener('click', () => {
    document.querySelectorAll('.diff[data-diff]').forEach(o => o.classList.remove('sel'));
    el.classList.add('sel');
    applyDifficulty(el.dataset.diff);
  });
});

/* Ton und Musik starten bei der allerersten Berührung, egal wo.
   Ein Browser lässt vorher keinen Ton zu — das ist der früheste erlaubte
   Augenblick. Vorher hing beides am Knopf BAND ABSPIELEN, also lief im
   Vorspann und auf dem Titelbild nichts, und das Spiel fing still an. */
function tonWecken(){
  initAudio();
  if(SND.ctx && SND.ctx.state === 'suspended') SND.ctx.resume();
}
{
  const erstesMal = () => {
    tonWecken();
    musikAn();
    for(const art of ['pointerdown','keydown','touchstart'])
      removeEventListener(art, erstesMal, true);
  };
  for(const art of ['pointerdown','keydown','touchstart'])
    addEventListener(art, erstesMal, true);
}

$('bStart').addEventListener('click', () => {
  tonWecken();
  musikAn();
  zeige(scDiff);
});
$('bBackTitle').addEventListener('click', () => zeige(scTitle));
$('bPlay').addEventListener('click', () => {
  applyDifficulty(diffKey);
  zeige(scBrief);
});
scBrief.addEventListener('click', startGame);
$('bResume').addEventListener('click', resumeGame);
{
  const bm = $('bMusic');
  const zeigen = () => { bm.textContent = 'MUSIK: ' + (MUSIC.on ? 'AN' : 'AUS'); bm.classList.toggle('sel', MUSIC.on); };
  zeigen();
  bm.addEventListener('click', () => { setMusic(!MUSIC.on); zeigen(); });
}
$('bQuit').addEventListener('click', () => location.reload());
$('bNewSeed').addEventListener('click', () => { location.search = '?seed=' + (Math.random()*1e9|0); });
$('bWeiterPool').addEventListener('click', () => location.href = './poolrooms/index.html');

/* ---------- Bandwahl: dieselbe Kassette, zwei Ebenen ----------
   Ebene 1 liegt in einer eigenen Datei, weil sie eine neuere three-Fassung
   braucht und dieses Band hier schon acht Megabyte wiegt. Für den Spieler
   ist es ein Spiel: ein Eintrag, ein Titelbild, eine Auswahl. */
{
  const b0 = $('bEbene0'), sub = $('titleSub');
  /* Jedes Band schaltet das nächste frei. Wer nur Ebene 0 gesehen hat,
     soll gar nicht erst wissen, was danach kommt.
     Die Ziele nennen die Datei ausdrücklich: ein Webserver ergänzt die
     index.html von selbst, der Asset-Lader der App tut das nicht. */
  const baender = [
    { knopf: $('bEbene1'), schluessel: 'ft_ebene1', ziel: './poolrooms/index.html', vor: 'EBENE 0' },
    { knopf: $('bEbene2'), schluessel: 'ft_ebene2', ziel: './wiese/index.html',     vor: 'EBENE 1' }
  ];
  b0.addEventListener('click', () => {
    b0.classList.add('sel');
    for(const b of baender) b.knopf.classList.remove('sel');
    sub.innerHTML = 'SUBLEVEL 0 &nbsp;·&nbsp; LOST FOOTAGE';
  });
  for(const b of baender){
    if(!EBENEN_DA){
      b.knopf.style.opacity = '.35';
      b.knopf.title = 'In der Einzeldatei nicht enthalten.';
    } else if(localStorage.getItem(b.schluessel) !== '1'){
      b.knopf.style.opacity = '.45';
      b.knopf.title = 'Erst ' + b.vor + ' überstehen.';
    }
    b.knopf.addEventListener('click', () => {
      if(!EBENEN_DA){
        sub.innerHTML = 'DIE WEITEREN BÄNDER GIBT ES NUR IN DER APP &nbsp;·&nbsp; ODER IM NETZ';
        sndDenied();
        return;
      }
      if(localStorage.getItem(b.schluessel) !== '1'){
        sub.innerHTML = 'DIESES BAND IST NOCH NICHT GELESEN &nbsp;·&nbsp; ERST ' + b.vor;
        sndDenied();
        return;
      }
      initAudio();
      location.href = b.ziel;
    });
  }
}
$('bAgain').addEventListener('click', () => location.reload());
$('bAgainSeed').addEventListener('click', () => { location.search = '?seed=' + (Math.random()*1e9|0); });
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ if(S.phase === 'play') pauseGame(); }
  else tonWecken();
});

/* ---------- Ladeanzeige ---------- */
{
  const fill = $('loadfill'), btn = $('bStart');
  let done = false;
  const ready = () => {
    if(done) return;
    done = true;
    fill.style.width = '100%';
    btn.disabled = false;
    btn.textContent = '● BAND EINLEGEN';
    // Shader einmal übersetzen, damit der erste Schritt nicht ruckelt
    camera.position.copy(S.pos);
    render();
  };
  const poll = setInterval(() => {
    const total = Math.max(1, loadMgr.itemsTotal || 1);
    const p = Math.min(99, Math.round((loadMgr.itemsLoaded/total)*100));
    fill.style.width = p + '%';
    if(loadMgr.itemsTotal > 0 && loadMgr.itemsLoaded >= loadMgr.itemsTotal){ clearInterval(poll); ready(); }
  }, 120);
  setTimeout(() => { clearInterval(poll); ready(); }, 9000);   // Notausstieg
}

/* Die Musik gehört ins Menü. Während des Spiels bleibt es beim Brummen,
   Rauschen und dem, was in den Gängen unterwegs ist. */
let warImSpiel = false;
setInterval(() => {
  const imSpiel = (S.phase === 'play');
  if(warImSpiel && !imSpiel) MUSIC.gap = Math.min(MUSIC.gap, 1.4);   // zurück ins Menü: zügig wieder Musik
  warImSpiel = imSpiel;
  musicUpdate(0.12, 0, imSpiel);
}, 120);

drawHud();
frame();

/* ---------- Empfindlichkeit des Umsehens ----------
   Ein Regler im Pausenbild, über alle Bänder hinweg gemerkt. */
{
  const regler = $('empfRegler'), wert = $('empfWert');
  if(regler){
    const zeigen = () => { if(wert) wert.textContent = EMPF.toFixed(1).replace('.', ',') + '×'; };
    regler.value = Math.round(EMPF * 100);
    zeigen();
    regler.addEventListener('input', () => {
      EMPF = clamp(regler.value / 100, 0.3, 2.5);
      localStorage.setItem('ft_empf', String(EMPF));
      zeigen();
    });
    for(const art of ['pointerdown','pointermove','pointerup'])
      regler.addEventListener(art, e => e.stopPropagation());
  }
}

/* Prüfhaken für die Messung von außen — dieselbe Handhabe wie in den
   anderen Bändern, damit sich alle drei gleich testen lassen. */
window.FT = {
  stand(){ return { x:+S.pos.x.toFixed(2), z:+S.pos.z.toFixed(2), phase:S.phase,
    gier:+S.yaw.toFixed(3), gierZ:+S.yawT.toFixed(3),
    schwung:+S.swing.toFixed(3), kipp:+S.tilt.toFixed(3),
    akku:Math.round(S.battery), baender:S.tapes }; },
  blick(g,n){ S.yaw=S.yawT=g; if(n!==undefined) S.pitch=S.pitchT=n; },
  empf(){ return EMPF; },
  /* Für die Begehbarkeitsprüfung: darf der Spieler hier stehen, wie weit
     reicht die Halle, und wo liegen die Dinge, die er einsammeln muss? */
  frei(x, z){ return freeP(x, z); },
  spanne(){ return SPAN; },
  dinge(){ return items.map(i => ({ art:i.kind, x:+i.pos.x.toFixed(2), z:+i.pos.z.toFixed(2) })); },
  inseln(){ return LICHTINSELN.map(i=>({x:+i.x.toFixed(1), z:+i.z.toFixed(1), r:+i.r.toFixed(1)})); },
  setz(x,z){
    /* Auf das nächste freie Feld schnappen: sonst steht die Prüfung in
       der Wand und sieht nichts. */
    let best = null, bd = 1e9;
    for(const c of FREE){
      const cx = (c%G)*CS+CS/2, cz = ((c/G)|0)*CS+CS/2;
      const d = (cx-x)**2 + (cz-z)**2;
      if(d < bd){ bd = d; best = [cx, cz]; }
    }
    if(best){ S.pos.x = best[0]; S.pos.z = best[1]; }
  },
  /* Was liegt in der Bildmitte? Ohne das rät man beim Nachbessern an
     Flächen herum, von denen man nicht weiß, aus welchem Stoff sie sind. */
  treffer(){
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(0,0), camera);
    /* Staub und Lichtkegel sind keine Flächen — die würde der Strahl
       sonst als Erstes melden. */
    const h = r.intersectObjects(scene.children, true)
      .filter(x => x.object.isMesh && x.object.material && x.object.material.isMeshStandardMaterial);
    if(!h.length) return null;
    const o = h[0];
    const m = Array.isArray(o.object.material) ? o.object.material[0] : o.object.material;
    let name = '?';
    for(const [k,v] of Object.entries(MAT)) if(v === m) name = k;
    return { stoff:name, weg:+o.distance.toFixed(2), netz:o.object.name || o.object.type,
             normStaerke: m.normalScale ? +m.normalScale.x.toFixed(2) : null,
             umg: m.envMapIntensity, rau: m.roughness };
  },
  /* Wo stehen die Dinge? Ohne das sucht die Prüfung einen Stuhl in
     einer Halle von vierundachtzig Metern Kantenlänge. */
  sachen(art){
    const r = [];
    const nimm = (lagen, name) => {
      if(art && art !== name) return;
      for(const m of lagen) r.push({ art:name, x:+m.elements[12].toFixed(1),
        y:+m.elements[13].toFixed(2), z:+m.elements[14].toFixed(1) });
    };
    nimm(STUHL_LAGEN, 'stuhl'); nimm(TISCH_LAGEN, 'tisch');
    for(const k in NEUE_SACHEN) nimm(NEUE_SACHEN[k], k);
    return r;
  },
  /* Die Kamera so vor etwas stellen, dass sie nicht in der Wand steckt
     und freie Sicht darauf hat. */
  schau(x, z, abstand, streng){
    for(let i=0;i<64;i++){
      const a = i/64*Math.PI*2;
      for(const r of [abstand||2.0, (abstand||2.0)*1.5, (abstand||2.0)*0.7]){
        const px = x + Math.cos(a)*r, pz = z + Math.sin(a)*r;
        if(!freeP(px, pz)) continue;
        if(streng !== false && !losClear(px, pz, x, z)) continue;
        S.pos.x = px; S.pos.z = pz;
        S.yaw = S.yawT = Math.atan2(-(x-px), -(z-pz));
        S.pitch = S.pitchT = -Math.atan2(1.1, r);
        return true;
      }
    }
    return false;
  },
  schilder(){ return SCHILDER.map(v=>({x:+v.x.toFixed(2), y:+v.y.toFixed(2),
                                       z:+v.z.toFixed(2), dreh:+v.dreh.toFixed(3)})); },
  kabelOrte(){ return KABEL.map(k => ({ x:+k.p[0].x.toFixed(1), z:+k.p[0].z.toFixed(1),
                                        lang:+((KABEL_GLIED-1)*k.L).toFixed(2) })); },
  /* Die Pitfall-Saele: Lage, Stege, Insel — und ob ein Punkt im Loch
     liegt. Ohne das muesste die Pruefung die Saat nachrechnen. */
  pitfalls(){ return PITFALLS.map(p => ({ bx:p.bx, by:p.by,
                 x0:+p.x0.toFixed(2), z0:+p.z0.toFixed(2),
                 x1:+p.x1.toFixed(2), z1:+p.z1.toFixed(2),
                 L:+p.L.toFixed(2), steg:+p.steg.toFixed(2), zellen:p.zellen,
                 raster:p.raster, loecher:p.loecher.length,
                 inselX:+p.inselX.toFixed(2), inselZ:+p.inselZ.toFixed(2) })); },
  loch(x, z){ return istLoch(x, z); },
  atrium(){ return ATRIUM ? { bx:ATRIUM.bx, by:ATRIUM.by,
              x0:+ATRIUM.x0.toFixed(2), z0:+ATRIUM.z0.toFixed(2),
              x1:+ATRIUM.x1.toFixed(2), z1:+ATRIUM.z1.toFixed(2),
              kx0:+ATRIUM.kx0.toFixed(2), kz0:+ATRIUM.kz0.toFixed(2),
              kx1:+ATRIUM.kx1.toFixed(2), kz1:+ATRIUM.kz1.toFixed(2),
              tx0:+ATRIUM.tx0.toFixed(2), tx1:+ATRIUM.tx1.toFixed(2),
              tz1:+ATRIUM.tz1.toFixed(2),
              hoehe:ATRIUM_H, empore:EMP_H } : null; },
  hoehe(x, z){ return +hoeheBei(x, z).toFixed(3); },
  /* Welche Kloetze liegen hier im Weg? Ohne diese Auskunft raet man bei
     jedem Haenger herum, woran der Spieler haengen geblieben ist. */
  kloetze(x, z, r){
    const w = r === undefined ? 1.2 : r;
    return BOXES.filter(b => Math.abs(b.x-x) < b.hx + w && Math.abs(b.z-z) < b.hz + w)
      .map(b => ({ x:+b.x.toFixed(2), z:+b.z.toFixed(2),
                   hx:+b.hx.toFixed(2), hz:+b.hz.toFixed(2), nur:b.nur|0 }));
  },
  ebene(){ return EBENE; },
  /* Genau hierhin, ohne auf eine Zellenmitte zu schnappen — auf einem
     Steg von 0,95 m waere das Schnappen ein halber Saal daneben. */
  setzGenau(x, z, g, n){ S.pos.x = x; S.pos.z = z;
    if(g !== undefined) S.yaw = S.yawT = g;
    if(n !== undefined) S.pitch = S.pitchT = n; },
  fallen(){ sturz(); },
  /* Die Folge abschreiten, ohne sie in Echtzeit abzuwarten: unter
     SwiftShader dauern zehn Sekunden Spielzeit ueber zwei Minuten. */
  fallZeit(t){ S.fallT = t; S.fallTon = 9; },
  /* Fuer die Pruefung der Todesfolge: sie steht ploetzlich davor,
     und die Folge laesst sich anhalten und abschreiten. */
  toeten(){ MON.pos.set(S.pos.x - Math.sin(S.yaw)*2.5, 0, S.pos.z - Math.cos(S.yaw)*2.5); die(); },
  todZeit(t){ S.todFest = true; S.endT = t; S.todTon = 9; },
  MAT, THREE, scene, camera, POST: postMat, BAND: bandMat,
  S, IN, MUSIC, SND, MON,
};
