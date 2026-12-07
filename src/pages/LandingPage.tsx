import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Cpu,
  Layers,
  MapPin,
  PlusCircle,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { fetchModelsHealth, fetchStats } from '../api/client';
import { useApp } from '../context/AppContext';
import type { DashboardStats, ModelHealthInfo } from '../types/smartcity';
import { CATEGORIES, PRIORITY_DISCLAIMER } from '../utils/civicLogic';

export const LandingPage: React.FC = () => {
  const { lang, navigate, t, fmtNum, filters, refreshToken } = useApp();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [models, setModels] = useState<ModelHealthInfo[]>([]);

  useEffect(() => {
    let active = true;
    fetchStats(filters)
      .then((res) => {
        if (active) setStats(res);
      })
      .catch(() => {});
    fetchModelsHealth()
      .then((res) => {
        if (active) setModels(res.models);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [filters, refreshToken]);

  const DirectionalArrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-12 pb-6">
      {/* Editorial Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-2">
        <div className="lg:col-span-7 space-y-5">
          <p className="text-xs font-mono uppercase tracking-wider text-[var(--accent)] font-semibold">
            {t('hero_eyebrow')}
          </p>

          <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight leading-[1.15] text-[var(--text-primary)]">
            {t('hero_title')}
          </h1>

          <p className="text-base text-[var(--text-secondary)] leading-relaxed max-w-2xl">
            {t('hero_subtitle')}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => navigate('submit')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors shadow-sm"
            >
              <PlusCircle className="w-4 h-4" aria-hidden="true" />
              <span>{t('cta_submit')}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <span>{t('cta_dashboard')}</span>
              <DirectionalArrow className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigate('map')}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors"
            >
              <MapPin className="w-4 h-4" aria-hidden="true" />
              <span>{t('nav_map')}</span>
            </button>
          </div>

          {/* Transparent metadata strip (zero pill clutter) */}
          <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
            <span>
              {lang === 'ar' ? '٦ فئات حضرية معتمدة' : '6 canonical civic categories'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {lang === 'ar' ? 'تقدير أولوية بـ ٤ مستويات' : '4-level priority triage'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {lang === 'ar' ? 'كشف القمامة والحفر بالرؤية الحاسوبية' : 'YOLO waste & road vision'}
            </span>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="relative rounded-2xl overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-sm">
            <img
              src="/src/assets/images/hero_cairo_civic_1796590047941.jpg"
              alt={
                lang === 'ar'
                  ? 'مشهد عمراني لعمليات المدينة الذكية في القاهرة'
                  : 'Greater Cairo urban infrastructure and civic corridor'
              }
              className="w-full aspect-[16/10] object-cover"
            />
            <div className="p-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold text-[var(--text-primary)]">
                  {lang === 'ar' ? 'مراقبة تشغيلية موحدة للقاهرة الكبرى' : 'Greater Cairo Operations Corridor'}
                </p>
                <p className="text-[var(--text-muted)] mt-0.5">
                  {lang === 'ar'
                    ? 'بيانات تجريبية مبدئية + بلاغات فورية بالخريطة'
                    : 'Preloaded district baseline + live incident intake'}
                </p>
              </div>
              <span className="font-mono text-[var(--accent)] font-semibold tabular-nums whitespace-nowrap">
                {stats ? `${fmtNum(stats.total)} ${lang === 'ar' ? 'بلاغ' : 'reports'}` : '—'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Live Metrics Strip */}
      <section aria-label="Live operational summary">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs text-[var(--text-muted)]">{t('kpi_total')}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {stats ? fmtNum(stats.total) : '—'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {stats
                ? lang === 'ar'
                  ? `${fmtNum(stats.real_count)} حقيقي · ${fmtNum(stats.demo_count)} تجريبي`
                  : `${fmtNum(stats.real_count)} real · ${fmtNum(stats.demo_count)} demo`
                : '—'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs text-[var(--text-muted)]">{t('kpi_critical')}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-red-700 dark:text-red-400">
              {stats ? fmtNum(stats.critical) : '—'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {lang === 'ar' ? 'تصعيد فوري على الخريطة' : 'Highest triage tier'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs text-[var(--text-muted)]">{t('kpi_open')}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {stats ? fmtNum(stats.open) : '—'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {stats
                ? `${fmtNum(stats.in_progress)} ${t('kpi_in_progress')}`
                : '—'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <p className="text-xs text-[var(--text-muted)]">{t('kpi_avg_resolve')}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {stats ? `${fmtNum(stats.avg_resolve_hours)} ${t('hours_unit')}` : '—'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {stats
                ? `${fmtNum(stats.resolved)} ${t('kpi_resolved')}`
                : '—'}
            </p>
          </div>
        </div>
      </section>

      {/* 3-Stage AI Pipeline Architecture */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              {lang === 'ar'
                ? 'مسار الذكاء الاصطناعي ثلاثي المراحل'
                : 'Three-Stage Civic Triage Pipeline'}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              {lang === 'ar'
                ? 'تحليل شفاف لكل بلاغ مع إظهار حدود النماذج ومصدر التقدير.'
                : 'Every report runs through vision, Arabic NLP, and 4-level priority scoring with honest model provenance.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('models')}
            className="text-xs font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1"
          >
            <span>{t('nav_models')}</span>
            <DirectionalArrow className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <Layers className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
              <span className="font-mono text-xs text-[var(--text-muted)]">01 · YOLOv8</span>
            </div>
            <h3 className="font-semibold text-[var(--text-primary)]">{t('step_vision')}</h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {lang === 'ar'
                ? 'كشف القمامة وحفر الطرق عبر مربعات إحداثية على طبقة Canvas تفاعلية مع شريط تمرير لضبط الثقة (0.25 افتراضياً).'
                : 'Detects street waste and road damage with pixel + normalized boxes rendered dynamically on a hoverable canvas overlay.'}
            </p>
            <p className="text-xs font-mono text-[var(--text-muted)] pt-1">
              {lang === 'ar'
                ? 'مقياس القمامة: mAP50 0.539 · استرجاع 0.497'
                : 'Waste mAP50 0.539 · Recall 0.497'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <Sparkles className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
              <span className="font-mono text-xs text-[var(--text-muted)]">02 · TF-IDF + LR</span>
            </div>
            <h3 className="font-semibold text-[var(--text-primary)]">{t('step_nlp')}</h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {lang === 'ar'
                ? 'تطبيع مطابق للتدريب عبر normalize_arabic وإخراج أعلى ٣ احتمالات مع تنبيه الثقة المنخفضة (< 0.45).'
                : 'Applies identical training-time normalize_arabic() normalization, returning top-3 probabilities and < 0.45 review flags.'}
            </p>
            <p className="text-xs font-mono text-[var(--text-muted)] pt-1">
              {lang === 'ar'
                ? 'F1 0.966 على عينة اختبار صغيرة (٢٧ صف)'
                : 'Test macro-F1 0.966 (27-row tiny test set)'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <ShieldAlert className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
              <span className="font-mono text-xs text-[var(--text-muted)]">03 · GBC / Rules</span>
            </div>
            <h3 className="font-semibold text-[var(--text-primary)]">{t('step_priority')}</h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {lang === 'ar'
                ? 'يقدّر الأولوية عبر ٤ مستويات (منخفضة، متوسطة، عالية، حرجة) مع دمج تكرار البلاغات القريبة (٢٥٠م / ٣٠ يوم) وبديل قواعد تلقائي.'
                : 'Outputs 4 tiers (Low, Medium, High, Critical) from category, vision cues, urgency terms, and 250m/30d nearby repeats.'}
            </p>
            <p className="text-xs text-[var(--text-muted)] pt-1">{PRIORITY_DISCLAIMER[lang]}</p>
          </div>
        </div>
      </section>

      {/* Canonical Categories + Live Runtime Model Status */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <h3 className="font-semibold text-[var(--text-primary)]">
            {lang === 'ar' ? 'التصنيفات الحضرية المعتمدة' : 'Canonical Issue Categories'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(Object.keys(CATEGORIES) as Array<keyof typeof CATEGORIES>).map((key) => {
              const cat = CATEGORIES[key];
              const count = stats?.by_category?.[key] ?? 0;
              return (
                <div
                  key={key}
                  className="flex items-center justify-between p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: cat.color }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium truncate">
                      {lang === 'ar' ? cat.ar : cat.en}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                    {fmtNum(count)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <span>{lang === 'ar' ? 'حالة أوزان النماذج الحالية' : 'Runtime Weight Status'}</span>
            </h3>
            <button
              type="button"
              onClick={() => navigate('models')}
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              {lang === 'ar' ? 'التفاصيل' : 'Inspect'}
            </button>
          </div>
          <div className="space-y-2.5">
            {models.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 text-xs py-2 border-b last:border-b-0 border-[var(--border-hairline)]"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)] truncate">
                    {lang === 'ar' ? m.name_ar : m.name_en}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)] truncate">{m.path}</p>
                </div>
                <span
                  className={`font-mono font-semibold whitespace-nowrap ${
                    m.status === 'loaded'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {m.status === 'loaded' ? t('models_loaded') : t('models_unavailable')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
