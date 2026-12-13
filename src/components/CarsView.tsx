import { useMemo, useState } from 'react';
import {
  Archive,
  CarFront,
  Edit3,
  History,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatDateTime,
  formatPKR,
  getBookingStatusTextClass,
  getVehicleStatusTextClass,
  resolveVehicleImage,
} from '../lib/formatters';
import {
  archiveVehicle,
  seedSevenFleetVehicles,
} from '../services/rentalService';
import type {
  Booking,
  Expense,
  UserAccount,
  Vehicle,
  VehicleStatus,
} from '../types/domain';
import { VehicleFormModal } from './VehicleFormModal';

interface Props {
  userAccount: UserAccount;
  vehicles: Vehicle[];
  bookings: Booking[];
  expenses: Expense[];
  onOpenExcelImport: () => void;
}

const STATUS_FILTERS: ('All' | VehicleStatus)[] = [
  'All',
  'Available',
  'Reserved',
  'Currently Rented',
  'Under Maintenance',
];

export function CarsView({
  userAccount,
  vehicles,
  bookings,
  expenses,
  onOpenExcelImport,
}: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | VehicleStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [historyVehicle, setHistoryVehicle] = useState<Vehicle | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const canManage = userAccount.role === 'owner' || userAccount.permissions?.manageFleet;

  const activeVehicles = useMemo(() => vehicles.filter((v) => !v.isArchived), [vehicles]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeVehicles.filter((v) => {
      if (statusFilter !== 'All' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.brand.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.registrationNumber.toLowerCase().includes(q) ||
        (v.colour || '').toLowerCase().includes(q) ||
        (v.transmission || '').toLowerCase().includes(q)
      );
    });
  }, [activeVehicles, search, statusFilter]);

  const openAddModal = () => {
    setEditingVehicle(null);
    setModalOpen(true);
  };

  const openEditModal = (v: Vehicle) => {
    setEditingVehicle(v);
    setModalOpen(true);
  };

  const handleArchive = async (v: Vehicle) => {
    setBusy(true);
    setFeedback(null);
    try {
      await archiveVehicle(userAccount.uid, userAccount.email, v);
      setFeedback({
        type: 'success',
        text: `${v.name} (${v.registrationNumber}) safely removed from active fleet. Historical bookings remain intact.`,
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Unable to remove vehicle.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSeedSevenCars = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const count = await seedSevenFleetVehicles(userAccount.uid, userAccount.email, vehicles);
      setFeedback({
        type: 'success',
        text: count > 0 ? `Imported ${count} AL-MAKAH MOTORS fleet vehicles.` : 'Fleet vehicles already exist.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to initialize fleet.' });
    } finally {
      setBusy(false);
    }
  };

  const vehicleBookings = useMemo(() => {
    if (!historyVehicle) return [];
    return bookings.filter((b) => b.vehicleId === historyVehicle.id);
  }, [historyVehicle, bookings]);

  const vehicleExpenses = useMemo(() => {
    if (!historyVehicle) return [];
    return expenses.filter((e) => e.vehicleId === historyVehicle.id);
  }, [historyVehicle, expenses]);

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search car name, brand, or registration plate..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#0D1426] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0D1426] border border-slate-800">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {canManage && (
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenExcelImport}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
            >
              Excel Import
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Vehicle
            </button>
          </div>
        )}
      </div>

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

      {/* Fleet Grid or Empty State */}
      {activeVehicles.length === 0 ? (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-10 text-center space-y-4">
          <CarFront className="w-10 h-10 text-blue-400 mx-auto" />
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="font-display text-lg font-semibold text-white">No Vehicles in Inventory Yet</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Add cars individually, import your existing 7-car fleet via Excel, or load the standard 7-car AL-MAKAH
              MOTORS fleet template below.
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedSevenCars}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Load 7-Car Starter Fleet
              </button>
              <button
                type="button"
                onClick={onOpenExcelImport}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Import from Excel (.xlsx)
              </button>
            </div>
          )}
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div className="rounded-2xl bg-[#0D1426] border border-slate-800 p-10 text-center text-sm text-slate-400">
          No vehicles match your search or availability filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredVehicles.map((v) => {
            const imgSrc = resolveVehicleImage(v.imageUrl, `${v.brand} ${v.model} ${v.name}`);
            const completedCount = bookings.filter((b) => b.vehicleId === v.id && b.status !== 'Cancelled').length;
            return (
              <div
                key={v.id}
                className="rounded-2xl bg-[#0D1426] border border-slate-800/90 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-44 bg-slate-950 overflow-hidden">
                    <img
                      src={imgSrc}
                      alt={v.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0D1426] via-transparent to-black/20" />
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-base font-semibold text-white truncate">{v.name}</h3>
                        <p className="text-xs text-slate-400 truncate">
                          {v.brand} {v.model} · {v.year} · <span className="font-mono-nums text-slate-200">{v.registrationNumber}</span>
                          {v.colour ? ` · ${v.colour}` : ''}
                          {v.transmission ? ` · ${v.transmission}` : ''}
                        </p>
                      </div>
                      <span className={`text-xs font-semibold whitespace-nowrap ${getVehicleStatusTextClass(v.status)}`}>
                        {v.status}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 line-clamp-2 min-h-[2rem]">
                      {v.description || 'No description added.'}
                    </p>

                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                      <span className="text-slate-400">{completedCount} total booking(s)</span>
                      <span className="font-mono-nums text-sm font-semibold text-white">
                        {formatPKR(v.dailyRate)}<span className="text-slate-400 font-normal">/day</span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3 bg-[#0A1020] border-t border-slate-800/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setHistoryVehicle(v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    Vehicle History
                  </button>

                  {canManage && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(v)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                        title="Edit vehicle"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || v.status === 'Currently Rented' || v.status === 'Reserved'}
                        onClick={() => handleArchive(v)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        title="Remove from active fleet"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      <VehicleFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        userAccount={userAccount}
        vehicles={vehicles}
        bookings={bookings}
        editingVehicle={editingVehicle}
        onSaved={(text) => setFeedback({ type: 'success', text })}
      />

      {/* Vehicle History Modal */}
      {historyVehicle && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl glass-elevated rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-white">
                  {historyVehicle.name} · {historyVehicle.registrationNumber}
                </h3>
                <p className="text-xs text-slate-400">
                  {historyVehicle.brand} {historyVehicle.model} ({historyVehicle.year}) · {formatPKR(historyVehicle.dailyRate)}/day
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryVehicle(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
                <p className="text-xs text-slate-400">Total Bookings</p>
                <p className="font-mono-nums text-lg font-semibold text-white">{vehicleBookings.length}</p>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
                <p className="text-xs text-slate-400">Billed Revenue</p>
                <p className="font-mono-nums text-lg font-semibold text-emerald-400">
                  {formatPKR(
                    vehicleBookings
                      .filter((b) => b.status !== 'Cancelled')
                      .reduce((sum, b) => sum + b.totalCharges, 0),
                  )}
                </p>
              </div>
              <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5">
                <p className="text-xs text-slate-400">Logged Expenses</p>
                <p className="font-mono-nums text-lg font-semibold text-amber-400">
                  {formatPKR(vehicleExpenses.reduce((sum, e) => sum + e.amount, 0))}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-300">Booking History</h4>
              {vehicleBookings.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">No bookings recorded for this vehicle yet.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950/80 text-slate-400">
                      <tr>
                        <th className="p-3 font-medium">Booking ID</th>
                        <th className="p-3 font-medium">Customer</th>
                        <th className="p-3 font-medium">Period</th>
                        <th className="p-3 font-medium">Status</th>
                        <th className="p-3 text-right font-medium">Total (PKR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {vehicleBookings.map((b) => (
                        <tr key={b.id}>
                          <td className="p-3 font-mono-nums text-slate-200">{b.bookingCode}</td>
                          <td className="p-3 text-slate-300">{b.customerName}</td>
                          <td className="p-3 text-slate-400">
                            {formatDateTime(b.startDateTime)} &rarr; {formatDateTime(b.expectedReturnDateTime)}
                          </td>
                          <td className={`p-3 font-medium ${getBookingStatusTextClass(b.status)}`}>{b.status}</td>
                          <td className="p-3 text-right font-mono-nums text-white">{formatPKR(b.totalCharges)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
