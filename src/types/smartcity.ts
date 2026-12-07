export type Language = 'en' | 'ar';
export type ThemeMode = 'light' | 'dark';

export type CategoryKey =
  | 'road_damage'
  | 'waste_accumulation'
  | 'street_lighting'
  | 'water_drainage'
  | 'sidewalk_obstruction'
  | 'other';

export type PriorityLevel = 'Low' | 'Medium' | 'High' | 'Critical';
export type ReportStatus = 'open' | 'in_progress' | 'resolved' | 'dismissed';

export interface NlpTopPrediction {
  raw_label: string;
  category: CategoryKey;
  probability: number;
}

export interface DetectionBox {
  model_key: string;
  label: string;
  confidence: number;
  bbox_pixel: [number, number, number, number];
  bbox_norm: [number, number, number, number];
  area_ratio: number;
}

export interface ContributingFactor {
  key: string;
  label_en: string;
  label_ar: string;
  impact: number;
}

export interface TimelineEvent {
  id: number;
  event_type: string;
  status: string;
  note_en: string;
  note_ar: string;
  created_at: string;
}

export interface ReportRecord {
  id: number;
  description: string;
  normalized_text: string;
  category: CategoryKey;
  nlp_raw_label: string;
  nlp_confidence: number;
  nlp_low_confidence: boolean;
  nlp_top3: NlpTopPrediction[];
  nlp_source: string;
  priority: PriorityLevel;
  priority_source: 'ml' | 'rule_baseline' | string;
  priority_probabilities: Record<PriorityLevel, number>;
  contributing_factors: ContributingFactor[];
  status: ReportStatus;
  lat: number;
  lng: number;
  district: string;
  address: string;
  image_path: string | null;
  image_width: number | null;
  image_height: number | null;
  detections: DetectionBox[];
  vision_status: Record<string, string>;
  nearby_count: number;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  timeline?: TimelineEvent[];
}

export interface MapReportItem {
  id: number;
  description: string;
  category: CategoryKey;
  priority: PriorityLevel;
  priority_source: string;
  status: ReportStatus;
  lat: number;
  lng: number;
  district: string;
  address: string;
  image_path: string | null;
  detection_count: number;
  nlp_confidence: number;
  nlp_low_confidence: boolean;
  nearby_count: number;
  is_demo: boolean;
  created_at: string;
}

export interface HotspotZone {
  lat: number;
  lng: number;
  count: number;
  critical_count: number;
  high_count: number;
  district: string;
}

export interface DashboardStats {
  total: number;
  demo_count: number;
  real_count: number;
  open: number;
  in_progress: number;
  resolved: number;
  dismissed: number;
  critical: number;
  avg_resolve_hours: number;
  by_status: Record<ReportStatus, number>;
  by_priority: Record<PriorityLevel, number>;
  by_category: Record<CategoryKey, number>;
  top_districts: Array<{ district: string; count: number }>;
  timeline: Array<{ date: string; count: number }>;
  hotspots: HotspotZone[];
}

export interface ModelHealthInfo {
  id: string;
  name_en: string;
  name_ar: string;
  status: 'loaded' | 'unavailable';
  fallback_active?: boolean;
  path: string;
  mtime: number | null;
  classes: string[];
  label_mapping?: Record<string, CategoryKey>;
  feature_names?: string[];
  architecture: string;
  metrics: Record<string, number | string>;
  default_confidence_threshold?: number;
  low_confidence_threshold?: number;
  limitation_en: string;
  limitation_ar: string;
  error?: string | null;
}

export interface GlobalFilters {
  q: string;
  category: CategoryKey | 'all';
  priority: PriorityLevel | 'all';
  status: ReportStatus | 'all';
  district: string | 'all';
  source: 'all' | 'real' | 'demo';
  date_from: string;
  date_to: string;
}

export interface BilingualErrorPayload {
  en: string;
  ar: string;
}
