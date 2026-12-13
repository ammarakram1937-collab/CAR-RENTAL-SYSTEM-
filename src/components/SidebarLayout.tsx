import { useState } from 'react';
import {
  BarChart3,
  CalendarPlus,
  CarFront,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ReceiptText,
  RotateCcw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { logOut } from '../lib/firebase';
import type { UserAccount } from '../types/domain';

export type NavSection =
  | 'dashboard'
  | 'cars'
  | 'customers'
  | 'bookings'
  | 'payments'
  | 'returns'
  | 'expenses'
  | 'excel'
  | 'reports'
  | 'settings';

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: keyof UserAccount['permissions'];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'cars', label: 'Cars', icon: CarFront },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'bookings', label: 'Bookings', icon: CalendarPlus },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'returns', label: 'Returns', icon: RotateCcw },
  { id: 'expenses', label: 'Expenses', icon: ReceiptText },
  { id: 'excel', label: 'Excel Import/Export', icon: FileSpreadsheet },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface Props {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onOpenAddVehicle: () => void;
  onOpenNewBooking: () => void;
  userAccount: UserAccount;
  companyName: string;
  children: React.ReactNode;
}

export function SidebarLayout({
  activeSection,
  onSelectSection,
  onOpenAddVehicle,
  onOpenNewBooking,
  userAccount,
  companyName,
  children,
}: Props) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Dashboard';

  const canManageFleet =
    userAccount.role === 'owner' || userAccount.permissions?.manageFleet;
  const canCreateBooking =
    userAccount.role === 'owner' || userAccount.permissions?.createBookings;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0A1020] border-r border-slate-800/80">
      <div className="px-5 py-5 border-b border-slate-800/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-white shrink-0 shadow-md shadow-blue-600/20">
            <CarFront className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-white truncate">{companyName}</p>
            <p className="text-[11px] text-slate-400 truncate">Car Rental Management</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          aria-label="Close menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-blue-600/15 text-blue-400 border border-blue-500/30'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 space-y-3">
        <div className="px-2">
          <p className="text-xs font-medium text-slate-200 truncate">{userAccount.displayName}</p>
          <p className="text-[11px] text-slate-400 truncate">
            {userAccount.role === 'owner' ? 'Owner' : 'Staff'} · {userAccount.email}
          </p>
        </div>
        <button
          type="button"
          onClick={() => logOut()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#070B16] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 glass-surface border-b border-slate-800/80 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">{companyName}</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                {activeLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {canManageFleet && (
              <button
                type="button"
                onClick={onOpenAddVehicle}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-md shadow-blue-600/20"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Add Vehicle</span>
              </button>
            )}
            {canCreateBooking && (
              <button
                type="button"
                onClick={onOpenNewBooking}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-md shadow-blue-600/20"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>New Booking</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
