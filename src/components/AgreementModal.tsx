import { Download, FileText, Printer, Receipt, X } from 'lucide-react';
import { formatDateTime, formatPKR } from '../lib/formatters';
import { generatePaymentReceiptPdf, generateRentalAgreementPdf } from '../lib/pdfGenerator';
import type { Booking, BusinessSettings, Payment } from '../types/domain';

interface Props {
  booking: Booking;
  payment?: Payment;
  settings: BusinessSettings;
  onClose: () => void;
}

const URDU_AGREEMENT_TERMS = [
  'گاڑی کرائے پر لینے والے شخص کے پاس پاکستان کا درست شناختی کارڈ (CNIC) اور ڈرائیونگ لائسنس ہونا لازمی ہے۔',
  'گاڑی واپس کرتے وقت ایندھن کی مقدار وہی ہونی چاہیے جو گاڑی حوالے کرتے وقت تھی۔',
  'کرائے کی مدت کے دوران ٹریفک جرمانے، ٹول ٹیکس، ایم ٹیگ (M-Tag) اور چالان کی ادائیگی کرایہ دار کی ذمہ داری ہوگی۔',
  'مقررہ رعایتی مہلت (Grace Period) سے زیادہ تاخیر سے گاڑی واپس کرنے کی صورت میں AL-MAKAH MOTORS کی پالیسی کے مطابق اضافی وقت کا کرایہ وصول کیا جائے گا۔',
  'گاڑی کو کسی غیر قانونی سرگرمی، ریسنگ یا کسی دوسرے شخص کو دوبارہ کرائے پر دینے (Sub-Leasing) کے لیے استعمال نہیں کیا جا سکتا۔',
  'گاڑی کو پہنچنے والا کوئی بھی ظاہری نقصان یا لاپروائی کے باعث ہونے والا مکینیکل نقصان، جو انشورنس میں شامل نہ ہو، اس کی ادائیگی کرایہ دار کے ذمے ہوگی۔',
] as const;

