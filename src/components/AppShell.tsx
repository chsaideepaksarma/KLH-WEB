import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  BookOpen,
  ChevronDown,
  Home,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';

export interface ShellNavItem {
  key: string;
  label: string;
  icon: typeof UserIcon;
}

interface AppShellProps {
  portalLabel: string;
  userName: string;
  userId: string;
  roleLabel: string;
  navItems: ShellNavItem[];
  activeKey: string;
  onSelectKey: (key: string) => void;
  onOpenPortal: () => void;
  onOpenProfile?: () => void;
  onLogout: () => void;
  searchPlaceholder?: string;
  onGlobalSearch?: (query: string) => void;
  pageTitle: string;
  pageDescription: string;
  children: ReactNode;
}

export function AppShell({
  portalLabel,
  userName,
  userId,
  roleLabel,
  navItems,
  activeKey,
  onSelectKey,
  onOpenPortal,
  onOpenProfile,
  onLogout,
  searchPlaceholder,
  onGlobalSearch,
  pageTitle,
  pageDescription,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (onGlobalSearch && searchValue.trim()) {
      onGlobalSearch(searchValue.trim());
    }
  };

  const selectNav = (key: string) => {
    onSelectKey(key);
    setMobileOpen(false);
  };

  const activeLabel = navItems.find((i) => i.key === activeKey)?.label || pageTitle;

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white border-r border-slate-200 transition-[width] duration-150 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenPortal}
            title="Go to KLH Academic Portal home"
            className="flex items-center gap-2.5 min-w-0 overflow-hidden"
          >
            <BookOpen className="w-5 h-5 text-[#9B1C2E] shrink-0" />
            {!collapsed ? (
              <span className="font-display text-sm font-bold text-slate-900 truncate whitespace-nowrap">
                KLH Portal
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {!collapsed ? (
          <div className="px-5 py-4 border-b border-slate-100">
            <p className="text-[11px] font-medium text-slate-500">{roleLabel}</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">{userName}</p>
            <p className="font-mono tabular-nums text-xs text-slate-500 truncate">{userId}</p>
          </div>
        ) : null}

        <nav className="flex-1 p-3 space-y-1" aria-label={`${portalLabel} navigation`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeKey === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => selectNav(item.key)}
                title={collapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  collapsed ? 'justify-center' : 'text-left'
                } ${
                  active
                    ? 'bg-[#FDF2F4] text-[#9B1C2E]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 space-y-1">
          <button
            type="button"
            onClick={onOpenPortal}
            title={collapsed ? 'Public Portal' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap ${
              collapsed ? 'justify-center' : 'text-left'
            }`}
          >
            <Home className="w-4 h-4 shrink-0" />
            {!collapsed ? <span>Public Portal</span> : null}
          </button>
          <button
            type="button"
            onClick={onLogout}
            title={collapsed ? 'Sign Out' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 rounded-md transition-colors whitespace-nowrap ${
              collapsed ? 'justify-center' : 'text-left'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed ? <span>Sign Out</span> : null}
          </button>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#9B1C2E]" />
                <span className="font-display text-sm font-bold text-slate-900">KLH Portal</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 py-4 border-b border-slate-100">
              <p className="text-[11px] font-medium text-slate-500">{roleLabel}</p>
              <p className="mt-0.5 text-sm font-semibold text-slate-900 truncate">{userName}</p>
              <p className="font-mono tabular-nums text-xs text-slate-500">{userId}</p>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeKey === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectNav(item.key)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md text-left ${
                      active
                        ? 'bg-[#FDF2F4] text-[#9B1C2E]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-100 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenPortal();
                }}
                className="w-full py-2 px-3 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
              >
                Public Portal
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2 px-3 text-xs font-medium text-red-700 border border-red-200 bg-red-50 rounded-md"
              >
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-md shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-xs text-slate-500 truncate whitespace-nowrap">
              {portalLabel}
              <span className="mx-1.5" aria-hidden="true">/</span>
              <span className="text-slate-900 font-medium">{activeLabel}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {onGlobalSearch ? (
              <form onSubmit={handleSearchSubmit} className="hidden md:flex items-center relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3" />
                <input
                  type="text"
                  value={searchValue}
                  onChange={(e) => setSearchValue(e.target.value)}
                  placeholder={searchPlaceholder || 'Search student ID…'}
                  className="w-56 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/20 focus:border-[#9B1C2E]"
                />
              </form>
            ) : null}

            {/* Account dropdown menu */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 py-1.5 px-2.5 rounded-md hover:bg-slate-100 transition-colors"
                aria-expanded={menuOpen}
              >
                <span className="w-7 h-7 rounded-full bg-[#FDF2F4] border border-[#FCE7EA] text-[#9B1C2E] text-xs font-semibold flex items-center justify-center shrink-0">
                  {userName.trim().slice(0, 1).toUpperCase() || 'U'}
                </span>
                <span className="hidden sm:inline text-xs font-medium text-slate-800 max-w-[140px] truncate">
                  {userName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {menuOpen ? (
                <div className="absolute right-0 mt-1.5 w-56 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5 z-30">
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <p className="text-xs font-semibold text-slate-900 truncate">{userName}</p>
                    <p className="text-[11px] font-mono text-slate-500">{userId} · {roleLabel}</p>
                  </div>
                  {onOpenProfile ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenProfile();
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      View Profile
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenPortal();
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    Open Public Portal
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-red-700 hover:bg-red-50"
                  >
                    Sign Out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-7 max-w-6xl w-full">
          <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{pageTitle}</h1>
            <p className="mt-1 text-sm text-slate-500">{pageDescription}</p>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
