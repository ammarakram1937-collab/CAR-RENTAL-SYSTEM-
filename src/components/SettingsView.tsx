import { useEffect, useState } from 'react';
import { Download, Save, Shield, Users } from 'lucide-react';
import {
  exportBackupJson,
  OWNER_EMAIL,
  saveBusinessSettings,
  updateStaffMember,
} from '../services/rentalService';
import {
  type AuditLog,
  type Booking,
  type BusinessSettings,
  type Customer,
  type Expense,
  type Payment,
  type StaffPermissions,
  type UserAccount,
  type Vehicle,
  type VehicleReturn,
} from '../types/domain';

interface Props {
  userAccount: UserAccount;
  settings: BusinessSettings;
  staffUsers: UserAccount[];
  auditLogs: AuditLog[];
  backupData: {
    vehicles: Vehicle[];
    customers: Customer[];
    bookings: Booking[];
    payments: Payment[];
    returns: VehicleReturn[];
    expenses: Expense[];
  };
}

const PERMISSION_LABELS: { key: keyof StaffPermissions; label: string }[] = [
  { key: 'manageFleet', label: 'Add/Edit Fleet' },
  { key: 'manageCustomers', label: 'Manage Customers' },
  { key: 'createBookings', label: 'Create Bookings' },
  { key: 'applyDiscounts', label: 'Apply Discounts' },
  { key: 'recordPayments', label: 'Record Payments' },
  { key: 'processReturns', label: 'Process Returns' },
  { key: 'manageExpenses', label: 'Log Expenses' },
  { key: 'excelImportExport', label: 'Excel Import/Export' },
  { key: 'viewReports', label: 'View Reports' },
  { key: 'manageSettings', label: 'Manage Settings' },
];

