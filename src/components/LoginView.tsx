import { useState, type FormEvent } from 'react';
import { GraduationCap, ShieldCheck } from 'lucide-react';
import { ApiError, apiRequest } from '../api.ts';
import type { AccountType, AuthStatus, AuthUser } from '../types.ts';

interface LoginViewProps {
  status: AuthStatus;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onRefreshStatus: () => Promise<void>;
}

export function LoginView({ status, onAuthenticated, onRefreshStatus }: LoginViewProps) {
  const [accountType, setAccountType] = useState<AccountType>('student');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // First-run setup form state (shown only when no Admin Faculty exists and env password is unset).
  const [setupFacultyId, setSetupFacultyId] = useState('FAC001');
  const [setupName, setSetupName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupDepartment, setSetupDepartment] = useState('');
  const [setupDesignation, setSetupDesignation] = useState('Professor & Head');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupStudentPassword, setSetupStudentPassword] = useState('');
  const [showSetup, setShowSetup] = useState(status.needsSetup);

  const handleAccountSwitch = (nextType: AccountType) => {
    setAccountType(nextType);
    setError(null);
    setPassword('');
    setUserId('');
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: {
          account_type: accountType,
          user_id: userId,
          password,
        },
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/setup', {
        method: 'POST',
        body: {
          faculty_id: setupFacultyId,
          name: setupName,
          email: setupEmail,
          department: setupDepartment,
          designation: setupDesignation,
          password: setupPassword,
          student_password: setupStudentPassword,
        },
      });
      await onRefreshStatus();
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Initial setup failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F8F9FA]">
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left institutional summary column */}
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-xs font-medium text-[#9B1C2E]">
                Academic Regulations Portal
              </p>
              <h1 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                Answers verified strictly against KLH academic regulations.
              </h1>
              <p className="mt-4 text-[15px] text-slate-600 leading-relaxed max-w-lg">
                Students can review their academic records and ask questions about university
                policies with verified page references. Faculty members access student profiles
                according to their assigned role, while administrators manage records and official
                handbook updates.
              </p>

              <dl className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-8 border-t border-slate-200">
                <div>
                  <dt className="text-xs font-medium text-slate-500">Account Access</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900">
                    Students &amp; Faculty
                  </dd>
                  <dd className="mt-0.5 text-xs text-slate-500">
                    Sign in with your university ID and password to open your dashboard.
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-500">Academic Handbook</dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900">
                    {status.document ? status.document.filename : 'Regulations handbook'}
                  </dd>
                  <dd className="mt-0.5 text-xs text-slate-500">
                    {status.document
                      ? `${status.document.page_count}-page official Y25 B.Tech. AI & DS regulations`
                      : 'Available once uploaded by an administrator.'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-10 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
              <span>Role-based portal access</span>
              <span aria-hidden="true">·</span>
              <span>Grounded in official regulations</span>
              <span aria-hidden="true">·</span>
              <span>Private academic records</span>
            </div>
          </div>

          {/* Right auth card */}
          <div className="lg:col-span-6">
            <div className="bg-white border border-slate-200 rounded-lg p-7 sm:p-8 h-full flex flex-col justify-center">
              {status.needsSetup && showSetup ? (
                <form onSubmit={handleSetup} className="space-y-4">
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">
                        Initial Admin Faculty Setup
                      </h2>
                      <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                        Create the first Admin Faculty account to manage records and upload
                        KLH_Document.pdf. This one-time setup locks once completed.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSetup(false);
                        setError(null);
                      }}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                    >
                      Sign in instead
                    </button>
                  </div>

                  {error ? (
                    <div
                      role="alert"
                      className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-md px-3.5 py-2.5"
                    >
                      {error}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="setup-fac-id" className="block text-xs font-medium text-slate-700 mb-1">
                        Admin Faculty ID
                      </label>
                      <input
                        id="setup-fac-id"
                        type="text"
                        required
                        value={setupFacultyId}
                        onChange={(e) => setSetupFacultyId(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                        placeholder="FAC001"
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-name" className="block text-xs font-medium text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        id="setup-name"
                        type="text"
                        required
                        value={setupName}
                        onChange={(e) => setSetupName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                        placeholder="Dr. A. Sharma"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="setup-dept" className="block text-xs font-medium text-slate-700 mb-1">
                        Department
                      </label>
                      <input
                        id="setup-dept"
                        type="text"
                        value={setupDepartment}
                        onChange={(e) => setSetupDepartment(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                        placeholder="CSE"
                      />
                    </div>
                    <div>
                      <label htmlFor="setup-desig" className="block text-xs font-medium text-slate-700 mb-1">
                        Designation
                      </label>
                      <input
                        id="setup-desig"
                        type="text"
                        value={setupDesignation}
                        onChange={(e) => setSetupDesignation(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                        placeholder="Professor"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="setup-email" className="block text-xs font-medium text-slate-700 mb-1">
                      Email (optional)
                    </label>
                    <input
                      id="setup-email"
                      type="email"
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                      placeholder="faculty@klh.edu.in"
                    />
                  </div>

                  <div>
                    <label htmlFor="setup-pass" className="block text-xs font-medium text-slate-700 mb-1">
                      Admin Password (minimum 8 characters)
                    </label>
                    <input
                      id="setup-pass"
                      type="password"
                      required
                      minLength={8}
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                    />
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <label htmlFor="setup-student-pass" className="block text-xs font-medium text-slate-700 mb-1">
                      Optional: Set a default student account password
                    </label>
                    <input
                      id="setup-student-pass"
                      type="password"
                      minLength={8}
                      value={setupStudentPassword}
                      onChange={(e) => setSetupStudentPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                      placeholder="Leave blank to assign later from the admin portal"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] disabled:opacity-60 text-white text-sm font-medium rounded-md transition-colors"
                  >
                    {submitting ? 'Creating Admin Account…' : 'Complete Setup & Sign In'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-5">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">Sign in to your portal</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Select Student or Faculty access to authenticate with your unique ID.
                    </p>
                  </div>

                  {/* Segmented portal switcher */}
                  <div
                    role="tablist"
                    aria-label="Account portal"
                    className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={accountType === 'student'}
                      onClick={() => handleAccountSwitch('student')}
                      className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        accountType === 'student'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <GraduationCap className="w-4 h-4" />
                      Student Portal
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={accountType === 'faculty'}
                      onClick={() => handleAccountSwitch('faculty')}
                      className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        accountType === 'faculty'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      Faculty Portal
                    </button>
                  </div>

                  {error ? (
                    <div
                      role="alert"
                      className="border border-red-200 bg-red-50 text-red-800 text-xs rounded-md px-3.5 py-2.5"
                    >
                      {error}
                    </div>
                  ) : null}

                  <div>
                    <label
                      htmlFor="login-id"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      {accountType === 'student' ? 'Student ID' : 'Faculty ID'}
                    </label>
                    <input
                      id="login-id"
                      type="text"
                      required
                      autoComplete="username"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                      placeholder={
                        accountType === 'student'
                          ? 'Enter your student ID'
                          : 'Enter your faculty ID'
                      }
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#9B1C2E]/25 focus:border-[#9B1C2E]"
                      placeholder="Enter your password"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#9B1C2E] hover:bg-[#7F1524] disabled:opacity-60 text-white text-sm font-medium rounded-md transition-colors"
                  >
                    {submitting
                      ? 'Verifying credentials…'
                      : accountType === 'student'
                        ? 'Sign in as Student'
                        : 'Sign in as Faculty'}
                  </button>

                  {status.needsSetup ? (
                    <div className="pt-3 border-t border-slate-100 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSetup(true);
                          setError(null);
                        }}
                        className="text-xs font-medium text-[#9B1C2E] hover:underline"
                      >
                        First-time setup: Create Admin Faculty account
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 text-center">
                      Need help signing in? Contact your Academic Office administrator.
                    </p>
                  )}
                </form>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
