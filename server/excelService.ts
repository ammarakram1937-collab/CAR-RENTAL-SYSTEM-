import ExcelJS from 'exceljs';
import type {
  Booking,
  Customer,
  ExcelEntityType,
  ExcelImportPreviewResult,
  ExcelPreviewRow,
  Expense,
  FinancialSummary,
  Payment,
  Vehicle,
} from '../src/types/domain.ts';

const VALID_VEHICLE_STATUSES = ['Available', 'Reserved', 'Currently Rented', 'Under Maintenance'];
const VALID_PAYMENT_METHODS = ['Cash', 'JazzCash', 'EasyPaisa', 'Bank Transfer'];
const VALID_BOOKING_STATUSES = ['Reserved', 'Active', 'Returned', 'Cancelled'];
const VALID_PAYMENT_TYPES = ['Advance', 'Additional', 'Final'];

const CNIC_REGEX = /^\d{5}-\d{7}-\d$/;

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object' && 'text' in (val as Record<string, unknown>)) {
    return String((val as { text: unknown }).text ?? '').trim();
  }
  if (typeof val === 'object' && 'result' in (val as Record<string, unknown>)) {
    return String((val as { result: unknown }).result ?? '').trim();
  }
  return String(val).trim();
}

function cellToNumber(val: unknown): number {
  if (typeof val === 'number') return val;
  const cleaned = cellToString(val).replace(/pkr|rs\.?|,/gi, '').trim();
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function parseIsoOrDate(val: unknown): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 16);
  }
  const s = cellToString(val);
  if (!s) return '';
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 16);
  }
  return '';
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF3B82F6' } },
    };
  });
  row.height = 26;
}

