import React from 'react';
import { Info } from 'lucide-react';
import type { PriorityLevel } from '../types/smartcity';
import { useApp } from '../context/AppContext';
import { PRIORITY_DISCLAIMER, PRIORITY_META } from '../utils/civicLogic';

interface PriorityBadgeProps {
  priority: PriorityLevel;
  source?: string;
  showDisclaimer?: boolean;
  compact?: boolean;
}

export const PriorityBadge: React.FC<PriorityBadgeProps> = ({
  priority,
  source,
  showDisclaimer = false,
  compact = false,
}) => {
  const { lang, t } = useApp();
  const meta = PRIORITY_META[priority] || PRIORITY_META.Medium;
  const label = lang === 'ar' ? meta.ar : meta.en;

  const sourceLabel =
    source === 'ml' ? t('source_ml') : source === 'rule_baseline' ? t('source_rule') : null;

  return (
    <div className="inline-flex flex-col gap-1">
      <div className="inline-flex items-center gap-2 flex-wrap">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap shrink-0 ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
        >
          <span
            className="w-2 h-2 rounded-sm shrink-0"
            style={{ backgroundColor: meta.color }}
            aria-hidden="true"
          />
          <span>{label}</span>
        </span>
        {!compact && sourceLabel && (
          <span className="text-xs text-[var(--text-muted)] font-mono whitespace-nowrap">
            {sourceLabel}
          </span>
        )}
      </div>
      {showDisclaimer && (
        <div
          className="inline-flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-muted)]"
          title={PRIORITY_DISCLAIMER[lang]}
        >
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{PRIORITY_DISCLAIMER[lang]}</span>
        </div>
      )}
    </div>
  );
};
