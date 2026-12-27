import { latin1 } from '../pdfa-verifica.js';
import { HEXV, WS, ahx } from './lettura.js';
/* Verifica PDF/A: glifi, codifiche e programmi dei font (CFF, Type 1, CMap) */
/* ---------- glifi e codifiche ---------- */
export const ENC = {
  std: (
    '- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - space exclam quotedbl numbersign dollar percent ' +
    'ampersand quoteright parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven ' +
    'eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z ' +
    'bracketleft backslash bracketright asciicircum underscore quoteleft a b c d e f g h i j k l m n o p q r s t u v w x y z ' +
    'braceleft bar braceright asciitilde - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - exclamdown cent ' +
    'sterling fraction yen florin section currency quotesingle quotedblleft guillemotleft guilsinglleft guilsinglright fi fl ' +
    '- endash dagger daggerdbl periodcentered - paragraph bullet quotesinglbase quotedblbase quotedblright guillemotright ' +
    'ellipsis perthousand - questiondown - grave acute circumflex tilde macron breve dotaccent dieresis - ring cedilla - ' +
    'hungarumlaut ogonek caron emdash - - - - - - - - - - - - - - - - AE - ordfeminine - - - - Lslash Oslash OE ordmasculine ' +
    '- - - - - ae - - - dotlessi - - lslash oslash oe germandbls - - - -'
  ).split(' '),
  win: (
    '- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - space exclam quotedbl numbersign dollar percent ' +
    'ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six ' +
    'seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z ' +
    'bracketleft backslash bracketright asciicircum underscore grave a b c d e f g h i j k l m n o p q r s t u v w x y z ' +
    'braceleft bar braceright asciitilde bullet Euro bullet quotesinglbase florin quotedblbase ellipsis dagger daggerdbl ' +
    'circumflex perthousand Scaron guilsinglleft OE bullet Zcaron bullet bullet quoteleft quoteright quotedblleft ' +
    'quotedblright bullet endash emdash tilde trademark scaron guilsinglright oe bullet zcaron Ydieresis space exclamdown ' +
    'cent sterling currency yen brokenbar section dieresis copyright ordfeminine guillemotleft logicalnot hyphen registered ' +
    'macron degree plusminus twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine ' +
    'guillemotright onequarter onehalf threequarters questiondown Agrave Aacute Acircumflex Atilde Adieresis Aring AE ' +
    'Ccedilla Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis Eth Ntilde Ograve Oacute Ocircumflex ' +
    'Otilde Odieresis multiply Oslash Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls agrave aacute acircumflex ' +
    'atilde adieresis aring ae ccedilla egrave eacute ecircumflex edieresis igrave iacute icircumflex idieresis eth ntilde ' +
    'ograve oacute ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex udieresis yacute thorn ydieresis'
  ).split(' '),
  mac: (
    'NUL Eth eth Lslash lslash Scaron scaron Yacute yacute HT LF Thorn thorn CR Zcaron zcaron DLE DC1 DC2 DC3 DC4 ' +
    'onehalf onequarter onesuperior threequarters threesuperior twosuperior brokenbar minus multiply RS US space exclam ' +
    'quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash ' +
    'zero one two three four five six seven eight nine colon semicolon less equal greater question at A B C D E F G H I J K L ' +
    'M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore grave a b c d e f g h i j k l m n ' +
    'o p q r s t u v w x y z braceleft bar braceright asciitilde DEL Adieresis Aring Ccedilla Eacute Ntilde Odieresis ' +
    'Udieresis aacute agrave acircumflex adieresis atilde aring ccedilla eacute egrave ecircumflex edieresis iacute igrave ' +
    'icircumflex idieresis ntilde oacute ograve ocircumflex odieresis otilde uacute ugrave ucircumflex udieresis dagger ' +
    'degree cent sterling section bullet paragraph germandbls registered copyright trademark acute dieresis notequal AE ' +
    'Oslash infinity plusminus lessequal greaterequal yen mu partialdiff summation product pi integral ordfeminine ' +
    'ordmasculine Omega ae oslash questiondown exclamdown logicalnot radical florin approxequal Delta guillemotleft ' +
    'guillemotright ellipsis nbspace Agrave Atilde Otilde OE oe endash emdash quotedblleft quotedblright quoteleft quoteright ' +
    'divide lozenge ydieresis Ydieresis fraction currency guilsinglleft guilsinglright fi fl daggerdbl periodcentered ' +
    'quotesinglbase quotedblbase perthousand Acircumflex Ecircumflex Aacute Edieresis Egrave Iacute Icircumflex Idieresis ' +
    'Igrave Oacute Ocircumflex apple Ograve Uacute Ucircumflex Ugrave dotlessi circumflex tilde macron breve dotaccent ring ' +
    'cedilla hungarumlaut ogonek caron'
  ).split(' '),
};

for (const k in ENC) ENC[k] = ENC[k].map(x => (x === '-' ? '' : x));