export async function generateTemplateWorkbook(entityType: ExcelEntityType): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AL-MAKAH MOTORS';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`${entityType.toUpperCase()} Template`);

  if (entityType === 'vehicles') {
    sheet.columns = [
      { header: 'Car Name', key: 'name', width: 26 },
      { header: 'Brand', key: 'brand', width: 16 },
      { header: 'Model', key: 'model', width: 18 },
      { header: 'Year', key: 'year', width: 10 },
      { header: 'Registration Number', key: 'registrationNumber', width: 22 },
      { header: 'Daily Rate (PKR)', key: 'dailyRate', width: 18 },
      { header: 'Status', key: 'status', width: 20 },
      { header: 'Description', key: 'description', width: 38 },
    ];
    styleHeaderRow(sheet.getRow(1));
    const sampleFleet = [
      ['Toyota Corolla Altis 1.6', 'Toyota', 'Corolla Altis', 2023, 'LEA-23-4510', 8500, 'Available', 'Automatic 1.6L executive sedan, white, AC chilled'],
      ['Honda Civic RS Turbo', 'Honda', 'Civic RS', 2024, 'ICT-24-8821', 14000, 'Available', 'Top-spec sedan with leather interior'],
      ['Toyota Fortuner Legender', 'Toyota', 'Fortuner', 2023, 'LHR-23-1104', 28000, 'Available', '4x4 7-seater luxury SUV for outstation & VIP travel'],
      ['Toyota Yaris ATIV X', 'Toyota', 'Yaris', 2023, 'LED-23-7740', 7000, 'Available', 'Fuel-efficient 1.5L automatic compact sedan'],
      ['Kia Sportage AWD', 'Kia', 'Sportage', 2022, 'LHR-22-9032', 16500, 'Available', 'Panoramic sunroof crossover SUV'],
      ['Suzuki Alto VXL AGS', 'Suzuki', 'Alto', 2024, 'LEB-24-3318', 4500, 'Available', 'Economy automatic city hatchback'],
      ['Hyundai Elantra GLS', 'Hyundai', 'Elantra', 2023, 'ICT-23-6190', 13500, 'Available', 'Executive 2.0L comfort sedan'],
    ];
    sampleFleet.forEach((r) => sheet.addRow(r));
  } else if (entityType === 'customers') {
    sheet.columns = [
      { header: 'Full Name', key: 'fullName', width: 24 },
      { header: 'CNIC (XXXXX-XXXXXXX-X)', key: 'cnic', width: 24 },
      { header: 'Phone Number', key: 'phone', width: 18 },
      { header: 'Address', key: 'address', width: 36 },
      { header: 'Notes', key: 'notes', width: 28 },
    ];
    styleHeaderRow(sheet.getRow(1));
    sheet.addRow(['Tariq Mehmood', '35202-4451234-1', '0300-4128890', 'House 14, Block C, Gulberg III, Lahore', 'Corporate regular client']);
    sheet.addRow(['Bilal Ahmed Khan', '61101-8891023-5', '0321-5590112', 'Street 9, F-10/2, Islamabad', 'Verified passport & CNIC']);
  } else if (entityType === 'bookings') {
    sheet.columns = [
      { header: 'Booking Code', key: 'bookingCode', width: 18 },
      { header: 'Customer Name', key: 'customerName', width: 22 },
      { header: 'Customer CNIC', key: 'customerCnic', width: 20 },
      { header: 'Customer Phone', key: 'customerPhone', width: 18 },
      { header: 'Vehicle Registration', key: 'vehicleRegistration', width: 22 },
      { header: 'Start DateTime (YYYY-MM-DDTHH:mm)', key: 'startDateTime', width: 26 },
      { header: 'Expected Return DateTime', key: 'expectedReturnDateTime', width: 26 },
      { header: 'Daily Rate (PKR)', key: 'dailyRate', width: 16 },
      { header: 'Discount (PKR)', key: 'discountAmount', width: 15 },
      { header: 'Extra Charges (PKR)', key: 'extraCharges', width: 18 },
      { header: 'Advance Paid (PKR)', key: 'advancePaid', width: 18 },
      { header: 'Payment Method', key: 'paymentMethod', width: 18 },
      { header: 'Status', key: 'status', width: 16 },
    ];
    styleHeaderRow(sheet.getRow(1));
    sheet.addRow([
      'AMM-HIST-0001',
      'Tariq Mehmood',
      '35202-4451234-1',
      '0300-4128890',
      'LEA-23-4510',
      '2026-11-15T10:00',
      '2026-11-18T10:00',
      8500,
      0,
      0,
      25500,
      'Bank Transfer',
      'Returned',
    ]);
  } else {
    sheet.columns = [
      { header: 'Receipt Code', key: 'receiptCode', width: 18 },
      { header: 'Booking Code', key: 'bookingCode', width: 18 },
      { header: 'Amount (PKR)', key: 'amount', width: 16 },
      { header: 'Payment Method', key: 'paymentMethod', width: 18 },
      { header: 'Payment Type', key: 'paymentType', width: 16 },
      { header: 'Paid Date (YYYY-MM-DDTHH:mm)', key: 'paidAt', width: 24 },
      { header: 'Notes', key: 'notes', width: 32 },
    ];
    styleHeaderRow(sheet.getRow(1));
    sheet.addRow(['RCP-HIST-0001', 'AMM-HIST-0001', 25500, 'JazzCash', 'Advance', '2026-11-15T10:05', 'Historical paper ledger import']);
  }

  const guide = workbook.addWorksheet('Instructions');
  guide.columns = [
    { header: 'Field / Rule', key: 'field', width: 28 },
    { header: 'Accepted Format / Notes', key: 'rule', width: 72 },
  ];
  styleHeaderRow(guide.getRow(1));
  guide.addRow(['Company', 'AL-MAKAH MOTORS (Pakistan) — All amounts in PKR']);
  guide.addRow(['Vehicle Statuses', 'Available | Reserved | Currently Rented | Under Maintenance']);
  guide.addRow(['Payment Methods', 'Cash | JazzCash | EasyPaisa | Bank Transfer (No card payments)']);
  guide.addRow(['Booking Statuses', 'Reserved | Active | Returned | Cancelled']);
  guide.addRow(['Payment Types', 'Advance | Additional | Final']);
  guide.addRow(['CNIC Format', '13 digits formatted as XXXXX-XXXXXXX-X']);

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/**
 * Supports .xlsx workbooks via ExcelJS and XML/CSV/TSV .xls files safely.
 */
