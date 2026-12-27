import { latin1 } from '../pdfa-verifica.js';
import { kidsEl, parseXML, qn, textOf } from './documento.js';
/* Verifica PDF/A: metadati XMP (schemi predefiniti, proprietà e tipi, lettura) */
/* ---------- schemi XMP predefiniti (XMP 2004/2005, ISO 19005) ---------- */
export const NS = {
  dc: 'http://purl.org/dc/elements/1.1/',
  xmp: 'http://ns.adobe.com/xap/1.0/',
  xmpRights: 'http://ns.adobe.com/xap/1.0/rights/',
  xmpMM: 'http://ns.adobe.com/xap/1.0/mm/',
  xmpBJ: 'http://ns.adobe.com/xap/1.0/bj/',
  xmpTPg: 'http://ns.adobe.com/xap/1.0/t/pg/',
  xmpDM: 'http://ns.adobe.com/xmp/1.0/DynamicMedia/',
  pdf: 'http://ns.adobe.com/pdf/1.3/',
  photoshop: 'http://ns.adobe.com/photoshop/1.0/',
  crs: 'http://ns.adobe.com/camera-raw-settings/1.0/',
  tiff: 'http://ns.adobe.com/tiff/1.0/',
  exif: 'http://ns.adobe.com/exif/1.0/',
  aux: 'http://ns.adobe.com/exif/1.0/aux/',
  pdfaid: 'http://www.aiim.org/pdfa/ns/id/',
  pdfaExtension: 'http://www.aiim.org/pdfa/ns/extension/',
  pdfaSchema: 'http://www.aiim.org/pdfa/ns/schema#',
  pdfaProperty: 'http://www.aiim.org/pdfa/ns/property#',
  pdfaType: 'http://www.aiim.org/pdfa/ns/type#',
  pdfaField: 'http://www.aiim.org/pdfa/ns/field#',
  xmpidq: 'http://ns.adobe.com/xmp/Identifier/qual/1.0/',
  xmpG: 'http://ns.adobe.com/xap/1.0/g/',
  xmpGImg: 'http://ns.adobe.com/xap/1.0/g/img/',
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  xml: 'http://www.w3.org/XML/1998/namespace',
};