export function SettingsView({
  userAccount,
  settings,
  staffUsers,
  auditLogs,
  backupData,
}: Props) {
  const [form, setForm] = useState({
    companyName: settings.companyName,
    tagline: settings.tagline || '',
    phone: settings.phone,
    secondaryPhone: settings.secondaryPhone || '',
    email: settings.email || '',
    address: settings.address,
    city: settings.city || '',
    ntnNumber: settings.ntnNumber || '',
    lateReturnGraceMinutes: settings.lateReturnGraceMinutes,
    lateFeeMode: settings.lateFeeMode,
    lateHourlyRatePercent: settings.lateHourlyRatePercent,
    agreementTerms: settings.agreementTerms,
  });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    setForm({
      companyName: settings.companyName,
      tagline: settings.tagline || '',
      phone: settings.phone,
      secondaryPhone: settings.secondaryPhone || '',
      email: settings.email || '',
      address: settings.address,
      city: settings.city || '',
      ntnNumber: settings.ntnNumber || '',
      lateReturnGraceMinutes: settings.lateReturnGraceMinutes,
      lateFeeMode: settings.lateFeeMode,
      lateHourlyRatePercent: settings.lateHourlyRatePercent,
      agreementTerms: settings.agreementTerms,
    });
  }, [settings]);

  const isOwner = userAccount.role === 'owner';
  const canEditSettings = isOwner || userAccount.permissions?.manageSettings;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await saveBusinessSettings(userAccount.uid, userAccount.email, {
        ...form,
        lateReturnGraceMinutes: Number(form.lateReturnGraceMinutes),
        lateHourlyRatePercent: Number(form.lateHourlyRatePercent),
      });
      setFeedback({ type: 'success', text: 'Company profile, agreement terms, and late fee rules updated.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save settings.' });
    } finally {
      setBusy(false);
    }
  };

  const toggleStaffActive = async (staff: UserAccount) => {
    setBusy(true);
    setFeedback(null);
    try {
      const nextActive = !staff.active;
      const nextRole = nextActive && staff.role === 'pending' ? 'staff' : staff.role;
      await updateStaffMember(userAccount.uid, userAccount.email, staff.uid, {
        role: nextRole,
        active: nextActive,
        permissions: staff.permissions,
      });
      setFeedback({ type: 'success', text: `Updated access for ${staff.email}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update staff access.' });
    } finally {
      setBusy(false);
    }
  };

  const toggleStaffPermission = async (staff: UserAccount, perm: keyof StaffPermissions) => {
    setBusy(true);
    setFeedback(null);
    try {
      const nextPerms: StaffPermissions = {
        ...staff.permissions,
        [perm]: !staff.permissions[perm],
      };
      await updateStaffMember(userAccount.uid, userAccount.email, staff.uid, {
        role: staff.role,
        active: staff.active,
        permissions: nextPerms,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update permission.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border ${
            feedback.type === 'error'
              ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Company Details & Agreement Terms */}
      <form onSubmit={handleSaveSettings} className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Company Contact, Pricing Rules &amp; Agreement Terms
            </h2>
            <p className="text-xs text-slate-400">
              Printed on every AL-MAKAH MOTORS rental agreement and payment receipt.
            </p>
          </div>
          {canEditSettings && (
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              Save Settings
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Company Name</label>
            <input
              disabled={!canEditSettings}
              required
              value={form.companyName}
              onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Primary Phone</label>
            <input
              disabled={!canEditSettings}
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums disabled:opacity-60 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Office Email</label>
            <input
              disabled={!canEditSettings}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-300 mb-1">Office Address</label>
            <input
              disabled={!canEditSettings}
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">City &amp; NTN</label>
            <input
              disabled={!canEditSettings}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Lahore, Pakistan"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Late Return Grace Period (Minutes)</label>
            <input
              disabled={!canEditSettings}
              type="number"
              min={0}
              max={1440}
              value={form.lateReturnGraceMinutes}
              onChange={(e) => setForm({ ...form, lateReturnGraceMinutes: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums disabled:opacity-60 focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Late Fee Calculation Mode</label>
            <select
              disabled={!canEditSettings}
              value={form.lateFeeMode}
              onChange={(e) => setForm({ ...form, lateFeeMode: e.target.value as 'hourly' | 'daily' })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-blue-500"
            >
              <option value="hourly">Hourly (% of Daily Rate per hour)</option>
              <option value="daily">Full Daily Rate per late day</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Hourly Late Rate (% of Daily Rate)</label>
            <input
              disabled={!canEditSettings}
              type="number"
              min={0}
              max={200}
              value={form.lateHourlyRatePercent}
              onChange={(e) => setForm({ ...form, lateHourlyRatePercent: Number(e.target.value) })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono-nums disabled:opacity-60 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Rental Agreement Terms &amp; Conditions</label>
          <textarea
            disabled={!canEditSettings}
            rows={5}
            value={form.agreementTerms}
            onChange={(e) => setForm({ ...form, agreementTerms: e.target.value })}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 leading-relaxed disabled:opacity-60 focus:outline-none focus:border-blue-500"
          />
        </div>
      </form>

      {/* Staff Access Control (Owner Only) */}
      {isOwner && (
        <section className="rounded-2xl bg-[#0D1426] border border-slate-800/90 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="font-display text-base font-semibold text-white">Staff Access &amp; Permissions</h3>
              <p className="text-xs text-slate-400">
                Owner ({OWNER_EMAIL}) holds full access. Activate staff accounts and configure module permissions below.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {staffUsers.map((u) => {
              const isSelfOwner = u.email.toLowerCase() === OWNER_EMAIL.toLowerCase();
              return (
                <div
                  key={u.id}
                  className="rounded-xl bg-[#0A1020] border border-slate-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">{u.displayName}</p>
                      <p className="text-xs text-slate-400">
                        {u.email} · Role: <span className="text-blue-400 capitalize">{u.role}</span> ·{' '}
                        <span className={u.active ? 'text-emerald-400' : 'text-amber-400'}>
                          {u.active ? 'Active' : 'Pending Approval'}
                        </span>
                      </p>
                    </div>
                    {!isSelfOwner && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleStaffActive(u)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          u.active
                            ? 'bg-rose-600/20 hover:bg-rose-600/30 text-rose-300'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {u.active ? 'Deactivate' : 'Approve & Activate Staff'}
                      </button>
                    )}
                  </div>

                  {!isSelfOwner && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/80">
                      {PERMISSION_LABELS.map((p) => {
                        const enabled = Boolean(u.permissions?.[p.key]);
                        return (
                          <button
                            key={p.key}
                            type="button"
                            disabled={busy}
                            onClick={() => toggleStaffPermission(u, p.key)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                              enabled
                                ? 'bg-blue-600/20 border-blue-500/40 text-blue-300'
                                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Database Backup & Audit Logs */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl bg-[#0D1426] border border-slate-800/90 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="font-display text-base font-semibold text-white">Database Backup</h3>
              <p className="text-xs text-slate-400">Download a complete JSON snapshot of all business records.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              exportBackupJson({
                exportedAt: new Date().toISOString(),
                company: settings.companyName,
                ...backupData,
              })
            }
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Download Complete JSON Backup
          </button>
        </div>

        {isOwner && (
          <div className="lg:col-span-7 rounded-2xl bg-[#0D1426] border border-slate-800/90 p-6 space-y-3">
            <h3 className="font-display text-base font-semibold text-white">Immutable Security &amp; Activity Audit Log</h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No audit entries recorded yet.</p>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/70">
                {auditLogs.slice(0, 25).map((log) => (
                  <div key={log.id} className="py-2 text-xs">
                    <p className="text-slate-200">{log.summary}</p>
                    <p className="text-[11px] text-slate-400">
                      {log.action} · {log.entityType} · {log.actorEmail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
