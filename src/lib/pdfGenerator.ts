import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatDateTime, formatPKR } from './formatters';
import type { Booking, BusinessSettings, FinancialSummary, Payment } from '../types/domain';

const URDU_AGREEMENT_TERMS = [
  'گاڑی کرائے پر لینے والے شخص کے پاس پاکستان کا درست شناختی کارڈ (CNIC) اور ڈرائیونگ لائسنس ہونا لازمی ہے۔',
  'گاڑی واپس کرتے وقت ایندھن کی مقدار وہی ہونی چاہیے جو گاڑی حوالے کرتے وقت تھی۔',
  'کرائے کی مدت کے دوران ٹریفک جرمانے، ٹول ٹیکس، ایم ٹیگ (M-Tag) اور چالان کی ادائیگی کرایہ دار کی ذمہ داری ہوگی۔',
  'مقررہ رعایتی مہلت (Grace Period) سے زیادہ تاخیر سے گاڑی واپس کرنے کی صورت میں AL-MAKAH MOTORS کی پالیسی کے مطابق اضافی وقت کا کرایہ وصول کیا جائے گا۔',
  'گاڑی کو کسی غیر قانونی سرگرمی، ریسنگ یا کسی دوسرے شخص کو دوبارہ کرائے پر دینے (Sub-Leasing) کے لیے استعمال نہیں کیا جا سکتا۔',
  'گاڑی کو پہنچنے والا کوئی بھی ظاہری نقصان یا لاپروائی کے باعث ہونے والا مکینیکل نقصان، جو انشورنس میں شامل نہ ہو، اس کی ادائیگی کرایہ دار کے ذمے ہوگی۔',
] as const;

function wrapRtlCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderUrduTermsImage(
  widthPt: number,
): Promise<{ dataUrl: string; heightPt: number } | null> {
  if (typeof document === 'undefined') return null;
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with available system Urdu font fallback
    }
  }

  const probe = document.createElement('canvas');
  const pCtx = probe.getContext('2d');
  if (!pCtx) return null;

  const fontStack = "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Noto Naskh Arabic', sans-serif";
  const headingFont = `700 12px ${fontStack}`;
  const clauseFont = `400 10px ${fontStack}`;
  const numFont = `600 10px 'Plus Jakarta Sans', sans-serif`;

  const padX = 12;
  const padTop = 12;
  const padBottom = 14;
  const headingH = 28;
  const numColW = 16;
  const lineHeight = 23;
  const clauseGap = 3;
  const textMaxW = widthPt - padX * 2 - numColW;

  pCtx.font = clauseFont;
  const wrappedClauses = URDU_AGREEMENT_TERMS.map((clause) =>
    wrapRtlCanvasText(pCtx, clause, textMaxW),
  );
  const totalLines = wrappedClauses.reduce((sum, lines) => sum + lines.length, 0);
  const boxTop = headingH + 4;
  const boxHeight = padTop + totalLines * lineHeight + (wrappedClauses.length - 1) * clauseGap + padBottom;
  const heightPt = boxTop + boxHeight + 2;

  const scale = 3;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(widthPt * scale);
  canvas.height = Math.ceil(heightPt * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPt, heightPt);

  // Urdu heading (RTL right-aligned)
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.font = headingFont;
  ctx.fillStyle = '#0F172A';
  ctx.fillText('شرائط و ضوابط', widthPt, 3);

  // Subtle bordered container matching printed agreement card
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(0.5, boxTop, widthPt - 1, boxHeight, 6);
  ctx.fill();
  ctx.stroke();

  let cursorY = boxTop + padTop;
  const rightEdge = widthPt - padX;
  const textRightX = rightEdge - numColW;

  wrappedClauses.forEach((lines, idx) => {
    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = numFont;
    ctx.fillStyle = '#0F172A';
    ctx.fillText(`${idx + 1}.`, rightEdge, cursorY + 3);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = clauseFont;
    ctx.fillStyle = '#1E293B';
    for (const line of lines) {
      ctx.fillText(line, textRightX, cursorY);
      cursorY += lineHeight;
    }
    cursorY += clauseGap;
  });

  return { dataUrl: canvas.toDataURL('image/png'), heightPt };
}

