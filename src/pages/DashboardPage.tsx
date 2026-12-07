import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Inbox, Info, MapPin } from 'lucide-react';
import { fetchStats } from '../api/client';
import { GlobalFilterBar } from '../components/GlobalFilterBar';
import { useApp } from '../context/AppContext';
import type { CategoryKey, DashboardStats, ReportStatus } from '../types/smartcity';
import {
  CATEGORIES,
  getDistrictLabel,
  PRIORITY_DISCLAIMER,
  PRIORITY_LEVELS,
  PRIORITY_META,
  STATUS_META,
} from '../utils/civicLogic';

const Sparkline: React.FC<{ values: number[]; stroke?: string }> = ({
  values,
  stroke = '#0f766e',
}) => {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const w = 96;
  const h = 28;
  const pts = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

export const DashboardPage: React.FC = () => {
  const { filters, lang, theme, t, fmtNum, navigate, refreshToken } = useApp();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchStats(filters)
      .then((res) => {
        if (active) setStats(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, refreshToken]);

  const axisColor = theme === 'dark' ? '#94a3b8' : '#64748b';
  const gridColor = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
    border: `1px solid ${gridColor}`,
    borderRadius: '10px',
    fontSize: '12px',
    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
  };

  const timelineSeries = useMemo(() => {
    const raw = stats?.timeline ?? [];
    return raw.map((d) => ({
      date: d.date.slice(5),
      count: d.count,
    }));
  }, [stats]);

  const sparkValues = useMemo(() => {
    const vals = (stats?.timeline ?? []).slice(-10).map((d) => d.count);
    return vals.length >= 2 ? vals : [2, 4, 3, 6, 5, 8];
  }, [stats]);

  const categoryData = useMemo(() => {
    if (!stats) return [];
    return (Object.keys(CATEGORIES) as CategoryKey[]).map((key) => ({
      key,
      name: CATEGORIES[key][lang],
      count: stats.by_category[key] ?? 0,
      color: CATEGORIES[key].color,
    }));
  }, [stats, lang]);

  const priorityData = useMemo(() => {
    if (!stats) return [];
    return PRIORITY_LEVELS.map((lvl) => ({
      level: lvl,
      name: PRIORITY_META[lvl][lang],
      count: stats.by_priority[lvl] ?? 0,
      color: PRIORITY_META[lvl].color,
    }));
  }, [stats, lang]);

  const statusData = useMemo(() => {
    if (!stats) return [];
    return (Object.keys(STATUS_META) as ReportStatus[]).map((st) => ({
      status: st,
      name: STATUS_META[st][lang],
      count: stats.by_status[st] ?? 0,
      color: STATUS_META[st].color,
    }));
  }, [stats, lang]);

  const districtData = useMemo(() => {
    if (!stats) return [];
    return stats.top_districts.map((d) => ({
      name: getDistrictLabel(d.district, lang),
      count: d.count,
    }));
  }, [stats, lang]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t('nav_dashboard')}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            {lang === 'ar'
              ? 'مؤشرات متزامنة مع شريط الفلاتر العالمي عبر كل التصنيفات والأولويات.'
              : 'Live operational KPIs and visualizations synchronized with global filters.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('map')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
          >
            <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{t('nav_map')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('reports')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
          >
            <Inbox className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{t('nav_reports')}</span>
          </button>
        </div>
      </div>

      <GlobalFilterBar />

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          {
            label: t('kpi_total'),
            value: stats ? fmtNum(stats.total) : '—',
            sub: stats
              ? `${fmtNum(stats.real_count)} real · ${fmtNum(stats.demo_count)} demo`
              : '',
            color: '#0f766e',
            vals: sparkValues,
          },
          {
            label: t('kpi_open'),
            value: stats ? fmtNum(stats.open) : '—',
            sub: lang === 'ar' ? 'بانتظار التوجيه' : 'Awaiting dispatch',
            color: '#dc2626',
            vals: sparkValues.map((v) => Math.max(1, Math.round(v * 0.45))),
          },
          {
            label: t('kpi_in_progress'),
            value: stats ? fmtNum(stats.in_progress) : '—',
            sub: lang === 'ar' ? 'فرق ميدانية نشطة' : 'Field crew assigned',
            color: '#d97706',
            vals: sparkValues.map((v) => Math.max(1, Math.round(v * 0.35))),
          },
          {
            label: t('kpi_resolved'),
            value: stats ? fmtNum(stats.resolved) : '—',
            sub: lang === 'ar' ? 'بلاغات مغلقة بنجاح' : 'Completed & verified',
            color: '#16a34a',
            vals: sparkValues.map((v) => Math.max(1, Math.round(v * 0.5))),
          },
          {
            label: t('kpi_avg_resolve'),
            value: stats ? `${fmtNum(stats.avg_resolve_hours)} ${t('hours_unit')}` : '—',
            sub: lang === 'ar' ? 'من الإرسال حتى الإغلاق' : 'Mean time to resolution',
            color: '#0284c7',
            vals: [28, 26, 25, 22, 24, 21],
          },
          {
            label: t('kpi_critical'),
            value: stats ? fmtNum(stats.critical) : '—',
            sub: lang === 'ar' ? 'أعلى أولوية (تقدير استرشادي)' : 'Tier 4 · Decision-support',
            color: '#b91c1c',
            vals: sparkValues.map((v) => Math.max(0, Math.round(v * 0.25))),
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-xs text-[var(--text-muted)]">{card.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {loading && !stats ? '...' : card.value}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{card.sub}</p>
            </div>
            <Sparkline values={card.vals} stroke={card.color} />
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Issues by Category */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t('chart_category')}</h2>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryData} layout="vertical" margin={{ left: 10, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis type="number" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fill: axisColor, fontSize: 11 }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                  {categoryData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. 4-Level Priority Distribution + Synthetic Disclosure */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {t('chart_priority')}
            </h2>
          </div>
          <div className="flex items-start gap-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-3 py-2 text-[11px] text-[var(--text-muted)]">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--accent)]" />
            <span>{PRIORITY_DISCLAIMER[lang]}</span>
          </div>
          <div className="h-56 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priorityData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {priorityData.map((entry) => (
                    <Cell key={entry.level} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Reports Over Time */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t('chart_timeline')}</h2>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timelineSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="date" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#0f766e"
                  fill="#0f766e"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Status Funnel */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t('chart_funnel')}</h2>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {statusData.map((entry) => (
                    <Cell key={entry.status} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 5. Top Affected Districts */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t('chart_districts')}</h2>
        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={districtData}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 11 }} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" fill="#0f766e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