const AGL = new Map(
  (
    'onesuperior:b9 twosuperior:b2 threesuperior:b3 fi:fb01 fl:fb02 nbspace:a0 A:41 AE:c6 AEacute:1fc Aacute:c1 Abreve:102 ' +
    'Acircumflex:c2 Adieresis:c4 Agrave:c0 Alpha:391 Alphatonos:386 Amacron:100 Aogonek:104 Aring:c5 Aringacute:1fa Atilde:c3 ' +
    'B:42 Beta:392 C:43 Cacute:106 Ccaron:10c Ccedilla:c7 Ccircumflex:108 Cdotaccent:10a Chi:3a7 D:44 Dcaron:10e Dcroat:110 ' +
    'Delta:2206 E:45 Eacute:c9 Ebreve:114 Ecaron:11a Ecircumflex:ca Edieresis:cb Edotaccent:116 Egrave:c8 Emacron:112 Eng:14a ' +
    'Eogonek:118 Epsilon:395 Epsilontonos:388 Eta:397 Etatonos:389 Eth:d0 Euro:20ac F:46 G:47 Gamma:393 Gbreve:11e Gcaron:1e6 ' +
    'Gcircumflex:11c Gdotaccent:120 H:48 H18533:25cf H18543:25aa H18551:25ab H22073:25a1 Hbar:126 Hcircumflex:124 I:49 IJ:132 ' +
    'Iacute:cd Ibreve:12c Icircumflex:ce Idieresis:cf Idotaccent:130 Ifraktur:2111 Igrave:cc Imacron:12a Iogonek:12e Iota:399 ' +
    'Iotadieresis:3aa Iotatonos:38a Itilde:128 J:4a Jcircumflex:134 K:4b Kappa:39a L:4c Lacute:139 Lambda:39b Lcaron:13d ' +
    'Ldot:13f Lslash:141 M:4d Mu:39c N:4e Nacute:143 Ncaron:147 Ntilde:d1 Nu:39d O:4f OE:152 Oacute:d3 Obreve:14e ' +
    'Ocircumflex:d4 Odieresis:d6 Ograve:d2 Ohorn:1a0 Ohungarumlaut:150 Omacron:14c Omega:2126 Omegatonos:38f Omicron:39f ' +
    'Omicrontonos:38c Oslash:d8 Oslashacute:1fe Otilde:d5 P:50 Phi:3a6 Pi:3a0 Psi:3a8 Q:51 R:52 Racute:154 Rcaron:158 ' +
    'Rfraktur:211c Rho:3a1 S:53 SF010000:250c SF020000:2514 SF030000:2510 SF040000:2518 SF050000:253c SF060000:252c ' +
    'SF070000:2534 SF080000:251c SF090000:2524 SF100000:2500 SF110000:2502 SF190000:2561 SF200000:2562 SF210000:2556 ' +
    'SF220000:2555 SF230000:2563 SF240000:2551 SF250000:2557 SF260000:255d SF270000:255c SF280000:255b SF360000:255e ' +
    'SF370000:255f SF380000:255a SF390000:2554 SF400000:2569 SF410000:2566 SF420000:2560 SF430000:2550 SF440000:256c ' +
    'SF450000:2567 SF460000:2568 SF470000:2564 SF480000:2565 SF490000:2559 SF500000:2558 SF510000:2552 SF520000:2553 ' +
    'SF530000:256b SF540000:256a Sacute:15a Scaron:160 Scedilla:15e Scircumflex:15c Sigma:3a3 T:54 Tau:3a4 Tbar:166 ' +
    'Tcaron:164 Theta:398 Thorn:de U:55 Uacute:da Ubreve:16c Ucircumflex:db Udieresis:dc Ugrave:d9 Uhorn:1af ' +
    'Uhungarumlaut:170 Umacron:16a Uogonek:172 Upsilon:3a5 Upsilon1:3d2 Upsilondieresis:3ab Upsilontonos:38e Uring:16e ' +
    'Utilde:168 V:56 W:57 Wacute:1e82 Wcircumflex:174 Wdieresis:1e84 Wgrave:1e80 X:58 Xi:39e Y:59 Yacute:dd Ycircumflex:176 ' +
    'Ydieresis:178 Ygrave:1ef2 Z:5a Zacute:179 Zcaron:17d Zdotaccent:17b Zeta:396 a:61 aacute:e1 abreve:103 acircumflex:e2 ' +
    'acute:b4 acutecomb:301 adieresis:e4 ae:e6 aeacute:1fd agrave:e0 aleph:2135 alpha:3b1 alphatonos:3ac amacron:101 ' +
    'ampersand:26 angle:2220 angleleft:2329 angleright:232a anoteleia:387 aogonek:105 approxequal:2248 aring:e5 ' +
    'aringacute:1fb arrowboth:2194 arrowdblboth:21d4 arrowdbldown:21d3 arrowdblleft:21d0 arrowdblright:21d2 arrowdblup:21d1 ' +
    'arrowdown:2193 arrowleft:2190 arrowright:2192 arrowup:2191 arrowupdn:2195 arrowupdnbse:21a8 asciicircum:5e asciitilde:7e ' +
    'asterisk:2a asteriskmath:2217 at:40 atilde:e3 b:62 backslash:5c bar:7c beta:3b2 block:2588 braceleft:7b braceright:7d ' +
    'bracketleft:5b bracketright:5d breve:2d8 brokenbar:a6 bullet:2022 c:63 cacute:107 caron:2c7 carriagereturn:21b5 ' +
    'ccaron:10d ccedilla:e7 ccircumflex:109 cdotaccent:10b cedilla:b8 cent:a2 chi:3c7 circle:25cb circlemultiply:2297 ' +
    'circleplus:2295 circumflex:2c6 club:2663 colon:3a colonmonetary:20a1 comma:2c congruent:2245 copyright:a9 currency:a4 ' +
    'd:64 dagger:2020 daggerdbl:2021 dcaron:10f dcroat:111 degree:b0 delta:3b4 diamond:2666 dieresis:a8 dieresistonos:385 ' +
    'divide:f7 dkshade:2593 dnblock:2584 dollar:24 dong:20ab dotaccent:2d9 dotbelowcomb:323 dotlessi:131 dotmath:22c5 e:65 ' +
    'eacute:e9 ebreve:115 ecaron:11b ecircumflex:ea edieresis:eb edotaccent:117 egrave:e8 eight:38 element:2208 ellipsis:2026 ' +
    'emacron:113 emdash:2014 emptyset:2205 endash:2013 eng:14b eogonek:119 epsilon:3b5 epsilontonos:3ad equal:3d ' +
    'equivalence:2261 estimated:212e eta:3b7 etatonos:3ae eth:f0 exclam:21 exclamdbl:203c exclamdown:a1 existential:2203 f:66 ' +
    'female:2640 figuredash:2012 filledbox:25a0 filledrect:25ac five:35 fiveeighths:215d florin:192 four:34 fraction:2044 ' +
    'franc:20a3 g:67 gamma:3b3 gbreve:11f gcaron:1e7 gcircumflex:11d gdotaccent:121 germandbls:df gradient:2207 grave:60 ' +
    'gravecomb:300 greater:3e greaterequal:2265 guillemotleft:ab guillemotright:bb guilsinglleft:2039 guilsinglright:203a ' +
    'h:68 hbar:127 hcircumflex:125 heart:2665 hookabovecomb:309 house:2302 hungarumlaut:2dd hyphen:2d i:69 iacute:ed ' +
    'ibreve:12d icircumflex:ee idieresis:ef igrave:ec ij:133 imacron:12b infinity:221e integral:222b integralbt:2321 ' +
    'integraltp:2320 intersection:2229 invbullet:25d8 invcircle:25d9 invsmileface:263b iogonek:12f iota:3b9 iotadieresis:3ca ' +
    'iotadieresistonos:390 iotatonos:3af itilde:129 j:6a jcircumflex:135 k:6b kappa:3ba kgreenlandic:138 l:6c lacute:13a ' +
    'lambda:3bb lcaron:13e ldot:140 less:3c lessequal:2264 lfblock:258c lira:20a4 logicaland:2227 logicalnot:ac ' +
    'logicalor:2228 longs:17f lozenge:25ca lslash:142 ltshade:2591 m:6d macron:af male:2642 minus:2212 minute:2032 mu:b5 ' +
    'multiply:d7 musicalnote:266a musicalnotedbl:266b n:6e nacute:144 napostrophe:149 ncaron:148 nine:39 notelement:2209 ' +
    'notequal:2260 notsubset:2284 ntilde:f1 nu:3bd numbersign:23 o:6f oacute:f3 obreve:14f ocircumflex:f4 odieresis:f6 oe:153 ' +
    'ogonek:2db ograve:f2 ohorn:1a1 ohungarumlaut:151 omacron:14d omega:3c9 omega1:3d6 omegatonos:3ce omicron:3bf ' +
    'omicrontonos:3cc one:31 onedotenleader:2024 oneeighth:215b onehalf:bd onequarter:bc onethird:2153 openbullet:25e6 ' +
    'ordfeminine:aa ordmasculine:ba orthogonal:221f oslash:f8 oslashacute:1ff otilde:f5 p:70 paragraph:b6 parenleft:28 ' +
    'parenright:29 partialdiff:2202 percent:25 period:2e periodcentered:b7 perpendicular:22a5 perthousand:2030 peseta:20a7 ' +
    'phi:3c6 phi1:3d5 pi:3c0 plus:2b plusminus:b1 prescription:211e product:220f propersubset:2282 propersuperset:2283 ' +
    'proportional:221d psi:3c8 q:71 question:3f questiondown:bf quotedbl:22 quotedblbase:201e quotedblleft:201c ' +
    'quotedblright:201d quoteleft:2018 quotereversed:201b quoteright:2019 quotesinglbase:201a quotesingle:27 r:72 racute:155 ' +
    'radical:221a rcaron:159 reflexsubset:2286 reflexsuperset:2287 registered:ae revlogicalnot:2310 rho:3c1 ring:2da ' +
    'rtblock:2590 s:73 sacute:15b scaron:161 scedilla:15f scircumflex:15d second:2033 section:a7 semicolon:3b seven:37 ' +
    'seveneighths:215e shade:2592 sigma:3c3 sigma1:3c2 similar:223c six:36 slash:2f smileface:263a space:20 spade:2660 ' +
    'sterling:a3 suchthat:220b summation:2211 sun:263c t:74 tau:3c4 tbar:167 tcaron:165 therefore:2234 theta:3b8 theta1:3d1 ' +
    'thorn:fe three:33 threeeighths:215c threequarters:be tilde:2dc tildecomb:303 tonos:384 trademark:2122 triagdn:25bc ' +
    'triaglf:25c4 triagrt:25ba triagup:25b2 two:32 twodotenleader:2025 twothirds:2154 u:75 uacute:fa ubreve:16d ' +
    'ucircumflex:fb udieresis:fc ugrave:f9 uhorn:1b0 uhungarumlaut:171 umacron:16b underscore:5f underscoredbl:2017 ' +
    'union:222a universal:2200 uogonek:173 upblock:2580 upsilon:3c5 upsilondieresis:3cb upsilondieresistonos:3b0 ' +
    'upsilontonos:3cd uring:16f utilde:169 v:76 w:77 wacute:1e83 wcircumflex:175 wdieresis:1e85 weierstrass:2118 wgrave:1e81 ' +
    'x:78 xi:3be y:79 yacute:fd ycircumflex:177 ydieresis:ff yen:a5 ygrave:1ef3 z:7a zacute:17a zcaron:17e zdotaccent:17c zero:30 zeta:3b6'
  )
    .split(' ')
    .map(x => {
      const i = x.lastIndexOf(':');
      return [x.slice(0, i), parseInt(x.slice(i + 1), 16)];
    }),
);

