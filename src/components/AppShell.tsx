import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Command,
  Cpu,
  Inbox,
  MapPin,
  Menu,
  Moon,
  PlusCircle,
  Sun,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchHealth } from '../api/client';
import type { PageId } from '../i18n/translations';
import { CommandPalette } from './CommandPalette';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    page,
    navigate,
    lang,
    toggleLang,
    theme,
    toggleTheme,
    useArabicDigits,
    setUseArabicDigits,
    t,
    toasts,
    dismissToast,
    setCommandOpen,
    gmpQuotaExceeded,
    refreshToken,
  } = useApp();

  const [demoInfo, setDemoInfo] = useState<{ demoMode: boolean; demoCount: number }>({
    demoMode: false,
    demoCount: 0,
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    fetchHealth()
      .then((res) => setDemoInfo({ demoMode: res.demo_mode, demoCount: res.demo_reports }))
      .catch(() => {});
  }, [refreshToken]);

  const navItems: Array<{ id: PageId; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: t('nav_overview'), icon: <Activity className="w-4 h-4" /> },
    { id: 'dashboard', label: t('nav_dashboard'), icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'map', label: t('nav_map'), icon: <MapPin className="w-4 h-4" /> },
    { id: 'reports', label: t('nav_reports'), icon: <Inbox className="w-4 h-4" /> },
    { id: 'models', label: t('nav_models'), icon: <Cpu className="w-4 h-4" /> },
    { id: 'methodology', label: t('nav_methodology'), icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Google Maps Platform Quota Exceeded Banner (Demo Key Specialization) */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 px-4 py-2 text-xs md:text-sm text-center sticky top-0 z-50">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="text-lg font-bold tracking-tight text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
          >
            {t('brand')}
          </button>

          {/* Zone 2: Clean Text Navigation Links */}
          <nav
            className="hidden lg:flex items-center gap-6 text-sm font-medium"
            aria-label="Primary navigation"
          >
            {navItems.map((item) => {
              const active = page === item.id || (page === 'detail' && item.id === 'reports');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-[var(--accent)] border-[var(--accent)]'
                      : 'text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Compact Utilities + Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label={t('cmd_hint')}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono text-[var(--text-secondary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
            >
              <Command className="w-3.5 h-3.5" aria-hidden="true" />
              <span>K</span>
            </button>

            {lang === 'ar' && (
              <button
                type="button"
                onClick={() => setUseArabicDigits(!useArabicDigits)}
                className={`hidden md:inline-flex items-center px-2 py-1.5 rounded-lg text-xs border transition-colors whitespace-nowrap shrink-0 ${
                  useArabicDigits
                    ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                }`}
                title={t('digits_arabic')}
              >
                ١٢٣
              </button>
            )}

            <button
              type="button"
              onClick={toggleLang}
              aria-label="Switch language"
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0"
            >
              {t('lang_switch')}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t('theme_light') : t('theme_dark')}
              className="p-2 rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 transition-transform duration-200" />
              ) : (
                <Moon className="w-4 h-4 transition-transform duration-200" />
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('submit')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('cta_submit')}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg border border-[var(--border-hairline)] text-[var(--text-primary)] shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigate(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                  page === item.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                navigate('submit');
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-center gap-2 mt-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-[var(--accent)]"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{t('cta_submit')}</span>
            </button>
          </div>
        )}
      </header>

      {/* Persistent DEMO DATA Notice */}
      {(demoInfo.demoMode || demoInfo.demoCount > 0) && (
        <div className="border-b border-amber-200 dark:border-amber-900/60 bg-amber-50/75 dark:bg-amber-950/40 px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`${lang === 'en' ? 'font-mono ' : ''}font-semibold`}>
                {t('demo_banner_title')}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t('demo_banner_desc')}</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-20 lg:pb-8">
        {children}
      </main>

      {/* Mobile Quick Bottom Nav (<= 15% viewport height) */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md grid grid-cols-4"
        aria-label="Mobile navigation"
      >
        {(
          [
            { id: 'dashboard', label: t('nav_dashboard'), icon: <BarChart3 className="w-4 h-4" /> },
            { id: 'map', label: t('nav_map'), icon: <MapPin className="w-4 h-4" /> },
            { id: 'submit', label: t('cta_submit'), icon: <PlusCircle className="w-4 h-4" /> },
            { id: 'reports', label: t('nav_reports'), icon: <Inbox className="w-4 h-4" /> },
          ] as Array<{ id: PageId; label: string; icon: React.ReactNode }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.id)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              page === item.id ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {item.icon}
            <span className="truncate max-w-[82px]">{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Quiet Footer */}
      <footer className="hidden lg:block border-t border-[var(--border-hairline)] py-4 px-6 text-xs text-[var(--text-muted)]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <span>
            {t('brand')} ·{' '}
            {lang === 'ar'
              ? 'منصة تشغيلية لدعم قرارات المدن الذكية'
              : 'Civic Operations & Decision-Support Platform'}
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('models')}
              className="hover:text-[var(--text-primary)]"
            >
              {t('nav_models')}
            </button>
            <button
              type="button"
              onClick={() => navigate('methodology')}
              className="hover:text-[var(--text-primary)]"
            >
              {t('nav_methodology')}
            </button>
          </div>
        </div>
      </footer>

      {/* Toasts */}
      <div className="fixed bottom-16 lg:bottom-5 end-4 z-50 space-y-2 max-w-sm w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm ${
              toast.type === 'error'
                ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-900 dark:text-red-100'
                : toast.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)]'
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-1 rounded hover:opacity-70"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      <CommandPalette />
    </div>
  );
};
