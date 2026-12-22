/**
 * KLH Academic Portal — Multi-Page Root Application Shell.
 *
 * Pages (URL-synced via History API):
 *   /              -> Institutional Academic Portal Home
 *   /regulations   -> Regulations Library Explorer (searchable chapters & tables)
 *   /assistant     -> Document-Grounded Rules Assistant (sign-in required; shows login board to guests)
 *   /handbook      -> Embedded KLH_Document.pdf Viewer with section jump rail
 *   /login         -> Student & Faculty Portal Login / First-Run Setup
 *   /student       -> Authenticated Student Dashboard (5 required tabs + Assistant)
 *   /faculty       -> Authenticated Faculty Dashboard (Admin vs Non-admin RBAC)
 *
 * Security design:
 *   - Session Bearer token stays strictly in React memory (never localStorage).
 *   - User-supplied Groq API key stays strictly in React memory (cleared on sign-out).
 */

import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Lock } from 'lucide-react';
import { apiRequest } from './api.ts';
import { AcademicAssistantPanel } from './components/AcademicAssistantPanel.tsx';
import { FacultyDashboard } from './components/FacultyDashboard.tsx';
import { LoginView } from './components/LoginView.tsx';
import { PdfHandbookPage } from './components/PdfHandbookPage.tsx';
import { PortalHeader, type PortalRoute } from './components/PortalHeader.tsx';
import { PortalHomePage } from './components/PortalHomePage.tsx';
import { RegulationsLibraryPage } from './components/RegulationsLibraryPage.tsx';
import { StudentDashboard } from './components/StudentDashboard.tsx';
import type { AuthStatus, AuthUser } from './types.ts';

const VALID_ROUTES = new Set<PortalRoute>([
  '/',
  '/regulations',
  '/assistant',
  '/handbook',
  '/login',
  '/student',
  '/faculty',
]);

function readCurrentRoute(): PortalRoute {
  const path = window.location.pathname as PortalRoute;
  return VALID_ROUTES.has(path) ? path : '/';
}

