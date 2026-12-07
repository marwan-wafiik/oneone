import type {
  CategoryKey,
  ContributingFactor,
  DetectionBox,
  HotspotZone,
  Language,
  MapReportItem,
  NlpTopPrediction,
  PriorityLevel,
  ReportStatus,
} from '../types/smartcity';

export const LOW_CONFIDENCE_THRESHOLD = 0.45;
export const DEFAULT_DETECTION_CONFIDENCE = 0.25;

export const MODEL_LABEL_TO_CATEGORY: Record<string, CategoryKey> = {
  'Road Damage': 'road_damage',
  'Waste Accumulation': 'waste_accumulation',
  'Street Lighting': 'street_lighting',
  'Water Problems': 'water_drainage',
  'Traffic Issues': 'sidewalk_obstruction',
  Other: 'other',
};

export const CATEGORY_TO_MODEL_LABEL: Record<CategoryKey, string> = {
  road_damage: 'Road Damage',
  waste_accumulation: 'Waste Accumulation',
  street_lighting: 'Street Lighting',
  water_drainage: 'Water Problems',
  sidewalk_obstruction: 'Traffic Issues',
  other: 'Other',
};

export const CATEGORIES: Record<
  CategoryKey,
  { en: string; ar: string; color: string; shortCode: string }
> = {
  road_damage: {
    en: 'Road Damage',
    ar: 'تلف الطرق والحفر',
    color: '#EA580C',
    shortCode: 'RD',
  },
  waste_accumulation: {
    en: 'Waste Accumulation',
    ar: 'تراكم القمامة والمخلفات',
    color: '#16A34A',
    shortCode: 'WS',
  },
  street_lighting: {
    en: 'Street Lighting',
    ar: 'أعطال إنارة الشوارع',
    color: '#D97706',
    shortCode: 'SL',
  },
  water_drainage: {
    en: 'Water & Drainage',
    ar: 'مشاكل المياه والصرف',
    color: '#0284C7',
    shortCode: 'WD',
  },
  sidewalk_obstruction: {
    en: 'Traffic / Obstruction',
    ar: 'مشاكل مرورية وإشغال',
    color: '#7C3AED',
    shortCode: 'TR',
  },
  other: {
    en: 'Other Civic Issue',
    ar: 'بلاغات أخرى',
    color: '#64748B',
    shortCode: 'OT',
  },
};

export const PRIORITY_LEVELS: PriorityLevel[] = ['Low', 'Medium', 'High', 'Critical'];

export const PRIORITY_META: Record<
  PriorityLevel,
  {
    en: string;
    ar: string;
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    weight: number;
  }
> = {
  Critical: {
    en: 'Critical',
    ar: 'حرجة',
    color: '#B91C1C',
    bgClass: 'bg-red-700/10 dark:bg-red-500/15',
    textClass: 'text-red-800 dark:text-red-300',
    borderClass: 'border-red-700/25 dark:border-red-500/30',
    weight: 4,
  },
  High: {
    en: 'High',
    ar: 'عالية',
    color: '#EA580C',
    bgClass: 'bg-orange-600/10 dark:bg-orange-500/15',
    textClass: 'text-orange-800 dark:text-orange-300',
    borderClass: 'border-orange-600/25 dark:border-orange-500/30',
    weight: 3,
  },
  Medium: {
    en: 'Medium',
    ar: 'متوسطة',
    color: '#D97706',
    bgClass: 'bg-amber-600/10 dark:bg-amber-500/15',
    textClass: 'text-amber-800 dark:text-amber-300',
    borderClass: 'border-amber-600/25 dark:border-amber-500/30',
    weight: 2,
  },
  Low: {
    en: 'Low',
    ar: 'منخفضة',
    color: '#15803D',
    bgClass: 'bg-emerald-700/10 dark:bg-emerald-500/15',
    textClass: 'text-emerald-800 dark:text-emerald-300',
    borderClass: 'border-emerald-700/25 dark:border-emerald-500/30',
    weight: 1,
  },
};

export const STATUS_META: Record<
  ReportStatus,
  { en: string; ar: string; color: string; textClass: string }
