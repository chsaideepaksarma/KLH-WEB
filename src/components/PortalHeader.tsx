import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AuthUser } from '../types.ts';

export type PortalRoute =
  | '/'
  | '/regulations'
  | '/assistant'
  | '/handbook'
  | '/login'
  | '/student'
  | '/faculty';

interface PortalHeaderProps {
  currentRoute: PortalRoute;
  user: AuthUser | null;
  onNavigate: (route: PortalRoute) => void;
}

const NAV_LINKS: Array<{ route: PortalRoute; label: string }> = [
  { route: '/', label: 'Home' },
  { route: '/regulations', label: 'Regulations' },
  { route: '/assistant', label: 'Assistant' },
  { route: '/handbook', label: 'Handbook' },
];

export function PortalHeader({ currentRoute, user, onNavigate }: PortalHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const primaryActionRoute: PortalRoute = user
    ? user.accountType === 'student'
      ? '/student'
      : '/faculty'
    : '/login';

  const primaryActionLabel = user
    ? user.accountType === 'student'
      ? 'Student Portal'
      : 'Faculty Portal'
    : 'Portal Login';

  const go = (route: PortalRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="w-full bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => go('/')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 hover:text-[#9B1C2E] transition-colors whitespace-nowrap shrink-0"
        >
          KLH Academic Portal
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => {
            const active = currentRoute === link.route;
            return (
              <button
                key={link.route}
                type="button"
                onClick={() => go(link.route)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  active
                    ? 'text-[#9B1C2E] border-[#9B1C2E]'
                    : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action button */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => go(primaryActionRoute)}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-medium text-white bg-[#9B1C2E] hover:bg-[#7F1524] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {primaryActionLabel}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center p-2 text-slate-700 hover:bg-slate-100 rounded-md"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen ? (
        <div className="md:hidden border-t border-slate-200 bg-white px-6 py-3 space-y-1">
          {NAV_LINKS.map((link) => {
            const active = currentRoute === link.route;
            return (
              <button
                key={link.route}
                type="button"
                onClick={() => go(link.route)}
                className={`block w-full text-left py-2.5 text-sm font-medium border-b border-slate-100 last:border-b-0 ${
                  active ? 'text-[#9B1C2E]' : 'text-slate-700'
                }`}
              >
                {link.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => go(primaryActionRoute)}
            className="mt-2 w-full py-2.5 px-4 text-xs font-medium text-white bg-[#9B1C2E] rounded-md"
          >
            {primaryActionLabel}
          </button>
        </div>
      ) : null}
    </header>
  );
}
