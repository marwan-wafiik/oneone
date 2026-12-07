import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Info,
  Play,
  Upload,
} from 'lucide-react';
import {
  ApiError,
  fetchModelsHealth,
  runPlaygroundNlp,
  runPlaygroundVision,
} from '../api/client';
import { BBoxCanvasOverlay } from '../components/BBoxCanvasOverlay';
import { PriorityBadge } from '../components/PriorityBadge';
import { useApp } from '../context/AppContext';
import type { CategoryKey, DetectionBox, ModelHealthInfo, PriorityLevel } from '../types/smartcity';
import {
  CATEGORIES,
  DEFAULT_DETECTION_CONFIDENCE,
  EGYPTIAN_DIALECT_CHIPS,
  PRIORITY_LEVELS,
  PRIORITY_META,
} from '../utils/civicLogic';

export const ModelCenterPage: React.FC = () => {
  const { lang, t, fmtNum, pushToast } = useApp();
  const [models, setModels] = useState<ModelHealthInfo[]>([]);

  const [nlpInput, setNlpInput] = useState(EGYPTIAN_DIALECT_CHIPS[0].text);
  const [nlpLoading, setNlpLoading] = useState(false);
  const [nlpResult, setNlpResult] = useState<Awaited<ReturnType<typeof runPlaygroundNlp>> | null>(
    null
  );

  const [visionFile, setVisionFile] = useState<File | null>(null);
  const [visionPreview, setVisionPreview] = useState<string | null>(null);
  const [visionThreshold, setVisionThreshold] = useState(DEFAULT_DETECTION_CONFIDENCE);
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<{
    detections: DetectionBox[];
    model_statuses: Record<string, string>;
    image_url: string;
  } | null>(null);

  useEffect(() => {
    fetchModelsHealth()
      .then((res) => setModels(res.models))
      .catch(() => {});
  }, []);

  const handleRunNlp = async () => {
    if (!nlpInput.trim()) return;
    setNlpLoading(true);
    try {
      const res = await runPlaygroundNlp(nlpInput.trim());
      setNlpResult(res);
    } catch (err) {
      if (err instanceof ApiError) pushToast('error', err.localized(lang));
    } finally {
      setNlpLoading(false);
    }
  };

  const attachVisionFile = (file: File | null) => {
    if (!file) return;
    if (visionPreview) URL.revokeObjectURL(visionPreview);
    setVisionFile(file);
    setVisionPreview(URL.createObjectURL(file));
    setVisionResult(null);
  };

  const loadSampleVision = async (url: string, name: string) => {
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      attachVisionFile(new File([blob], name, { type: blob.type || 'image/jpeg' }));
    } catch {
      pushToast('error', lang === 'ar' ? 'تعذر تحميل الصورة.' : 'Failed to load sample.');
    }
  };

  const handleRunVision = async () => {
    if (!visionFile) {
      pushToast(
        'info',
        lang === 'ar' ? 'اختر صورة أولاً أو استخدم صورة عينة.' : 'Select an image or sample first.'
      );
      return;
    }
    setVisionLoading(true);
    try {
      const res = await runPlaygroundVision(visionFile, visionThreshold);
      setVisionResult(res);
    } catch (err) {
      if (err instanceof ApiError) pushToast('error', err.localized(lang));
    } finally {
      setVisionLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          {t('models_title')}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">{t('models_subtitle')}</p>
      </div>

      {/* 4 Model Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {models.map((m) => (
          <div
            key={m.id}
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <h2 className="font-bold text-[var(--text-primary)]">
                    {lang === 'ar' ? m.name_ar : m.name_en}
                  </h2>
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1">{m.architecture}</p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold whitespace-nowrap ${
                  m.status === 'loaded'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {m.status === 'loaded' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span>{m.status === 'loaded' ? t('models_loaded') : t('models_unavailable')}</span>
              </span>
            </div>

            <div className="rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-3 py-2 text-xs font-mono text-[var(--text-secondary)] flex flex-wrap justify-between gap-2">
              <span>{m.path}</span>
              <span>
                mtime:{' '}
                {m.mtime ? new Date(m.mtime * 1000).toISOString().slice(0, 10) : 'not present'}
              </span>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {Object.entries(m.metrics).map(([k, v]) => {
                const isLongText = typeof v === 'string' && v.length > 18;
                return (
                  <div
                    key={k}
                    className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 ${
                      isLongText ? 'col-span-2 sm:col-span-4' : ''
                    }`}
                  >
                    <p className="text-[11px] text-[var(--text-muted)] truncate">{k}</p>
                    <p
                      className={`mt-0.5 text-[var(--text-primary)] ${
                        isLongText
                          ? 'text-xs font-medium'
                          : 'font-mono text-sm font-bold tabular-nums'
                      }`}
                    >
                      {typeof v === 'number' ? fmtNum(v) : String(v)}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Classes / Features */}
            <div className="text-xs text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">
                {lang === 'ar' ? 'الفئات / المستويات: ' : 'Outputs: '}
              </span>
              <span className="font-mono">{m.classes.join(', ')}</span>
            </div>

            {/* Honest Limitation Banner */}
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-950 dark:text-amber-200">
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{lang === 'ar' ? m.limitation_ar : m.limitation_en}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Live Inference Playground */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* NLP + Priority Playground */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <h2 className="font-bold text-[var(--text-primary)]">{t('models_play_nlp')}</h2>

          <div className="flex flex-wrap gap-1.5">
            {EGYPTIAN_DIALECT_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setNlpInput(chip.text)}
                className="px-2.5 py-1 rounded-lg text-xs border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
              >
                {lang === 'ar' ? chip.label_ar : chip.label_en}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            dir="auto"
            value={nlpInput}
            onChange={(e) => setNlpInput(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          />

          <button
            type="button"
            disabled={nlpLoading}
            onClick={() => void handleRunNlp()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t('models_run_nlp')}</span>
          </button>

          {nlpResult && (
            <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  {CATEGORIES[nlpResult.nlp.category as CategoryKey]?.[lang] ??
                    nlpResult.nlp.category}
                </span>
                <span className="font-mono text-[var(--text-muted)]">
                  source: {nlpResult.nlp.source} · {(nlpResult.nlp.confidence * 100).toFixed(1)}%
                </span>
              </div>

              <div className="space-y-1">
                {nlpResult.nlp.top_3.map((row) => (
                  <div key={row.raw_label} className="flex items-center justify-between font-mono">
                    <span>{row.raw_label}</span>
                    <span>{(row.probability * 100).toFixed(1)}%</span>
                  </div>
                ))}
              </div>

              <PriorityBadge
                priority={nlpResult.priority.priority as PriorityLevel}
                source={nlpResult.priority.priority_source}
                showDisclaimer
              />

              <div className="grid grid-cols-4 gap-1.5">
                {PRIORITY_LEVELS.map((lvl) => (
                  <div
                    key={lvl}
                    className="rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] p-2 text-center"
                  >
                    <span>{PRIORITY_META[lvl][lang]}</span>
                    <p className="font-mono font-bold mt-0.5">
                      {((nlpResult.priority.probabilities[lvl] ?? 0) * 100).toFixed(0)}%
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Vision Playground */}
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-[var(--text-primary)]">{t('models_play_vision')}</h2>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() =>
                  void loadSampleVision(
                    '/src/assets/images/sample_waste_street_1796590048473.jpg',
                    'sample_waste_street.jpg'
                  )
                }
                className="text-[var(--accent)] hover:underline"
              >
                {lang === 'ar' ? 'عينة قمامة' : 'Waste sample'}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() =>
                  void loadSampleVision(
                    '/src/assets/images/sample_road_pothole_1796590049006.jpg',
                    'sample_road_pothole.jpg'
                  )
                }
                className="text-[var(--accent)] hover:underline"
              >
                {lang === 'ar' ? 'عينة حفرة' : 'Road sample'}
              </button>
            </div>
          </div>

          <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 cursor-pointer text-xs text-[var(--text-secondary)] hover:border-[var(--accent)]">
            <Upload className="w-4 h-4 text-[var(--accent)]" />
            <span>{visionFile ? visionFile.name : t('submit_dropzone')}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => attachVisionFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <div className="flex items-center gap-3">
            <div className="flex-1 space-y-1">
              <div className="flex justify-between text-xs">
                <span>{t('submit_conf_label')}</span>
                <span className="font-mono font-semibold">{visionThreshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.85}
                step={0.05}
                value={visionThreshold}
                onChange={(e) => setVisionThreshold(Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
            </div>

            <button
              type="button"
              disabled={visionLoading}
              onClick={() => void handleRunVision()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t('models_run_vision')}</span>
            </button>
          </div>

          {(visionResult?.image_url || visionPreview) && (
            <BBoxCanvasOverlay
              imageUrl={visionResult?.image_url || visionPreview}
              alt="Vision playground"
              detections={visionResult?.detections ?? []}
              minConfidence={visionThreshold}
            />
          )}

          {visionResult && (
            <div className="text-xs font-mono text-[var(--text-muted)] space-y-1">
              <p>
                detections: {visionResult.detections.length} · statuses:{' '}
                {Object.entries(visionResult.model_statuses)
                  .map(([k, v]) => `${k}=${v}`)
                  .join(', ')}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