export function AgreementModal({ booking, payment, settings, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-[#0D1426] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xl my-auto">
        {/* Action Bar (hidden in print) */}
        <div className="px-6 py-4 bg-[#0A1020] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Rental Agreement &amp; Receipt · {booking.bookingCode}
              </h3>
              <p className="text-xs text-slate-400">Ready for PDF download or office desk printing</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {payment && (
              <button
                type="button"
                onClick={() => generatePaymentReceiptPdf(payment, booking, settings)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                <Receipt className="w-4 h-4" />
                Receipt PDF ({payment.receiptCode})
              </button>
            )}
            <button
              type="button"
              onClick={() => generateRentalAgreementPdf(booking, settings)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Download Agreement PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div className="p-6 sm:p-8 bg-white text-slate-900 print-document max-h-[78vh] overflow-y-auto space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b-2 border-slate-900 pb-5">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950">
                {settings.companyName}
              </h2>
              {settings.tagline && <p className="text-xs text-slate-600 mt-0.5">{settings.tagline}</p>}
              <p className="text-xs text-slate-700 mt-1.5">
                {settings.address}
                {settings.city ? `, ${settings.city}` : ''}
              </p>
              <p className="text-xs text-slate-700 font-mono-nums">
                Tel: {settings.phone}
                {settings.secondaryPhone ? ` / ${settings.secondaryPhone}` : ''}
                {settings.ntnNumber ? ` · NTN: ${settings.ntnNumber}` : ''}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-bold uppercase tracking-wider text-blue-700">Official Rental Agreement</p>
              <p className="font-mono-nums text-lg font-bold text-slate-950 mt-0.5">{booking.bookingCode}</p>
              <p className="text-xs text-slate-600">Status: {booking.status}</p>
            </div>
          </div>

          {/* Customer & Vehicle Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div className="border border-slate-300 rounded-lg p-4 space-y-1.5">
              <p className="font-bold text-slate-900 border-b border-slate-200 pb-1.5 mb-2">Customer Information</p>
              <p>
                <span className="text-slate-500">Full Name:</span>{' '}
                <strong className="text-slate-900">{booking.customerName}</strong>
              </p>
              <p>
                <span className="text-slate-500">CNIC Number:</span>{' '}
                <span className="font-mono-nums font-semibold text-slate-900">{booking.customerCnic}</span>
              </p>
              <p>
                <span className="text-slate-500">Phone:</span>{' '}
                <span className="font-mono-nums text-slate-900">{booking.customerPhone}</span>
              </p>
            </div>

            <div className="border border-slate-300 rounded-lg p-4 space-y-1.5">
              <p className="font-bold text-slate-900 border-b border-slate-200 pb-1.5 mb-2">Vehicle &amp; Rental Period</p>
              <p>
                <span className="text-slate-500">Vehicle:</span>{' '}
                <strong className="text-slate-900">
                  {booking.vehicleName} ({booking.vehicleBrand} {booking.vehicleModel})
                </strong>
              </p>
              <p>
                <span className="text-slate-500">Registration No:</span>{' '}
                <span className="font-mono-nums font-semibold text-slate-900">{booking.vehicleRegistration}</span>
              </p>
              <p>
                <span className="text-slate-500">Start Date &amp; Time:</span>{' '}
                <span className="font-mono-nums text-slate-900">{formatDateTime(booking.startDateTime)}</span>
              </p>
              <p>
                <span className="text-slate-500">Expected Return:</span>{' '}
                <span className="font-mono-nums text-slate-900">{formatDateTime(booking.expectedReturnDateTime)}</span>
              </p>
            </div>
          </div>

          {/* PKR Breakdown Table */}
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 border-b border-slate-300 text-slate-800">
                <tr>
                  <th className="p-3 font-semibold">Charge Item</th>
                  <th className="p-3 font-semibold">Details / Recorded Reason</th>
                  <th className="p-3 text-right font-semibold">Amount (PKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="p-3 font-medium">Base Rental Charges</td>
                  <td className="p-3 text-slate-600 font-mono-nums">
                    {booking.billableDays} × 12h period(s) × {formatPKR(booking.dailyRate)}/12h
                  </td>
                  <td className="p-3 text-right font-mono-nums font-medium">{formatPKR(booking.baseCharges)}</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium">Discount Applied</td>
                  <td className="p-3 text-slate-600">{booking.discountReason || 'None'}</td>
                  <td className="p-3 text-right font-mono-nums text-emerald-700">
                    - {formatPKR(booking.discountAmount)}
                  </td>
                </tr>
                <tr>
                  <td className="p-3 font-medium">Additional Charges</td>
                  <td className="p-3 text-slate-600">{booking.extraChargesReason || 'None'}</td>
                  <td className="p-3 text-right font-mono-nums text-slate-900">
                    + {formatPKR(booking.extraCharges)}
                  </td>
                </tr>
                <tr className="bg-slate-50 font-semibold">
                  <td className="p-3">Total Rental Charges</td>
                  <td className="p-3 text-slate-600">Net agreed contract value</td>
                  <td className="p-3 text-right font-mono-nums text-slate-950">{formatPKR(booking.totalCharges)}</td>
                </tr>
                <tr>
                  <td className="p-3 font-medium">Advance / Total Paid</td>
                  <td className="p-3 text-slate-600">Payment Method: {booking.paymentMethod}</td>
                  <td className="p-3 text-right font-mono-nums text-emerald-700 font-semibold">
                    {formatPKR(booking.totalPaid)}
                  </td>
                </tr>
                <tr className="bg-slate-100 font-bold">
                  <td className="p-3">Remaining Balance Due</td>
                  <td className="p-3 text-slate-600">Payable upon vehicle return / settlement</td>
                  <td className="p-3 text-right font-mono-nums text-slate-950">
                    {formatPKR(booking.remainingBalance)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Terms & Conditions */}
          <div dir="rtl" lang="ur" className="urdu-terms space-y-2 text-right">
            <p className="font-bold text-slate-900 text-sm">شرائط و ضوابط</p>
            <ol className="list-none space-y-1.5 text-[11.5px] text-slate-800 border border-slate-200 rounded-lg px-4 py-3.5 bg-slate-50">
              {URDU_AGREEMENT_TERMS.map((clause, index) => (
                <li key={index} className="flex items-start gap-2">
                  <span dir="ltr" className="font-semibold text-slate-900 shrink-0 tabular-nums">
                    {index + 1}.
                  </span>
                  <span className="flex-1">{clause}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Signature Lines */}
          <div className="grid grid-cols-2 gap-12 pt-10 text-xs">
            <div className="border-t border-slate-500 pt-2">
              <p className="font-semibold text-slate-900">Customer Signature</p>
              <p className="text-slate-600">
                {booking.customerName} · CNIC {booking.customerCnic}
              </p>
            </div>
            <div className="border-t border-slate-500 pt-2">
              <p className="font-semibold text-slate-900">Authorized Signature ({settings.companyName})</p>
              <p className="text-slate-600">Issued: {new Date().toLocaleDateString('en-PK')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