export const STD14 = new Set([
  'Times-Roman',
  'Times-Bold',
  'Times-Italic',
  'Times-BoldItalic',
  'Helvetica',
  'Helvetica-Bold',
  'Helvetica-Oblique',
  'Helvetica-BoldOblique',
  'Courier',
  'Courier-Bold',
  'Courier-Oblique',
  'Courier-BoldOblique',
  'Symbol',
  'ZapfDingbats',
]);

export const uniOfName = n => {
  if (!n) return null;
  const base = n.split('.')[0].split('_')[0];
  if (AGL.has(base)) return AGL.get(base);
  let m = /^uni([0-9A-F]{4})$/.exec(base);
  if (m) return parseInt(m[1], 16);
  m = /^u([0-9A-F]{4,6})$/.exec(base);
  if (m) return parseInt(m[1], 16);
  return null;
};

/* ---------- programmi dei font ---------- */
export function parseTT(b) {
  try {
    if (b.length < 12) return null;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let off = 0;
    const tag0 = String.fromCharCode(b[0], b[1], b[2], b[3]);
    if (tag0 === 'ttcf') off = dv.getUint32(12);
    const nt = dv.getUint16(off + 4),
      t = {};
    for (let i = 0; i < nt; i++) {
      const r = off + 12 + i * 16;
      const tag = String.fromCharCode(b[r], b[r + 1], b[r + 2], b[r + 3]);
      t[tag] = { o: dv.getUint32(r + 8), l: dv.getUint32(r + 12) };
    }
    const tt = { t, cmaps: {} };
    if (t.head) tt.upem = dv.getUint16(t.head.o + 18) || 1000;
    tt.numGlyphs = t.maxp ? dv.getUint16(t.maxp.o + 4) : 0;
    const nh = t.hhea ? dv.getUint16(t.hhea.o + 34) : 0;
    tt.adv = g => {
      if (!t.hmtx || !nh) return null;
      const k = Math.min(g, nh - 1);
      const o = t.hmtx.o + k * 4;
      if (o + 2 > b.length) return null;
      return (dv.getUint16(o) * 1000) / (tt.upem || 1000);
    };
    if (t.cmap) {
      const co = t.cmap.o,
        n = dv.getUint16(co + 2);
      for (let i = 0; i < n; i++) {
        const pid = dv.getUint16(co + 4 + i * 8),
          eid = dv.getUint16(co + 6 + i * 8),
          so = co + dv.getUint32(co + 8 + i * 8);
        try {
          tt.cmaps[pid + ',' + eid] = readCmap(dv, so);
        } catch (e) {
          tt.cmaps[pid + ',' + eid] = new Map();
        }
      }
      tt.nCmaps = n;
    } else tt.nCmaps = 0;
    if (t.post && dv.getUint32(t.post.o) === 0x00020000) {
      try {
        const po = t.post.o,
          ng = dv.getUint16(po + 32),
          idx = [];
        for (let i = 0; i < ng; i++) idx.push(dv.getUint16(po + 34 + i * 2));
        let p = po + 34 + ng * 2;
        const extra = [];
        while (p < po + t.post.l) {
          const l = b[p];
          extra.push(latin1(b, p + 1, p + 1 + l));
          p += 1 + l;
        }
        tt.names = new Map();
        idx.forEach((k, g) => {
          const name = k < 258 ? MACGLYPHS[k] : extra[k - 258];
          if (name && !tt.names.has(name)) tt.names.set(name, g);
        });
      } catch (e) {}
    }
    if (t.loca && t.glyf && t.head) {
      const lf = dv.getInt16(t.head.o + 50);
      tt.glyphLen = g => {
        if (g >= tt.numGlyphs) return 0;
        const o = t.loca.o;
        return lf ? dv.getUint32(o + (g + 1) * 4) - dv.getUint32(o + g * 4) : (dv.getUint16(o + (g + 1) * 2) - dv.getUint16(o + g * 2)) * 2;
      };
    }
    return tt;
  } catch (e) {
    return null;
  }
}