> = {
  open: {
    en: 'Open',
    ar: 'مفتوح',
    color: '#DC2626',
    textClass: 'text-red-700 dark:text-red-300',
  },
  in_progress: {
    en: 'In Progress',
    ar: 'قيد المعالجة',
    color: '#D97706',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  resolved: {
    en: 'Resolved',
    ar: 'تم الحل',
    color: '#16A34A',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  dismissed: {
    en: 'Dismissed',
    ar: 'مرفوض / مكرر',
    color: '#64748B',
    textClass: 'text-slate-600 dark:text-slate-400',
  },
};

export const PRIORITY_DISCLAIMER = {
  en: 'Decision-support estimate — trained on synthetic data, not an engineering assessment',
  ar: 'تقدير استرشادي لدعم القرار — مُدرَّب على بيانات اصطناعية وليس تقييماً هندسياً',
};

export const CAIRO_DISTRICTS = [
  { en: 'Nasr City', ar: 'مدينة نصر', lat: 30.0561, lng: 31.3301 },
  { en: 'Maadi', ar: 'المعادي', lat: 29.9602, lng: 31.2569 },
  { en: 'Heliopolis', ar: 'مصر الجديدة', lat: 30.0911, lng: 31.3292 },
  { en: 'Zamalek', ar: 'الزمالك', lat: 30.0609, lng: 31.2197 },
  { en: 'Dokki', ar: 'الدقي', lat: 30.0385, lng: 31.2127 },
  { en: 'Mohandessin', ar: 'المهندسين', lat: 30.0518, lng: 31.2015 },
  { en: 'Downtown Cairo', ar: 'وسط البلد', lat: 30.0444, lng: 31.2357 },
  { en: 'Shubra', ar: 'شبرا', lat: 30.0752, lng: 31.2441 },
  { en: 'New Cairo', ar: 'القاهرة الجديدة', lat: 30.0131, lng: 31.4913 },
  { en: 'Haram', ar: 'الهرم', lat: 29.9912, lng: 31.161 },
  { en: 'Sayeda Zeinab', ar: 'السيدة زينب', lat: 30.0315, lng: 31.2412 },
  { en: 'Helwan', ar: 'حلوان', lat: 29.8403, lng: 31.3342 },
];

export const EGYPTIAN_DIALECT_CHIPS = [
  {
    id: 'pothole',
    label_ar: 'حفرة خطيرة في الأسفلت',
    label_en: 'Deep asphalt pothole',
    text: 'في حفرة كبيرة وعميقة في نص الشارع قدام مدرسة عباس العقاد وبتعمل حوادث للسيارات بالليل، محتاجين رصف عاجل',
    district: 'Nasr City',
  },
  {
    id: 'waste',
    label_ar: 'تراكم زبالة ومخلفات',
    label_en: 'Overflowing street waste',
    text: 'أكوام زبالة وقمامة متراكمة على الرصيف بقالها ٤ أيام جنب المستشفى والريحة بقت صعبة جداً والحشرات انتشرت',
    district: 'Dokki',
  },
  {
    id: 'water',
    label_ar: 'انفجار ماسورة مياه',
    label_en: 'Burst water main',
    text: 'ماسورة المياه الرئيسية انفجرت والشارع غرقان مية ومجاري والناس مش عارفة تعدي، خطر كبير على العمارات',
    district: 'Maadi',
  },
  {
    id: 'lighting',
    label_ar: 'عطل أعمدة الإنارة',
    label_en: 'Broken street lighting',
    text: 'عواميد النور في الشارع كله مطفية بقالها أسبوع وفي سلك كهربا مكشوف جنب الميدان والدنيا ضلمة خالص',
    district: 'Heliopolis',
  },
  {
    id: 'traffic',
    label_ar: 'إشغال رصيف وتكدس مروري',
    label_en: 'Traffic & sidewalk obstruction',
    text: 'المحلات واخدة الرصيف كله والعربيات راكنة صف تاني قافلة الشارع وزحام مروري شديد بيعطل الإسعاف',
    district: 'Downtown Cairo',
  },
];

const ARABIC_DIACRITICS = /[\u0617-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640+/g;
const URL_RE = /https?:\/\/\S+|www\.\S+/gi;
const NON_WORD = /[^\p{L}\p{N}\s]+/gu;
const MULTI_SPACE = /\s+/g;

export function normalizeArabic(text: string): string {
  if (!text) return '';
  let s = String(text).trim();
  s = s.replace(URL_RE, ' ');
  // Convert Arabic-Indic digits ٠-٩ to 0-9
  s = s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  s = s.replace(ARABIC_DIACRITICS, '');
  s = s.replace(TATWEEL, '');
  s = s.replace(/[أإآٱ]/g, 'ا');
  s = s.replace(/[ىئ]/g, 'ي');
  s = s.replace(/ؤ/g, 'و');
  s = s.replace(/ة/g, 'ه');
  s = s.toLowerCase();
  s = s.replace(NON_WORD, ' ');
  s = s.replace(MULTI_SPACE, ' ').trim();
  return s;
}

export function sanitizeText(text: string, maxLen = 2000): string {
  if (!text) return '';
  return String(text)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .trim()
    .slice(0, maxLen);
}

const FALLBACK_KEYWORDS: Record<CategoryKey, string[]> = {
  road_damage: ['حفره', 'حفر', 'اسفلت', 'طريق', 'رصف', 'مطبات', 'كسر', 'pothole', 'road', 'asphalt', 'crack'],
  waste_accumulation: ['قمامه', 'زباله', 'مخلفات', 'نفايات', 'حاويه', 'حشرات', 'trash', 'waste', 'garbage', 'dump'],
  street_lighting: ['اناره', 'عمود', 'عواميد', 'نور', 'لمبه', 'مظلم', 'ضلمه', 'كشاف', 'سلك', 'light', 'lamp', 'dark'],
  water_drainage: ['مياه', 'ميه', 'صرف', 'مجاري', 'ماسوره', 'بالوعه', 'غرق', 'غرقان', 'تسريب', 'water', 'sewage', 'flood', 'leak'],
  sidewalk_obstruction: ['مرور', 'اشغال', 'زحام', 'تكدس', 'سيارات', 'عربيات', 'رصيف', 'اسعاف', 'traffic', 'obstruction', 'blocked'],
  other: ['اعلان', 'شجره', 'سياج', 'general', 'other'],
};

export function classifyComplaintFallback(text: string): {
  category: CategoryKey;
  raw_label: string;
  confidence: number;
  low_confidence: boolean;
  top_3: NlpTopPrediction[];
  source: 'unavailable';
  normalized_text: string;
} {
  const norm = normalizeArabic(text);
  const scores: Record<CategoryKey, number> = {
    road_damage: 0,
    waste_accumulation: 0,
    street_lighting: 0,
    water_drainage: 0,
    sidewalk_obstruction: 0,
    other: 0.25,
  };

  (Object.keys(FALLBACK_KEYWORDS) as CategoryKey[]).forEach((cat) => {
    for (const kw of FALLBACK_KEYWORDS[cat]) {
      if (norm.includes(kw)) {
        scores[cat] += 1;
      }
    }
  });

  const total = Object.values(scores).reduce((acc, v) => acc + v, 0) || 1;
  const ranked = (Object.entries(scores) as [CategoryKey, number][])
    .map(([category, val]) => ({
      raw_label: CATEGORY_TO_MODEL_LABEL[category],
      category,
      probability: Number((val / total).toFixed(4)),
    }))
    .sort((a, b) => b.probability - a.probability);

  const top = ranked[0];
  return {
    category: top.category,
    raw_label: top.raw_label,
    confidence: top.probability,
    low_confidence: top.probability < LOW_CONFIDENCE_THRESHOLD,
    top_3: ranked.slice(0, 3),
    source: 'unavailable',
    normalized_text: norm,
  };
}

const URGENCY_AR = [
  'خطر',
  'خطير',
  'خطيره',
  'عاجل',
  'فورا',
  'كارثه',
  'انهيار',
  'غرق',
  'غرقان',
  'حادث',
  'حوادث',
  'حريق',
  'كهربا',
  'كهرباء',
  'مكشوف',
  'مكشوفه',
  'مدرسه',
  'مستشفي',
  'اطفال',
  'اسعاف',
  'مجاري',
];

const URGENCY_EN = [
  'critical',
  'urgent',
  'danger',
  'dangerous',
  'collapse',
  'flood',
  'flooding',
  'accident',
  'fire',
  'exposed',
  'wire',
  'school',
  'hospital',
  'children',
  'blocked',
  'emergency',
  'sewage',
  'deep',
];

const CATEGORY_SEVERITY: Record<CategoryKey, number> = {
  water_drainage: 0.48,
  road_damage: 0.45,
  street_lighting: 0.36,
  waste_accumulation: 0.34,
  sidewalk_obstruction: 0.32,
  other: 0.22,
};

export function buildPriorityFeatures(
  category: CategoryKey,
  detections: DetectionBox[],
  text: string,
  hasImage: boolean,
  nearbyCount: number
): Record<string, number> {
  const norm = normalizeArabic(text);
  const urgAr = URGENCY_AR.filter((kw) => norm.includes(kw)).length;
  const urgEn = URGENCY_EN.filter((kw) => norm.includes(kw)).length;
  const urgTotal = urgAr + urgEn;
  const confs = detections.map((d) => d.confidence);
  const areas = detections.map((d) => d.area_ratio);
  const maxConf = confs.length ? Math.max(...confs) : 0;
  const meanConf = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0;
  const totalArea = Math.min(1, areas.reduce((a, b) => a + b, 0));

  const features: Record<string, number> = {
    detection_count: detections.length,
    num_detections: detections.length,
    max_confidence: Number(maxConf.toFixed(4)),
    max_det_confidence: Number(maxConf.toFixed(4)),
    mean_confidence: Number(meanConf.toFixed(4)),
    mean_det_confidence: Number(meanConf.toFixed(4)),
    total_area_ratio: Number(totalArea.toFixed(4)),
    has_image: hasImage ? 1 : 0,
    nearby_count: Math.max(0, nearbyCount),
    urgency_keyword_count: urgTotal,
    urgency_ar_count: urgAr,
    urgency_en_count: urgEn,
    text_length: norm.length,
    category_severity: CATEGORY_SEVERITY[category] ?? 0.25,
  };

  (Object.keys(CATEGORIES) as CategoryKey[]).forEach((k) => {
    features[`category_${k}`] = category === k ? 1 : 0;
    features[`cat_${k}`] = category === k ? 1 : 0;
  });

  return features;
}

export function alignFeatureVector(
  featureDict: Record<string, number>,
  featureNames: string[]
): number[] {
  return featureNames.map((name) => Number(featureDict[name] ?? 0));
}

export function estimatePriorityBaseline(
  category: CategoryKey,
  detections: DetectionBox[],
  text: string,
  hasImage: boolean,
  nearbyCount: number
): {
  priority: PriorityLevel;
  probabilities: Record<PriorityLevel, number>;
  priority_source: 'rule_baseline';
  contributing_factors: ContributingFactor[];
} {
  const feats = buildPriorityFeatures(category, detections, text, hasImage, nearbyCount);
  let score = CATEGORY_SEVERITY[category] ?? 0.25;
  score += Math.min(0.25, feats.nearby_count * 0.05);
  score += Math.min(0.25, feats.urgency_keyword_count * 0.1);
  score += Math.min(0.18, feats.detection_count * 0.05 + feats.max_confidence * 0.06);
  score += feats.has_image > 0 ? 0.04 : 0;
  score = Math.max(0.05, Math.min(0.99, score));

  let priority: PriorityLevel = 'Low';
  if (score >= 0.78) priority = 'Critical';
  else if (score >= 0.58) priority = 'High';
  else if (score >= 0.38) priority = 'Medium';

  const centers: Record<PriorityLevel, number> = {
    Low: 0.22,
    Medium: 0.48,
    High: 0.68,
    Critical: 0.88,
  };
  const raw: Record<PriorityLevel, number> = {
    Low: Math.max(0.03, 1 - Math.abs(score - centers.Low) * 2.1),
    Medium: Math.max(0.03, 1 - Math.abs(score - centers.Medium) * 2.1),
    High: Math.max(0.03, 1 - Math.abs(score - centers.High) * 2.1),
    Critical: Math.max(0.03, 1 - Math.abs(score - centers.Critical) * 2.1),
  };
  const total = Object.values(raw).reduce((a, b) => a + b, 0);
  const probabilities: Record<PriorityLevel, number> = {
    Low: Number((raw.Low / total).toFixed(4)),
    Medium: Number((raw.Medium / total).toFixed(4)),
    High: Number((raw.High / total).toFixed(4)),
    Critical: Number((raw.Critical / total).toFixed(4)),
  };

  const catMeta = CATEGORIES[category];
  const factors: ContributingFactor[] = [
    {
      key: 'category',
      label_en: `Category severity (${catMeta.en})`,
      label_ar: `خطورة التصنيف (${catMeta.ar})`,
      impact: Number((CATEGORY_SEVERITY[category] ?? 0.25).toFixed(3)),
    },
  ];
  if (feats.nearby_count > 0) {
    factors.push({
      key: 'nearby_count',
      label_en: `${feats.nearby_count} repeated nearby reports (250m / 30d)`,
      label_ar: `${feats.nearby_count} بلاغات متكررة قريبة (٢٥٠م / ٣٠ يوم)`,
      impact: Number(Math.min(0.32, feats.nearby_count * 0.06).toFixed(3)),
    });
  }
  if (feats.urgency_keyword_count > 0) {
    factors.push({
      key: 'urgency_keywords',
      label_en: `${feats.urgency_keyword_count} urgency / hazard keywords`,
      label_ar: `${feats.urgency_keyword_count} كلمات دالة على الخطورة`,
      impact: Number(Math.min(0.28, feats.urgency_keyword_count * 0.11).toFixed(3)),
    });
  }
  if (feats.detection_count > 0) {
    factors.push({
      key: 'vision_detections',
      label_en: `${feats.detection_count} visual detections (max ${feats.max_confidence.toFixed(2)})`,
      label_ar: `${feats.detection_count} رصد بصري (أعلى ثقة ${feats.max_confidence.toFixed(2)})`,
      impact: Number(Math.min(0.24, feats.detection_count * 0.06 + feats.max_confidence * 0.08).toFixed(3)),
    });
  }
  if (hasImage) {
    factors.push({
      key: 'has_image',
      label_en: 'Photographic evidence attached',
      label_ar: 'مرفق دليل مصور',
      impact: 0.05,
    });
  }
  factors.sort((a, b) => b.impact - a.impact);

  return {
    priority,
    probabilities,
    priority_source: 'rule_baseline',
    contributing_factors: factors.slice(0, 4),
  };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isPointInPolygon(
  point: { lat: number; lng: number },
  polygon: Array<{ lat: number; lng: number }>
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function detectHotspots(items: MapReportItem[], minCount = 4): HotspotZone[] {
  const buckets = new Map<string, MapReportItem[]>();
  for (const item of items) {
    const glat = Math.round(item.lat / 0.008) * 0.008;
    const glng = Math.round(item.lng / 0.008) * 0.008;
    const key = `${glat.toFixed(4)},${glng.toFixed(4)}`;
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }
  const zones: HotspotZone[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.length < minCount) continue;
    const avgLat = bucket.reduce((a, b) => a + b.lat, 0) / bucket.length;
    const avgLng = bucket.reduce((a, b) => a + b.lng, 0) / bucket.length;
    zones.push({
      lat: Number(avgLat.toFixed(5)),
      lng: Number(avgLng.toFixed(5)),
      count: bucket.length,
      critical_count: bucket.filter((b) => b.priority === 'Critical').length,
      high_count: bucket.filter((b) => b.priority === 'High').length,
      district: bucket[0].district,
    });
  }
  return zones.sort((a, b) => b.count - a.count).slice(0, 10);
}

export function formatCivicNumber(
  value: number | string,
  lang: Language,
  useArabicDigits = false
): string {
  const str = String(value);
  if (lang === 'ar' && useArabicDigits) {
    return str.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  }
  return str;
}

export function getDistrictLabel(districtEn: string, lang: Language): string {
  if (lang === 'en') return districtEn;
  const found = CAIRO_DISTRICTS.find((d) => d.en.toLowerCase() === districtEn.toLowerCase());
  return found ? found.ar : districtEn;
}
