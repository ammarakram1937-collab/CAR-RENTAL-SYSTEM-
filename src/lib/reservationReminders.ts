import { formatPKR } from './formatters';
import type { Booking } from '../types/domain';

export interface UpcomingReservationReminder {
  reminderRef: string;
  bookingId: string;
  bookingCode: string;
  vehicleName: string;
  vehicleRegistration: string;
  customerName: string;
  customerPhone: string;
  pickupDateKey: string;
  pickupDateLabel: string;
  pickupFullDateLabel: string;
  pickupTimeLabel: string;
  reminderDateKey: string;
  advancePaid: number;
  advancePaymentStatus: string;
  title: string;
  message: string;
  pickupTimestamp: number;
}

const LOCAL_ISO_WITHOUT_TZ =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

export function parseReservationPickupDateTime(startDateTime?: string): Date | null {
  if (!startDateTime || typeof startDateTime !== 'string') return null;
  const trimmed = startDateTime.trim();
  if (!trimmed) return null;

  const hasExplicitTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  if (!hasExplicitTimezone) {
    const match = LOCAL_ISO_WITHOUT_TZ.exec(trimmed);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const hour = Number(match[4] || 0);
      const minute = Number(match[5] || 0);
      const second = Number(match[6] || 0);
      const localDate = new Date(year, month - 1, day, hour, minute, second, 0);
      if (
        Number.isNaN(localDate.getTime()) ||
        localDate.getFullYear() !== year ||
        localDate.getMonth() !== month - 1 ||
        localDate.getDate() !== day
      ) {
        return null;
      }
      return localDate;
    }
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function getCalendarDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function getReminderDateKey(pickupDate: Date): string {
  const dayBefore = new Date(
    pickupDate.getFullYear(),
    pickupDate.getMonth(),
    pickupDate.getDate() - 1,
  );
  return getCalendarDateKey(dayBefore);
}

function formatPickupTime(date: Date): string {
  return date
    .toLocaleTimeString('en-PK', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
}

export function getUpcomingReservationReminders(
  bookings: Booking[],
  referenceDate: Date = new Date(),
): UpcomingReservationReminder[] {
  const todayKey = getCalendarDateKey(referenceDate);
  const seenBookingIds = new Set<string>();
  const reminders: UpcomingReservationReminder[] = [];

  for (const booking of bookings) {
    // Only upcoming Reserved bookings qualify; Cancelled, Active (picked up), and Returned are excluded
    if (booking.status !== 'Reserved') continue;
    if (!booking.id || seenBookingIds.has(booking.id)) continue;

    const pickupDate = parseReservationPickupDateTime(booking.startDateTime);
    if (!pickupDate) continue;

    const reminderDateKey = getReminderDateKey(pickupDate);
    // Trigger strictly one calendar day before the scheduled pickup date
    if (reminderDateKey !== todayKey) continue;

    seenBookingIds.add(booking.id);

    const pickupDateKey = getCalendarDateKey(pickupDate);
    const pickupDateLabel = pickupDate.toLocaleDateString('en-PK', {
      day: 'numeric',
      month: 'long',
    });
    const pickupFullDateLabel = pickupDate.toLocaleDateString('en-PK', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const pickupTimeLabel = formatPickupTime(pickupDate);

    const recordedAdvance = Math.max(
      Number(booking.advancePaid) || 0,
      Number(booking.totalPaid) || 0,
    );
    const advancePaymentStatus =
      recordedAdvance > 0
        ? `Advance Paid: ${formatPKR(recordedAdvance)}`
        : 'Advance: Not Recorded';

    reminders.push({
      reminderRef: `reservation_reminder_${booking.id}`,
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      vehicleName: booking.vehicleName,
      vehicleRegistration: booking.vehicleRegistration,
      customerName: booking.customerName,
      customerPhone: booking.customerPhone,
      pickupDateKey,
      pickupDateLabel,
      pickupFullDateLabel,
      pickupTimeLabel,
      reminderDateKey,
      advancePaid: recordedAdvance,
      advancePaymentStatus,
      title: 'Upcoming Vehicle Reservation',
      message: `Upcoming Reservation: ${booking.vehicleName} is reserved for tomorrow, ${pickupDateLabel}, at ${pickupTimeLabel}. Please prepare the vehicle for customer pickup.`,
      pickupTimestamp: pickupDate.getTime(),
    });
  }

  return reminders.sort((a, b) => a.pickupTimestamp - b.pickupTimestamp);
}