function readCmap(dv, o) {
  const f = dv.getUint16(o),
    m = new Map();
  if (f === 0) {
    for (let c = 0; c < 256; c++) {
      const g = dv.getUint8(o + 6 + c);
      if (g) m.set(c, g);
    }
  } else if (f === 4) {
    const segX2 = dv.getUint16(o + 6),
      n = segX2 / 2;
    const eo = o + 14,
      so = eo + segX2 + 2,
      dO = so + segX2,
      ro = dO + segX2;
    for (let i = 0; i < n; i++) {
      const end = dv.getUint16(eo + i * 2),
        start = dv.getUint16(so + i * 2),
        delta = dv.getInt16(dO + i * 2),
        rOff = dv.getUint16(ro + i * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g;
        if (!rOff) g = (c + delta) & 0xffff;
        else {
          const a = ro + i * 2 + rOff + (c - start) * 2;
          g = a + 2 <= dv.byteLength ? dv.getUint16(a) : 0;
          if (g) g = (g + delta) & 0xffff;
        }
        if (g) m.set(c, g);
      }
    }
  } else if (f === 6) {
    const first = dv.getUint16(o + 6),
      cnt = dv.getUint16(o + 8);
    for (let i = 0; i < cnt; i++) {
      const g = dv.getUint16(o + 10 + i * 2);
      if (g) m.set(first + i, g);
    }
  } else if (f === 12) {
    const ng = dv.getUint32(o + 12);
    for (let i = 0; i < ng; i++) {
      const s = dv.getUint32(o + 16 + i * 12),
        e = dv.getUint32(o + 20 + i * 12),
        g0 = dv.getUint32(o + 24 + i * 12);
      for (let c = s; c <= e && c - s < 70000; c++) m.set(c, g0 + c - s);
    }
  }
  return m;
}

const MACGLYPHS = (
  '.notdef .null nonmarkingreturn space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft ' +
  'parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon ' +
  'less equal greater question at A B C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright ' +
  'asciicircum underscore grave a b c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde ' +
  'Adieresis Aring Ccedilla Eacute Ntilde Odieresis Udieresis aacute agrave acircumflex adieresis atilde aring ccedilla ' +
  'eacute egrave ecircumflex edieresis iacute igrave icircumflex idieresis ntilde oacute ograve ocircumflex odieresis ' +
  'otilde uacute ugrave ucircumflex udieresis dagger degree cent sterling section bullet paragraph germandbls registered ' +
  'copyright trademark acute dieresis notequal AE Oslash infinity plusminus lessequal greaterequal yen mu partialdiff ' +
  'summation product pi integral ordfeminine ordmasculine Omega ae oslash questiondown exclamdown logicalnot radical florin ' +
  'approxequal Delta guillemotleft guillemotright ellipsis nonbreakingspace Agrave Atilde Otilde OE oe endash emdash ' +
  'quotedblleft quotedblright quoteleft quoteright divide lozenge ydieresis Ydieresis fraction currency guilsinglleft ' +
  'guilsinglright fi fl daggerdbl periodcentered quotesinglbase quotedblbase perthousand Acircumflex Ecircumflex Aacute ' +
  'Edieresis Egrave Iacute Icircumflex Idieresis Igrave Oacute Ocircumflex apple Ograve Uacute Ucircumflex Ugrave dotlessi ' +
  'circumflex tilde macron breve dotaccent ring cedilla hungarumlaut ogonek caron Lslash lslash Scaron scaron Zcaron zcaron ' +
  'brokenbar Eth eth Yacute yacute Thorn thorn minus multiply onesuperior twosuperior threesuperior onehalf onequarter ' +
  'threequarters franc Gbreve gbreve Idotaccent Scedilla scedilla Cacute cacute Ccaron ccaron dcroat'
).split(' ');

