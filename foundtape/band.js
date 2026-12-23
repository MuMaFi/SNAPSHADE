/* ======================================================================
   FOUND TAPE — WAS ALLE EBENEN GEMEINSAM HABEN

   Drei Ebenen, ein Spiel. Früher hatte jede ihr eigenes Titelbild, ihre
   eigene Anzeige und ihren eigenen Bildfilter, und das merkte man bei
   jedem Übergang. Alles, was gleich sein muss, steht deshalb genau
   einmal, nämlich hier:

     aufnahme()     der Shader der Kamera (Linse, Lichtsaum, Farbgebung)
     wiedergabe()   der Shader des Laufwerks (Band, Korn, Zeilen)
     anzeige()      die Schrift im Sucher
     kette()        beides zusammen für die Ebenen mit dem neuen three.js
     weiterNach()   der Übergang in die nächste Ebene
     bereit()       die Ankunft dort

   Klassisches Skript, kein Modul: Ebene 0 ist selbst keins.
   ====================================================================== */
(() => {
const FTB = window.FTBand = {};
const IS_TOUCH = matchMedia('(hover: none)').matches || 'ontouchstart' in window;
/* Am Rechner lenkt die Maus. Die beiden Wischflächen lägen sonst über
   dem Bild und fingen jeden Klick darauf ab. */
document.documentElement.classList.toggle('maus', !IS_TOUCH);

/* ============ Einstellungen: einmal gewählt, überall gültig ============ */
FTB.stufe = () => {
  const q = localStorage.getItem('ft_q');
  return q === 'low' || q === 'ultra' ? q : 'mid';
};
FTB.grad = () => {
  const d = localStorage.getItem('ft_diff');
  return d === 'baby' || d === 'extreme' ? d : 'normal';
};
/* Der Farbtiefpass des Bandes, je Stufe gleich fein in allen Ebenen. */
FTB.CHROMA = { low:5, mid:7, ultra:11 };
FTB.VHS = 0.42; FTB.LINSE = 0.95; FTB.SICHT = 86;

/* ============ Der Stand der Kassette ============
   Zeitcode und Akku laufen über die Ebenen hinweg weiter. */
FTB.stand = {
  zeit: () => parseFloat(localStorage.getItem('ft_zeit')) || 0,
  akku: () => { const a = parseFloat(localStorage.getItem('ft_akku')); return isFinite(a) ? a : 100; },
  merke(zeit, akku){
    localStorage.setItem('ft_zeit', zeit.toFixed(1));
    localStorage.setItem('ft_akku', akku.toFixed(1));
  },
  neu(){ localStorage.removeItem('ft_zeit'); localStorage.removeItem('ft_akku'); },
};
/* Ton an oder aus gilt ebenfalls für das ganze Spiel. */
FTB.tonAn = () => localStorage.getItem('ft_ton') !== '0';
FTB.merkeTon = an => localStorage.setItem('ft_ton', an ? '1' : '0');
/* Wer mit der Zurück-Taste kommt, bekäme die Seite so, wie er sie
   verlassen hat: mitten im Riss. Dann lieber frisch. */
addEventListener('pageshow', e => { if(e.persisted) location.reload(); });
FTB.uhr = sek => {
  const z = n => String(n).padStart(2,'0');
  return z(Math.floor(sek/60)) + ':' + z(Math.floor(sek%60));
};

/* ============ Übergang ============
   Die Ebenen liegen in eigenen Seiten. Davon soll niemand etwas merken:
   am Ende der einen reißt die Spur, am Anfang der nächsten reißt sie
   noch immer, und dazwischen liegt der Seitenwechsel. Beide Seiten
   zeigen dafür dasselbe Bild (#spur, in band.css). */
FTB.weiterNach = (nr, ziel, text, zeit, akku) => {
  FTB.stand.merke(zeit, akku);
  localStorage.setItem('ft_ebene' + nr, '1');
  sessionStorage.setItem('ft_spur', text || '');
  const s = document.getElementById('spur');
  if(s){ s.querySelector('p').textContent = text || ''; s.classList.add('an'); }
  setTimeout(() => { location.href = ziel; }, 700);
};
/* Ruft los(), sobald die Ebene steht, und blendet die Spur aus. Der Satz
   auf dem Schirm bleibt lange genug, dass man ihn lesen kann. */
FTB.bereit = (los, fertig) => {
  const s = document.getElementById('spur');
  const text = sessionStorage.getItem('ft_spur') || '';
  s.querySelector('p').textContent = text;
  const warte = text ? 2600 : 500;
  const da = performance.now();
  const pruefe = () => {
    if(performance.now() - da < warte || !fertig()){ requestAnimationFrame(pruefe); return; }
    sessionStorage.removeItem('ft_spur');
    los();
    s.classList.remove('an');
  };
  requestAnimationFrame(pruefe);
};
/* Vollbild und Ton gibt ein Browser nur auf eine Berührung hin her. In
   Ebene 0 ist das der Tipp zum Starten; danach die nächste, die kommt. */
FTB.vollbild = async () => {
  try{
    if(IS_TOUCH && document.documentElement.requestFullscreen && !document.fullscreenElement)
      await document.documentElement.requestFullscreen({ navigationUI:'hide' });
    if(screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
  }catch(e){}
  try{ if('wakeLock' in navigator) await navigator.wakeLock.request('screen'); }catch(e){}
};
FTB.ersteBeruehrung = (fn) => {
  const arten = ['pointerdown','keydown'];
  const einmal = () => { for(const a of arten) removeEventListener(a, einmal, true); FTB.vollbild(); fn(); };
  for(const a of arten) addEventListener(a, einmal, true);
};

/* ============ Aufnahme: was die Kamera sieht ============
   o.verdeck, o.volum: nur Ebene 0 auf der obersten Stufe. */
FTB.aufnahme = o => [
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
    ...(o.verdeck ? [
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
    ...(o.volum ? [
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
      '  const int N = ' + o.volum + ';',
      '  float dt = (weit - t0) / float(N);',
      /* Ein fester Start setzt N gleichmaessige Ringe in die Luft. Mit
         einem Versatz, der pro Bildpunkt wuerfelt, werden daraus
         Koerner, und Koerner sieht man nicht. */
      '  float ver = rand(p*vec2(311.0, 577.0) + fract(uTime)*7.0);',
      '  float cosT = dot(strahl, -uLampeDir);',
      '  float ph = streuung(cosT);',
      '  float summe = 0.0;',
      '  for(int i=0;i<' + o.volum + ';i++){',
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
    ...(o.verdeck ? [
      '  float vd = verdeckung(uv);',
      '  col *= mix(vec3(1.0), vec3(0.42, 0.36, 0.31), vd * 0.80);'] : []),
    /* Die Luft kommt vor dem Lichtsaum: der Kegel ist hell, also soll
       er selbst einen Hof bekommen, so wie alles Helle einen bekommt. */
    ...(o.volum ? ['  col += luft(uv, tiefeBei(uv));'] : []),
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
].join('\n');

/* ============ Wiedergabe: was vom Band zurückkommt ============
   Alles hier unten ist der Weg vom Band zum Schirm, in der Reihenfolge,
   in der ein Laufwerk ihn geht. */
FTB.wiedergabe = o => [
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
    '  for(int i=0;i<' + o.chroma + ';i++){',
    '    float t = float(i) - ' + ((o.chroma-1)/2).toFixed(1) + ';',
    '    float w = 1.0 - abs(t)/' + (((o.chroma-1)/2)+1).toFixed(1) + ';',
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
].join('\n');

/* ============ Die Schrift im Sucher ============
   Sie wird in ein kleines Bild gezeichnet und läuft mit durch das
   Laufwerk — deshalb zittert und blutet sie wie alles andere auch.
   a: { zeit, nv, akku, puste, ausgepustet,
        balken:[[name, 0..1, knapp?]…], zeilen:[…von unten nach oben],
        pfeil: Winkel oder null, pfeilText } */
FTB.anzeige = (x, W, H, a) => {
  const klemm = v => v < 0 ? 0 : (v > 1 ? 1 : v);
  x.clearRect(0,0,W,H);
  const F = Math.round(Math.min(H*0.048, W*0.058)), PAD = Math.round(H*0.062);
  const gross = 'bold ' + F + 'px "Courier New",monospace';
  const klein = 'bold ' + Math.round(F*0.68) + 'px "Courier New",monospace';
  x.textBaseline = 'top';
  x.shadowColor = 'rgba(0,0,0,0.8)'; x.shadowBlur = Math.max(3, F*0.28);
  x.font = gross;

  /* --- oben links: Aufnahme --- */
  /* Im Menü steht links die Liste; dort bleibt nur das Datum. */
  if(!a.kurz && Math.sin(a.zeit*3.2) > 0){
    x.fillStyle = 'rgba(206,52,42,0.96)';
    x.beginPath(); x.arc(PAD+F*0.42, PAD+F*0.5, F*0.30, 0, 7); x.fill();
    x.fillStyle = 'rgba(244,242,232,0.96)';
    x.fillText('REC', PAD+F*1.05, PAD);
  }
  x.fillStyle = 'rgba(238,234,214,0.86)';
  if(!a.kurz) x.fillText(a.nv ? 'NIGHTSHOT' : 'SP', PAD, PAD + F*1.3);

  /* --- oben rechts: Datum und Zeitcode (Platz für die Pausentaste) --- */
  const sec = a.zeit + 42.7;
  const hh = String(11 + ((sec/3600)|0)).padStart(2,'0'),
        mm = String((13 + ((sec/60|0)%60))%60).padStart(2,'0'),
        ss = String(sec%60|0).padStart(2,'0'),
        ff = String(Math.floor((sec%1)*30)).padStart(2,'0');
  const rechts = PAD + Math.round(W*0.085);
  x.fillStyle = 'rgba(248,246,236,0.94)';
  const d1 = '10/17/1989', d2 = hh+':'+mm+':'+ss+':'+ff;
  x.fillText(d1, W-rechts-x.measureText(d1).width, PAD);
  x.fillText(d2, W-rechts-x.measureText(d2).width, PAD + F*1.3);

  if(a.kurz) return;                             // im Menü reicht das Datum

  /* --- unten links: Akku, Ausdauer, Balken, Zeilen --- */
  const bw = Math.round(W*0.17), bh = Math.round(F*0.60);
  const bx = PAD, by = H - PAD - bh;
  x.strokeStyle = 'rgba(232,226,200,0.8)'; x.lineWidth = 2;
  x.strokeRect(bx, by, bw, bh);
  x.fillStyle = 'rgba(232,226,200,0.8)';
  x.fillRect(bx+bw+2, by+bh*0.28, 4, bh*0.44);
  const lvl = klemm(a.akku/100);
  x.fillStyle = lvl > 0.25 ? 'rgba(230,224,196,0.9)'
              : (Math.sin(a.zeit*7) > 0 ? 'rgba(220,74,56,0.95)' : 'rgba(90,30,24,0.6)');
  x.fillRect(bx+3, by+3, Math.max(0,(bw-6)*lvl), bh-6);
  x.font = klein;
  x.fillStyle = 'rgba(226,220,192,0.8)';
  x.fillText(Math.round(a.akku) + '%', bx + bw + 12, by + bh*0.10);

  const sy = by - F*0.62;                        // Ausdauer
  x.fillStyle = 'rgba(150,142,110,0.34)'; x.fillRect(bx, sy, bw, 4);
  // Wer rennen will, aber nicht mehr kann, sieht den Balken blinken
  const leer = a.ausgepustet && Math.sin(a.zeit*14) > 0;
  x.fillStyle = leer ? 'rgba(226,90,60,0.95)'
              : (a.puste > 0.2 ? 'rgba(206,196,156,0.75)' : 'rgba(206,120,80,0.8)');
  x.fillRect(bx, sy, bw*Math.max(klemm(a.puste), leer ? 0.12 : 0), 4);

  for(const [name, wert, knapp] of (a.balken || [])){
    if(!(wert > 0.01) && !knapp) continue;
    const gy = sy - F*0.72;
    const rot = knapp && Math.sin(a.zeit*10) > 0;
    x.fillStyle = 'rgba(150,142,110,0.30)'; x.fillRect(bx, gy, bw, 5);
    x.fillStyle = rot ? 'rgba(226,90,60,0.95)' : 'rgba(228,208,132,0.9)';
    x.fillRect(bx, gy, bw*klemm(wert), 5);
    x.fillStyle = rot ? 'rgba(226,110,80,0.95)' : 'rgba(228,214,164,0.7)';
    x.fillText(name, bx + bw + 12, gy - F*0.22);
    break;                                       // Platz ist nur für einen
  }
  x.font = gross;
  x.fillStyle = 'rgba(242,236,206,0.92)';
  (a.zeilen || []).forEach((z, i) => x.fillText(z, bx, by - F*(2.6 + i*1.3)));

  /* --- oben Mitte: wohin --- */
  if(a.pfeil !== null && a.pfeil !== undefined){
    const cx = W/2, cy = PAD + F*0.95, R = F*0.8;
    x.save();
    x.translate(cx, cy);
    x.rotate(a.pfeil);
    x.fillStyle = 'rgba(228,208,132,0.78)';
    x.beginPath();
    x.moveTo(0,-R); x.lineTo(R*0.52, R*0.5); x.lineTo(0, R*0.18); x.lineTo(-R*0.52, R*0.5);
    x.closePath(); x.fill();
    x.restore();
    x.font = 'bold ' + Math.round(F*0.62) + 'px "Courier New",monospace';
    x.fillStyle = 'rgba(228,208,132,0.6)';
    x.fillText(a.pfeilText, cx - x.measureText(a.pfeilText).width/2, cy + F*0.95);
  }
};

/* ============ Die Kette für die Ebenen 1 und 2 ============
   Dieselben zwei Stufen wie in Ebene 0, davor eine dritte: das neue
   three.js liefert ein unbelichtetes Bild mit Spitzen weit über eins.
   Hier wird es erst entwickelt und liegt danach so vor, wie Ebene 0 ihr
   Bild ohnehin abliefert. Ab da ist es Zeile für Zeile derselbe Shader.

     roh -> Entwicklung -> bild -> Aufnahme -> band -> Wiedergabe -> Schirm */
FTB.kette = (T, renderer, o) => {
  const chroma = FTB.CHROMA[FTB.stufe()];
  const ziel = (typ) => new T.WebGLRenderTarget(16, 16, {
    minFilter:T.LinearFilter, magFilter:T.LinearFilter, type:typ });
  const roh = ziel(T.HalfFloatType), bild = ziel(T.UnsignedByteType), band = ziel(T.UnsignedByteType);
  bild.depthBuffer = band.depthBuffer = false;

  const hudC = document.createElement('canvas'), hudX = hudC.getContext('2d');
  hudC.width = 640; hudC.height = 360;
  let hudTex = new T.CanvasTexture(hudC);
  hudTex.minFilter = T.LinearFilter; hudTex.generateMipmaps = false;

  const U = {
    uRoh:{value:roh.texture}, tDiffuse:{value:bild.texture}, tBand:{value:band.texture},
    tHud:{value:hudTex},
    uTime:{value:0}, uGlitch:{value:0.06}, uStatic:{value:1}, uFade:{value:0},
    uRed:{value:0}, uNv:{value:0}, uVhs:{value:FTB.VHS}, uLens:{value:FTB.LINSE},
    uYellow:{value:o.gelb}, uKorn:{value:0.95}, uZeil:{value:288.0},
    uCs:{value:0.030/(chroma-1)}, uLs:{value:1.0/240.0},
    uRes:{value:new T.Vector2(16,16)}, uAus:{value:new T.Vector2(16,16)},
    uBelichtung:{value:o.belichtung}, uNass:{value:0}, uLuftNot:{value:0},
  };
  const flach = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
  const stufe = (fragment) => {
    const s = new T.Scene();
    const m = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({
      uniforms:U, vertexShader:flach, fragmentShader:fragment, depthTest:false, depthWrite:false }));
    m.frustumCulled = false; s.add(m);
    return s;
  };
  const entwickeln = stufe([
    'uniform sampler2D uRoh;',
    'uniform float uTime, uBelichtung, uNass, uLuftNot;',
    'varying vec2 vUv;',
    /* Neutrale Belichtung (Khronos PBR Neutral): Farben bleiben, was sie
       sind, nur die Spitzen werden eingefangen. */
    'vec3 neutral(vec3 c){',
    '  float x = min(c.r, min(c.g, c.b));',
    '  float ab = x < 0.08 ? x - 6.25*x*x : 0.04;',
    '  c -= ab;',
    '  float p = max(c.r, max(c.g, c.b));',
    '  if(p < 0.76) return c;',
    '  float d = 0.24, np = 1.0 - d*d/(p + d - 0.76);',
    '  c *= np/p;',
    '  return mix(c, vec3(np), 1.0 - 1.0/(0.15*(p - np) + 1.0));',
    '}',
    'void main(){',
    '  vec2 uv = vUv;',
    // Unter Wasser schiebt sich das Bild in langsamen Wellen
    '  if(uNass > 0.001){',
    '    uv.x += sin(uv.y*11.0 + uTime*1.7) * 0.0045 * uNass;',
    '    uv.y += sin(uv.x*13.0 - uTime*1.3) * 0.0035 * uNass;',
    '    uv = clamp(uv, 0.002, 0.998);',
    '  }',
    '  vec3 col = max(texture2D(uRoh, uv).rgb, 0.0);',
    '  col = mix(col, col*vec3(0.55,1.06,1.02) + vec3(0.0,0.03,0.04), uNass*0.85);',
    '  col = clamp(neutral(col*uBelichtung), 0.0, 1.0);',
    // Die Luft wird knapp: es pocht rot
    '  float puls = 0.5 + 0.5*sin(uTime*(7.0 + uLuftNot*7.5));',
    '  col = mix(col, vec3(0.16,0.004,0.004), uLuftNot*uLuftNot*0.45*puls);',
    '  col = mix(col*12.92, 1.055*pow(col, vec3(0.41666)) - 0.055, step(0.0031308, col));',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'].join('\n'));
  const aufnahme = stufe(FTB.aufnahme({ verdeck:false, volum:0 }));
  const wiedergabe = stufe(FTB.wiedergabe({ chroma }));
  const kam = new T.OrthographicCamera(-1,1,1,-1,0,1);

  return {
    U, roh,
    groesse(w, h, sicht){
      const rw = Math.max(320, Math.round(w*sicht)), rh = Math.max(200, Math.round(h*sicht));
      roh.setSize(rw, rh); bild.setSize(rw, rh); band.setSize(rw, rh);
      U.uRes.value.set(rw, rh); U.uAus.value.set(w, h);
      const W = Math.min(900, Math.max(200, Math.round(360*w/h)));
      if(W !== hudC.width){
        hudC.width = W;
        /* Eine Textur wächst nicht mit ihrem Bild mit. */
        hudTex.dispose();
        hudTex = new T.CanvasTexture(hudC);
        hudTex.minFilter = T.LinearFilter; hudTex.generateMipmaps = false;
        U.tHud.value = hudTex;
      }
    },
    anzeige(a){ FTB.anzeige(hudX, hudC.width, hudC.height, a); hudTex.needsUpdate = true; },
    zeichne(scene, camera){
      renderer.setRenderTarget(roh);  renderer.clear(); renderer.render(scene, camera);
      renderer.setRenderTarget(bild); renderer.render(entwickeln, kam);
      renderer.setRenderTarget(band); renderer.render(aufnahme, kam);
      renderer.setRenderTarget(null); renderer.render(wiedergabe, kam);
    },
  };
};

/* ============ Nachtsicht und Akku für die Ebenen 1 und 2 ============
   Dieselbe Kamera, also derselbe Knopf und derselbe Akku. Die Lampe
   läuft hier vom Netzteil der Erzählung, nicht vom Akku: Ersatz liegt in
   diesen Ebenen keiner herum, und ohne Licht käme niemand mehr weiter.
   Darum bringt man auch mindestens einen halben mit. */
FTB.nachtsicht = (T, scene, kette, melde) => {
  const drain = { baby:0.45, normal:0.62, extreme:0.85 }[FTB.grad()];
  const licht = new T.PointLight(0xcfe4ff, 0, 0, 2);
  scene.add(licht);
  const knopf = document.getElementById('bNv');
  const N = { an:false, akku:Math.max(50, FTB.stand.akku()),
    schalte(an){
      if(an && N.akku <= 0){ melde('AKKU LEER', 2.2); an = false; }
      N.an = an; knopf.classList.toggle('act', an);
    },
    schritt(dt, camera){
      if(N.an) N.akku = Math.max(0, N.akku - dt*drain);
      if(N.an && N.akku <= 0){ N.schalte(false); melde('AKKU LEER', 2.2); }
      const u = kette.U.uNv;
      u.value += ((N.an ? 1 : 0) - u.value) * Math.min(dt*6, 1);
      licht.position.copy(camera.position);
      licht.intensity = u.value * 22;
    } };
  return N;
};

/* ============ Empfindlichkeit des Umsehens ============ */
FTB.empfindlichkeit = (setze) => {
  const alle = document.querySelectorAll('.empf');
  const zeigen = v => alle.forEach(e => {
    e.querySelector('b').textContent = v.toFixed(1).replace('.', ',') + '×';
    e.querySelector('input').value = Math.round(v*100);
  });
  zeigen(Math.min(2.5, Math.max(0.3, parseFloat(localStorage.getItem('ft_empf')) || 1)));
  alle.forEach(e => {
    const regler = e.querySelector('input');
    regler.addEventListener('input', () => {
      const v = Math.min(2.5, Math.max(0.3, regler.value/100));
      localStorage.setItem('ft_empf', String(v)); setze(v); zeigen(v);
    });
    for(const art of ['pointerdown','pointermove','pointerup'])
      regler.addEventListener(art, ev => ev.stopPropagation());
  });
};

/* ============ Menüs ohne Maus ============
   Pfeiltasten wandern durch die sichtbaren Einträge, Eingabe wählt. */
addEventListener('keydown', e => {
  if(e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const bild = [...document.querySelectorAll('.screen.halb')].find(b => !b.classList.contains('hidden'));
  if(!bild) return;
  const mp = [...bild.querySelectorAll('.mp, .chip')].filter(m => !m.disabled && m.offsetParent);
  if(!mp.length) return;
  const i = mp.indexOf(document.activeElement), d = e.key === 'ArrowDown' ? 1 : -1;
  mp[i < 0 ? 0 : (i + d + mp.length) % mp.length].focus();
  e.preventDefault();
});
/* Beschriftung aller Tonschalter auf einmal */
FTB.zeigeTon = an => document.querySelectorAll('.bTon').forEach(b => {
  b.textContent = 'TON: ' + (an ? 'AN' : 'AUS'); b.classList.toggle('sel', an); });
FTB.tonSchalter = schalte => document.querySelectorAll('.bTon').forEach(b => b.addEventListener('click', schalte));
})();
