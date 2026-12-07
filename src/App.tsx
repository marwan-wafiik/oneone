import React, { Suspense, lazy } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AppShell } from './components/AppShell';
import { AppProvider, useApp } from './context/AppContext';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const SubmitReportPage = lazy(() =>
  import('./pages/SubmitReportPage').then((m) => ({ default: m.SubmitReportPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const LiveMapPage = lazy(() =>
  import('./pages/LiveMapPage').then((m) => ({ default: m.LiveMapPage }))
);
const ReportsInboxPage = lazy(() =>
  import('./pages/ReportsInboxPage').then((m) => ({ default: m.ReportsInboxPage }))
);
const ReportDetailPage = lazy(() =>
  import('./pages/ReportDetailPage').then((m) => ({ default: m.ReportDetailPage }))
);
const ModelCenterPage = lazy(() =>
  import('./pages/ModelCenterPage').then((m) => ({ default: m.ModelCenterPage }))
);
const MethodologyPage = lazy(() =>
  import('./pages/MethodologyPage').then((m) => ({ default: m.MethodologyPage }))
);

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-lg mx-auto my-12 rounded-2xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-6 text-sm">
          <h2 className="font-bold text-red-900 dark:text-red-200">
            Something went wrong rendering this view
          </h2>
          <p className="mt-2 font-mono text-xs text-red-700 dark:text-red-300">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-red-700 text-white"
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const PageRouter: React.FC = () => {
  const { page, lang } = useApp();
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
  const initialMapsLang = React.useMemo(() => lang, []);

  const fallback = (
    <div className="p-8 text-center text-sm text-[var(--text-muted)]">
      {lang === 'ar' ? 'جاري تحميل الصفحة...' : 'Loading view...'}
    </div>
  );

  const renderPage = () => {
    switch (page) {
      case 'overview':
        return <LandingPage />;
      case 'submit':
        return <SubmitReportPage />;
      case 'dashboard':
        return <DashboardPage />;
      case 'map':
        return <LiveMapPage />;
      case 'reports':
        return <ReportsInboxPage />;
      case 'detail':
        return <ReportDetailPage />;
      case 'models':
        return <ModelCenterPage />;
      case 'methodology':
        return <MethodologyPage />;
      default:
        return <LandingPage />;
    }
  };

  const content = (
    <AppShell>
      <ErrorBoundary>
        <Suspense fallback={fallback}>{renderPage()}</Suspense>
      </ErrorBoundary>
    </AppShell>
  );

  if (!apiKey) {
    return content;
  }

  return (
    <APIProvider
      apiKey={apiKey}
      libraries={['places', 'marker', 'geometry']}
      language={initialMapsLang}
      region="EG"
    >
      {content}
    </APIProvider>
  );
};

export default function App() {
  return (
    <AppProvider>
      <PageRouter />
    </AppProvider>
  );
}