// CFF (Type1C, CIDFontType0C, OpenType CFF)
const CFF_STD = (
  '.notdef space exclam quotedbl numbersign dollar percent ampersand quoteright parenleft parenright asterisk plus comma ' +
  'hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at A B ' +
  'C D E F G H I J K L M N O P Q R S T U V W X Y Z bracketleft backslash bracketright asciicircum underscore quoteleft a b ' +
  'c d e f g h i j k l m n o p q r s t u v w x y z braceleft bar braceright asciitilde exclamdown cent sterling fraction ' +
  'yen florin section currency quotesingle quotedblleft guillemotleft guilsinglleft guilsinglright fi fl endash dagger ' +
  'daggerdbl periodcentered paragraph bullet quotesinglbase quotedblbase quotedblright guillemotright ellipsis perthousand ' +
  'questiondown grave acute circumflex tilde macron breve dotaccent dieresis ring cedilla hungarumlaut ogonek caron emdash ' +
  'AE ordfeminine Lslash Oslash OE ordmasculine ae dotlessi lslash oslash oe germandbls onesuperior logicalnot mu trademark ' +
  'Eth onehalf plusminus Thorn onequarter divide brokenbar degree thorn threequarters twosuperior registered minus eth ' +
  'multiply threesuperior copyright Aacute Acircumflex Adieresis Agrave Aring Atilde Ccedilla Eacute Ecircumflex Edieresis ' +
  'Egrave Iacute Icircumflex Idieresis Igrave Ntilde Oacute Ocircumflex Odieresis Ograve Otilde Scaron Uacute Ucircumflex ' +
  'Udieresis Ugrave Yacute Ydieresis Zcaron aacute acircumflex adieresis agrave aring atilde ccedilla eacute ecircumflex ' +
  'edieresis egrave iacute icircumflex idieresis igrave ntilde oacute ocircumflex odieresis ograve otilde scaron uacute ' +
  'ucircumflex udieresis ugrave yacute ydieresis zcaron exclamsmall Hungarumlautsmall dollaroldstyle dollarsuperior ' +
  'ampersandsmall Acutesmall parenleftsuperior parenrightsuperior twodotenleader onedotenleader zerooldstyle oneoldstyle ' +
  'twooldstyle threeoldstyle fouroldstyle fiveoldstyle sixoldstyle sevenoldstyle eightoldstyle nineoldstyle commasuperior ' +
  'threequartersemdash periodsuperior questionsmall asuperior bsuperior centsuperior dsuperior esuperior isuperior ' +
  'lsuperior msuperior nsuperior osuperior rsuperior ssuperior tsuperior ff ffi ffl parenleftinferior parenrightinferior ' +
  'Circumflexsmall hyphensuperior Gravesmall Asmall Bsmall Csmall Dsmall Esmall Fsmall Gsmall Hsmall Ismall Jsmall Ksmall ' +
  'Lsmall Msmall Nsmall Osmall Psmall Qsmall Rsmall Ssmall Tsmall Usmall Vsmall Wsmall Xsmall Ysmall Zsmall colonmonetary ' +
  'onefitted rupiah Tildesmall exclamdownsmall centoldstyle Lslashsmall Scaronsmall Zcaronsmall Dieresissmall Brevesmall ' +
  'Caronsmall Gravesmall Macronsmall figuredash hypheninferior Ogoneksmall Ringsmall Cedillasmall questiondownsmall ' +
  'oneeighth threeeighths fiveeighths seveneighths onethird twothirds zerosuperior foursuperior fivesuperior sixsuperior ' +
  'sevensuperior eightsuperior ninesuperior zeroinferior oneinferior twoinferior threeinferior fourinferior fiveinferior ' +
  'sixinferior seveninferior eightinferior nineinferior centinferior dollarinferior periodinferior commainferior ' +
  'Agravesmall Aacutesmall Acircumflexsmall Atildesmall Adieresissmall Aringsmall AEsmall Ccedillasmall Egravesmall ' +
  'Eacutesmall Ecircumflexsmall Edieresissmall Igravesmall Iacutesmall Icircumflexsmall Idieresissmall Ethsmall Ntildesmall ' +
  'Ogravesmall Oacutesmall Ocircumflexsmall Otildesmall Odieresissmall OEsmall Oslashsmall Ugravesmall Uacutesmall ' +
  'Ucircumflexsmall Udieresissmall Yacutesmall Thornsmall Ydieresissmall 001.000 001.001 001.002 001.003 Black Bold Book ' +
  'Light Medium Regular Roman Semibold'
).split(' ');

