import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Cpu,
  Inbox,
  MapPin,
  PlusCircle,
  Search,
  SunMoon,
  Languages,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchReportsPage } from '../api/client';
import type { ReportRecord } from '../types/smartcity';
import type { PageId } from '../i18n/translations';
import { getDistrictLabel, PRIORITY_META } from '../utils/civicLogic';

export const CommandPalette: React.FC = () => {
  const {
    commandOpen,
    setCommandOpen,
    navigate,
    t,
    lang,
    toggleLang,
    toggleTheme,
    fmtNum,
  } = useApp();
  const [query, setQuery] = useState('');
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const pages: Array<{ id: PageId; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: t('nav_overview'), icon: <Activity className="w-4 h-4" /> },
    { id: 'submit', label: t('cta_submit'), icon: <PlusCircle className="w-4 h-4" /> },
    { id: 'dashboard', label: t('nav_dashboard'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'map', label: t('nav_map'), icon: <MapPin className="w-4 h-4" /> },
    { id: 'reports', label: t('nav_reports'), icon: <Inbox className="w-4 h-4" /> },
    { id: 'models', label: t('nav_models'), icon: <Cpu className="w-4 h-4" /> },
    { id: 'methodology', label: t('nav_methodology'), icon: <BookOpen className="w-4 h-4" /> },
  ];

  useEffect(() => {
    if (!commandOpen) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(async () => {
      if (!query.trim()) {
        setReports([]);
        return;
      }
      setLoading(true);
      try {
        const res = await fetchReportsPage(
          {
            q: query.trim(),
            category: 'all',
            priority: 'all',
            status: 'all',
            district: 'all',
            source: 'all',
            date_from: '',
            date_to: '',
          },
          { page: 1, pageSize: 6, sortBy: 'created_at', sortDir: 'desc' }
        );
        setReports(res.items);
      } catch {
        setReports([]);
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [commandOpen, query]);

  if (!commandOpen) return null;

  const filteredPages = pages.filter((p) =>
    p.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
      onClick={() => setCommandOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={t('cmd_hint')}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('cmd_placeholder')}
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            aria-label="Close command palette"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          <div>
            <div className="px-3 py-1 text-xs font-medium text-[var(--text-muted)]">
              {lang === 'ar' ? 'الصفحات' : 'Navigation'}
            </div>
            <div className="space-y-0.5">
              {filteredPages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    navigate(p.id);
                    setCommandOpen(false);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-start hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <span className="text-[var(--accent)]">{p.icon}</span>
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </div>

          {query.trim() && (
            <div>
              <div className="px-3 py-1 text-xs font-medium text-[var(--text-muted)]">
                {lang === 'ar' ? 'نتائج البلاغات' : 'Matching Reports'}
              </div>
              {loading ? (
                <div className="px-3 py-3 text-xs text-[var(--text-muted)]">
                  {lang === 'ar' ? 'جاري البحث...' : 'Searching...'}
                </div>
              ) : reports.length === 0 ? (
                <div className="px-3 py-3 text-xs text-[var(--text-muted)]">{t('cmd_empty')}</div>
              ) : (
                <div className="space-y-1">
                  {reports.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        navigate('detail', r.id);
                        setCommandOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-sm text-start hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          #{fmtNum(r.id)} · {r.description}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {getDistrictLabel(r.district, lang)} ·{' '}
                          {lang === 'ar'
                            ? PRIORITY_META[r.priority].ar
                            : PRIORITY_META[r.priority].en}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="border-t border-[var(--border-hairline)] pt-2 flex items-center gap-2 px-2">
            <button
              type="button"
              onClick={() => {
                toggleTheme();
                setCommandOpen(false);
              }}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--bg-subtle)] hover:opacity-90"
            >
              <SunMoon className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'تبديل المظهر' : 'Toggle Theme'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                toggleLang();
                setCommandOpen(false);
              }}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-[var(--bg-subtle)] hover:opacity-90"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>{t('lang_switch')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
