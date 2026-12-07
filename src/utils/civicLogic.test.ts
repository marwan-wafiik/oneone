import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignFeatureVector,
  buildPriorityFeatures,
  classifyComplaintFallback,
  detectHotspots,
  estimatePriorityBaseline,
  formatCivicNumber,
  haversineKm,
  isPointInPolygon,
  MODEL_LABEL_TO_CATEGORY,
  normalizeArabic,
  PRIORITY_LEVELS,
} from './civicLogic';
import type { MapReportItem } from '../types/smartcity';

test('normalizeArabic strips diacritics, normalizes alef/teh marbuta, and converts Arabic-Indic digits', () => {
  const input = 'أَكْـــوَام زِبَالةٍ وَحُفْرَةٌ ٢٥ https://example.com';
  const out = normalizeArabic(input);
  assert.equal(out.includes('أ'), false);
  assert.equal(out.includes('ة'), false);
  assert.equal(out.includes('٢'), false);
  assert.equal(out.includes('25'), true);
  assert.equal(out.includes('http'), false);
});

test('MODEL_LABEL_TO_CATEGORY maps all 6 trained NLP labels including Traffic Issues -> sidewalk_obstruction', () => {
  assert.equal(MODEL_LABEL_TO_CATEGORY['Road Damage'], 'road_damage');
  assert.equal(MODEL_LABEL_TO_CATEGORY['Waste Accumulation'], 'waste_accumulation');
  assert.equal(MODEL_LABEL_TO_CATEGORY['Street Lighting'], 'street_lighting');
  assert.equal(MODEL_LABEL_TO_CATEGORY['Water Problems'], 'water_drainage');
  assert.equal(MODEL_LABEL_TO_CATEGORY['Traffic Issues'], 'sidewalk_obstruction');
  assert.equal(MODEL_LABEL_TO_CATEGORY['Other'], 'other');
});

test('alignFeatureVector preserves exact bundle feature_names order and defaults missing keys to 0', () => {
  const feats = buildPriorityFeatures(
    'waste_accumulation',
    [{ model_key: 'waste', label: 'Waste', confidence: 0.64, bbox_pixel: [0, 0, 10, 10], bbox_norm: [0, 0, 0.2, 0.2], area_ratio: 0.04 }],
    'زبالة خطيرة أمام المدرسة',
    true,
    4
  );
  const vec = alignFeatureVector(feats, ['nearby_count', 'missing_feature', 'has_image', 'max_confidence', 'category_waste_accumulation']);
  assert.deepEqual(vec, [4, 0, 1, 0.64, 1]);
});

test('estimatePriorityBaseline outputs 4 canonical priority levels and probabilities summing to ~1', () => {
  const crit = estimatePriorityBaseline('water_drainage', [], 'انفجار ماسورة مياه وغرق الشارع عاجل خطر', true, 6);
  assert.equal(PRIORITY_LEVELS.includes(crit.priority), true);
  assert.equal(crit.priority, 'Critical');
  assert.equal(crit.priority_source, 'rule_baseline');
  const sum = Object.values(crit.probabilities).reduce((a, b) => a + b, 0);
  assert.equal(Math.abs(sum - 1) < 0.02, true);

  const low = estimatePriorityBaseline('other', [], 'طلب استفسار بسيط', false, 0);
  assert.equal(low.priority, 'Low');
});

test('classifyComplaintFallback detects traffic obstruction in Arabic and marks unavailable model source', () => {
  const res = classifyComplaintFallback('إشغال الرصيف وتكدس مروري أمام الموقف');
  assert.equal(res.category, 'sidewalk_obstruction');
  assert.equal(res.source, 'unavailable');
  assert.equal(res.top_3.length, 3);
});

test('spatial helpers compute haversine distance, polygon containment, and hotspots accurately', () => {
  const km = haversineKm(30.0444, 31.2357, 30.0454, 31.2357);
  assert.equal(km > 0.09 && km < 0.13, true);

  const square = [
    { lat: 30.0, lng: 31.2 },
    { lat: 30.0, lng: 31.3 },
    { lat: 30.1, lng: 31.3 },
    { lat: 30.1, lng: 31.2 },
  ];
  assert.equal(isPointInPolygon({ lat: 30.05, lng: 31.25 }, square), true);
  assert.equal(isPointInPolygon({ lat: 30.2, lng: 31.25 }, square), false);

  const pts: MapReportItem[] = Array.from({ length: 5 }, (_, idx) => ({
    id: idx + 1,
    description: 'test',
    category: 'road_damage',
    priority: idx === 0 ? 'Critical' : 'High',
    priority_source: 'rule_baseline',
    status: 'open',
    lat: 30.0561 + idx * 0.0002,
    lng: 31.3301,
    district: 'Nasr City',
    address: 'Nasr City',
    image_path: null,
    detection_count: 0,
    nlp_confidence: 0.7,
    nlp_low_confidence: false,
    nearby_count: 4,
    is_demo: true,
    created_at: '2026-12-01T00:00:00Z',
  }));
  const zones = detectHotspots(pts, 4);
  assert.equal(zones.length, 1);
  assert.equal(zones[0].count, 5);
  assert.equal(zones[0].critical_count, 1);
});

test('formatCivicNumber optionally formats Arabic-Indic digits only when toggled', () => {
  assert.equal(formatCivicNumber(240, 'ar', false), '240');
  assert.equal(formatCivicNumber(240, 'ar', true), '٢٤٠');
  assert.equal(formatCivicNumber(240, 'en', true), '240');
});
