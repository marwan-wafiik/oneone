import React, { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  MapPin,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  ApiError,
  deleteReport,
  fetchReportDetail,
  reanalyzeReport,
  updateReportStatus,
} from '../api/client';
import { BBoxCanvasOverlay } from '../components/BBoxCanvasOverlay';
import { PriorityBadge } from '../components/PriorityBadge';
import { useApp } from '../context/AppContext';
import type { ReportRecord, ReportStatus } from '../types/smartcity';
import {
  CATEGORIES,
  DEFAULT_DETECTION_CONFIDENCE,
  getDistrictLabel,
  PRIORITY_LEVELS,
  PRIORITY_META,
  STATUS_META,
} from '../utils/civicLogic';

export const ReportDetailPage: React.FC = () => {
  const {
    selectedReportId,
    navigate,
    lang,
    theme,
    t,
    fmtNum,
    pushToast,
    triggerRefresh,
  } = useApp();

  const [report, setReport] = useState<ReportRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [confThreshold, setConfThreshold] = useState(DEFAULT_DETECTION_CONFIDENCE);
  const [showBoxes, setShowBoxes] = useState(true);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!selectedReportId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    fetchReportDetail(selectedReportId)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch((err) => {
        if (active && err instanceof ApiError) pushToast('error', err.localized(lang));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedReportId, lang, pushToast]);

  const handleStatusUpdate = async (status: ReportStatus) => {
    if (!report) return;
    try {
      const updated = await updateReportStatus(report.id, status);
      setReport(updated);
      triggerRefresh();
      pushToast(
        'success',
        lang === 'ar' ? `تم تحديث الحالة إلى ${STATUS_META[status].ar}` : `Status set to ${STATUS_META[status].en}.`
      );
    } catch (err) {
      if (err instanceof ApiError) pushToast('error', err.localized(lang));
    }
  };

  const handleReanalyze = async () => {
    if (!report) return;
    setReanalyzing(true);
    try {
      const updated = await reanalyzeReport(report.id, confThreshold);
      setReport(updated);
      triggerRefresh();
      pushToast(
        'success',
        lang === 'ar'
          ? `تمت إعادة التحليل عند العتبة ${confThreshold.toFixed(2)}`
          : `Re-ran inference at threshold ${confThreshold.toFixed(2)}.`
      );
    } catch (err) {
      if (err instanceof ApiError) pushToast('error', err.localized(lang));
    } finally {
      setReanalyzing(false);
    }
  };

  const handleDelete = async () => {
    if (!report) return;
    try {
      await deleteReport(report.id);
      triggerRefresh();
      pushToast(
        'success',
        lang === 'ar' ? `تم حذف البلاغ #${report.id}` : `Deleted report #${report.id}.`
      );
      navigate('reports');
    } catch (err) {
      if (err instanceof ApiError) pushToast('error', err.localized(lang));
    }
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-[var(--text-muted)]">
        {lang === 'ar' ? 'جاري تحميل البلاغ...' : 'Loading report details...'}
      </div>
    );
  }

  if (!report) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('reports')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)]"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t('detail_back')}</span>
        </button>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">
          {lang === 'ar' ? 'لم يتم العثور على البلاغ المطلوب.' : 'Report not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('reports')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t('detail_back')}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('map', report.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
          >
            <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{t('result_view_map')}</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('detail_delete')}</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-1.5 text-xs">
              <span>{t('detail_delete_confirm')}</span>
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="font-bold text-red-700 dark:text-red-300 underline"
              >
                {t('confirm_yes')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-[var(--text-secondary)]"
              >
                {t('confirm_no')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Header Summary */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="font-mono text-xs text-[var(--accent)] font-semibold">
              #{fmtNum(report.id)} · {getDistrictLabel(report.district, lang)} ·{' '}
              {report.is_demo ? 'demo' : 'real'}
            </p>
            <h1 className="text-xl font-bold text-[var(--text-primary)]">
              {CATEGORIES[report.category]?.[lang] ?? report.category}
            </h1>
          </div>
          <PriorityBadge
            priority={report.priority}
            source={report.priority_source}
            showDisclaimer
          />
        </div>

        <p dir="auto" className="text-sm text-[var(--text-primary)] leading-relaxed">
          {report.description}
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--border-hairline)] text-xs">
          <span className="font-semibold text-[var(--text-secondary)]">
            {lang === 'ar' ? 'تغيير الحالة:' : 'Workflow Status:'}
          </span>
          {(Object.keys(STATUS_META) as ReportStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => void handleStatusUpdate(st)}
              className={`px-3 py-1.5 rounded-lg font-medium border transition-colors ${
                report.status === st
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {STATUS_META[st][lang]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Vision Canvas + Reanalyze + Audit Timeline */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="font-semibold text-[var(--text-primary)]">{t('step_vision')}</h2>
            <BBoxCanvasOverlay
              imageUrl={report.image_path}
              alt={`Report #${report.id}`}
              detections={report.detections}
              minConfidence={confThreshold}
              showBoxes={showBoxes}
              onToggleBoxes={() => setShowBoxes((v) => !v)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex-1 min-w-[200px] space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">{t('submit_conf_label')}</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {confThreshold.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.85}
                  step={0.05}
                  value={confThreshold}
                  onChange={(e) => setConfThreshold(Number(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>

              <button
                type="button"
                disabled={reanalyzing}
                onClick={() => void handleReanalyze()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reanalyzing ? 'animate-spin' : ''}`} />
                <span>{t('detail_reanalyze')}</span>
              </button>
            </div>

            <div className="text-xs text-[var(--text-muted)] font-mono flex flex-wrap gap-3">
              {Object.entries(report.vision_status || {}).map(([k, v]) => (
                <span key={k}>
                  {k}: {v}
                </span>
              ))}
            </div>
          </div>

          {/* Audit Timeline */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
            <h2 className="font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--accent)]" />
              <span>{t('detail_timeline')}</span>
            </h2>
            <ul className="space-y-3">
              {(report.timeline ?? []).map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-start justify-between gap-3 text-xs border-s-2 border-[var(--accent)] ps-3 py-0.5"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">
                      {lang === 'ar' ? ev.note_ar || ev.event_type : ev.note_en || ev.event_type}
                    </p>
                    <p className="text-[var(--text-muted)] font-mono mt-0.5">{ev.status}</p>
                  </div>
                  <span className="font-mono text-[var(--text-muted)] whitespace-nowrap">
                    {ev.created_at.slice(0, 16).replace('T', ' ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Right: NLP Top-3, 4-Level Priority Breakdown, Google Mini Map */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-[var(--text-primary)]">{t('step_nlp')}</h2>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {report.nlp_source === 'ml' ? t('source_ml') : t('source_unavailable')}
              </span>
            </div>

            {report.nlp_low_confidence && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t('result_low_conf')}</span>
              </div>
            )}

            <div className="space-y-2">
              {report.nlp_top3.map((item) => (
                <div key={item.raw_label} className="space-y-1">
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

            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                normalize_arabic()
              </p>
              <p dir="auto" className="text-xs font-mono text-[var(--text-secondary)] break-words">
                {report.normalized_text || '—'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="font-semibold text-[var(--text-primary)]">{t('result_priority')}</h2>
            <div className="grid grid-cols-4 gap-1.5">
              {PRIORITY_LEVELS.map((lvl) => {
                const prob = report.priority_probabilities?.[lvl] ?? 0;
                return (
                  <div
                    key={lvl}
                    className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-center"
                  >
                    <p className="text-[11px]">{PRIORITY_META[lvl][lang]}</p>
                    <p
                      className="font-mono text-xs font-bold tabular-nums mt-0.5"
                      style={{ color: PRIORITY_META[lvl].color }}
                    >
                      {(prob * 100).toFixed(0)}%
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                {t('result_factors')}
              </p>
              {report.contributing_factors.map((f) => (
                <div
                  key={f.key}
                  className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
                >
                  <span>{lang === 'ar' ? f.label_ar : f.label_en}</span>
                  <span className="font-mono text-[var(--text-muted)]">+{f.impact.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Mini Map */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="h-56 w-full">
              <GoogleMap
                key={`detail-${theme}-${report.id}`}
                mapId="DEMO_MAP_ID"
                colorScheme={theme === 'dark' ? 'DARK' : 'LIGHT'}
                defaultCenter={{ lat: report.lat, lng: report.lng }}
                defaultZoom={15}
                gestureHandling="cooperative"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                <AdvancedMarker position={{ lat: report.lat, lng: report.lng }}>
                  <Pin
                    background={PRIORITY_META[report.priority]?.color ?? '#0F766E'}
                    borderColor="#FFFFFF"
                    glyphColor="#FFFFFF"
                  />
                </AdvancedMarker>
              </GoogleMap>
            </div>
            <div className="p-3 text-xs flex items-center justify-between border-t border-[var(--border-hairline)]">
              <span className="text-[var(--text-secondary)] truncate">{report.address}</span>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                {report.lat.toFixed(5)}, {report.lng.toFixed(5)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
