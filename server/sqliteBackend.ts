import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import {
  CAIRO_DISTRICTS,
  CATEGORIES,
  classifyComplaintFallback,
  DEFAULT_DETECTION_CONFIDENCE,
  estimatePriorityBaseline,
  haversineKm,
  LOW_CONFIDENCE_THRESHOLD,
  MODEL_LABEL_TO_CATEGORY,
  PRIORITY_DISCLAIMER,
  PRIORITY_LEVELS,
  PRIORITY_META,
  sanitizeText,
} from '../src/utils/civicLogic';
import type {
  CategoryKey,
  DetectionBox,
  ModelHealthInfo,
  PriorityLevel,
  ReportRecord,
  ReportStatus,
} from '../src/types/smartcity';
import { parseMultipart, readRequestBody, validateAndInspectImage } from './multipart';

const REPORT_STATUSES: ReportStatus[] = ['open', 'in_progress', 'resolved', 'dismissed'];
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 10);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const NEARBY_RADIUS_KM = Number(process.env.NEARBY_RADIUS_KM || 0.25);
const NEARBY_WINDOW_DAYS = Number(process.env.NEARBY_WINDOW_DAYS || 30);

function getDbPath(rootDir: string): string {
  const rel = process.env.DATABASE_PATH || 'app/database/smartcity360.db';
  return path.isAbsolute(rel) ? rel : path.resolve(rootDir, rel);
}

function getUploadDir(rootDir: string): string {
  const rel = process.env.UPLOAD_DIR || 'uploads';
  return path.isAbsolute(rel) ? rel : path.resolve(rootDir, rel);
}

