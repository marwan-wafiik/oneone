import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { GlobalFilters, Language, ThemeMode } from '../types/smartcity';
import { TRANSLATIONS, type PageId } from '../i18n/translations';
import { formatCivicNumber } from '../utils/civicLogic';

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

const DEFAULT_FILTERS: GlobalFilters = {
  q: '',
  category: 'all',
  priority: 'all',
  status: 'all',
  district: 'all',
  source: 'all',
  date_from: '',
  date_to: '',
};

interface AppContextValue {
  page: PageId;
  selectedReportId: number | null;
  navigate: (page: PageId, reportId?: number | null) => void;
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  useArabicDigits: boolean;
  setUseArabicDigits: (v: boolean) => void;
  t: (key: string) => string;
  fmtNum: (val: number | string) => string;
  filters: GlobalFilters;
  setFilters: React.Dispatch<React.SetStateAction<GlobalFilters>>;
  resetFilters: () => void;
  toasts: ToastItem[];
  pushToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: number) => void;
  commandOpen: boolean;
  setCommandOpen: React.Dispatch<React.SetStateAction<boolean>>;
  gmpQuotaExceeded: boolean;
  refreshToken: number;
  triggerRefresh: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const saved = localStorage.getItem('smartcity360_theme');
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getInitialLang(): Language {
  if (typeof window === 'undefined') return 'en';
  return localStorage.getItem('smartcity360_lang') === 'ar' ? 'ar' : 'en';
}

function parseRouteFromUrl(): { page: PageId; reportId: number | null } {
  if (typeof window === 'undefined') return { page: 'overview', reportId: null };
  const params = new URLSearchParams(window.location.search);
  const p = params.get('page') as PageId | null;
  const rid = params.get('id') ? Number(params.get('id')) : null;
  const validPages: PageId[] = [
    'overview',
    'submit',
    'dashboard',
    'map',
    'reports',
    'detail',
    'models',
    'methodology',
  ];
  if (p && validPages.includes(p)) {
    return { page: p, reportId: Number.isFinite(rid) ? rid : null };
  }
  if (params.get('autostart') === '1') {
    return { page: 'dashboard', reportId: null };
  }
  return { page: 'overview', reportId: null };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialRoute = parseRouteFromUrl();
  const [page, setPage] = useState<PageId>(initialRoute.page);
  const [selectedReportId, setSelectedReportId] = useState<number | null>(initialRoute.reportId);
  const [lang, setLangState] = useState<Language>(getInitialLang);
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [useArabicDigits, setUseArabicDigits] = useState<boolean>(false);
  const [filters, setFilters] = useState<GlobalFilters>(DEFAULT_FILTERS);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [commandOpen, setCommandOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.theme = theme;
    localStorage.setItem('smartcity360_theme', theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('smartcity360_lang', lang);
  }, [lang]);

  useEffect(() => {
    const handleQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const navigate = useCallback((nextPage: PageId, reportId: number | null = null) => {
    setPage(nextPage);
    setSelectedReportId(reportId);
    const url = new URL(window.location.href);
    url.searchParams.set('page', nextPage);
    if (reportId !== null) {
      url.searchParams.set('id', String(reportId));
    } else {
      url.searchParams.delete('id');
    }
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setLang = useCallback((next: Language) => setLangState(next), []);
  const toggleLang = useCallback(() => setLangState((prev) => (prev === 'en' ? 'ar' : 'en')), []);
  const toggleTheme = useCallback(() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark')), []);
  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), []);
  const triggerRefresh = useCallback(() => setRefreshToken((v) => v + 1), []);

  const t = useCallback((key: string) => TRANSLATIONS[lang][key] ?? key, [lang]);
  const fmtNum = useCallback(
    (val: number | string) => formatCivicNumber(val, lang, useArabicDigits),
    [lang, useArabicDigits]
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 4500);
  }, []);

  return (
    <AppContext.Provider
      value={{
        page,
        selectedReportId,
        navigate,
        lang,
        setLang,
        toggleLang,
        theme,
        toggleTheme,
        useArabicDigits,
        setUseArabicDigits,
        t,
        fmtNum,
        filters,
        setFilters,
        resetFilters,
        toasts,
        pushToast,
        dismissToast,
        commandOpen,
        setCommandOpen,
        gmpQuotaExceeded,
        refreshToken,
        triggerRefresh,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
