import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { authFetch, logOut } from '../lib/firebase';

interface SecurityStatus {
  configured: boolean;
  envManaged: boolean;
  isOwner: boolean;
  unlocked: boolean;
}

interface Props {
  userEmail: string;
  isOwner: boolean;
  lockNotice?: string | null;
  onUnlocked: (unlockToken: string) => void;
}

type ScreenMode = 'unlock' | 'setup' | 'change-password';

export function SecurityLockScreen({
  userEmail,
  isOwner,
  lockNotice,
  onUnlocked,
}: Props) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [status, setStatus] = useState<SecurityStatus>({
    configured: true,
    envManaged: false,
    isOwner,
    unlocked: false,
  });
  const [mode, setMode] = useState<ScreenMode>('unlock');

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setStatusLoading(true);
      setError(null);
      try {
        const res = await authFetch(`/api/security/status?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache' },
        });
        if (!res.ok) {
          throw new Error('Unable to verify security status.');
        }
        const data = (await res.json()) as SecurityStatus;
        if (!active) return;
        setStatus(data);
        setMode(data.configured ? 'unlock' : 'setup');
      } catch (err) {
        if (!active) return;
        setMode('unlock');
        setError(err instanceof Error ? err.message : 'Unable to reach security verification service.');
      } finally {
        if (active) setStatusLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await authFetch('/api/security/verify', {
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify({ password }),
      });
      const json = (await res.json()) as { unlockToken?: string; error?: string };
      if (!res.ok || !json.unlockToken) {
        throw new Error(json.error || 'Invalid Application Security Password.');
      }
      setPassword('');
      onUnlocked(json.unlockToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify Application Security Password.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || status.configured) {
      setMode('unlock');
      return;
    }
    setError(null);
    setSuccessMsg(null);

    if (setupPassword.trim().length < 8) {
      setError('Security password must be at least 8 characters long.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Security passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const res = await authFetch('/api/security/setup', {
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify({ password: setupPassword }),
      });
      const json = (await res.json()) as {
        unlockToken?: string;
        alreadyConfigured?: boolean;
        error?: string;
      };
      if (res.status === 409 || json.alreadyConfigured) {
        setStatus((prev) => ({ ...prev, configured: true }));
        setSetupPassword('');
        setSetupConfirm('');
        setMode('unlock');
        setError('Your Application Security Password is already set. Please enter it below to unlock.');
        return;
      }
      if (!res.ok || !json.unlockToken) {
        throw new Error(json.error || 'Unable to configure Application Security Password.');
      }
      setStatus((prev) => ({ ...prev, configured: true }));
      setSetupPassword('');
      setSetupConfirm('');
      onUnlocked(json.unlockToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to configure Application Security Password.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setSuccessMsg(null);

    if (newPassword.trim().length < 8) {
      setError('New security password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New security passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const res = await authFetch('/api/security/change-password', {
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Unable to update Application Security Password.');
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPassword('');
      setSuccessMsg(
        json.message || 'Application Security Password updated. Please unlock with your new password.',
      );
      setMode('unlock');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Application Security Password.');
    } finally {
      setBusy(false);
    }
  };

  const canOwnerChangePassword = (status.isOwner || isOwner) && status.configured;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#070B16] text-slate-100 flex items-center justify-center p-5 sm:p-8 relative overflow-hidden">
        {/* Subtle ambient depth matching dashboard dark navy palette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(37,99,235,0.12),transparent_60%)]"
        />

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-[440px]"
        >
          <div className="glass-elevated rounded-2xl p-7 sm:p-9 space-y-6">
            {/* Brand & Security Header */}
            <div className="space-y-4 text-center">
              <div className="mx-auto w-12 h-12 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                <Lock className="w-5 h-5" />
              </div>

              <div className="space-y-1.5">
                <p className="font-display text-xs font-semibold tracking-[0.18em] text-blue-400">
                  AL-MAKAH MOTORS
                </p>
                <h1 className="font-display text-2xl font-semibold text-white">
                  Secure Business Access
                </h1>
                <p className="text-sm text-slate-400 leading-relaxed">
                  &ldquo;Welcome back. Your business deserves an extra layer of protection.&rdquo;
                </p>
              </div>
            </div>

            {lockNotice && !error && !successMsg && (
              <div className="rounded-xl bg-amber-950/40 border border-amber-500/30 px-4 py-3 text-xs text-amber-200 text-center">
                {lockNotice}
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200">
                {successMsg}
              </div>
            )}

            {statusLoading ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Checking application security lock...
              </div>
            ) : (
              <AnimatePresence mode="wait">
                {!status.configured && mode === 'setup' ? (
                  <motion.div
                    key="setup"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-4"
                  >
                    {status.isOwner || isOwner ? (
                      <form onSubmit={handleSetup} className="space-y-4">
                        <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 px-4 py-3 text-xs text-slate-300 leading-relaxed">
                          Initialize a dedicated <strong>Application Security Password</strong> for your
                          office sessions. Use a separate password from your Google email login.
                        </div>

                        <div>
                          <label
                            htmlFor="setup-security-password"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Application Security Password
                          </label>
                          <div className="relative">
                            <input
                              id="setup-security-password"
                              type={showSetupPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              maxLength={128}
                              autoComplete="new-password"
                              value={setupPassword}
                              onChange={(e) => setSetupPassword(e.target.value)}
                              placeholder="Minimum 8 characters"
                              className="w-full pl-3.5 pr-11 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSetupPassword((v) => !v)}
                              aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                            >
                              {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="setup-security-confirm"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Confirm Security Password
                          </label>
                          <input
                            id="setup-security-confirm"
                            type={showSetupPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            maxLength={128}
                            autoComplete="new-password"
                            value={setupConfirm}
                            onChange={(e) => setSetupConfirm(e.target.value)}
                            placeholder="Re-enter security password"
                            className="w-full px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-lg shadow-blue-600/20"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          {busy ? 'Securing Workspace...' : 'Save & Unlock Dashboard'}
                        </button>
                      </form>
                    ) : (
                      <div className="space-y-4">
                        <div className="rounded-xl bg-amber-950/40 border border-amber-500/30 p-4 text-xs text-amber-200 leading-relaxed text-center">
                          The AL-MAKAH MOTORS Application Security Password has not been initialized yet.
                          Please ask the business owner to complete the initial security setup first.
                        </div>
                      </div>
                    )}
                  </motion.div>
                ) : mode === 'change-password' ? (
                  <motion.div
                    key="change-password"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-4"
                  >
                    {status.envManaged ? (
                      <div className="space-y-4">
                        <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-4 text-xs text-slate-300 leading-relaxed">
                          The Application Security Password is currently configured via the{' '}
                          <span className="font-mono-nums text-blue-400">APP_SECURITY_PASSWORD</span>{' '}
                          server environment secret. Update it in your environment Secrets panel.
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setMode('unlock');
                          }}
                          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          Back to Unlock
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleChangePassword} className="space-y-4">
                        <div>
                          <label
                            htmlFor="current-security-password"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Current Security Password
                          </label>
                          <div className="relative">
                            <input
                              id="current-security-password"
                              type={showCurrentPassword ? 'text' : 'password'}
                              required
                              maxLength={128}
                              autoComplete="current-password"
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              placeholder="Enter current security password"
                              className="w-full pl-3.5 pr-11 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowCurrentPassword((v) => !v)}
                              aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                            >
                              {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="new-security-password"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            New Security Password
                          </label>
                          <div className="relative">
                            <input
                              id="new-security-password"
                              type={showNewPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              maxLength={128}
                              autoComplete="new-password"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Minimum 8 characters"
                              className="w-full pl-3.5 pr-11 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPassword((v) => !v)}
                              aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                            >
                              {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="confirm-new-security-password"
                            className="block text-xs font-medium text-slate-300 mb-1.5"
                          >
                            Confirm New Security Password
                          </label>
                          <input
                            id="confirm-new-security-password"
                            type={showNewPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            maxLength={128}
                            autoComplete="new-password"
                            value={confirmNewPassword}
                            onChange={(e) => setConfirmNewPassword(e.target.value)}
                            placeholder="Re-enter new security password"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                          />
                        </div>

                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setError(null);
                              setMode('unlock');
                            }}
                            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={busy}
                            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-lg shadow-blue-600/20"
                          >
                            <KeyRound className="w-4 h-4" />
                            {busy ? 'Updating...' : 'Update Security Password'}
                          </button>
                        </div>
                      </form>
                    )}
                  </motion.div>
                ) : (
                  <motion.form
                    key="unlock"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    onSubmit={handleUnlock}
                    className="space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="application-security-password"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Application Security Password
                      </label>
                      <div className="relative">
                        <input
                          id="application-security-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoFocus
                          maxLength={128}
                          autoComplete="off"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter security password"
                          className="w-full pl-3.5 pr-11 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide security password' : 'Show security password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shadow-lg shadow-blue-600/20"
                    >
                      <Lock className="w-4 h-4" />
                      {busy ? 'Verifying...' : 'Unlock Dashboard'}
                    </button>

                    <p className="text-center text-xs text-slate-400 leading-relaxed pt-1">
                      Your business information is protected. Authorized access only.
                    </p>
                  </motion.form>
                )}
              </AnimatePresence>
            )}

            {/* Quiet footer links outside main dashboard experience */}
            <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate max-w-[200px]" title={userEmail}>
                {userEmail}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                {canOwnerChangePassword && mode === 'unlock' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setSuccessMsg(null);
                        setMode('change-password');
                      }}
                      className="text-blue-400 hover:text-blue-300 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Change Security Password
                    </button>
                    <span aria-hidden="true" className="text-slate-700">
                      ·
                    </span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => logOut()}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </MotionConfig>
  );
}