// proprietà e tipo di valore: XMP 2004 per PDF/A-1, XMP 2005 per PDF/A-2 e -3
const SCH = {
  dc:
    'contributor=Bag Text coverage=Text creator=Seq Text date=Seq Date description=LangAlt format=Text identifier=Text ' +
    'language=Bag Text publisher=Bag Text relation=Bag Text rights=LangAlt source=Text subject=Bag Text title=LangAlt type=Bag Text',
  xmp: 'Advisory=Bag Text BaseURL=Text CreateDate=Date CreatorTool=Text Identifier=Bag Text MetadataDate=Date ModifyDate=Date Nickname=Text Thumbnails=Alt Struct',
  xmp5: 'Label=Text Rating=Real',
  xmpRights: 'Certificate=Text Marked=Boolean Owner=Bag Text UsageTerms=LangAlt WebStatement=Text',
  xmpMM:
    'DerivedFrom=Struct DocumentID=Text History=Seq Struct InstanceID=Text LastURL=Text ManagedFrom=Struct Manager=Text ' +
    'ManageTo=Text ManageUI=Text ManagerVariant=Text RenditionClass=Text RenditionOf=Struct RenditionParams=Text ' +
    'SaveID=Integer VersionID=Text Versions=Seq Struct',
  xmpBJ: 'JobRef=Bag Struct',
  xmpTPg: 'MaxPageSize=Struct NPages=Integer',
  xmpTPg5: 'Fonts=Bag Struct Colorants=Seq Struct PlateNames=Seq Text',
  pdf: 'Keywords=Text PDFVersion=Text Producer=Text',
  pdf5: 'Trapped=Text',
  photoshop:
    'AuthorsPosition=Text CaptionWriter=Text Category=Text City=Text Country=Text Credit=Text DateCreated=Date ' +
    'Headline=Text Instructions=Text Source=Text State=Text SupplementalCategories=Text TransmissionReference=Text Urgency=Integer',
  photoshop5: 'SupplementalCategories=Bag Text ColorMode=Integer ICCProfile=Text History=Text',
  tiff:
    'ImageWidth=Integer ImageLength=Integer BitsPerSample=Seq Integer Compression=Integer ' +
    'PhotometricInterpretation=Integer Orientation=Integer SamplesPerPixel=Integer PlanarConfiguration=Integer ' +
    'YCbCrSubSampling=Seq Integer YCbCrPositioning=Integer XResolution=Rational YResolution=Rational ResolutionUnit=Integer ' +
    'TransferFunction=Seq Integer WhitePoint=Seq Rational PrimaryChromaticities=Seq Rational YCbCrCoefficients=Seq Rational ' +
    'ReferenceBlackWhite=Seq Rational DateTime=Date ImageDescription=LangAlt Make=Text Model=Text Software=Text Artist=Text Copyright=LangAlt',
  tiff5: 'NativeDigest=Text',
  exif:
    'ExifVersion=Text FlashpixVersion=Text ColorSpace=Integer ComponentsConfiguration=Seq Integer ' +
    'CompressedBitsPerPixel=Rational PixelXDimension=Integer PixelYDimension=Integer MakerNote=Text UserComment=LangAlt ' +
    'RelatedSoundFile=Text DateTimeOriginal=Date DateTimeDigitized=Date ExposureTime=Rational FNumber=Rational ' +
    'ExposureProgram=Integer SpectralSensitivity=Text ISOSpeedRatings=Seq Integer OECF=Struct ShutterSpeedValue=Rational ' +
    'ApertureValue=Rational BrightnessValue=Rational ExposureBiasValue=Rational MaxApertureValue=Rational ' +
    'SubjectDistance=Rational MeteringMode=Integer LightSource=Integer Flash=Struct FocalLength=Rational SubjectArea=Seq ' +
    'Integer FlashEnergy=Rational SpatialFrequencyResponse=Struct FocalPlaneXResolution=Rational ' +
    'FocalPlaneYResolution=Rational FocalPlaneResolutionUnit=Integer SubjectLocation=Seq Integer ExposureIndex=Rational ' +
    'SensingMethod=Integer FileSource=Integer SceneType=Integer CFAPattern=Struct CustomRendered=Integer ExposureMode=Integer ' +
    'WhiteBalance=Integer DigitalZoomRatio=Rational FocalLengthIn35mmFilm=Integer SceneCaptureType=Integer ' +
    'GainControl=Integer Contrast=Integer Saturation=Integer Sharpness=Integer DeviceSettingDescription=Struct ' +
    'SubjectDistanceRange=Integer ImageUniqueID=Text GPSVersionID=Text GPSLatitude=GPS GPSLongitude=GPS ' +
    'GPSAltitudeRef=Integer GPSAltitude=Rational GPSTimeStamp=Date GPSSatellites=Text GPSStatus=Text GPSMeasureMode=Integer ' +
    'GPSDOP=Rational GPSSpeedRef=Text GPSSpeed=Rational GPSTrackRef=Text GPSTrack=Rational GPSImgDirectionRef=Text ' +
    'GPSImgDirection=Rational GPSMapDatum=Text GPSDestLatitude=GPS GPSDestLongitude=GPS GPSDestBearingRef=Text ' +
    'GPSDestBearing=Rational GPSDestDistanceRef=Text GPSDestDistance=Rational GPSProcessingMethod=Text ' +
    'GPSAreaInformation=Text GPSDifferential=Integer',
  exif5: 'NativeDigest=Text',
  aux5: 'Lens=Text SerialNumber=Text',
  crs5:
    'AutoBrightness=Boolean AutoContrast=Boolean AutoExposure=Boolean AutoShadows=Boolean BlueHue=Integer ' +
    'BlueSaturation=Integer Brightness=Integer CameraProfile=Text ChromaticAberrationB=Integer ChromaticAberrationR=Integer ' +
    'ColorNoiseReduction=Integer Contrast=Integer CropTop=Real CropLeft=Real CropBottom=Real CropRight=Real CropAngle=Real ' +
    'CropWidth=Real CropHeight=Real CropUnits=Integer Exposure=Real GreenHue=Integer GreenSaturation=Integer HasCrop=Boolean ' +
    'HasSettings=Boolean LuminanceSmoothing=Integer RawFileName=Text RedHue=Integer RedSaturation=Integer Saturation=Integer ' +
    'Shadows=Integer ShadowTint=Integer Sharpness=Integer Temperature=Integer Tint=Integer ToneCurve=Seq Text ' +
    'ToneCurveName=Text Version=Text VignetteAmount=Integer VignetteMidpoint=Integer WhiteBalance=Text',
  xmpDM5:
    'absPeakAudioFilePath=Text album=Text altTapeName=Text altTimecode=Struct artist=Text audioModDate=Date ' +
    'audioSampleRate=Integer audioSampleType=Text audioChannelType=Text audioCompressor=Text beatSpliceParams=Struct ' +
    'composer=Text contributedMedia=Bag Struct copyright=Text duration=Struct engineer=Text fileDataRate=Rational genre=Text ' +
    'instrument=Text introTime=Struct key=Text logComment=Text loop=Boolean numberOfBeats=Real markers=Seq Struct ' +
    'metadataModDate=Date outCue=Struct projectRef=Struct pullDown=Text relativePeakAudioFilePath=Text ' +
    'relativeTimestamp=Struct releaseDate=Date resampleParams=Struct scaleType=Text scene=Text shotDate=Date ' +
    'shotLocation=Text shotName=Text speakerPlacement=Text startTimecode=Struct stretchMode=Text tapeName=Text tempo=Real ' +
    'timeScaleParams=Struct timeSignature=Text trackNumber=Integer videoAlphaMode=Text videoAlphaPremultipleColor=Struct ' +
    'videoAlphaUnityIsTransparent=Boolean videoColorSpace=Text videoCompressor=Text videoFieldOrder=Text videoFrameRate=Text ' +
    'videoFrameSize=Struct videoModDate=Date videoPixelDepth=Text videoPixelAspectRatio=Rational',
  pdfaid: 'part=Integer conformance=Text amd=Text',
  pdfaid2: 'corr=Text',
};