export default function App() {
  const [route, setRoute] = useState<PortalRoute>(readCurrentRoute);
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [groqApiKey, setGroqApiKey] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  // Cross-page navigation payloads (section filter, PDF page, live query)
  const [pendingSection, setPendingSection] = useState('');
  const [pendingPdfPage, setPendingPdfPage] = useState(1);
  const [pendingQuestion, setPendingQuestion] = useState('');
  const [returnToAssistant, setReturnToAssistant] = useState(false);

  const navigate = useCallback(
    (
      nextRoute: PortalRoute,
      opts?: { section?: string; pdfPage?: number; question?: string }
    ) => {
      if (opts?.section !== undefined) setPendingSection(opts.section);
      if (opts?.pdfPage !== undefined) setPendingPdfPage(opts.pdfPage);
      if (opts?.question !== undefined) setPendingQuestion(opts.question);
      if (window.location.pathname !== nextRoute) {
        window.history.pushState({}, '', nextRoute);
      }
      setRoute(nextRoute);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    []
  );

  useEffect(() => {
    const onPopState = () => setRoute(readCurrentRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const data = await apiRequest<AuthStatus>('/api/auth/status');
      setStatus(data);
      setLoadError(null);
    } catch {
      setLoadError('Unable to reach the backend server. Please refresh the page.');
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const handleAuthenticated = (nextToken: string, nextUser: AuthUser) => {
    setToken(nextToken);
    setUser(nextUser);
    if (returnToAssistant) {
      setReturnToAssistant(false);
      navigate('/assistant');
      return;
    }
    navigate(nextUser.accountType === 'student' ? '/student' : '/faculty');
  };

  const handleLogout = async () => {
    if (token) {
      await apiRequest('/api/auth/logout', { method: 'POST', token }).catch(() => {});
    }
    setToken(null);
    setUser(null);
    setGroqApiKey('');
    setReturnToAssistant(false);
    await refreshStatus();
    navigate('/');
  };

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-6 text-center space-y-3">
          <h1 className="text-base font-semibold text-slate-900">Connection Error</h1>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={refreshStatus}
            className="py-2 px-4 bg-[#9B1C2E] text-white text-xs font-medium rounded-md hover:bg-[#7F1524]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!status) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center px-6">
        <p className="text-sm text-slate-500">Loading KLH Academic Portal…</p>
      </div>
    );
  }

  // Dedicated authenticated dashboards (separate full workspace layout)
  if (route === '/student' && token && user && user.accountType === 'student') {
    return (
      <StudentDashboard
        token={token}
        user={user}
        authStatus={status}
        groqApiKey={groqApiKey}
        onChangeGroqApiKey={setGroqApiKey}
        onLogout={handleLogout}
        onOpenPortal={() => navigate('/')}
        onOpenPdfPage={(p) => navigate('/handbook', { pdfPage: p })}
      />
    );
  }

  if (route === '/faculty' && token && user && user.accountType === 'faculty') {
    return (
      <FacultyDashboard
        token={token}
        user={user}
        authStatus={status}
        groqApiKey={groqApiKey}
        onChangeGroqApiKey={setGroqApiKey}
        onRefreshStatus={refreshStatus}
        onLogout={handleLogout}
        onOpenPortal={() => navigate('/')}
        onOpenPdfPage={(p) => navigate('/handbook', { pdfPage: p })}
      />
    );
  }

  // Guard /student and /faculty routes if unauthenticated or wrong role
  const effectiveRoute: PortalRoute =
    route === '/student' || route === '/faculty' ? '/login' : route;

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
      <PortalHeader currentRoute={effectiveRoute} user={user} onNavigate={navigate} />

      <div className="flex-1">
        {effectiveRoute === '/' ? (
          <PortalHomePage authStatus={status} onNavigate={navigate} />
        ) : effectiveRoute === '/regulations' ? (
          <RegulationsLibraryPage
            initialSection={pendingSection}
            onOpenPdfPage={(p) => navigate('/handbook', { pdfPage: p })}
            onAskQuestion={(q) => navigate('/assistant', { question: q })}
          />
        ) : effectiveRoute === '/handbook' ? (
          <PdfHandbookPage initialPage={pendingPdfPage} />
        ) : effectiveRoute === '/assistant' ? (
          <main className="max-w-5xl mx-auto px-6 py-10">
            <div className="mb-6">
              <p className="text-xs font-medium text-[#9B1C2E]">Document-Grounded RAG</p>
              <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-slate-900">
                Academic Rules Assistant
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
                {user
                  ? `Signed in as ${user.name} (${user.userId}). Personalized record checks are active where applicable.`
                  : 'Ask questions directly against KLH_Document.pdf with verified page citations and personalized record checks.'}
              </p>
            </div>

            {token && user ? (
              <AcademicAssistantPanel
                token={token}
                accountType={user.accountType}
                documentMeta={status.document}
                groqApiKey={groqApiKey}
                onChangeGroqApiKey={setGroqApiKey}
                allowedModels={status.allowedGroqModels}
                defaultModel={status.defaultGroqModel}
                initialQuestion={pendingQuestion}
                onInitialQuestionConsumed={() => setPendingQuestion('')}
                onOpenPdfPage={(p) => navigate('/handbook', { pdfPage: p })}
              />
            ) : (
              <section className="bg-white border border-slate-200 rounded-lg p-8 sm:p-12 text-center">
                <div className="mx-auto w-11 h-11 rounded-md bg-[#FDF2F4] border border-[#9B1C2E]/20 flex items-center justify-center">
                  <Lock className="w-5 h-5 text-[#9B1C2E]" strokeWidth={1.75} />
                </div>
                <h2 className="mt-5 text-xl font-semibold tracking-tight text-slate-900">
                  Login to use the Academic Rules Assistant
                </h2>
                <p className="mt-2.5 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  Sign in with your Student or Faculty account to ask questions about KLH academic
                  regulations and check personalized eligibility records.
                </p>

                {pendingQuestion.trim() ? (
                  <p className="mt-4 max-w-lg mx-auto px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700 text-left">
                    <span className="font-medium text-slate-900">Queued question:</span>{' '}
                    {pendingQuestion}
                  </p>
                ) : null}

                <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setReturnToAssistant(true);
                      navigate('/login');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#9B1C2E] hover:bg-[#7F1524] text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap"
                  >
                    Sign in to Portal
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/regulations')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-md transition-colors whitespace-nowrap"
                  >
                    <BookOpen className="w-4 h-4 text-slate-500" />
                    Browse Regulations
                  </button>
                </div>

                <p className="mt-7 pt-5 border-t border-slate-100 text-xs text-slate-500">
                  You can still browse the Regulations Library and PDF Handbook without signing in.
                </p>
              </section>
            )}
          </main>
        ) : (
          <LoginView
            status={status}
            onAuthenticated={handleAuthenticated}
            onRefreshStatus={refreshStatus}
          />
        )}
      </div>

      {/* Quiet institutional footer */}
      <footer className="bg-white border-t border-slate-200 mt-auto">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-slate-500">
          <p>
            KLH Academic Portal · Source authority: Y25 B.Tech. AI &amp; Data Science Regulations
            (KLH_Document.pdf)
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navigate('/regulations')} className="hover:text-slate-900">
              Regulations
            </button>
            <button type="button" onClick={() => navigate('/assistant')} className="hover:text-slate-900">
              Rules Assistant
            </button>
            <button type="button" onClick={() => navigate('/handbook')} className="hover:text-slate-900">
              PDF Handbook
            </button>
            <button type="button" onClick={() => navigate('/login')} className="hover:text-slate-900">
              Portal Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
