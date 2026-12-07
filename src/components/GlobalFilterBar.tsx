import React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  CAIRO_DISTRICTS,
  CATEGORIES,
  PRIORITY_LEVELS,
  PRIORITY_META,
  STATUS_META,
} from '../utils/civicLogic';
import type { CategoryKey, PriorityLevel, ReportStatus } from '../types/smartcity';

export const GlobalFilterBar: React.FC = () => {
  const { filters, setFilters, resetFilters, lang, t } = useApp();

  const hasActive =
    filters.q ||
    filters.category !== 'all' ||
    filters.priority !== 'all' ||
    filters.status !== 'all' ||
    filters.district !== 'all' ||
    filters.source !== 'all' ||
    filters.date_from ||
    filters.date_to;

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            placeholder={t('filter_search')}
            aria-label={t('filter_search')}
            className="w-full ps-9 pe-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>

        <select
          value={filters.category}
          onChange={(e) =>
            setFilters((f) => ({ ...f, category: e.target.value as CategoryKey | 'all' }))
          }
          aria-label={t('filter_category')}
          className="px-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          <option value="all">{t('filter_category')}</option>
          {(Object.keys(CATEGORIES) as CategoryKey[]).map((key) => (
            <option key={key} value={key}>
              {CATEGORIES[key][lang]}
            </option>
          ))}
        </select>

        <select
          value={filters.priority}
          onChange={(e) =>
            setFilters((f) => ({ ...f, priority: e.target.value as PriorityLevel | 'all' }))
          }
          aria-label={t('filter_priority')}
          className="px-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          <option value="all">{t('filter_priority')}</option>
          {PRIORITY_LEVELS.map((lvl) => (
            <option key={lvl} value={lvl}>
              {PRIORITY_META[lvl][lang]}
            </option>
          ))}
        </select>

        <select
          value={filters.status}
          onChange={(e) =>
            setFilters((f) => ({ ...f, status: e.target.value as ReportStatus | 'all' }))
          }
          aria-label={t('filter_status')}
          className="px-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          <option value="all">{t('filter_status')}</option>
          {(Object.keys(STATUS_META) as ReportStatus[]).map((st) => (
            <option key={st} value={st}>
              {STATUS_META[st][lang]}
            </option>
          ))}
        </select>

        <select
          value={filters.district}
          onChange={(e) => setFilters((f) => ({ ...f, district: e.target.value }))}
          aria-label={t('filter_district')}
          className="px-3 py-2 text-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        >
          <option value="all">{t('filter_district')}</option>
          {CAIRO_DISTRICTS.map((d) => (
            <option key={d.en} value={d.en}>
              {lang === 'ar' ? d.ar : d.en}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filters.source}
            onChange={(e) =>
              setFilters((f) => ({ ...f, source: e.target.value as 'all' | 'real' | 'demo' }))
            }
            aria-label={t('filter_source')}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          >
            <option value="all">{t('filter_source')}</option>
            <option value="real">{t('filter_source_real')}</option>
            <option value="demo">{t('filter_source_demo')}</option>
          </select>

          <input
            type="date"
            value={filters.date_from}
            onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))}
            aria-label="Date from"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] font-mono"
          />
          <span className="text-xs text-[var(--text-muted)]">–</span>
          <input
            type="date"
            value={filters.date_to}
            onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))}
            aria-label="Date to"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] font-mono"
          />
        </div>

        {hasActive && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('filter_reset')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
