import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { ApiError, submitReport } from '../api/client';
import { BBoxCanvasOverlay } from '../components/BBoxCanvasOverlay';
import { GoogleMapLocationPicker } from '../components/GoogleMapLocationPicker';
import { PriorityBadge } from '../components/PriorityBadge';
import { useApp } from '../context/AppContext';
import type { ReportRecord } from '../types/smartcity';
import {
  CAIRO_DISTRICTS,
  CATEGORIES,
  DEFAULT_DETECTION_CONFIDENCE,
  EGYPTIAN_DIALECT_CHIPS,
  PRIORITY_LEVELS,
  PRIORITY_META,
} from '../utils/civicLogic';

export const SubmitReportPage: React.FC = () => {
  const { lang, t, fmtNum, navigate, pushToast, triggerRefresh } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [description, setDescription] = useState('');
  const [district, setDistrict] = useState('Nasr City');
  const [address, setAddress] = useState('Abbas El Akkad St, Nasr City');
  const [coords, setCoords] = useState({ lat: 30.0561, lng: 31.3301 });
  const [confThreshold, setConfThreshold] = useState(DEFAULT_DETECTION_CONFIDENCE);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(0);
  const [result, setResult] = useState<ReportRecord | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);

  const attachFile = (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      pushToast(
        'error',
        lang === 'ar' ? 'حجم الصورة يتجاوز الحد الأقصى (١٠ ميجابايت).' : 'Image exceeds 10 MB limit.'
      );
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const loadSamplePhoto = async (url: string, fileName: string) => {
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
      attachFile(file);
    } catch {
      pushToast('error', lang === 'ar' ? 'تعذر تحميل الصورة النموذجية.' : 'Could not load sample image.');
    }
  };

  const handleChipClick = (chip: (typeof EGYPTIAN_DIALECT_CHIPS)[number]) => {
    setDescription(chip.text);
    const dist = CAIRO_DISTRICTS.find((d) => d.en === chip.district);
    if (dist) {
      setDistrict(dist.en);
      setCoords({ lat: dist.lat, lng: dist.lng });
      setAddress(`${dist.en}, Cairo`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 5) {
      pushToast(
        'error',
        lang === 'ar'
          ? 'يرجى كتابة وصف واضح للمشكلة (٥ أحرف على الأقل).'
          : 'Please enter a complaint description (at least 5 characters).'
      );
      return;
    }

    setSubmitting(true);
    setActiveStep(1);
    const t2 = window.setTimeout(() => setActiveStep(2), 320);
    const t3 = window.setTimeout(() => setActiveStep(3), 640);

    try {
      const created = await submitReport({
        description: description.trim(),
        lat: coords.lat,
        lng: coords.lng,
        district,
        address: address.trim(),
        confidenceThreshold: confThreshold,
        image: imageFile,
      });
      setResult(created);
      triggerRefresh();
      pushToast(
        'success',
        lang === 'ar'
          ? `تم تحليل وحفظ البلاغ #${created.id}`
          : `Report #${created.id} analyzed and saved.`
      );
    } catch (err) {
      if (err instanceof ApiError) {
        pushToast('error', err.localized(lang));
      } else {
        pushToast('error', lang === 'ar' ? 'حدث خطأ أثناء إرسال البلاغ.' : 'Failed to submit report.');
      }
    } finally {
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      setActiveStep(0);
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          {t('submit_title')}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">{t('submit_subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Intake Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5"
        >
          {/* Image Dropzone */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold text-[var(--text-primary)]">
                {lang === 'ar' ? 'صورة الشارع (اختياري)' : 'Street Photo (Optional)'}
              </label>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    void loadSamplePhoto(
                      '/src/assets/images/sample_waste_street_1796590048473.jpg',
                      'sample_waste_street.jpg'
                    )
                  }
                  className="text-[var(--accent)] hover:underline"
                >
                  {lang === 'ar' ? 'تجربة صورة قمامة' : 'Use waste sample'}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() =>
                    void loadSamplePhoto(
                      '/src/assets/images/sample_road_pothole_1796590049006.jpg',
                      'sample_road_pothole.jpg'
                    )
                  }
                  className="text-[var(--accent)] hover:underline"
                >
                  {lang === 'ar' ? 'تجربة صورة حفرة' : 'Use pothole sample'}
                </button>
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) attachFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`relative rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--accent)]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => attachFile(e.target.files?.[0] ?? null)}
              />
              {previewUrl ? (
                <div className="flex items-center justify-between gap-4 text-start">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={previewUrl}
                      alt="Selected preview"
                      className="w-16 h-16 rounded-lg object-cover border border-[var(--border-hairline)] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{imageFile?.name}</p>
                      <p className="text-xs text-[var(--text-muted)] font-mono">
                        {imageFile ? `${Math.round(imageFile.size / 1024)} KB` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      clearImage();
                    }}
                    aria-label="Remove image"
                    className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload className="w-6 h-6 mx-auto text-[var(--accent)]" aria-hidden="true" />
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {t('submit_dropzone')}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">{t('submit_dropzone_hint')}</p>
                </div>
              )}
            </div>
          </div>

          {/* Description + Dialect Chips */}
          <div className="space-y-2">
            <label
              htmlFor="complaint-description"
              className="block text-sm font-semibold text-[var(--text-primary)]"
            >
              {t('submit_desc_label')}
            </label>
            <textarea
              id="complaint-description"
              rows={4}
              dir="auto"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('submit_desc_placeholder')}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <div className="space-y-1.5">
              <p className="text-xs text-[var(--text-muted)]">{t('submit_chips_label')}</p>
              <div className="flex flex-wrap gap-1.5">
                {EGYPTIAN_DIALECT_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => handleChipClick(chip)}
                    className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors"
                  >
                    {lang === 'ar' ? chip.label_ar : chip.label_en}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Location Picker */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <span>{t('submit_location_label')}</span>
              </label>
              <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
              </span>
            </div>

            <GoogleMapLocationPicker
              lat={coords.lat}
              lng={coords.lng}
              onChange={(next) => {
                setCoords({ lat: next.lat, lng: next.lng });
                if (next.address) setAddress(next.address);
                if (next.district) setDistrict(next.district);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label
                  htmlFor="district-select"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  {t('submit_district_label')}
                </label>
                <select
                  id="district-select"
                  value={district}
                  onChange={(e) => {
                    const chosen = CAIRO_DISTRICTS.find((d) => d.en === e.target.value);
                    setDistrict(e.target.value);
                    if (chosen) {
                      setCoords({ lat: chosen.lat, lng: chosen.lng });
                    }
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                >
                  {CAIRO_DISTRICTS.map((d) => (
                    <option key={d.en} value={d.en}>
                      {lang === 'ar' ? d.ar : d.en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="address-input"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  {lang === 'ar' ? 'أقرب معلم / عنوان' : 'Street / Landmark'}
                </label>
                <input
                  id="address-input"
                  type="text"
                  dir="auto"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
                />
              </div>
            </div>
          </div>

          {/* Confidence Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="conf-slider" className="font-semibold text-[var(--text-primary)]">
                {t('submit_conf_label')}
              </label>
              <span className="font-mono font-semibold text-[var(--accent)] tabular-nums">
                {confThreshold.toFixed(2)}
              </span>
            </div>
            <input
              id="conf-slider"
              type="range"
              min={0.1}
              max={0.85}
              step={0.05}
              value={confThreshold}
              onChange={(e) => setConfThreshold(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>

          {/* Submit CTA + 3-Step Pipeline Indicator */}
          <div className="space-y-3 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('submit_submitting')}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>{t('submit_btn')}</span>
                </>
              )}
            </button>

            {submitting && (
              <div className="grid grid-cols-3 gap-2 text-xs">
                {[t('step_vision'), t('step_nlp'), t('step_priority')].map((label, idx) => {
                  const stepNum = idx + 1;
                  const active = activeStep >= stepNum;
                  return (
                    <div
                      key={label}
                      className={`px-2.5 py-2 rounded-lg border text-center transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                          : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
                      }`}
                    >
                      {label}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </form>

        {/* Live AI Analysis Panel */}
        <aside className="lg:col-span-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <h2 className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <span>{t('result_title')}</span>
            </h2>
            {result && (
              <span className="font-mono text-xs text-[var(--accent)] font-semibold">
                #{fmtNum(result.id)}
              </span>
            )}
          </div>

          {!result ? (
            <div className="space-y-4 text-sm text-[var(--text-secondary)]">
              {previewUrl ? (
                <div className="rounded-xl overflow-hidden border border-[var(--border-hairline)]">
                  <img
                    src={previewUrl}
                    alt="Pending analysis"
                    className="w-full max-h-60 object-contain bg-[var(--bg-subtle)]"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-8 text-center text-[var(--text-muted)]">
                  <ImageIcon className="w-7 h-7 mx-auto mb-2 opacity-50" aria-hidden="true" />
                  <p className="text-xs">
                    {lang === 'ar'
                      ? 'أرسل البلاغ لعرض مخرجات التصنيف والأولوية ومربعات الرؤية الحاسوبية.'
                      : 'Submit the form to inspect Arabic NLP probabilities, 4-level priority factors, and live canvas detections.'}
                  </p>
                </div>
              )}
              <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-3.5 text-xs space-y-1.5">
                <p className="font-semibold text-[var(--text-primary)]">
                  {lang === 'ar' ? 'عقد التقييم الصادق:' : 'Transparent Inference Contract:'}
                </p>
                <p>
                  {lang === 'ar'
                    ? '• إذا كانت ملفات النماذج غير متوفرة، يعرض النظام الحالة بوضوح ويستخدم بديل القواعد الاسترشادية.'
                    : '• Missing model weights report "unavailable" rather than fabricating scores; priority falls back cleanly to rule_baseline.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Image + Canvas Overlay */}
              {result.image_path && (
                <div className="space-y-2">
                  <BBoxCanvasOverlay
                    imageUrl={result.image_path}
                    alt={`Report #${result.id}`}
                    detections={result.detections}
                    minConfidence={confThreshold}
                    showBoxes={showBoxes}
                    onToggleBoxes={() => setShowBoxes((v) => !v)}
                  />
                  {result.detections.length === 0 && (
                    <p className="text-xs text-[var(--text-muted)]">{t('result_no_boxes')}</p>
                  )}
                </div>
              )}

              {/* Predicted Category & Low-Confidence Flag */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--text-muted)]">{t('result_category')}</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {result.nlp_source === 'ml' ? t('source_ml') : t('source_unavailable')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-[var(--text-primary)]">
                    {CATEGORIES[result.category][lang]}
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[var(--accent)]">
                    {(result.nlp_confidence * 100).toFixed(1)}%
                  </span>
                </div>

                {result.nlp_low_confidence && (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t('result_low_conf')}</span>
                  </div>
                )}

                {/* Top-3 Probabilities */}
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    {t('result_top3')}
                  </p>
                  {result.nlp_top3.map((item) => (
                    <div key={item.raw_label} className="space-y-0.5">
                      <div className="flex justify-between text-xs">
                        <span>{CATEGORIES[item.category]?.[lang] ?? item.raw_label}</span>
                        <span className="font-mono tabular-nums">
                          {(item.probability * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)] rounded-full"
                          style={{ width: `${Math.min(100, item.probability * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4-Level Priority + Probabilities + Synthetic Disclaimer */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
                <p className="text-xs text-[var(--text-muted)]">{t('result_priority')}</p>
                <PriorityBadge
                  priority={result.priority}
                  source={result.priority_source}
                  showDisclaimer
                />

                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {PRIORITY_LEVELS.map((lvl) => {
                    const prob = result.priority_probabilities?.[lvl] ?? 0;
                    const meta = PRIORITY_META[lvl];
                    return (
                      <div
                        key={lvl}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-center"
                      >
                        <p className="text-[11px] font-medium truncate">{meta[lang]}</p>
                        <p
                          className="font-mono text-xs font-bold tabular-nums mt-0.5"
                          style={{ color: meta.color }}
                        >
                          {(prob * 100).toFixed(0)}%
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Contributing Factors + Nearby Count */}
              <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  {t('result_factors')}
                </p>
                <ul className="space-y-1.5 text-xs">
                  {result.contributing_factors.map((f) => (
                    <li
                      key={f.key}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
                    >
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                        <span>{lang === 'ar' ? f.label_ar : f.label_en}</span>
                      </span>
                      <span className="font-mono text-[var(--text-muted)] tabular-nums">
                        +{f.impact.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-[var(--text-muted)]">
                  {t('result_nearby')}:{' '}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {fmtNum(result.nearby_count)}
                  </span>
                </p>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('detail', result.id)}
                  className="flex-1 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
                >
                  {t('result_view_detail')}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('map', result.id)}
                  className="flex-1 px-4 py-2.5 rounded-xl text-xs font-semibold border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
                >
                  {t('result_view_map')}
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