export function parseCFF(b) {
  try {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let p = b[2];
    const index = () => {
      const cnt = dv.getUint16(p);
      if (!cnt) {
        p += 2;
        return [];
      }
      const os = b[p + 2],
        base = p + 3 + (cnt + 1) * os - 1;
      const off = i => {
        let v = 0;
        for (let k = 0; k < os; k++) v = v * 256 + b[p + 3 + i * os + k];
        return v;
      };
      const items = [];
      for (let i = 0; i < cnt; i++) items.push(b.subarray(base + off(i), base + off(i + 1)));
      p = base + off(cnt);
      return items;
    };
    const names = index(),
      tops = index(),
      strings = index(),
      gsubrs = index();
    const sid = i => (i < CFF_STD.length ? CFF_STD[i] : strings[i - CFF_STD.length] ? latin1(strings[i - CFF_STD.length]) : null);
    const dict = d => {
      const out = {};
      let ops = [];
      for (let i = 0; i < d.length;) {
        const c = d[i];
        if (c <= 21) {
          let k = c;
          i++;
          if (c === 12) {
            k = 1200 + d[i++];
          }
          out[k] = ops;
          ops = [];
        } else if (c === 28) {
          ops.push(dv.getInt16(d.byteOffset - b.byteOffset + i + 1));
          i += 3;
        } else if (c === 29) {
          ops.push(dv.getInt32(d.byteOffset - b.byteOffset + i + 1));
          i += 5;
        } else if (c === 30) {
          let s = '';
          i++;
          for (;;) {
            const x = d[i++],
              hi = x >> 4,
              lo = x & 15;
            const m = n => (n < 10 ? n : n === 10 ? '.' : n === 11 ? 'E' : n === 12 ? 'E-' : n === 14 ? '-' : '');
            if (hi === 15) break;
            s += m(hi);
            if (lo === 15) break;
            s += m(lo);
          }
          ops.push(parseFloat(s));
        } else if (c >= 32 && c <= 246) {
          ops.push(c - 139);
          i++;
        } else if (c >= 247 && c <= 250) {
          ops.push((c - 247) * 256 + d[i + 1] + 108);
          i += 2;
        } else if (c >= 251 && c <= 254) {
          ops.push(-(c - 251) * 256 - d[i + 1] - 108);
          i += 2;
        } else i++;
      }
      return out;
    };
    const top = dict(tops[0] || new Uint8Array(0));
    const fm = top[1207] || [0.001];
    p = top[17][0];
    const cs = index();
    const n = cs.length;
    const cid = !!top[1230];
    // charset
    const glyphNames = new Array(n);
    const cids = new Array(n);
    glyphNames[0] = '.notdef';
    cids[0] = 0;
    const co = top[15] ? top[15][0] : 0;
    if (co > 2) {
      const f = b[co];
      let q = co + 1,
        g = 1;
      if (f === 0) {
        for (; g < n; g++, q += 2) {
          const v = dv.getUint16(q);
          cids[g] = v;
          glyphNames[g] = cid ? null : sid(v);
        }
      } else {
        while (g < n) {
          const first = dv.getUint16(q),
            left = f === 1 ? b[q + 2] : dv.getUint16(q + 2);
          q += f === 1 ? 3 : 4;
          for (let k = 0; k <= left && g < n; k++, g++) {
            cids[g] = first + k;
            glyphNames[g] = cid ? null : sid(first + k);
          }
        }
      }
    } else if (!cid) {
      for (let g = 1; g < n; g++) glyphNames[g] = CFF_STD[g];
    }
    // private: larghezze di default e nominali (per i CID: un dizionario per ogni FD)
    const privOf = d => {
      const pr = d[18];
      if (!pr) return { dw: 0, nw: 0 };
      const pd = dict(b.subarray(pr[1], pr[1] + pr[0]));
      return { dw: pd[20] ? pd[20][0] : 0, nw: pd[21] ? pd[21][0] : 0 };
    };
    let fdPriv = [privOf(top)],
      fdSel = null,
      fdm = [fm];
    if (cid && top[1236]) {
      p = top[1236][0];
      const fds = index().map(dict);
      fdPriv = fds.map(privOf);
      fdm = fds.map(f => f[1207] || null);
      if (top[1237]) {
        const so = top[1237][0],
          f = b[so];
        fdSel = new Uint8Array(n);
        if (f === 0) for (let g = 0; g < n; g++) fdSel[g] = b[so + 1 + g];
        else if (f === 3) {
          const nr = dv.getUint16(so + 1);
          for (let r = 0; r < nr; r++) {
            const first = dv.getUint16(so + 3 + r * 3),
              fd = b[so + 5 + r * 3],
              next = dv.getUint16(so + 3 + (r + 1) * 3);
            for (let g = first; g < next && g < n; g++) fdSel[g] = fd;
          }
        }
      }
    }
    const width = g => {
      const s = cs[g];
      if (!s) return null;
      const pv = fdPriv[fdSel ? fdSel[g] : 0] || fdPriv[0];
      const stack = [];
      for (let i = 0; i < s.length;) {
        const c = s[i];
        if (c === 28) {
          stack.push(((s[i + 1] << 24) >> 16) | s[i + 2]);
          i += 3;
        } else if (c >= 32 && c <= 246) {
          stack.push(c - 139);
          i++;
        } else if (c >= 247 && c <= 250) {
          stack.push((c - 247) * 256 + s[i + 1] + 108);
          i += 2;
        } else if (c >= 251 && c <= 254) {
          stack.push(-(c - 251) * 256 - s[i + 1] - 108);
          i += 2;
        } else if (c === 255) {
          stack.push(((s[i + 1] << 24) | (s[i + 2] << 16) | (s[i + 3] << 8) | s[i + 4]) / 65536);
          i += 5;
        } else {
          let has = false;
          if ([1, 3, 18, 23, 19, 20].includes(c)) has = stack.length % 2 === 1;
          else if (c === 21) has = stack.length === 3;
          else if (c === 4 || c === 22) has = stack.length === 2;
          else if (c === 14) has = stack.length === 1 || stack.length === 5;
          else return pv.dw;
          return has ? pv.nw + stack[0] : pv.dw;
        }
      }
      return pv.dw;
    };
    const scale = g => {
      const m = (fdSel && fdm[fdSel[g]]) || fm;
      return (m && m[0] ? m[0] : 0.001) * 1000 * (fdSel && fdm[fdSel[g]] && fm ? fm[0] / 0.001 : 1);
    };
    const nameToGid = new Map();
    glyphNames.forEach((nm, g) => {
      if (nm && !nameToGid.has(nm)) nameToGid.set(nm, g);
    });
    const cidToGid = new Map();
    if (cid) cids.forEach((c, g) => cidToGid.set(c, g));
    // codifica interna (font non CID)
    let enc = null;
    if (!cid && top[16] && top[16][0] > 1) {
      try {
        const eo = top[16][0],
          f = b[eo] & 0x7f;
        enc = new Map();
        if (f === 0) {
          const nc = b[eo + 1];
          for (let i = 0; i < nc; i++) enc.set(b[eo + 2 + i], i + 1);
        } else {
          const nr = b[eo + 1];
          let g = 1;
          for (let r = 0; r < nr; r++) {
            const first = b[eo + 2 + r * 2],
              left = b[eo + 3 + r * 2];
            for (let k = 0; k <= left; k++) enc.set(first + k, g++);
          }
        }
      } catch (e) {
        enc = null;
      }
    } else if (!cid && top[16] && top[16][0] === 0) {
      enc = new Map();
      ENC.std.forEach((nm, c) => {
        if (nm && nameToGid.has(nm)) enc.set(c, nameToGid.get(nm));
      });
    }
    return {
      kind: 'cff',
      cid,
      n,
      glyphNames,
      nameToGid,
      cidToGid,
      width: g => {
        const w = width(g);
        return w == null ? null : w * scale(g);
      },
      enc,
      fontName: names[0] ? latin1(names[0]) : '',
    };
  } catch (e) {
    return null;
  }
}