async function extractMatrixFromFile(fileName: string, buffer: Buffer): Promise<Record<string, unknown>[]> {
  const lower = fileName.toLowerCase();

  // Try ExcelJS for .xlsx (ZIP magic PK)
  const isZip = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (lower.endsWith('.xlsx') || isZip) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new Error('The uploaded workbook contains no worksheets.');
    }
    const headerRow = worksheet.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      headers[colNumber] = normalizeHeader(cellToString(cell.value));
    });

    const rows: Record<string, unknown>[] = [];
    worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return;
      const obj: Record<string, unknown> = {};
      let hasAnyValue = false;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const key = headers[colNumber];
        if (!key) return;
        if (cellToString(cell.value) !== '') hasAnyValue = true;
        obj[key] = cell.value;
      });
      if (hasAnyValue) {
        rows.push(obj);
      }
    });
    return rows;
  }

  // Fallback for text-based .xls (SpreadsheetML XML / HTML table / CSV / TSV)
  const text = buffer.toString('utf8');
  if (text.includes('<Row') && text.includes('<Cell')) {
    const rowMatches = [...text.matchAll(/<Row[^>]*>([\s\S]*?)<\/Row>/gi)];
    const parsedRows = rowMatches.map((m) =>
      [...m[1].matchAll(/<Data[^>]*>([\s\S]*?)<\/Data>/gi)].map((d) =>
        d[1].replace(/<[^>]+>/g, '').trim(),
      ),
    );
    if (parsedRows.length < 2) return [];
    const headers = parsedRows[0].map(normalizeHeader);
    return parsedRows.slice(1).map((vals) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = vals[idx] ?? '';
      });
      return obj;
    });
  }

  if (text.includes('<tr') && text.includes('<td')) {
    const trs = [...text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    const matrix = trs.map((tr) =>
      [...tr[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) =>
        cell[1].replace(/<[^>]+>/g, '').trim(),
      ),
    );
    if (matrix.length < 2) return [];
    const headers = matrix[0].map(normalizeHeader);
    return matrix.slice(1).map((vals) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = vals[idx] ?? '';
      });
      return obj;
    });
  }

  // Check for legacy binary BIFF8 .xls (OLE2 compound doc D0 CF 11 E0)
  if (buffer.length >= 4 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) {
    throw new Error(
      'Legacy binary Excel 97-2003 (.xls) detected. Please save/convert the file to .xlsx in Excel or use our downloadable .xlsx template.',
    );
  }

  // CSV / TSV fallback
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(delim).map((h) => normalizeHeader(h.replace(/^"|"$/g, '')));
  return lines.slice(1).map((line) => {
    const vals = line.split(delim).map((v) => v.replace(/^"|"$/g, '').trim());
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

function pick(row: Record<string, unknown>, aliases: string[]): unknown {
  for (const a of aliases) {
    const norm = normalizeHeader(a);
    if (norm in row && cellToString(row[norm]) !== '') {
      return row[norm];
    }
  }
  return undefined;
}

export async function parseAndValidateExcel(
  entityType: ExcelEntityType,
  fileName: string,
  base64Data: string,
  existingContext: {
    vehicleRegistrations: string[];
    customerCnics: string[];
    bookingCodes: string[];
    receiptCodes: string[];
    vehiclesByReg: Record<string, { id: string; name: string; brand: string; model: string; dailyRate: number }>;
    customersByCnic: Record<string, { id: string; fullName: string; phone: string }>;
    bookingsByCode: Record<string, { id: string; customerId: string; customerName: string }>;
  },
): Promise<ExcelImportPreviewResult> {
  const buffer = Buffer.from(base64Data, 'base64');
  const rawRows = await extractMatrixFromFile(fileName, buffer);

  const previewRows: ExcelPreviewRow[] = [];
  const seenKeys = new Set<string>();

  const existingRegs = new Set(existingContext.vehicleRegistrations.map((r) => r.toUpperCase().trim()));
  const existingCnics = new Set(existingContext.customerCnics.map((c) => c.trim()));
  const existingBookingCodes = new Set(existingContext.bookingCodes.map((b) => b.toUpperCase().trim()));
  const existingReceiptCodes = new Set(existingContext.receiptCodes.map((r) => r.toUpperCase().trim()));

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const errors: string[] = [];
    let isDuplicate = false;

    if (entityType === 'vehicles') {
      const name = cellToString(pick(raw, ['Car Name', 'Name', 'Vehicle Name']));
      const brand = cellToString(pick(raw, ['Brand', 'Make']));
      const model = cellToString(pick(raw, ['Model']));
      const year = Math.trunc(cellToNumber(pick(raw, ['Year', 'Manufacturing Year'])));
      const reg = cellToString(pick(raw, ['Registration Number', 'Registration', 'Plate', 'Reg No'])).toUpperCase();
      const dailyRate = cellToNumber(pick(raw, ['Daily Rate (PKR)', 'Daily Rate', 'Daily Rental Price', 'Rate']));
      const statusRaw = cellToString(pick(raw, ['Status', 'Availability Status'])) || 'Available';
      const description = cellToString(pick(raw, ['Description', 'Notes']));

      if (!name || name.length < 2) errors.push('Missing or invalid car name');
      if (!brand) errors.push('Missing brand');
      if (!model) errors.push('Missing model');
      if (!Number.isInteger(year) || year < 1980 || year > 2035) errors.push('Invalid manufacturing year');
      if (!reg || reg.length < 2) errors.push('Missing registration number');
      if (Number.isNaN(dailyRate) || dailyRate <= 0) errors.push('Invalid daily rate (PKR)');
      if (!VALID_VEHICLE_STATUSES.includes(statusRaw)) {
        errors.push(`Invalid status "${statusRaw}". Allowed: ${VALID_VEHICLE_STATUSES.join(', ')}`);
      }

      if (reg && (existingRegs.has(reg) || seenKeys.has(reg))) {
        isDuplicate = true;
        errors.push(`Duplicate registration number (${reg})`);
      }
      if (reg) seenKeys.add(reg);

      previewRows.push({
        rowNumber,
        status: errors.length === 0 ? 'valid' : isDuplicate ? 'duplicate' : 'invalid',
        errors,
        data: {
          name,
          brand,
          model,
          year: Number.isNaN(year) ? 0 : year,
          registrationNumber: reg,
          dailyRate: Number.isNaN(dailyRate) ? 0 : dailyRate,
          status: statusRaw,
          description,
        },
      });
    } else if (entityType === 'customers') {
      const fullName = cellToString(pick(raw, ['Full Name', 'Customer Name', 'Name']));
      const cnic = cellToString(pick(raw, ['CNIC (XXXXX-XXXXXXX-X)', 'CNIC', 'CNIC Number']));
      const phone = cellToString(pick(raw, ['Phone Number', 'Phone', 'Mobile']));
      const address = cellToString(pick(raw, ['Address']));
      const notes = cellToString(pick(raw, ['Notes']));

      if (!fullName || fullName.length < 2) errors.push('Missing full name');
      if (!CNIC_REGEX.test(cnic)) errors.push('CNIC must match XXXXX-XXXXXXX-X');
      if (!phone || phone.length < 7) errors.push('Invalid phone number');

      if (cnic && (existingCnics.has(cnic) || seenKeys.has(cnic))) {
        isDuplicate = true;
        errors.push(`Duplicate CNIC (${cnic})`);
      }
      if (cnic) seenKeys.add(cnic);

      previewRows.push({
        rowNumber,
        status: errors.length === 0 ? 'valid' : isDuplicate ? 'duplicate' : 'invalid',
        errors,
        data: { fullName, cnic, phone, address, notes },
      });
    } else if (entityType === 'bookings') {
      const bookingCode = cellToString(pick(raw, ['Booking Code', 'Booking ID'])).toUpperCase();
      const customerName = cellToString(pick(raw, ['Customer Name', 'Full Name']));
      const customerCnic = cellToString(pick(raw, ['Customer CNIC', 'CNIC']));
      const customerPhone = cellToString(pick(raw, ['Customer Phone', 'Phone']));
      const vehicleReg = cellToString(pick(raw, ['Vehicle Registration', 'Registration Number', 'Reg No'])).toUpperCase();
      const startDateTime = parseIsoOrDate(pick(raw, ['Start DateTime (YYYY-MM-DDTHH:mm)', 'Start DateTime', 'Start Date']));
      const expectedReturnDateTime = parseIsoOrDate(pick(raw, ['Expected Return DateTime', 'Return DateTime', 'Expected Return Date']));
      const dailyRateInput = cellToNumber(pick(raw, ['Daily Rate (PKR)', 'Daily Rate']));
      const discountAmount = Math.max(0, cellToNumber(pick(raw, ['Discount (PKR)', 'Discount'])) || 0);
      const extraCharges = Math.max(0, cellToNumber(pick(raw, ['Extra Charges (PKR)', 'Extra Charges'])) || 0);
      const advancePaid = Math.max(0, cellToNumber(pick(raw, ['Advance Paid (PKR)', 'Advance Paid', 'Advance'])) || 0);
      const paymentMethod = cellToString(pick(raw, ['Payment Method'])) || 'Cash';
      const status = cellToString(pick(raw, ['Status'])) || 'Returned';

      if (!bookingCode) errors.push('Missing booking code');
      if (!customerName) errors.push('Missing customer name');
      if (!CNIC_REGEX.test(customerCnic)) errors.push('Invalid customer CNIC format');
      if (!customerPhone) errors.push('Missing customer phone');
      const matchedVehicle = existingContext.vehiclesByReg[vehicleReg];
      if (!matchedVehicle) errors.push(`Vehicle registration "${vehicleReg}" not found in inventory`);
      if (!startDateTime || !expectedReturnDateTime) errors.push('Invalid start or return date/time');
      if (startDateTime && expectedReturnDateTime && new Date(expectedReturnDateTime) <= new Date(startDateTime)) {
        errors.push('Return date must be after start date');
      }
      if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
        errors.push(`Unsupported payment method "${paymentMethod}" (Allowed: Cash, JazzCash, EasyPaisa, Bank Transfer)`);
      }
      if (!VALID_BOOKING_STATUSES.includes(status)) {
        errors.push(`Invalid booking status "${status}"`);
      }

      if (bookingCode && (existingBookingCodes.has(bookingCode) || seenKeys.has(bookingCode))) {
        isDuplicate = true;
        errors.push(`Duplicate booking code (${bookingCode})`);
      }
      if (bookingCode) seenKeys.add(bookingCode);

      const rate = !Number.isNaN(dailyRateInput) && dailyRateInput > 0
        ? dailyRateInput
        : matchedVehicle?.dailyRate || 0;
      const diffMs = startDateTime && expectedReturnDateTime
        ? Math.max(1, new Date(expectedReturnDateTime).getTime() - new Date(startDateTime).getTime())
        : 86400000;
      const billableDays = Math.max(1, Math.ceil(diffMs / 86400000));
      const baseCharges = billableDays * rate;
      const totalCharges = Math.max(0, baseCharges - discountAmount + extraCharges);
      const remainingBalance = Math.max(0, totalCharges - advancePaid);

      previewRows.push({
        rowNumber,
        status: errors.length === 0 ? 'valid' : isDuplicate ? 'duplicate' : 'invalid',
        errors,
        data: {
          bookingCode,
          customerName,
          customerCnic,
          customerPhone,
          vehicleRegistration: vehicleReg,
          vehicleId: matchedVehicle?.id || '',
          vehicleName: matchedVehicle?.name || '',
          vehicleBrand: matchedVehicle?.brand || '',
          vehicleModel: matchedVehicle?.model || '',
          startDateTime,
          expectedReturnDateTime,
          billableDays,
          dailyRate: rate,
          baseCharges,
          discountAmount,
          extraCharges,
          totalCharges,
          advancePaid,
          totalPaid: advancePaid,
          remainingBalance,
          paymentMethod,
          status,
        },
      });
    } else {
      const receiptCode = cellToString(pick(raw, ['Receipt Code', 'Receipt ID'])).toUpperCase();
      const bookingCode = cellToString(pick(raw, ['Booking Code', 'Booking ID'])).toUpperCase();
      const amount = cellToNumber(pick(raw, ['Amount (PKR)', 'Amount']));
      const paymentMethod = cellToString(pick(raw, ['Payment Method'])) || 'Cash';
      const paymentType = cellToString(pick(raw, ['Payment Type'])) || 'Additional';
      const paidAt = parseIsoOrDate(pick(raw, ['Paid Date (YYYY-MM-DDTHH:mm)', 'Paid Date', 'Date'])) || new Date().toISOString().slice(0, 16);
      const notes = cellToString(pick(raw, ['Notes']));

      if (!receiptCode) errors.push('Missing receipt code');
      const matchedBooking = existingContext.bookingsByCode[bookingCode];
      if (!matchedBooking) errors.push(`Booking code "${bookingCode}" not found`);
      if (Number.isNaN(amount) || amount <= 0) errors.push('Payment amount must be > 0 PKR');
      if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
        errors.push(`Unsupported payment method "${paymentMethod}"`);
      }
      if (!VALID_PAYMENT_TYPES.includes(paymentType)) {
        errors.push(`Invalid payment type "${paymentType}"`);
      }
      if (receiptCode && (existingReceiptCodes.has(receiptCode) || seenKeys.has(receiptCode))) {
        isDuplicate = true;
        errors.push(`Duplicate receipt code (${receiptCode})`);
      }
      if (receiptCode) seenKeys.add(receiptCode);

      previewRows.push({
        rowNumber,
        status: errors.length === 0 ? 'valid' : isDuplicate ? 'duplicate' : 'invalid',
        errors,
        data: {
          receiptCode,
          bookingCode,
          bookingId: matchedBooking?.id || '',
          customerId: matchedBooking?.customerId || '',
          customerName: matchedBooking?.customerName || '',
          amount: Number.isNaN(amount) ? 0 : amount,
          paymentMethod,
          paymentType,
          paidAt,
          notes,
        },
      });
    }
  });

  return {
    entityType,
    totalRows: previewRows.length,
    validCount: previewRows.filter((r) => r.status === 'valid').length,
    duplicateCount: previewRows.filter((r) => r.status === 'duplicate').length,
    invalidCount: previewRows.filter((r) => r.status === 'invalid').length,
    rows: previewRows,
  };
}

