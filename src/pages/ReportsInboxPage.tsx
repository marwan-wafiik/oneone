import React, { useEffect, useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  MapPin,
} from 'lucide-react';
import {
  ApiError,
  bulkUpdateStatus,
  fetchReportsPage,
  filtersToQueryString,
} from '../api/client';
import { GlobalFilterBar } from '../components/GlobalFilterBar';
import { PriorityBadge } from '../components/PriorityBadge';
import { useApp } from '../context/AppContext';
import type { ReportRecord, ReportStatus } from '../types/smartcity';
import { CATEGORIES, getDistrictLabel, STATUS_META } from '../utils/civicLogic';

export const ReportsInboxPage: React.FC = () => {
  const { filters, lang, t, fmtNum, navigate, pushToast, refreshToken, triggerRefresh } = useApp();

  const [items, setItems] = useState<ReportRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ReportStatus>('in_progress');
  const [applyingBulk, setApplyingBulk] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [filters]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchReportsPage(filters, { page, pageSize: 15, sortBy, sortDir })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
        setSelectedIds([]);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, page, sortBy, sortDir, refreshToken]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === items.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((r) => r.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkApply = async () => {
    if (selectedIds.length === 0) return;
    setApplyingBulk(true);
    try {
      const res = await bulkUpdateStatus(selectedIds, bulkStatus);
      pushToast(
        'success',
        lang === 'ar'
          ? `تم تحديث ${res.updated} بلاغات إلى ${STATUS_META[bulkStatus].ar}`
          : `Updated ${res.updated} reports to ${STATUS_META[bulkStatus].en}.`
      );
      setSelectedIds([]);
      triggerRefresh();
    } catch (err) {
      if (err instanceof ApiError) pushToast('error', err.localized(lang));
    } finally {
      setApplyingBulk(false);
    }
  };

  const exportUrl = `/api/reports/export${filtersToQueryString(filters)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('inbox_title')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {lang === 'ar'
              ? `${fmtNum(total)} بلاغ مطابق للفلاتر الحالية`
              : `${fmtNum(total)} reports matching active filters`}
          </p>
        </div>

        <a
          href={exportUrl}
          download="smartcity360_reports.csv"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>{t('inbox_export')}</span>
        </a>
      </div>

      <GlobalFilterBar />

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[var(--accent)]">
            {fmtNum(selectedIds.length)} {t('inbox_selected')}
          </span>
          <div className="flex items-center gap-2">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value as ReportStatus)}
              aria-label="Bulk status"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            >
              {(Object.keys(STATUS_META) as ReportStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_META[st][lang]}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={applyingBulk}
              onClick={() => void handleBulkApply()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {t('inbox_bulk_apply')}
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start border-collapse">
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
              <tr>
                <th className="p-3 w-10">
                  <input
                    type="checkbox"
                    checked={items.length > 0 && selectedIds.length === items.length}
                    onChange={toggleSelectAll}
                    aria-label="Select all rows"
                  />
                </th>
                <th className="p-3 text-start">
                  <button
                    type="button"
                    onClick={() => toggleSort('id')}
                    className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)]"
                  >
                    <span>#</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-3 text-start">{lang === 'ar' ? 'الوصف والتصنيف' : 'Incident & Category'}</th>
                <th className="p-3 text-start">
                  <button
                    type="button"
                    onClick={() => toggleSort('district')}
                    className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)]"
                  >
                    <span>{t('submit_district_label')}</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-3 text-start">
                  <button
                    type="button"
                    onClick={() => toggleSort('priority')}
                    className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)]"
                  >
                    <span>{lang === 'ar' ? 'الأولوية' : 'Priority'}</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-3 text-start">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)]"
                  >
                    <span>{lang === 'ar' ? 'الحالة' : 'Status'}</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-3 text-start">
                  <button
                    type="button"
                    onClick={() => toggleSort('created_at')}
                    className="inline-flex items-center gap-1 font-semibold hover:text-[var(--text-primary)]"
                  >
                    <span>{lang === 'ar' ? 'التاريخ' : 'Created'}</span>
                    <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="p-3 text-end">{lang === 'ar' ? 'خريطة' : 'Map'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-sm text-[var(--text-muted)]">
                    {lang === 'ar' ? 'جاري التحميل...' : 'Loading reports...'}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-sm text-[var(--text-muted)]">
                    {t('inbox_empty')}
                  </td>
                </tr>
              ) : (
                items.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-[var(--bg-subtle)]/50 transition-colors cursor-pointer"
                    onClick={() => navigate('detail', r.id)}
                  >
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(r.id)}
                        onChange={() => toggleSelectOne(r.id)}
                        aria-label={`Select report ${r.id}`}
                      />
                    </td>
                    <td className="p-3 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                      #{fmtNum(r.id)}
                    </td>
                    <td className="p-3 max-w-md">
                      <p dir="auto" className="font-medium text-[var(--text-primary)] line-clamp-1">
                        {r.description}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        <span>{CATEGORIES[r.category]?.[lang] ?? r.category}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">
                          {r.is_demo ? 'demo' : 'real'}
                        </span>
                        {r.nlp_low_confidence && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-amber-600 dark:text-amber-400">
                              {lang === 'ar' ? 'ثقة منخفضة' : 'low conf'}
                            </span>
                          </>
                        )}
                      </p>
                    </td>
                    <td className="p-3 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {getDistrictLabel(r.district, lang)}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <PriorityBadge priority={r.priority} source={r.priority_source} compact />
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${STATUS_META[r.status]?.textClass}`}>
                        {STATUS_META[r.status]?.[lang] ?? r.status}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-xs text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                      {r.created_at.slice(0, 10)}
                    </td>
                    <td className="p-3 text-end" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => navigate('map', r.id)}
                        title={t('result_view_map')}
                        aria-label={`Locate report ${r.id} on map`}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--accent)]"
                      >
                        <MapPin className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
          <span className="font-mono tabular-nums">
            {lang === 'ar'
              ? `صفحة ${fmtNum(page)} من ${fmtNum(totalPages)}`
              : `Page ${fmtNum(page)} of ${fmtNum(totalPages)}`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
              className="p-1.5 rounded-lg border border-[var(--border-hairline)] disabled:opacity-40 hover:bg-[var(--bg-subtle)]"
            >
              {lang === 'ar' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
              className="p-1.5 rounded-lg border border-[var(--border-hairline)] disabled:opacity-40 hover:bg-[var(--bg-subtle)]"
            >
              {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