// Type 1 (FontFile): parte in chiaro + parte cifrata (eexec)
export function parseT1(b, l1, l2) {
  try {
    let clearEnd = l1 && l1 < b.length ? l1 : -1;
    const txt = latin1(b, 0, Math.min(b.length, clearEnd > 0 ? clearEnd : b.length));
    if (clearEnd < 0) {
      const k = txt.indexOf('eexec');
      clearEnd = k >= 0 ? k + 5 : b.length;
      while (WS[b[clearEnd]]) clearEnd++;
    }
    const clear = latin1(b, 0, clearEnd);
    let enc = null;
    if (/\/Encoding\s+StandardEncoding/.test(clear)) enc = 'std';
    else {
      const re = /dup\s+(\d+)\s*\/([^\s\/\[\]{}()<>]+)\s+put/g;
      let m;
      while ((m = re.exec(clear))) {
        (enc ||= new Map()).set(+m[1], m[2]);
      }
    }
    const fmm = /\/FontMatrix\s*\[\s*([-\d.eE]+)/.exec(clear);
    const fm = fmm ? parseFloat(fmm[1]) : 0.001;
    let e = b.subarray(clearEnd, l2 ? Math.min(b.length, clearEnd + l2) : b.length);
    // binario o esadecimale?
    const isHex = e.length >= 4 && [...e.subarray(0, 4)].every(c => HEXV[c] >= 0);
    if (isHex) e = ahx(e);
    let r = 55665;
    const dec = new Uint8Array(e.length);
    for (let i = 0; i < e.length; i++) {
      const c = e[i];
      dec[i] = c ^ (r >> 8);
      r = ((c + r) * 52845 + 22719) & 0xffff;
    }
    const ds = latin1(dec);
    const liv = /\/lenIV\s+(\d+)/.exec(ds);
    const lenIV = liv ? +liv[1] : 4;
    const csi = ds.indexOf('/CharStrings');
    if (csi < 0) return { kind: 't1', names: new Set(), widths: new Map(), enc, fm };
    const names = new Set(),
      widths = new Map();
    const re2 = /\/([^\s\/\[\]{}()<>]+)\s+(\d+)\s+(RD|-\|)\s/g;
    re2.lastIndex = csi;
    let m;
    while ((m = re2.exec(ds))) {
      const nm = m[1],
        len = +m[2],
        st = m.index + m[0].length;
      names.add(nm);
      // la larghezza dall'operatore hsbw / sbw
      let rr = 4330;
      const cs = dec.subarray(st, st + len),
        cd = new Uint8Array(cs.length);
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        cd[i] = c ^ (rr >> 8);
        rr = ((c + rr) * 52845 + 22719) & 0xffff;
      }
      const s = cd.subarray(lenIV),
        stack = [];
      for (let i = 0; i < s.length;) {
        const v = s[i];
        if (v >= 32 && v <= 246) {
          stack.push(v - 139);
          i++;
        } else if (v >= 247 && v <= 250) {
          stack.push((v - 247) * 256 + s[i + 1] + 108);
          i += 2;
        } else if (v >= 251 && v <= 254) {
          stack.push(-(v - 251) * 256 - s[i + 1] - 108);
          i += 2;
        } else if (v === 255) {
          stack.push((s[i + 1] << 24) | (s[i + 2] << 16) | (s[i + 3] << 8) | s[i + 4]);
          i += 5;
        } else if (v === 13) {
          widths.set(nm, stack[1] * fm * 1000);
          break;
        } else if (v === 12 && s[i + 1] === 7) {
          widths.set(nm, stack[2] * fm * 1000);
          break;
        } else if (v === 12 && s[i + 1] === 12) {
          const y = stack.pop(),
            x = stack.pop();
          stack.push(x / y);
          i += 2;
        } else break;
      }
      re2.lastIndex = st + len;
    }
    return { kind: 't1', names, widths, enc, fm };
  } catch (e) {
    return null;
  }
}

/* ---------- CMap ---------- */
export function parseCMap(bytes) {
  const s = latin1(bytes);
  const out = { ranges: [], cid: [], uni: new Map(), wmode: null, usecmap: null, name: null, reg: null, ord: null, sup: null };
  let m = /\/WMode\s+(\d+)\s+def/.exec(s);
  if (m) out.wmode = +m[1];
  m = /\/([^\s\/]+)\s+usecmap/.exec(s);
  if (m) out.usecmap = m[1];
  m = /\/CMapName\s+\/([^\s\/]+)\s+def/.exec(s);
  if (m) out.name = m[1];
  m = /\/Registry\s*\(([^)]*)\)/.exec(s);
  if (m) out.reg = m[1];
  m = /\/Ordering\s*\(([^)]*)\)/.exec(s);
  if (m) out.ord = m[1];
  m = /\/Supplement\s+(\d+)/.exec(s);
  if (m) out.sup = +m[1];
  const hexs = t => [...t.matchAll(/<([0-9a-fA-F\s]*)>/g)].map(x => x[1].replace(/\s/g, ''));
  for (const blk of s.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) {
    const h = hexs(blk[1]);
    for (let i = 0; i + 1 < h.length; i += 2) out.ranges.push({ len: h[i].length / 2, lo: parseInt(h[i] || '0', 16), hi: parseInt(h[i + 1] || '0', 16) });
  }
  for (const blk of s.matchAll(/begincidrange([\s\S]*?)endcidrange/g)) {
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\d+)/g;
    let x;
    while ((x = re.exec(blk[1]))) out.cid.push([parseInt(x[1], 16), parseInt(x[2], 16), +x[3]]);
  }
  for (const blk of s.matchAll(/begincidchar([\s\S]*?)endcidchar/g)) {
    const re = /<([0-9a-fA-F]+)>\s*(\d+)/g;
    let x;
    while ((x = re.exec(blk[1]))) out.cid.push([parseInt(x[1], 16), parseInt(x[1], 16), +x[2]]);
  }
  // ToUnicode
  const u16 = h => {
    const cps = [];
    for (let i = 0; i + 4 <= h.length; i += 4) cps.push(parseInt(h.substr(i, 4), 16));
    let r = '';
    try {
      r = String.fromCharCode(...cps);
    } catch (e) {}
    return r;
  };
  for (const blk of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    const re = /<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]*)>|\/[^\s<>\/]+)/g;
    let x;
    while ((x = re.exec(blk[1])))
      out.uni.set(parseInt(x[1], 16), x[3] != null ? u16(x[3]) : uniOfName(x[2].slice(1)) != null ? String.fromCodePoint(uniOfName(x[2].slice(1))) : '');
  }
  for (const blk of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const re = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]*)>|\[([^\]]*)\])/g;
    let x;
    while ((x = re.exec(blk[1]))) {
      const lo = parseInt(x[1], 16),
        hi = parseInt(x[2], 16);
      if (hi - lo > 65535) continue;
      if (x[4] != null) {
        const base = x[4];
        for (let c = lo; c <= hi; c++) {
          const v = (parseInt(base.slice(-4) || '0', 16) + (c - lo)) & 0xffff;
          out.uni.set(c, u16(base.slice(0, -4) + v.toString(16).padStart(4, '0')));
        }
      } else {
        const arr = hexs(x[5]);
        arr.forEach((h, k) => out.uni.set(lo + k, u16(h)));
      }
    }
  }
  return out;
}

