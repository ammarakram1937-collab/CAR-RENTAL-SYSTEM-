import { useState } from 'react';
import { CarFront, Clock, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { logOut, signInWithGoogle } from '../lib/firebase';
import { FLEET_IMAGES } from '../lib/formatters';
import type { UserAccount } from '../types/domain';

interface Props {
  userEmail?: string | null;
  userAccount?: UserAccount | null;
}

export function AuthScreen({ userEmail, userAccount }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const isPendingStaff = Boolean(userAccount && !userAccount.active);

  return (
    <div className="min-h-screen bg-[#070B16] text-slate-100 flex items-stretch">
      <div className="hidden lg:flex lg:w-7/12 relative overflow-hidden bg-slate-950 border-r border-slate-800/70">
        <img
          src={FLEET_IMAGES.showroom}
          alt="AL-MAKAH MOTORS Showroom"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B16] via-[#070B16]/55 to-[#070B16]/30" />
        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <CarFront className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-xl font-semibold tracking-tight text-white">AL-MAKAH MOTORS</p>
              <p className="text-xs text-slate-300">Car Rental Management System · Pakistan</p>
            </div>
          </div>

          <div className="max-w-xl space-y-5">
            <h1 className="font-display text-4xl font-semibold leading-tight text-white">
              Digital fleet dispatch, agreements, and PKR financial control in one office suite.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Built to replace paper booking registers with verified customer CNIC profiles, overlap-safe reservations,
              JazzCash, EasyPaisa, Bank Transfer, and Cash ledger receipts, return inspections, and Excel import/export.
            </p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 pt-2">
              <span>PKR Ledger</span>
              <span aria-hidden="true">·</span>
              <span>Printable Rental Agreements</span>
              <span aria-hidden="true">·</span>
              <span>Excel Fleet &amp; Ledger Import</span>
            </div>
          </div>
        </div>
      </div>

      <div className="w-full lg:w-5/12 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md glass-elevated rounded-2xl p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 lg:hidden mb-4">
              <CarFront className="w-6 h-6 text-blue-400" />
              <span className="font-display text-lg font-semibold text-white">AL-MAKAH MOTORS</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-white">
              {isPendingStaff ? 'Staff Access Pending' : 'Office Desk Sign-In'}
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              {isPendingStaff
                ? `Signed in as ${userEmail}. Your account requires Owner activation before accessing fleet and customer records.`
                : 'Sign in with your authorized Google account to access AL-MAKAH MOTORS operations.'}
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {isPendingStaff ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-amber-950/40 border border-amber-500/30 p-4 flex items-start gap-3 text-xs text-amber-200 leading-relaxed">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Ask the AL-MAKAH MOTORS owner to open <strong>Settings &rarr; Staff Access</strong> and activate your
                  account permissions.
                </span>
              </div>
              <button
                type="button"
                onClick={() => logOut()}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                disabled={busy}
                onClick={handleSignIn}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-lg shadow-blue-600/20"
              >
                <LogIn className="w-4 h-4" />
                {busy ? 'Authenticating...' : 'Sign In with Google'}
              </button>

              <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2.5 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Role-based access enforced for Owner &amp; Staff accounts.</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
