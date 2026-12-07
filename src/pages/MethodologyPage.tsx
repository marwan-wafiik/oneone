import React from 'react';
import { AlertCircle, Database, GitBranch, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CATEGORIES, MODEL_LABEL_TO_CATEGORY, PRIORITY_DISCLAIMER, PRIORITY_LEVELS, PRIORITY_META } from '../utils/civicLogic';
import type { CategoryKey } from '../types/smartcity';

export const MethodologyPage: React.FC = () => {
  const { lang, t } = useApp();

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          {t('method_title')}
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">{t('method_subtitle')}</p>
      </div>

      {/* Pipeline Stages */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4">
        <h2 className="text-base font-bold flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-[var(--accent)]" />
          <span>{lang === 'ar' ? 'خط أنابيب المعالجة المتكامل' : 'End-to-End Inference Pipeline'}</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          {[
            {
              step: '01',
              title: lang === 'ar' ? 'استقبال البلاغ والتحقق' : 'Validated Intake',
              desc:
                lang === 'ar'
                  ? 'تعقيم النص والتحقق من صيغة الصورة وأبعادها وقيود الحجم عبر الخادم.'
                  : 'Server-side text sanitization, geolocation validation, and 10 MB image verification.',
            },
            {
              step: '02',
              title: lang === 'ar' ? 'الرؤية الحاسوبية (YOLO)' : 'Vision Detection',
              desc:
                lang === 'ar'
                  ? 'تشغيل نموذجي القمامة والحفر عند التوفر مع إرجاع حالة unavailable بأمان عند غياب الوزن.'
                  : 'Runs Waste & Road YOLOv8 detectors with mtime caching; returns "unavailable" cleanly when missing.',
            },
            {
              step: '03',
              title: lang === 'ar' ? 'تصنيف الشكوى العربية' : 'Arabic Complaint NLP',
              desc:
                lang === 'ar'
                  ? 'تطبيع normalize_arabic متطابق مع التدريب واستخراج أعلى ٣ احتمالات.'
                  : 'Applies training-identical normalize_arabic() preprocessing and TF-IDF + LogisticRegression top-3 scoring.',
            },
            {
              step: '04',
              title: lang === 'ar' ? 'الأولوية والتكرار المكاني' : '4-Level Priority & Proximity',
              desc:
                lang === 'ar'
                  ? 'دمج البلاغات القريبة (٢٥٠م / ٣٠ يوم) وترتيب المتجه وفق feature_names.'
                  : 'Queries 250m / 30d nearby repeats and aligns feature vector strictly to bundle["feature_names"].',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 space-y-1.5"
            >
              <span className="font-mono text-[var(--accent)] font-bold">{item.step}</span>
              <h3 className="font-semibold text-sm text-[var(--text-primary)]">{item.title}</h3>
              <p className="text-[var(--text-secondary)] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Canonical Category & 4-Level Priority Mapping */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--accent)]" />
            <span>{lang === 'ar' ? 'مواءمة فئات نموذج NLP' : 'Canonical NLP Label Contract'}</span>
          </h2>
          <div className="space-y-2 text-xs">
            {Object.entries(MODEL_LABEL_TO_CATEGORY).map(([raw, cat]) => (
              <div
                key={raw}
                className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
              >
                <span className="font-mono">{raw}</span>
                <span>→</span>
                <span className="font-medium">{CATEGORIES[cat as CategoryKey][lang]}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h2 className="text-base font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
            <span>{lang === 'ar' ? 'سلم الأولوية رباعي المستويات' : '4-Level Priority Scale'}</span>
          </h2>
          <div className="space-y-2 text-xs">
            {PRIORITY_LEVELS.map((lvl) => (
              <div
                key={lvl}
                className="flex items-center justify-between px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
              >
                <span className="inline-flex items-center gap-2 font-semibold">
                  <span
                    className="w-2.5 h-2.5 rounded-sm"
                    style={{ backgroundColor: PRIORITY_META[lvl].color }}
                  />
                  <span>{PRIORITY_META[lvl][lang]}</span>
                </span>
                <span className="font-mono text-[var(--text-muted)]">
                  {lvl} (tier {PRIORITY_META[lvl].weight})
                </span>
              </div>
            ))}
          </div>
          <p className="text-xs text-[var(--text-muted)] pt-1">{PRIORITY_DISCLAIMER[lang]}</p>
        </section>
      </div>

      {/* Honest Limitations & Boundaries */}
      <section className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/25 p-6 space-y-3">
        <h2 className="text-base font-bold flex items-center gap-2 text-amber-950 dark:text-amber-200">
          <AlertCircle className="w-4 h-4" />
          <span>
            {lang === 'ar'
              ? 'القيود الصادقة وحدود استخدام النظام'
              : 'Honest Limitations & Operational Boundaries'}
          </span>
        </h2>
        <ul className="space-y-2 text-sm text-[var(--text-secondary)] list-disc ps-5">
          <li>
            {lang === 'ar'
              ? 'مقياس اختبار مصنف الشكاوى العربية (macro-F1 0.966) محسوب على عينة اختبار صغيرة جداً من ٢٧ صفاً فقط، مما يتطلب تقييماً موسعاً قبل الاعتماد الآلي الكامل.'
              : 'Arabic NLP test macro-F1 (0.966) was measured on a tiny 27-row test split; low-confidence predictions (< 0.45) are flagged for operator review.'}
          </li>
          <li>
            {lang === 'ar'
              ? 'نموذج تقدير الأولوية مُدرَّب على بيانات اصطناعية مولّدة بالقواعد (macro-F1 ≈ 0.90 يصف التوافق مع القواعد لا الدقة الميدانية)، ويُستخدم كأداة دعم قرار فقط.'
              : 'The 4-level priority model was trained on synthetic rule-labeled data (F1 ≈ 0.90 measures agreement with those rules, not field ground truth) and includes automatic rule_baseline fallback.'}
          </li>
          <li>
            {lang === 'ar'
              ? 'كاشف القمامة (YOLOv8) يحقق دقة 0.635 واسترجاع 0.497 (mAP50 0.539)؛ لذلك تتاح عتبة ثقة تفاعلية من 0.25 لمراجعة المشغلين، بينما يظل كاشف الحفر في وضع unavailable حتى إضافة ملف best.pt.'
              : 'Waste YOLO achieves precision 0.635 and recall 0.497 (mAP50 0.539); Road YOLO reports unavailable gracefully until best.pt is placed in models/road/.'}
          </li>
          <li>
            {lang === 'ar'
              ? 'هذه المنصة مخصصة لجدولة الصيانة البلدية ودعم القرار فقط، وليست نظام استجابة طوارئ أو توجيه إسعاف أو حماية مدنية.'
              : 'Intended strictly for municipal maintenance triage and decision support — not emergency dispatch, life-safety alerting, or engineering certification.'}
          </li>
        </ul>
      </section>
    </div>
  );
};