const CJK = {
  GB: 'GB1',
  CNS: 'CNS1',
  B5: 'CNS1',
  ETen: 'CNS1',
  HKscs: 'CNS1',
  UniCNS: 'CNS1',
  KSC: 'Korea1',
  UniKS: 'Korea1',
  UniGB: 'GB1',
  UniJIS: 'Japan1',
  RKSJ: 'Japan1',
  EUC: 'Japan1',
  '83pv': 'Japan1',
  '90': 'Japan1',
  Add: 'Japan1',
  Ext: 'Japan1',
  H: 'Japan1',
  V: 'Japan1',
};

export const PREDEF_CMAPS = new Set(
  (
    'Identity-H Identity-V GB-EUC-H GB-EUC-V GBpc-EUC-H GBpc-EUC-V GBK-EUC-H GBK-EUC-V GBKp-EUC-H GBKp-EUC-V GBK2K-H ' +
    'GBK2K-V UniGB-UCS2-H UniGB-UCS2-V UniGB-UTF16-H UniGB-UTF16-V B5pc-H B5pc-V HKscs-B5-H HKscs-B5-V ETen-B5-H ETen-B5-V ' +
    'ETenms-B5-H ETenms-B5-V CNS-EUC-H CNS-EUC-V UniCNS-UCS2-H UniCNS-UCS2-V UniCNS-UTF16-H UniCNS-UTF16-V 83pv-RKSJ-H ' +
    '90ms-RKSJ-H 90ms-RKSJ-V 90msp-RKSJ-H 90msp-RKSJ-V 90pv-RKSJ-H Add-RKSJ-H Add-RKSJ-V EUC-H EUC-V Ext-RKSJ-H Ext-RKSJ-V H ' +
    'V UniJIS-UCS2-H UniJIS-UCS2-V UniJIS-UCS2-HW-H UniJIS-UCS2-HW-V UniJIS-UTF16-H UniJIS-UTF16-V KSC-EUC-H KSC-EUC-V ' +
    'KSCms-UHC-H KSCms-UHC-V KSCms-UHC-HW-H KSCms-UHC-HW-V KSCpc-EUC-H UniKS-UCS2-H UniKS-UCS2-V UniKS-UTF16-H UniKS-UTF16-V'
  ).split(' '),
);

// spazi dei codici delle CMap predefinite (servono per dividere il testo in codici)
export function predefRanges(name) {
  if (!name) return null;
  const R1 = (lo, hi) => ({ len: 1, lo, hi }),
    R2 = (lo, hi) => ({ len: 2, lo, hi }),
    R4 = (lo, hi) => ({ len: 4, lo, hi });
  if (/^Identity-|UCS2/.test(name)) return [R2(0, 0xffff)];
  if (/UTF16/.test(name)) return [R2(0, 0xd7ff), R4(0xd800dc00, 0xdbffdfff), R2(0xe000, 0xffff)];
  if (/^KSCms-UHC/.test(name)) return [R1(0, 0x80), R2(0x8141, 0xfefe)];
  if (/^(KSC|KSCpc)-EUC|^GB-EUC|^GBpc-EUC/.test(name)) return [R1(0, 0x80), R2(0xa1a1, 0xfefe)];
  if (/^GBK2K/.test(name)) return [R1(0, 0x80), R2(0x8140, 0xfefe), R4(0x81308130, 0xfe39fe39)];
  if (/^GBKp?-EUC/.test(name)) return [R1(0, 0x80), R2(0x8140, 0xfefe)];
  if (/^(B5pc|ETen-B5|ETenms-B5|HKscs-B5)/.test(name)) return [R1(0, 0x80), R1(0xa0, 0xa0), R1(0xfd, 0xff), R2(0x8140, 0xfefe)];
  if (/^CNS-EUC/.test(name)) return [R1(0, 0x80), R2(0xa1a1, 0xfefe), R4(0x8ea1a1a1, 0x8ea2fefe)];
  if (/RKSJ/.test(name)) return [R1(0, 0x80), R1(0xa0, 0xdf), R2(0x8140, 0x9ffc), R2(0xe040, 0xfcfc)];
  if (/^EUC-/.test(name)) return [R1(0, 0x80), R2(0x8ea0, 0x8edf), R2(0xa1a1, 0xfefe)];
  if (/^(H|V)$/.test(name)) return [R2(0x2121, 0x7e7e)];
  return null;
}

export const cmapOrdering = name => {
  if (/^Uni(GB)/.test(name) || /^GB/.test(name)) return 'GB1';
  if (/^(UniCNS|CNS|B5|ETen|HKscs)/.test(name)) return 'CNS1';
  if (/^(UniKS|KSC)/.test(name)) return 'Korea1';
  if (/^(UniJIS|83pv|90|Add|Ext|EUC|H$|V$)/.test(name)) return 'Japan1';
  return null;
};