export async function generateRentalAgreementPdf(booking: Booking, settings: BusinessSettings) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(10, 17, 36);
  doc.rect(0, 0, pageW, 92, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(settings.companyName || 'AL-MAKAH MOTORS', 40, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(186, 200, 224);
  doc.text(settings.tagline || 'Executive & Reliable Car Rental Services — Pakistan', 40, 56);
  doc.text(
    `${settings.address}${settings.city ? `, ${settings.city}` : ''} | Tel: ${settings.phone}${
      settings.ntnNumber ? ` | NTN: ${settings.ntnNumber}` : ''
    }`,
    40,
    72,
  );

  doc.setTextColor(96, 165, 250);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('RENTAL AGREEMENT', pageW - 40, 38, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.text(`Booking ID: ${booking.bookingCode}`, pageW - 40, 56, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Status: ${booking.status}`, pageW - 40, 72, { align: 'right' });

  // Customer & Vehicle Two-Column Info
  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 112,
    head: [['Customer Details', 'Vehicle & Rental Schedule']],
    body: [
      [
        `Name: ${booking.customerName}\nCNIC: ${booking.customerCnic}\nPhone: ${booking.customerPhone}`,
        `Vehicle: ${booking.vehicleName} (${booking.vehicleBrand} ${booking.vehicleModel})\nRegistration No: ${booking.vehicleRegistration}\nStart: ${formatDateTime(booking.startDateTime)}\nExpected Return: ${formatDateTime(booking.expectedReturnDateTime)}`,
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 10 },
    styles: { fontSize: 9.5, cellPadding: 8, textColor: [15, 23, 42] },
  });

  // Financial Summary Table
  const afterInfoY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  autoTable(doc, {
    startY: afterInfoY,
    head: [['Charge Description', 'Calculation / Notes', 'Amount (PKR)']],
    body: [
      ['Base Rental Charges', `${booking.billableDays} × 12h period(s) × ${formatPKR(booking.dailyRate)}/12h`, formatPKR(booking.baseCharges)],
      ['Discount Applied', booking.discountReason || 'None', `- ${formatPKR(booking.discountAmount)}`],
      ['Additional / Extra Charges', booking.extraChargesReason || 'None', `+ ${formatPKR(booking.extraCharges)}`],
      ['Total Rental Charges', 'Authoritative Agreement Total', formatPKR(booking.totalCharges)],
      ['Advance / Total Paid', `Payment Method: ${booking.paymentMethod}`, formatPKR(booking.totalPaid)],
      ['Remaining Balance Due', 'Payable upon return / settlement', formatPKR(booking.remainingBalance)],
    ],
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 10 },
    columnStyles: { 2: { halign: 'right', fontStyle: 'bold' } },
    styles: { fontSize: 9.5, cellPadding: 7 },
  });

  // Terms & Conditions (Urdu RTL)
  const afterChargesY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  const termsWidth = pageW - 80;
  const urduTermsImg = await renderUrduTermsImage(termsWidth);
  let termsBottomY = afterChargesY + 110;

  if (urduTermsImg) {
    const maxTermsHeight = doc.internal.pageSize.getHeight() - 78 - afterChargesY;
    const drawH = Math.min(urduTermsImg.heightPt, maxTermsHeight);
    const drawW = drawH < urduTermsImg.heightPt ? termsWidth * (drawH / urduTermsImg.heightPt) : termsWidth;
    const drawX = 40 + (termsWidth - drawW);
    doc.addImage(urduTermsImg.dataUrl, 'PNG', drawX, afterChargesY, drawW, drawH);
    termsBottomY = afterChargesY + drawH;
  }

  // Signatures
  const sigY = Math.min(doc.internal.pageSize.getHeight() - 62, Math.max(termsBottomY + 28, afterChargesY + 120));
  doc.setDrawColor(100, 116, 139);
  doc.line(40, sigY, 230, sigY);
  doc.line(pageW - 230, sigY, pageW - 40, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Customer Signature', 40, sigY + 14);
  doc.text(`Authorized Signature (${settings.companyName})`, pageW - 230, sigY + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`CNIC: ${booking.customerCnic}`, 40, sigY + 28);
  doc.text(`Issued: ${new Date().toLocaleDateString('en-PK')}`, pageW - 230, sigY + 28);

  doc.save(`AL-MAKAH_Agreement_${booking.bookingCode}.pdf`);
}

export function generatePaymentReceiptPdf(
  payment: Payment,
  booking: Booking | undefined,
  settings: BusinessSettings,
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a5' });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(10, 17, 36);
  doc.rect(0, 0, pageW, 74, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.companyName || 'AL-MAKAH MOTORS', 28, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(186, 200, 224);
  doc.text(`${settings.address} | Tel: ${settings.phone}`, 28, 46);
  doc.text(`OFFICIAL PAYMENT RECEIPT · ${payment.receiptCode}`, 28, 60);

  autoTable(doc, {
    startY: 92,
    body: [
      ['Receipt Number', payment.receiptCode],
      ['Booking ID', payment.bookingCode],
      ['Customer Name', payment.customerName],
      ['Vehicle', booking ? `${booking.vehicleName} (${booking.vehicleRegistration})` : 'Linked Booking'],
      ['Payment Type', payment.paymentType],
      ['Payment Method', payment.paymentMethod],
      ['Date & Time', formatDateTime(payment.paidAt)],
      ['Amount Received', formatPKR(payment.amount)],
      ['Remaining Booking Balance', booking ? formatPKR(booking.remainingBalance) : '—'],
      ['Notes', payment.notes || '—'],
    ],
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 6.5 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 145, fillColor: [241, 245, 249] },
      1: { textColor: [15, 23, 42] },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 42;
  doc.setDrawColor(100, 116, 139);
  doc.line(pageW - 180, finalY, pageW - 28, finalY);
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Authorized Cashier / Owner', pageW - 180, finalY + 14);

  doc.save(`AL-MAKAH_Receipt_${payment.receiptCode}.pdf`);
}

export function generateFinancialReportPdf(summary: FinancialSummary, settings: BusinessSettings) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(10, 17, 36);
  doc.rect(0, 0, pageW, 76, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(`${settings.companyName} — Financial & P&L Statement`, 40, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(186, 200, 224);
  doc.text(`Generated: ${new Date().toLocaleString('en-PK')} | Currency: PKR`, 40, 54);

  autoTable(doc, {
    startY: 96,
    head: [['Key Financial Indicator', 'Amount (PKR)']],
    body: [
      ['Total Billed Revenue', formatPKR(summary.totalRevenue)],
      ["Today's Revenue", formatPKR(summary.todaysRevenue)],
      ['Monthly Revenue', formatPKR(summary.monthlyRevenue)],
      ['Total Cash Collected', formatPKR(summary.totalCashCollected)],
      ['Total Advance Payments', formatPKR(summary.totalAdvancePayments)],
      ['Outstanding Customer Receivables', formatPKR(summary.outstandingReceivables)],
      ['Total Operating Expenses', formatPKR(summary.totalExpenses)],
      ['Net Profit / Loss (Revenue - Expenses)', formatPKR(summary.netProfitLoss)],
      ['Net Cash Flow (Cash Collected - Expenses)', formatPKR(summary.cashNetFlow)],
    ],
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
  });

  const y2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  autoTable(doc, {
    startY: y2,
    head: [['Month', 'Bookings', 'Revenue (PKR)', 'Collected (PKR)', 'Expenses (PKR)', 'Net Profit (PKR)']],
    body: summary.monthlySeries.map((m) => [
      m.month,
      String(m.bookings),
      formatPKR(m.revenue),
      formatPKR(m.collected),
      formatPKR(m.expenses),
      formatPKR(m.profit),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [37, 99, 235] },
    styles: { fontSize: 9 },
  });

  doc.save(`AL-MAKAH_Financial_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}