export const PREDEF = (() => {
  const mk = (v5, p2) => {
    const out = new Map();
    for (const [k, spec] of Object.entries(SCH)) {
      const base = k.replace(/5$|2$/, ''),
        is5 = /5$/.test(k),
        is2 = /2$/.test(k);
      if (is5 && !v5) continue;
      if (is2 && !p2) continue;
      const m = out.get(NS[base]) || new Map();
      for (const it of spec.split(/ (?=[A-Za-z][A-Za-z0-9]*=)/)) {
        const [n, t] = it.split('=');
        m.set(n, t);
      }
      out.set(NS[base], m);
    }
    return out;
  };
  return { 1: mk(false, false), 2: mk(true, true) };
})();

export function readXmp(bytes) {
  const r = { ok: false };
  let text;
  const u32 = le => {
    let o = '';
    for (let i = 0; i + 3 < bytes.length; i += 4) {
      const v = le
        ? (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0
        : ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
      try {
        o += String.fromCodePoint(v);
      } catch (e) {}
    }
    return o;
  };
  if (bytes[0] === 0 && bytes[1] === 0 && ((bytes[2] === 0 && bytes[3]) || (bytes[2] === 0xfe && bytes[3] === 0xff))) {
    r.enc = 'UTF-32BE';
    text = u32(false);
  } else if ((bytes[0] && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 0) || (bytes[0] === 0xff && bytes[1] === 0xfe && bytes[2] === 0 && bytes[3] === 0)) {
    r.enc = 'UTF-32LE';
    text = u32(true);
  } else if ((bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes[0] === 0 && bytes[1])) {
    r.enc = 'UTF-16BE';
    text = new TextDecoder('utf-16be').decode(bytes);
  } else if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] && bytes[1] === 0)) {
    r.enc = 'UTF-16LE';
    text = new TextDecoder('utf-16le').decode(bytes);
  } else {
    r.enc = 'UTF-8';
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      r.enc = 'other';
      text = latin1(bytes);
    }
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  r.text = text;
  try {
    r.doc = parseXML(text);
  } catch (e) {
    r.err = e.message;
    return r;
  }
  r.ok = true;
  const pi = r.doc.kids.find(k => k.pi && /^xpacket\b/.test(k.pi) && /\bbegin\s*=/.test(k.pi));
  if (pi) {
    r.bytesAttr = /\bbytes\s*=/.test(pi.pi);
    r.encAttr = /\bencoding\s*=/.test(pi.pi);
  }
  // le proprietà di primo livello
  const rdf = findRdf(r.doc);
  r.props = [];
  if (rdf)
    for (const desc of kidsEl(rdf)) {
      const q = qn(desc);
      if (q.ns !== NS.rdf || q.local !== 'Description') continue;
      for (const [k, v] of Object.entries(desc.attrs)) {
        if (k.startsWith('xmlns') || k === 'xml:lang') continue;
        const a = qn(desc, k);
        if (a.ns === NS.rdf) continue;
        r.props.push({ ns: a.ns, local: a.local, pfx: a.pfx, attr: true, value: v });
      }
      for (const p of kidsEl(desc)) {
        const a = qn(p);
        r.props.push({ ns: a.ns, local: a.local, pfx: a.pfx, el: p });
      }
    }
  const get = (ns, local) => r.props.find(p => p.ns === ns && p.local === local);
  const val = p => (p ? (p.attr ? p.value : simpleText(p.el)) : null);
  const part = get(NS.pdfaid, 'part'),
    conf = get(NS.pdfaid, 'conformance');
  r.part = part ? parseInt(val(part), 10) || null : null;
  r.partRaw = part ? val(part) : null;
  r.conf = conf ? (val(conf) || '').trim() : null;
  r.partPfx = part?.pfx;
  r.confPfx = conf?.pfx;
  r.amdPfx = get(NS.pdfaid, 'amd')?.pfx;
  r.corrPfx = get(NS.pdfaid, 'corr')?.pfx;
  r.get = get;
  r.val = val;
  return r;
}

const findRdf = el => {
  for (const k of kidsEl(el)) {
    const q = qn(k);
    if (q.ns === NS.rdf && q.local === 'RDF') return k;
    const f = findRdf(k);
    if (f) return f;
  }
  return null;
};

const simpleText = el => {
  const ks = kidsEl(el);
  if (!ks.length) return el.attrs['rdf:resource'] ?? textOf(el).trim();
  const c = ks[0];
  const q = qn(c);
  if (q.ns === NS.rdf && ['Alt', 'Seq', 'Bag'].includes(q.local)) {
    const li = kidsEl(c);
    return li.length ? textOf(li[0]).trim() : '';
  }
  return textOf(el).trim();
};

export const SIMPLE = {
  Text: () => true,
  Integer: v => /^[+-]?\d+$/.test(v),
  Real: v => /^[+-]?(\d+\.?\d*|\.\d+)$/.test(v),
  Boolean: v => v === 'True' || v === 'False',
  Date: v => /^\d{4}(-\d{2}(-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?)?)?$/.test(v),
  Rational: v => /^[+-]?\d+\/[+-]?\d+$/.test(v),
  GPS: v => /^\d{1,3},\d{1,2}(,\d{1,2}|\.\d+)[NSEW]$/.test(v),
};
