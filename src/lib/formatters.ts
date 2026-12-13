import type { BookingStatus, VehicleStatus } from '../types/domain';

export const FLEET_IMAGES = {
  showroom: '/src/assets/images/al_makah_showroom_banner_1796978209450.jpg',
  sedan: '/src/assets/images/car_sedan_executive_1796978209621.jpg',
  suv: '/src/assets/images/car_suv_cruiser_1796978209667.jpg',
  compact: '/src/assets/images/car_compact_city_1796978212280.jpg',
};

export function resolveVehicleImage(imageUrl?: string, modelOrName?: string): string {
  if (imageUrl && imageUrl.trim()) {
    return imageUrl.trim();
  }
  const text = (modelOrName || '').toLowerCase();
  if (
    text.includes('fortuner') ||
    text.includes('prado') ||
    text.includes('sportage') ||
    text.includes('tucson') ||
    text.includes('land cruiser') ||
    text.includes('br-v') ||
    text.includes('suv') ||
    text.includes('revo')
  ) {
    return FLEET_IMAGES.suv;
  }
  if (
    text.includes('alto') ||
    text.includes('cultus') ||
    text.includes('swift') ||
    text.includes('yaris') ||
    text.includes('wagon') ||
    text.includes('picanto') ||
    text.includes('city')
  ) {
    return FLEET_IMAGES.compact;
  }
  return FLEET_IMAGES.sedan;
}

export function formatPKR(amount: number | undefined | null): string {
  const num = Number(amount) || 0;
  return `PKR ${num.toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isValidCnic(cnic: string): boolean {
  return /^\d{5}-\d{7}-\d$/.test(cnic.trim());
}

export function formatCnicInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function getVehicleStatusTextClass(status: VehicleStatus): string {
  switch (status) {
    case 'Available':
      return 'text-emerald-400';
    case 'Reserved':
      return 'text-violet-400';
    case 'Currently Rented':
      return 'text-sky-400';
    case 'Under Maintenance':
      return 'text-amber-400';
    default:
      return 'text-slate-400';
  }
}

export function getBookingStatusTextClass(status: BookingStatus): string {
  switch (status) {
    case 'Active':
      return 'text-sky-400';
    case 'Reserved':
      return 'text-violet-400';
    case 'Returned':
      return 'text-emerald-400';
    case 'Cancelled':
      return 'text-rose-400';
    default:
      return 'text-slate-400';
  }
}

export function getSafeInputDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}