export async function generateExportWorkbook(
  exportType: ExcelEntityType | 'financial_report',
  payload: {
    vehicles?: Vehicle[];
    customers?: Customer[];
    bookings?: Booking[];
    payments?: Payment[];
    expenses?: Expense[];
    summary?: FinancialSummary;
  },
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'AL-MAKAH MOTORS';
  workbook.created = new Date();

  if (exportType === 'vehicles') {
    const sheet = workbook.addWorksheet('Vehicle Inventory');
    sheet.columns = [
      { header: 'Car Name', key: 'name', width: 26 },
      { header: 'Brand', key: 'brand', width: 16 },
      { header: 'Model', key: 'model', width: 18 },
      { header: 'Year', key: 'year', width: 10 },
      { header: 'Registration No', key: 'registrationNumber', width: 20 },
      { header: 'Daily Rate (PKR)', key: 'dailyRate', width: 18 },
      { header: 'Status', key: 'status', width: 20 },
      { header: 'Description', key: 'description', width: 38 },
    ];
    styleHeaderRow(sheet.getRow(1));
    (payload.vehicles || []).forEach((v) => {
      sheet.addRow([
        v.name,
        v.brand,
        v.model,
        v.year,
        v.registrationNumber,
        v.dailyRate,
        v.status,
        v.description || '',
      ]);
    });
  } else if (exportType === 'customers') {
    const sheet = workbook.addWorksheet('Customers');
    sheet.columns = [
      { header: 'Full Name', key: 'fullName', width: 24 },
      { header: 'CNIC', key: 'cnic', width: 20 },
      { header: 'Phone', key: 'phone', width: 18 },
      { header: 'Address', key: 'address', width: 34 },
      { header: 'Total Bookings', key: 'totalBookings', width: 15 },
      { header: 'Total Billed (PKR)', key: 'totalBilled', width: 18 },
      { header: 'Total Paid (PKR)', key: 'totalPaid', width: 18 },
      { header: 'Outstanding Balance (PKR)', key: 'outstandingBalance', width: 24 },
    ];
    styleHeaderRow(sheet.getRow(1));
    (payload.customers || []).forEach((c) => {
      sheet.addRow([
        c.fullName,
        c.cnic,
        c.phone,
        c.address || '',
        c.totalBookings,
        c.totalBilled,
        c.totalPaid,
        c.outstandingBalance,
      ]);
    });
  } else if (exportType === 'bookings') {
    const sheet = workbook.addWorksheet('Bookings');
    sheet.columns = [
      { header: 'Booking Code', key: 'bookingCode', width: 18 },
      { header: 'Customer', key: 'customerName', width: 22 },
      { header: 'CNIC', key: 'customerCnic', width: 18 },
      { header: 'Vehicle', key: 'vehicleName', width: 22 },
      { header: 'Registration', key: 'vehicleRegistration', width: 16 },
      { header: 'Start DateTime', key: 'startDateTime', width: 20 },
      { header: 'Expected Return', key: 'expectedReturnDateTime', width: 20 },
      { header: 'Days', key: 'billableDays', width: 8 },
      { header: 'Total Charges (PKR)', key: 'totalCharges', width: 20 },
      { header: 'Total Paid (PKR)', key: 'totalPaid', width: 18 },
      { header: 'Remaining (PKR)', key: 'remainingBalance', width: 18 },
      { header: 'Method', key: 'paymentMethod', width: 16 },
      { header: 'Status', key: 'status', width: 14 },
    ];
    styleHeaderRow(sheet.getRow(1));
    (payload.bookings || []).forEach((b) => {
      sheet.addRow([
        b.bookingCode,
        b.customerName,
        b.customerCnic,
        b.vehicleName,
        b.vehicleRegistration,
        b.startDateTime,
        b.expectedReturnDateTime,
        b.billableDays,
        b.totalCharges,
        b.totalPaid,
        b.remainingBalance,
        b.paymentMethod,
        b.status,
      ]);
    });
  } else if (exportType === 'payments') {
    const sheet = workbook.addWorksheet('Payment Ledger');
    sheet.columns = [
      { header: 'Receipt Code', key: 'receiptCode', width: 18 },
      { header: 'Booking Code', key: 'bookingCode', width: 18 },
      { header: 'Customer', key: 'customerName', width: 24 },
      { header: 'Amount (PKR)', key: 'amount', width: 16 },
      { header: 'Method', key: 'paymentMethod', width: 16 },
      { header: 'Type', key: 'paymentType', width: 14 },
      { header: 'Paid At', key: 'paidAt', width: 22 },
      { header: 'Notes', key: 'notes', width: 32 },
    ];
    styleHeaderRow(sheet.getRow(1));
    (payload.payments || []).forEach((p) => {
      sheet.addRow([
        p.receiptCode,
        p.bookingCode,
        p.customerName,
        p.amount,
        p.paymentMethod,
        p.paymentType,
        p.paidAt,
        p.notes || '',
      ]);
    });
  } else {
    // Comprehensive Financial Report
    const summarySheet = workbook.addWorksheet('Profit & Loss Summary');
    summarySheet.columns = [
      { header: 'Financial Metric (PKR)', key: 'metric', width: 36 },
      { header: 'Amount (PKR)', key: 'amount', width: 24 },
    ];
    styleHeaderRow(summarySheet.getRow(1));
    const s = payload.summary;
    if (s) {
      summarySheet.addRow(['Total Billed Revenue', s.totalRevenue]);
      summarySheet.addRow(["Today's Revenue", s.todaysRevenue]);
      summarySheet.addRow(['Monthly Revenue', s.monthlyRevenue]);
      summarySheet.addRow(['Total Cash Collected', s.totalCashCollected]);
      summarySheet.addRow(['Total Advance Payments', s.totalAdvancePayments]);
      summarySheet.addRow(['Outstanding Customer Receivables', s.outstandingReceivables]);
      summarySheet.addRow(['Total Operating Expenses', s.totalExpenses]);
      summarySheet.addRow(['Net Profit / Loss (Accrual)', s.netProfitLoss]);
      summarySheet.addRow(['Net Cash Flow (Cash Collected - Expenses)', s.cashNetFlow]);
    }

    const monthlySheet = workbook.addWorksheet('Monthly Breakdown');
    monthlySheet.columns = [
      { header: 'Month', key: 'month', width: 16 },
      { header: 'Bookings', key: 'bookings', width: 12 },
      { header: 'Billed Revenue (PKR)', key: 'revenue', width: 22 },
      { header: 'Cash Collected (PKR)', key: 'collected', width: 22 },
      { header: 'Expenses (PKR)', key: 'expenses', width: 18 },
      { header: 'Net Profit (PKR)', key: 'profit', width: 18 },
    ];
    styleHeaderRow(monthlySheet.getRow(1));
    (s?.monthlySeries || []).forEach((m) => {
      monthlySheet.addRow([m.month, m.bookings, m.revenue, m.collected, m.expenses, m.profit]);
    });

    const expSheet = workbook.addWorksheet('Expenses Ledger');
    expSheet.columns = [
      { header: 'Date', key: 'date', width: 16 },
      { header: 'Title', key: 'title', width: 28 },
      { header: 'Category', key: 'category', width: 22 },
      { header: 'Vehicle', key: 'vehicle', width: 22 },
      { header: 'Amount (PKR)', key: 'amount', width: 18 },
      { header: 'Notes', key: 'notes', width: 30 },
    ];
    styleHeaderRow(expSheet.getRow(1));
    (payload.expenses || []).forEach((e) => {
      expSheet.addRow([e.expenseDate, e.title, e.category, e.vehicleLabel || 'General', e.amount, e.notes || '']);
    });
  }

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}