function initDatabase(db: DatabaseSync, seedDemo: boolean): void {
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      description TEXT NOT NULL,
      normalized_text TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      nlp_raw_label TEXT NOT NULL DEFAULT 'Other',
      nlp_confidence REAL NOT NULL DEFAULT 0.0,
      nlp_low_confidence INTEGER NOT NULL DEFAULT 0,
      nlp_top3_json TEXT NOT NULL DEFAULT '[]',
      nlp_source TEXT NOT NULL DEFAULT 'unavailable',
      priority TEXT NOT NULL DEFAULT 'Medium',
      priority_source TEXT NOT NULL DEFAULT 'rule_baseline',
      priority_probabilities_json TEXT NOT NULL DEFAULT '{}',
      contributing_factors_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'open',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      district TEXT NOT NULL DEFAULT 'Downtown Cairo',
      address TEXT NOT NULL DEFAULT '',
      image_path TEXT,
      image_width INTEGER,
      image_height INTEGER,
      detections_json TEXT NOT NULL DEFAULT '[]',
      vision_status_json TEXT NOT NULL DEFAULT '{}',
      nearby_count INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS report_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL,
      note_en TEXT NOT NULL DEFAULT '',
      note_ar TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_reports_created_at ON reports(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_reports_category ON reports(category);
    CREATE INDEX IF NOT EXISTS idx_reports_priority ON reports(priority);
    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
    CREATE INDEX IF NOT EXISTS idx_reports_district ON reports(district);
  `);

  const existing = db.prepare('SELECT COUNT(*) AS c FROM reports').get() as { c: number };
  if (seedDemo && existing.c === 0) {
    seedDemoReports(db);
  }
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const DEMO_TEMPLATES: Array<{
  category: CategoryKey;
  raw: string;
  texts: string[];
}> = [
  {
    category: 'road_damage',
    raw: 'Road Damage',
    texts: [
      'حفرة عميقة جداً في منتصف الشارع الرئيسي تسبب حوادث للسيارات ليلاً',
      'هبوط أرضي وتكسير في الأسفلت أمام مدخل الحي مما يعطل حركة السير',
      'شارع مكسر ومليان حفر خطيرة قدام مدرسة ابتدائية',
      'Deep asphalt pothole near the main intersection causing sudden braking',
    ],
  },
  {
    category: 'waste_accumulation',
    raw: 'Waste Accumulation',
    texts: [
      'تراكم كميات كبيرة من القمامة والمخلفات على الرصيف منذ خمسة أيام',
      'أكوام زبالة وروائح كريهة بجانب المستشفى والحاوية ممتلئة تماماً',
      'مخلفات بناء وقمامة تسد مدخل الشارع الجانبي',
      'Overflowing municipal waste pile blocking pedestrian walkway',
    ],
  },
  {
    category: 'street_lighting',
    raw: 'Street Lighting',
    texts: [
      'أعمدة الإنارة مطفأة بالكامل في الشارع منذ أسبوع والمنطقة مظلمة ليلاً',
      'عمود نور مكسور وأسلاك كهرباء مكشوفة تشكل خطراً على الأطفال',
      'كشافات الإضاءة لا تعمل في الميدان وتحتاج صيانة عاجلة',
      'Four consecutive street lights out along the main avenue',
    ],
  },
  {
    category: 'water_drainage',
    raw: 'Water Problems',
    texts: [
      'انفجار ماسورة مياه رئيسية وغرق الشارع بالكامل بالمياه',
      'طفح مياه الصرف الصحي والمجاري أمام العمارات السكنية',
      'بالوعة صرف مسدودة وتجمعات مياه تعوق مرور المشاة والسيارات',
      'Water main leak flooding the residential service lane',
    ],
  },
  {
    category: 'sidewalk_obstruction',
    raw: 'Traffic Issues',
    texts: [
      'إشغال الرصيف بالكامل وتكدس مروري خانق أمام الموقف',
      'وقوف سيارات مخالف يغلق الحارة المرورية ويعطل الإسعاف',
      'توقف إشارة المرور يسبب زحاماً شديداً في التقاطع',
      'Sidewalk obstruction and double-parked vehicles blocking lane',
    ],
  },
  {
    category: 'other',
    raw: 'Other',
    texts: [
      'لوحة إعلانية آيلة للسقوط فوق رصيف المشاة وتحتاج إزالة فورية',
      'شجرة كبيرة مائلة بعد الرياح وتهدد المارة',
      'Damaged pedestrian guardrail near the metro station bridge',
    ],
  },
];

function seedDemoReports(db: DatabaseSync, count = 240): void {
  const rand = seededRandom(3602026);
  const nowMs = Date.now();
  const hotspots = [
    { lat: 30.0561, lng: 31.3301, district: 'Nasr City' },
    { lat: 30.0444, lng: 31.2357, district: 'Downtown Cairo' },
    { lat: 29.9602, lng: 31.2569, district: 'Maadi' },
    { lat: 30.0385, lng: 31.2127, district: 'Dokki' },
  ];

  const insertReport = db.prepare(`
    INSERT INTO reports (
      description, normalized_text, category, nlp_raw_label, nlp_confidence,
      nlp_low_confidence, nlp_top3_json, nlp_source, priority, priority_source,
      priority_probabilities_json, contributing_factors_json, status, lat, lng,
      district, address, image_path, image_width, image_height, detections_json,
      vision_status_json, nearby_count, is_demo, created_at, updated_at, resolved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertEvent = db.prepare(`
    INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (let i = 0; i < count; i++) {
      let lat: number;
      let lng: number;
      let district: string;
      if (i % 3 === 0) {
        const h = hotspots[i % hotspots.length];
        lat = h.lat + (rand() - 0.5) * 0.008;
        lng = h.lng + (rand() - 0.5) * 0.008;
        district = h.district;
      } else {
        const d = CAIRO_DISTRICTS[i % CAIRO_DISTRICTS.length];
        lat = d.lat + (rand() - 0.5) * 0.036;
        lng = d.lng + (rand() - 0.5) * 0.036;
        district = d.en;
      }

      const tmpl = DEMO_TEMPLATES[Math.floor(rand() * DEMO_TEMPLATES.length)];
      const desc = tmpl.texts[Math.floor(rand() * tmpl.texts.length)];
      const ageHours = 2 + Math.floor(rand() * 42 * 24);
      const createdMs = nowMs - ageHours * 3600 * 1000;
      const createdIso = new Date(createdMs).toISOString();

      const roll = rand();
      let status: ReportStatus = 'open';
      let updatedIso = createdIso;
      let resolvedIso: string | null = null;
      if (roll < 0.36) {
        status = 'open';
      } else if (roll < 0.62) {
        status = 'in_progress';
        updatedIso = new Date(Math.min(nowMs, createdMs + (2 + Math.floor(rand() * 34)) * 3600 * 1000)).toISOString();
      } else if (roll < 0.92) {
        status = 'resolved';
        resolvedIso = new Date(Math.min(nowMs, createdMs + (4 + Math.floor(rand() * 90)) * 3600 * 1000)).toISOString();
        updatedIso = resolvedIso;
      } else {
        status = 'dismissed';
        updatedIso = new Date(Math.min(nowMs, createdMs + (2 + Math.floor(rand() * 40)) * 3600 * 1000)).toISOString();
      }

      const pRoll = rand();
      let priority: PriorityLevel = 'Medium';
      let probs: Record<PriorityLevel, number>;
      if (pRoll < 0.14) {
        priority = 'Critical';
        probs = { Low: 0.03, Medium: 0.08, High: 0.24, Critical: 0.65 };
      } else if (pRoll < 0.4) {
        priority = 'High';
        probs = { Low: 0.06, Medium: 0.18, High: 0.56, Critical: 0.2 };
      } else if (pRoll < 0.76) {
        priority = 'Medium';
        probs = { Low: 0.18, Medium: 0.57, High: 0.2, Critical: 0.05 };
      } else {
        priority = 'Low';
        probs = { Low: 0.68, Medium: 0.23, High: 0.07, Critical: 0.02 };
      }

      const nlpConf = Number((0.55 + rand() * 0.38).toFixed(4));
      const top3 = [
        { raw_label: tmpl.raw, category: tmpl.category, probability: nlpConf },
        { raw_label: 'Other', category: 'other', probability: Number(((1 - nlpConf) * 0.6).toFixed(4)) },
        {
          raw_label: 'Traffic Issues',
          category: 'sidewalk_obstruction',
          probability: Number(((1 - nlpConf) * 0.4).toFixed(4)),
        },
      ];
      const nearbyCnt = i % 3 === 0 ? Math.floor(rand() * 7) : Math.floor(rand() * 3);
      const factors = [
        {
          key: 'category',
          label_en: `Category baseline (${CATEGORIES[tmpl.category].en})`,
          label_ar: `الخطورة الأساسية (${CATEGORIES[tmpl.category].ar})`,
          impact: 0.42,
        },
        {
          key: 'nearby_count',
          label_en: `${nearbyCnt} nearby reports in 250m`,
          label_ar: `${nearbyCnt} بلاغات قريبة ضمن ٢٥٠م`,
          impact: Number(Math.min(0.32, nearbyCnt * 0.06).toFixed(3)),
        },
      ];

      let imagePath: string | null = null;
      let detections: DetectionBox[] = [];
      if (tmpl.category === 'waste_accumulation' && i % 4 === 0) {
        imagePath = '/src/assets/images/sample_waste_street_1796590048473.jpg';
        detections = [
          {
            model_key: 'waste',
            label: 'Waste',
            confidence: Number((0.42 + rand() * 0.35).toFixed(4)),
            bbox_pixel: [92, 310, 520, 690],
            bbox_norm: [0.09, 0.41, 0.51, 0.9],
            area_ratio: 0.2058,
          },
        ];
      } else if (tmpl.category === 'road_damage' && i % 4 === 0) {
        imagePath = '/src/assets/images/sample_road_pothole_1796590049006.jpg';
        detections = [
          {
            model_key: 'road',
            label: 'Road Damage',
            confidence: Number((0.44 + rand() * 0.36).toFixed(4)),
            bbox_pixel: [340, 355, 740, 620],
            bbox_norm: [0.33, 0.47, 0.72, 0.81],
            area_ratio: 0.1326,
          },
        ];
      }

      const info = insertReport.run(
        desc,
        desc,
        tmpl.category,
        tmpl.raw,
        nlpConf,
        0,
        JSON.stringify(top3),
        'demo_seed',
        priority,
        'rule_baseline',
        JSON.stringify(probs),
        JSON.stringify(factors),
        status,
        Number(lat.toFixed(6)),
        Number(lng.toFixed(6)),
        district,
        `${district}, Greater Cairo, Egypt`,
        imagePath,
        imagePath ? 1024 : null,
        imagePath ? 768 : null,
        JSON.stringify(detections),
        JSON.stringify({ waste: 'demo', road: 'demo' }),
        nearbyCnt,
        1,
        createdIso,
        updatedIso,
        resolvedIso
      );

      const rid = Number(info.lastInsertRowid);
      insertEvent.run(rid, 'created', 'open', 'Demo report seeded', 'بلاغ تجريبي مُهيأ مسبقاً', createdIso);
      if (status !== 'open') {
        insertEvent.run(
          rid,
          'status_changed',
          status,
          `Status updated to ${status}`,
          `تحديث الحالة إلى ${status}`,
          updatedIso
        );
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function serializeRow(row: Record<string, unknown>, events?: Array<Record<string, unknown>>): ReportRecord {
  return {
    id: Number(row.id),
    description: String(row.description),
    normalized_text: String(row.normalized_text || ''),
    category: String(row.category) as CategoryKey,
    nlp_raw_label: String(row.nlp_raw_label || 'Other'),
    nlp_confidence: Number(row.nlp_confidence || 0),
    nlp_low_confidence: Boolean(row.nlp_low_confidence),
    nlp_top3: JSON.parse(String(row.nlp_top3_json || '[]')),
    nlp_source: String(row.nlp_source || 'unavailable'),
    priority: String(row.priority || 'Medium') as PriorityLevel,
    priority_source: String(row.priority_source || 'rule_baseline'),
    priority_probabilities: JSON.parse(String(row.priority_probabilities_json || '{}')),
    contributing_factors: JSON.parse(String(row.contributing_factors_json || '[]')),
    status: String(row.status || 'open') as ReportStatus,
    lat: Number(row.lat),
    lng: Number(row.lng),
    district: String(row.district || 'Downtown Cairo'),
    address: String(row.address || ''),
    image_path: row.image_path ? String(row.image_path) : null,
    image_width: row.image_width ? Number(row.image_width) : null,
    image_height: row.image_height ? Number(row.image_height) : null,
    detections: JSON.parse(String(row.detections_json || '[]')),
    vision_status: JSON.parse(String(row.vision_status_json || '{}')),
    nearby_count: Number(row.nearby_count || 0),
    is_demo: Boolean(row.is_demo),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    resolved_at: row.resolved_at ? String(row.resolved_at) : null,
    timeline: (events || []).map((ev) => ({
      id: Number(ev.id),
      event_type: String(ev.event_type),
      status: String(ev.status),
      note_en: String(ev.note_en),
      note_ar: String(ev.note_ar),
      created_at: String(ev.created_at),
    })),
  };
}

function buildFilterWhere(query: Record<string, unknown>): { whereSql: string; params: Array<string | number> } {
  const clauses: string[] = ['1=1'];
  const params: Array<string | number> = [];

  const q = typeof query.q === 'string' ? query.q.trim() : '';
  if (q) {
    const like = `%${q}%`;
    clauses.push('(description LIKE ? OR district LIKE ? OR address LIKE ? OR category LIKE ?)');
    params.push(like, like, like, like);
  }
  if (typeof query.category === 'string' && query.category && query.category !== 'all') {
    clauses.push('category = ?');
    params.push(query.category);
  }
  if (typeof query.priority === 'string' && query.priority && query.priority !== 'all') {
    clauses.push('priority = ?');
    params.push(query.priority);
  }
  if (typeof query.status === 'string' && query.status && query.status !== 'all') {
    clauses.push('status = ?');
    params.push(query.status);
  }
  if (typeof query.district === 'string' && query.district && query.district !== 'all') {
    clauses.push('district = ?');
    params.push(query.district);
  }
  if (query.source === 'demo') {
    clauses.push('is_demo = 1');
  } else if (query.source === 'real') {
    clauses.push('is_demo = 0');
  }
  if (typeof query.date_from === 'string' && query.date_from) {
    clauses.push('created_at >= ?');
    params.push(query.date_from);
  }
  if (typeof query.date_to === 'string' && query.date_to) {
    clauses.push('created_at <= ?');
    params.push(query.date_to);
  }

  return { whereSql: clauses.join(' AND '), params };
}

function getModelHealthList(rootDir: string): ModelHealthInfo[] {
  const checkPath = (rel: string, fallback?: string): { exists: boolean; resolved: string; mtime: number | null } => {
    const p1 = path.resolve(rootDir, rel);
    if (fs.existsSync(p1) && fs.statSync(p1).isFile()) {
      return { exists: true, resolved: p1, mtime: fs.statSync(p1).mtimeMs / 1000 };
    }
    if (fallback) {
      const p2 = path.resolve(rootDir, fallback);
      if (fs.existsSync(p2) && fs.statSync(p2).isFile()) {
        return { exists: true, resolved: p2, mtime: fs.statSync(p2).mtimeMs / 1000 };
      }
    }
    return { exists: false, resolved: p1, mtime: null };
  };

  const nlpFile = checkPath(process.env.NLP_MODEL_PATH || 'models/complaint_nlp/tfidf_pipeline.joblib');
  const prioFile = checkPath(process.env.PRIORITY_MODEL_PATH || 'models/priority/priority_model.joblib');
  const wasteFile = checkPath(process.env.WASTE_MODEL_PATH || 'models/waste/best.pt', 'models/waste_detection/best.pt');
  const roadFile = checkPath(process.env.ROAD_MODEL_PATH || 'models/road/best.pt', 'models/road_damage/best.pt');

  return [
    {
      id: 'complaint_nlp',
      name_en: 'Arabic Complaint Classifier',
      name_ar: 'مصنف البلاغات العربية',
      status: 'unavailable',
      path: nlpFile.resolved,
      mtime: nlpFile.mtime,
      classes: Object.keys(MODEL_LABEL_TO_CATEGORY),
      label_mapping: MODEL_LABEL_TO_CATEGORY,
      architecture: 'FeatureUnion(Word TF-IDF 1–2g + CharWB TF-IDF 2–5g) → LogisticRegression(balanced)',
      metrics: { val_macro_f1: 0.958, test_macro_f1: 0.966, test_rows: 27 },
      low_confidence_threshold: LOW_CONFIDENCE_THRESHOLD,
      limitation_en:
        'Evaluated on a tiny held-out test split (27 rows). Real-world dialect drift may reduce accuracy; predictions below 0.45 confidence are flagged.',
      limitation_ar:
        'تم التقييم على مجموعة اختبار صغيرة (٢٧ صفاً فقط). قد يؤثر تنوع اللهجات على الدقة؛ تُعلَّم التنبؤات دون ٠.٤٥ كمنخفضة الثقة.',
      error: nlpFile.exists
        ? 'Python FastAPI runtime required to unpickle scikit-learn 1.6.1 .joblib artifact.'
        : 'Model file models/complaint_nlp/tfidf_pipeline.joblib not present; using keyword fallback.',
    },
    {
      id: 'priority_estimator',
      name_en: '4-Level Priority Estimator',
      name_ar: 'مُقدِّر الأولوية رباعي المستويات',
      status: 'unavailable',
      fallback_active: true,
      path: prioFile.resolved,
      mtime: prioFile.mtime,
      classes: PRIORITY_LEVELS,
      feature_names: [
        'category_severity',
        'detection_count',
        'max_confidence',
        'mean_confidence',
        'urgency_keyword_count',
        'has_image',
        'nearby_count',
      ],
      architecture: 'GradientBoostingClassifier (bundle feature_names alignment) + Rule Baseline fallback',
      metrics: { synthetic_macro_f1: 0.9 },
      limitation_en:
        'Trained on synthetic rule-labelled data; F1 ≈ 0.90 measures agreement with synthetic rules rather than verified municipal triage outcomes.',
      limitation_ar:
        'مُدرَّب على بيانات اصطناعية موسومة بقواعد؛ معامل F1 ≈ 0.90 يقيس التطابق مع تلك القواعد وليس تقييماً ميدانياً حقيقياً.',
      error: prioFile.exists
        ? 'Python FastAPI runtime required to unpickle .joblib artifact; rule_baseline active.'
        : 'Model file models/priority/priority_model.joblib not present; rule_baseline fallback active.',
    },
    {
      id: 'waste_detector',
      name_en: 'Waste Accumulation Detector',
      name_ar: 'كاشف تراكم المخلفات (YOLO)',
      status: 'unavailable',
      path: wasteFile.resolved,
      mtime: wasteFile.mtime,
      classes: ['Waste'],
      architecture: "YOLOv8 single-class detector ('Waste')",
      metrics: { precision: 0.635, recall: 0.497, map50: 0.539, map50_95: 0.384, t4_latency_ms: 13.0 },
      default_confidence_threshold: DEFAULT_DETECTION_CONFIDENCE,
      limitation_en:
        "Single-class ('Waste') with moderate recall (0.497) and mAP50 (0.539); default threshold 0.25 balances missed piles vs. false positives.",
      limitation_ar:
        'فئة واحدة فقط (Waste) باستدعاء متوسط (٠.٤٩٧) وmAP50 (٠.٥٣٩)؛ عتبة ٠.٢٥ توازن بين الاكتشاف والإنذارات الكاذبة.',
      error: wasteFile.exists
        ? 'Python Ultralytics runtime required to execute YOLO .pt inference.'
        : 'Model file models/waste/best.pt not present yet.',
    },
    {
      id: 'road_detector',
      name_en: 'Road Damage / Pothole Detector',
      name_ar: 'كاشف الحفر وتلف الطرق (YOLO)',
      status: 'unavailable',
      path: roadFile.resolved,
      mtime: roadFile.mtime,
      classes: ['Road Damage'],
      architecture: "YOLOv8 single-class detector ('Road Damage' / 'pothole')",
      metrics: { note: 'Drop models/road/best.pt and run FastAPI backend to activate.' },
      default_confidence_threshold: DEFAULT_DETECTION_CONFIDENCE,
      limitation_en:
        'Hot-reloads automatically when models/road/best.pt is provided; reports unavailable cleanly without fabricating boxes.',
      limitation_ar:
        'يتم تحميله تلقائياً فور وضع models/road/best.pt؛ يظهر كغير متاح بوضوح دون تزييف نتائج.',
      error: roadFile.exists
        ? 'Python Ultralytics runtime required to execute YOLO .pt inference.'
        : 'Model file models/road/best.pt not present yet.',
    },
  ];
}

export function createSqliteApiApp(options?: { rootDir?: string; demoMode?: boolean }): {
  router: express.Router;
  db: DatabaseSync;
  uploadDir: string;
} {
  const rootDir = options?.rootDir || process.cwd();
  const dbPath = getDbPath(rootDir);
  const uploadDir = getUploadDir(rootDir);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(uploadDir, { recursive: true });

  const db = new DatabaseSync(dbPath);
  const demoMode = options?.demoMode ?? process.env.DEMO_MODE !== 'false';
  initDatabase(db, demoMode);

  const router = express.Router();
  router.use(express.json({ limit: '2mb' }));

  // Sliding-window rate limiter on POST /reports
  const rateBuckets = new Map<string, number[]>();
  const checkRateLimit = (ip: string): boolean => {
    const now = Date.now();
    const list = (rateBuckets.get(ip) || []).filter((t) => now - t < 60_000);
    if (list.length >= 20) {
      rateBuckets.set(ip, list);
      return false;
    }
    list.push(now);
    rateBuckets.set(ip, list);
    return true;
  };

  router.get('/health', (_req, res) => {
    const total = (db.prepare('SELECT COUNT(*) AS c FROM reports').get() as { c: number }).c;
    const demoCnt = (db.prepare('SELECT COUNT(*) AS c FROM reports WHERE is_demo = 1').get() as { c: number }).c;
    res.json({
      status: 'ok',
      runtime: 'node_sqlite_fallback',
      demo_mode: demoMode,
      total_reports: total,
      demo_reports: demoCnt,
      categories: CATEGORIES,
      priority_levels: PRIORITY_LEVELS,
      priority_meta: PRIORITY_META,
      priority_disclaimer: PRIORITY_DISCLAIMER,
      statuses: REPORT_STATUSES,
    });
  });

  router.get('/health/models', (_req, res) => {
    const models = getModelHealthList(rootDir);
    res.json({
      models,
      loaded_count: models.filter((m) => m.status === 'loaded').length,
      total_count: models.length,
    });
  });

  router.get('/reports', (req, res) => {
    const { whereSql, params } = buildFilterWhere(req.query as Record<string, unknown>);
    const sortByRaw = typeof req.query.sort_by === 'string' ? req.query.sort_by : 'created_at';
    const sortDirRaw = typeof req.query.sort_dir === 'string' ? req.query.sort_dir : 'desc';
    const allowedSort = new Set(['created_at', 'priority', 'status', 'nlp_confidence', 'nearby_count', 'id']);
    const sortBy = allowedSort.has(sortByRaw) ? sortByRaw : 'created_at';
    const orderCol =
      sortBy === 'priority'
        ? "CASE priority WHEN 'Critical' THEN 4 WHEN 'High' THEN 3 WHEN 'Medium' THEN 2 ELSE 1 END"
        : sortBy;
    const dirSql = sortDirRaw.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(200, Math.max(1, Number(req.query.page_size || 25)));
    const offset = (page - 1) * pageSize;

    const total = (db.prepare(`SELECT COUNT(*) AS c FROM reports WHERE ${whereSql}`).get(...params) as { c: number }).c;
    const rows = db
      .prepare(`SELECT * FROM reports WHERE ${whereSql} ORDER BY ${orderCol} ${dirSql}, id DESC LIMIT ? OFFSET ?`)
      .all(...params, pageSize, offset) as Array<Record<string, unknown>>;

    res.json({
      items: rows.map((r) => serializeRow(r)),
      total,
      page,
      page_size: pageSize,
      total_pages: Math.max(1, Math.ceil(total / pageSize)),
    });
  });

  router.get('/reports/map', (req, res) => {
    const { whereSql, params } = buildFilterWhere(req.query as Record<string, unknown>);
    const limit = Math.min(10000, Math.max(1, Number(req.query.limit || 5000)));
    const rows = db
      .prepare(
        `SELECT id, description, category, priority, priority_source, status, lat, lng,
                district, address, image_path, detections_json, nlp_confidence,
                nlp_low_confidence, nearby_count, is_demo, created_at
         FROM reports WHERE ${whereSql} ORDER BY created_at DESC LIMIT ?`
      )
      .all(...params, limit) as Array<Record<string, unknown>>;

    const items = rows.map((r) => ({
      id: Number(r.id),
      description: String(r.description),
      category: String(r.category),
      priority: String(r.priority),
      priority_source: String(r.priority_source),
      status: String(r.status),
      lat: Number(r.lat),
      lng: Number(r.lng),
      district: String(r.district),
      address: String(r.address),
      image_path: r.image_path ? String(r.image_path) : null,
      detection_count: JSON.parse(String(r.detections_json || '[]')).length,
      nlp_confidence: Number(r.nlp_confidence),
      nlp_low_confidence: Boolean(r.nlp_low_confidence),
      nearby_count: Number(r.nearby_count),
      is_demo: Boolean(r.is_demo),
      created_at: String(r.created_at),
    }));
    res.json({ items, total: items.length });
  });

  router.get('/reports/stats', (req, res) => {
    const { whereSql, params } = buildFilterWhere(req.query as Record<string, unknown>);
    const rows = db
      .prepare(
        `SELECT id, category, priority, status, district, lat, lng, is_demo, created_at, resolved_at
         FROM reports WHERE ${whereSql}`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const byStatus: Record<ReportStatus, number> = { open: 0, in_progress: 0, resolved: 0, dismissed: 0 };
    const byPriority: Record<PriorityLevel, number> = { Low: 0, Medium: 0, High: 0, Critical: 0 };
    const byCategory: Record<CategoryKey, number> = {
      road_damage: 0,
      waste_accumulation: 0,
      street_lighting: 0,
      water_drainage: 0,
      sidewalk_obstruction: 0,
      other: 0,
    };
    const byDistrict: Record<string, number> = {};
    const byDay: Record<string, number> = {};
    const resolveHours: number[] = [];
    const buckets = new Map<string, Array<Record<string, unknown>>>();
    let demoCount = 0;

    for (const r of rows) {
      if (r.is_demo) demoCount++;
      const st = (String(r.status) in byStatus ? String(r.status) : 'open') as ReportStatus;
      byStatus[st]++;
      const pr = (String(r.priority) in byPriority ? String(r.priority) : 'Medium') as PriorityLevel;
      byPriority[pr]++;
      const cat = (String(r.category) in byCategory ? String(r.category) : 'other') as CategoryKey;
      byCategory[cat]++;
      const dist = String(r.district || 'Unknown');
      byDistrict[dist] = (byDistrict[dist] || 0) + 1;
      const dayKey = String(r.created_at).slice(0, 10);
      byDay[dayKey] = (byDay[dayKey] || 0) + 1;

      if (r.resolved_at && r.created_at) {
        const diff = (Date.parse(String(r.resolved_at)) - Date.parse(String(r.created_at))) / 3600000;
        if (Number.isFinite(diff) && diff >= 0) resolveHours.push(Math.max(0.5, diff));
      }

      const glat = Math.round(Number(r.lat) / 0.008) * 0.008;
      const glng = Math.round(Number(r.lng) / 0.008) * 0.008;
      const key = `${glat.toFixed(4)},${glng.toFixed(4)}`;
      const list = buckets.get(key) || [];
      list.push(r);
      buckets.set(key, list);
    }

    const avgResolveHours = resolveHours.length
      ? Number((resolveHours.reduce((a, b) => a + b, 0) / resolveHours.length).toFixed(1))
      : 0;
    const timeline = Object.entries(byDay)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, count]) => ({ date, count }));
    const topDistricts = Object.entries(byDistrict)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([district, count]) => ({ district, count }));

    const hotspots = Array.from(buckets.values())
      .filter((b) => b.length >= 3)
      .sort((a, b) => b.length - a.length)
      .slice(0, 10)
      .map((bucket) => ({
        lat: Number((bucket.reduce((s, r) => s + Number(r.lat), 0) / bucket.length).toFixed(5)),
        lng: Number((bucket.reduce((s, r) => s + Number(r.lng), 0) / bucket.length).toFixed(5)),
        count: bucket.length,
        critical_count: bucket.filter((r) => r.priority === 'Critical').length,
        high_count: bucket.filter((r) => r.priority === 'High').length,
        district: String(bucket[0].district),
      }));

    res.json({
      total: rows.length,
      demo_count: demoCount,
      real_count: rows.length - demoCount,
      open: byStatus.open,
      in_progress: byStatus.in_progress,
      resolved: byStatus.resolved,
      dismissed: byStatus.dismissed,
      critical: byPriority.Critical,
      avg_resolve_hours: avgResolveHours,
      by_status: byStatus,
      by_priority: byPriority,
      by_category: byCategory,
      top_districts: topDistricts,
      timeline,
      hotspots,
    });
  });

  router.get('/reports/export', (req, res) => {
    const { whereSql, params } = buildFilterWhere(req.query as Record<string, unknown>);
    const rows = db
      .prepare(`SELECT * FROM reports WHERE ${whereSql} ORDER BY created_at DESC LIMIT 5000`)
      .all(...params) as Array<Record<string, unknown>>;

    const header = [
      'id',
      'created_at',
      'district',
      'address',
      'category',
      'priority',
      'priority_source',
      'status',
      'nlp_confidence',
      'nearby_count',
      'is_demo',
      'lat',
      'lng',
      'description',
    ].join(',');
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((r) =>
      [
        r.id,
        r.created_at,
        r.district,
        r.address,
        r.category,
        r.priority,
        r.priority_source,
        r.status,
        r.nlp_confidence,
        r.nearby_count,
        r.is_demo,
        r.lat,
        r.lng,
        r.description,
      ]
        .map(esc)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="smartcity360_reports.csv"');
    res.send([header, ...lines].join('\n'));
  });

  router.get('/reports/:id', (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ detail: { en: 'Report not found.', ar: 'البلاغ غير موجود.' } });
      return;
    }
    const events = db
      .prepare('SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC')
      .all(id) as Array<Record<string, unknown>>;
    res.json(serializeRow(row, events));
  });

  router.post('/reports', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({
        detail: {
          en: 'Too many submissions in a short window. Please wait a minute and try again.',
          ar: 'تم إرسال عدد كبير من البلاغات في وقت قصير. يرجى الانتظار دقيقة ثم المحاولة مجدداً.',
        },
      });
      return;
    }

    const ct = req.headers['content-type'] || '';
    let fields: Record<string, string> = {};
    let files: ReturnType<typeof parseMultipart>['files'] = {};

    if (ct.includes('application/json') && req.body && typeof req.body === 'object') {
      fields = req.body as Record<string, string>;
    } else {
      let rawBody: Buffer;
      try {
        rawBody = await readRequestBody(req, MAX_UPLOAD_BYTES + 256 * 1024);
      } catch {
        res.status(413).json({
          detail: {
            en: `Image exceeds maximum allowed size of ${MAX_UPLOAD_MB} MB.`,
            ar: `حجم الصورة يتجاوز الحد الأقصى المسموح به (${MAX_UPLOAD_MB} ميجابايت).`,
          },
        });
        return;
      }

      if (ct.includes('multipart/form-data')) {
        try {
          const parsed = parseMultipart(rawBody, ct);
          fields = parsed.fields;
          files = parsed.files;
        } catch {
          res.status(400).json({
            detail: { en: 'Invalid multipart upload payload.', ar: 'بيانات الرفع غير صالحة.' },
          });
          return;
        }
      } else if (ct.includes('application/json')) {
        try {
          fields = JSON.parse(rawBody.toString('utf8'));
        } catch {
          res.status(400).json({
            detail: { en: 'Invalid JSON payload.', ar: 'صيغة JSON غير صالحة.' },
          });
          return;
        }
      }
    }

    const description = sanitizeText(fields.description || '', 2000);
    if (description.length < 4) {
      res.status(400).json({
        detail: {
          en: 'Please provide a complaint description (at least 4 characters).',
          ar: 'يرجى كتابة وصف واضح للبلاغ (٤ أحرف على الأقل).',
        },
      });
      return;
    }

    const lat = Number(fields.lat);
    const lng = Number(fields.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({
        detail: { en: 'Invalid geographic coordinates.', ar: 'إحداثيات الموقع الجغرافي غير صالحة.' },
      });
      return;
    }

    const district = sanitizeText(fields.district || 'Downtown Cairo', 120);
    const address = sanitizeText(fields.address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`, 300);

    let imageUrl: string | null = null;
    let imgWidth: number | null = null;
    let imgHeight: number | null = null;
    const visionStatus: Record<string, string> = { waste: 'skipped', road: 'skipped' };

    const imageFile = files.image;
    if (imageFile) {
      if (imageFile.buffer.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({
          detail: {
            en: `Image exceeds maximum allowed size of ${MAX_UPLOAD_MB} MB.`,
            ar: `حجم الصورة يتجاوز الحد الأقصى المسموح به (${MAX_UPLOAD_MB} ميجابايت).`,
          },
        });
        return;
      }
      const imgMeta = validateAndInspectImage(imageFile.buffer);
      if (!imgMeta) {
        res.status(400).json({
          detail: {
            en: 'Uploaded file is not a valid JPG, PNG, or WebP image.',
            ar: 'الملف المرفق ليس صورة صالحة بصيغة JPG أو PNG أو WebP.',
          },
        });
        return;
      }
      const safeName = `report_${crypto.randomBytes(8).toString('hex')}.${imgMeta.ext}`;
      const target = path.resolve(uploadDir, safeName);
      if (!target.startsWith(path.resolve(uploadDir) + path.sep)) {
        res.status(400).json({ detail: { en: 'Invalid file path.', ar: 'مسار غير صالح.' } });
        return;
      }
      fs.writeFileSync(target, imageFile.buffer);
      imageUrl = `/uploads/${safeName}`;
      imgWidth = imgMeta.width;
      imgHeight = imgMeta.height;
      // Honest reporting: without Python Ultralytics + .pt weights, YOLO models are unavailable
      visionStatus.waste = 'unavailable';
      visionStatus.road = 'unavailable';
    }

    const nlpRes = classifyComplaintFallback(description);

    // Count nearby reports within NEARBY_RADIUS_KM & NEARBY_WINDOW_DAYS
    const cutoffIso = new Date(Date.now() - NEARBY_WINDOW_DAYS * 86400_000).toISOString();
    const candidates = db
      .prepare('SELECT id, lat, lng FROM reports WHERE created_at >= ?')
      .all(cutoffIso) as Array<{ id: number; lat: number; lng: number }>;
    const nearbyCount = candidates.filter((c) => haversineKm(lat, lng, c.lat, c.lng) <= NEARBY_RADIUS_KM).length;

    const prioRes = estimatePriorityBaseline(
      nlpRes.category,
      [],
      description,
      Boolean(imageUrl),
      nearbyCount
    );
    const nowIso = new Date().toISOString();

    const insertRes = db
      .prepare(
        `INSERT INTO reports (
          description, normalized_text, category, nlp_raw_label, nlp_confidence,
          nlp_low_confidence, nlp_top3_json, nlp_source, priority, priority_source,
          priority_probabilities_json, contributing_factors_json, status, lat, lng,
          district, address, image_path, image_width, image_height, detections_json,
          vision_status_json, nearby_count, is_demo, created_at, updated_at, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, 0, ?, ?, NULL)`
      )
      .run(
        description,
        nlpRes.normalized_text,
        nlpRes.category,
        nlpRes.raw_label,
        nlpRes.confidence,
        nlpRes.low_confidence ? 1 : 0,
        JSON.stringify(nlpRes.top_3),
        nlpRes.source,
        prioRes.priority,
        prioRes.priority_source,
        JSON.stringify(prioRes.probabilities),
        JSON.stringify(prioRes.contributing_factors),
        lat,
        lng,
        district,
        address,
        imageUrl,
        imgWidth,
        imgHeight,
        JSON.stringify(visionStatus),
        nearbyCount,
        nowIso,
        nowIso
      );

    const rid = Number(insertRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
       VALUES (?, 'created', 'open', 'Citizen report submitted and analyzed', 'تم استلام البلاغ وتحليله', ?)`
    ).run(rid, nowIso);

    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(rid) as Record<string, unknown>;
    const events = db
      .prepare('SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC')
      .all(rid) as Array<Record<string, unknown>>;
    res.status(201).json(serializeRow(row, events));
  });

  router.post('/reports/:id/reanalyze', (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ detail: { en: 'Report not found.', ar: 'البلاغ غير موجود.' } });
      return;
    }
    const events = db
      .prepare('SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC')
      .all(id) as Array<Record<string, unknown>>;
    res.json(serializeRow(row, events));
  });

  router.patch('/reports/:id/status', (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status as ReportStatus;
    if (!REPORT_STATUSES.includes(status)) {
      res.status(400).json({ detail: { en: 'Invalid status value.', ar: 'قيمة الحالة غير صالحة.' } });
      return;
    }
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ detail: { en: 'Report not found.', ar: 'البلاغ غير موجود.' } });
      return;
    }
    const nowIso = new Date().toISOString();
    const resolvedAt = status === 'resolved' ? nowIso : null;
    db.prepare('UPDATE reports SET status = ?, updated_at = ?, resolved_at = ? WHERE id = ?').run(
      status,
      nowIso,
      resolvedAt,
      id
    );
    const noteEn = sanitizeText(req.body?.note_en || `Status changed to ${status}`);
    const noteAr = sanitizeText(req.body?.note_ar || `تم تغيير الحالة إلى ${status}`);
    db.prepare(
      `INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
       VALUES (?, 'status_changed', ?, ?, ?, ?)`
    ).run(id, status, noteEn, noteAr, nowIso);

    const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown>;
    const events = db
      .prepare('SELECT * FROM report_events WHERE report_id = ? ORDER BY created_at ASC')
      .all(id) as Array<Record<string, unknown>>;
    res.json(serializeRow(updated, events));
  });

  router.post('/reports/bulk-status', (req, res) => {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
    const status = req.body?.status as ReportStatus;
    if (!ids.length || !REPORT_STATUSES.includes(status)) {
      res.status(400).json({ detail: { en: 'Invalid bulk update request.', ar: 'طلب التحديث الجماعي غير صالح.' } });
      return;
    }
    const nowIso = new Date().toISOString();
    const resolvedAt = status === 'resolved' ? nowIso : null;
    const placeholders = ids.map(() => '?').join(',');
    db.prepare(`UPDATE reports SET status = ?, updated_at = ?, resolved_at = ? WHERE id IN (${placeholders})`).run(
      status,
      nowIso,
      resolvedAt,
      ...ids
    );
    const ins = db.prepare(
      `INSERT INTO report_events (report_id, event_type, status, note_en, note_ar, created_at)
       VALUES (?, 'status_changed', ?, ?, ?, ?)`
    );
    for (const rid of ids) {
      ins.run(rid, status, `Bulk update to ${status}`, `تحديث جماعي إلى ${status}`, nowIso);
    }
    res.json({ updated: ids.length, status });
  });

  router.delete('/reports/:id', (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT id FROM reports WHERE id = ?').get(id) as { id: number } | undefined;
    if (!row) {
      res.status(404).json({ detail: { en: 'Report not found.', ar: 'البلاغ غير موجود.' } });
      return;
    }
    db.prepare('DELETE FROM reports WHERE id = ?').run(id);
    res.json({ deleted: true, id });
  });

  router.post('/playground/nlp', (req, res) => {
    const text = sanitizeText(req.body?.text || '', 2000);
    if (text.length < 2) {
      res.status(400).json({
        detail: { en: 'Enter at least 2 characters to test.', ar: 'أدخل حرفين على الأقل للاختبار.' },
      });
      return;
    }
    const nlp = classifyComplaintFallback(text);
    const priority = estimatePriorityBaseline(nlp.category, [], text, false, 0);
    res.json({ nlp, priority });
  });

  router.post('/playground/vision', async (req, res) => {
    let rawBody: Buffer;
    try {
      rawBody = await readRequestBody(req, MAX_UPLOAD_BYTES + 256 * 1024);
    } catch {
      res.status(413).json({
        detail: {
          en: `Image exceeds maximum allowed size of ${MAX_UPLOAD_MB} MB.`,
          ar: `حجم الصورة يتجاوز الحد الأقصى المسموح به (${MAX_UPLOAD_MB} ميجابايت).`,
        },
      });
      return;
    }
    const ct = req.headers['content-type'] || '';
    if (!ct.includes('multipart/form-data')) {
      res.status(400).json({ detail: { en: 'Multipart image upload required.', ar: 'مطلوب رفع صورة.' } });
      return;
    }
    const parsed = parseMultipart(rawBody, ct);
    const imageFile = parsed.files.image;
    if (!imageFile) {
      res.status(400).json({ detail: { en: 'No image uploaded.', ar: 'لم يتم إرفاق صورة.' } });
      return;
    }
    const imgMeta = validateAndInspectImage(imageFile.buffer);
    if (!imgMeta) {
      res.status(400).json({
        detail: { en: 'Invalid image file.', ar: 'ملف الصورة غير صالح.' },
      });
      return;
    }
    const safeName = `playground_${crypto.randomBytes(8).toString('hex')}.${imgMeta.ext}`;
    const target = path.resolve(uploadDir, safeName);
    fs.writeFileSync(target, imageFile.buffer);
    const conf = Number(parsed.fields.confidence_threshold || DEFAULT_DETECTION_CONFIDENCE);
    res.json({
      image_width: imgMeta.width,
      image_height: imgMeta.height,
      confidence_threshold: conf,
      model_statuses: { waste: 'unavailable', road: 'unavailable' },
      detections: [],
      image_url: `/uploads/${safeName}`,
    });
  });

  return { router, db, uploadDir };
}
