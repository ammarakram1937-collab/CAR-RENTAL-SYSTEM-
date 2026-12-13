import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireFirebaseAuth, type AuthenticatedRequest } from './server/authMiddleware.ts';
import {
  changeSecurityPassword,
  getSecurityLockStatus,
  requireSecurityUnlock,
  revokeSecurityToken,
  setupInitialSecurityPassword,
  verifySecurityPassword,
} from './server/securityLock.ts';
import {
  calculateBookingExtensionQuote,
  calculateBookingQuote,
  calculateReturnSettlement,
  checkVehicleOverlap,
  computeFinancialReport,
} from './server/calculations.ts';
import {
  generateExportWorkbook,
  generateTemplateWorkbook,
  parseAndValidateExcel,
} from './server/excelService.ts';
import {
  resolveVehicleUploadFile,
  saveUploadedVehicleImage,
} from './server/vehicleImages.ts';
import type { ExcelEntityType } from './src/types/domain.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'AL-MAKAH MOTORS' });
});

// Application Security Lock endpoints (server-side scrypt verification & session lock)
app.use('/api/security', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Surrogate-Control', 'no-store');
  next();
});

app.get('/api/security/status', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const status = await getSecurityLockStatus(req);
    res.json(status);
  } catch (err) {
    console.error('Security status error:', err);
    res.status(500).json({ error: 'Unable to check security lock status.' });
  }
});

app.post('/api/security/setup', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { password } = req.body ?? {};
    const result = await setupInitialSecurityPassword(req, password);
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Security setup error:', err);
    res.status(500).json({ error: 'Unable to initialize Application Security Password.' });
  }
});

app.post('/api/security/verify', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { password } = req.body ?? {};
    const result = await verifySecurityPassword(req, password);
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Security verify error:', err);
    res.status(500).json({ error: 'Unable to verify Application Security Password.' });
  }
});

app.post('/api/security/lock', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  revokeSecurityToken(req.header('x-security-token')?.trim());
  res.json({ locked: true });
});

app.post('/api/security/change-password', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};
    const result = await changeSecurityPassword(req, currentPassword, newPassword);
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Security password change error:', err);
    res.status(500).json({ error: 'Unable to update Application Security Password.' });
  }
});

// Authoritative server-side booking pricing & overlap verification
app.post('/api/calculations/booking', requireFirebaseAuth, requireSecurityUnlock, (req: AuthenticatedRequest, res) => {
  try {
    const {
      quoteInput,
      vehicleId,
      existingBookings,
      requireCustomerAddress,
      customerAddress,
    } = req.body ?? {};
    if (!quoteInput) {
      res.status(400).json({ error: 'Missing quote calculation input.' });
      return;
    }
    if (
      requireCustomerAddress === true &&
      (typeof customerAddress !== 'string' || customerAddress.trim().length === 0)
    ) {
      res.status(400).json({
        error: 'Customer address is required and cannot be empty or spaces only.',
      });
      return;
    }

    const quote = calculateBookingQuote(quoteInput);
    const overlap = vehicleId
      ? checkVehicleOverlap(
          vehicleId,
          quoteInput.startDateTime,
          quoteInput.expectedReturnDateTime,
          Array.isArray(existingBookings) ? existingBookings : [],
        )
      : { hasOverlap: false };

    res.json({ quote, overlap });
  } catch (err) {
    console.error('Booking calculation error:', err);
    res.status(500).json({ error: 'Failed to calculate booking charges.' });
  }
});

// Authoritative server-side agreement extension calculation & overlap verification
app.post('/api/calculations/booking-extension', requireFirebaseAuth, requireSecurityUnlock, (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body ?? {};
    if (!body.bookingId || !body.vehicleId || !body.revisedExpectedReturnDateTime) {
      res.status(400).json({ error: 'Missing booking extension calculation parameters.' });
      return;
    }
    const result = calculateBookingExtensionQuote({
      bookingId: body.bookingId,
      vehicleId: body.vehicleId,
      startDateTime: body.startDateTime,
      originalExpectedReturnDateTime: body.originalExpectedReturnDateTime,
      revisedExpectedReturnDateTime: body.revisedExpectedReturnDateTime,
      originalBillableDays: Number(body.originalBillableDays) || 1,
      dailyRate: Number(body.dailyRate) || 0,
      originalBaseCharges: Number(body.originalBaseCharges) || 0,
      discountAmount: Number(body.discountAmount) || 0,
      discountReason: body.discountReason,
      existingExtraCharges: Number(body.existingExtraCharges) || 0,
      existingExtraChargesReason: body.existingExtraChargesReason,
      additionalExtraCharges: Number(body.additionalExtraCharges) || 0,
      additionalExtraChargesReason: body.additionalExtraChargesReason,
      currentTotalPaid: Number(body.currentTotalPaid) || 0,
      additionalPaymentAmount: Number(body.additionalPaymentAmount) || 0,
      existingBookings: Array.isArray(body.existingBookings) ? body.existingBookings : [],
    });
    res.json({ extension: result });
  } catch (err) {
    console.error('Booking extension calculation error:', err);
    res.status(500).json({ error: 'Failed to calculate booking extension.' });
  }
});

// Authoritative server-side vehicle return & late fee settlement calculation
app.post('/api/calculations/return', requireFirebaseAuth, requireSecurityUnlock, (req: AuthenticatedRequest, res) => {
  try {
    const settlement = calculateReturnSettlement(req.body);
    res.json({ settlement });
  } catch (err) {
    console.error('Return calculation error:', err);
    res.status(500).json({ error: 'Failed to calculate return settlement.' });
  }
});

// Authoritative server-side financial & P&L calculations
app.post('/api/reports/financial', requireFirebaseAuth, requireSecurityUnlock, (req: AuthenticatedRequest, res) => {
  try {
    const { bookings = [], payments = [], expenses = [], referenceDate } = req.body ?? {};
    const summary = computeFinancialReport(bookings, payments, expenses, referenceDate);
    res.json({ summary });
  } catch (err) {
    console.error('Financial report error:', err);
    res.status(500).json({ error: 'Failed to generate financial summary.' });
  }
});

// Download styled .xlsx templates
app.get('/api/excel/template/:type', requireFirebaseAuth, requireSecurityUnlock, async (req: AuthenticatedRequest, res) => {
  try {
    const type = req.params.type as ExcelEntityType;
    if (!['vehicles', 'customers', 'bookings', 'payments'].includes(type)) {
      res.status(400).json({ error: 'Unsupported template type.' });
      return;
    }
    const buffer = await generateTemplateWorkbook(type);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="al_makah_${type}_template.xlsx"`);
    res.send(buffer);
  } catch (err) {
    console.error('Template generation failed:', err);
    res.status(500).json({ error: 'Failed to generate Excel template.' });
  }
});

// Parse & validate uploaded Excel file before preview/import
app.post('/api/excel/parse', requireFirebaseAuth, requireSecurityUnlock, async (req: AuthenticatedRequest, res) => {
  try {
    const { entityType, fileName, base64Data, existingContext } = req.body ?? {};
    if (!['vehicles', 'customers', 'bookings', 'payments'].includes(entityType)) {
      res.status(400).json({ error: 'Invalid import category.' });
      return;
    }
    if (!fileName || !base64Data) {
      res.status(400).json({ error: 'File name and content are required.' });
      return;
    }

    const preview = await parseAndValidateExcel(entityType, fileName, base64Data, existingContext);
    res.json({ preview });
  } catch (err) {
    console.error('Excel parse error:', err);
    const msg = err instanceof Error ? err.message : 'Unable to parse Excel file.';
    res.status(400).json({ error: msg });
  }
});

// Export live database records & financial reports to .xlsx
app.post('/api/excel/export', requireFirebaseAuth, requireSecurityUnlock, async (req: AuthenticatedRequest, res) => {
  try {
    const { exportType, vehicles, customers, bookings, payments, expenses } = req.body ?? {};
    if (!['vehicles', 'customers', 'bookings', 'payments', 'financial_report'].includes(exportType)) {
      res.status(400).json({ error: 'Unsupported export type.' });
      return;
    }
    const summary =
      exportType === 'financial_report'
        ? computeFinancialReport(bookings || [], payments || [], expenses || [])
        : undefined;

    const buffer = await generateExportWorkbook(exportType, {
      vehicles,
      customers,
      bookings,
      payments,
      expenses,
      summary,
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="al_makah_${exportType}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    console.error('Excel export failed:', err);
    res.status(500).json({ error: 'Failed to export Excel workbook.' });
  }
});

// Upload & serve optional personal vehicle images persistently
app.post('/api/vehicles/upload-image', requireFirebaseAuth, requireSecurityUnlock, async (req: AuthenticatedRequest, res) => {
  try {
    const { imageData } = req.body ?? {};
    const saved = await saveUploadedVehicleImage(imageData);
    res.json(saved);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to upload vehicle image.';
    res.status(400).json({ error: msg });
  }
});

app.get('/uploads/vehicles/:filename', (req, res) => {
  const resolved = resolveVehicleUploadFile(req.params.filename);
  if (!resolved) {
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', resolved.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolved.filePath, (err) => {
    if (err && !res.headersSent) {
      res.status(404).end();
    }
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AL-MAKAH MOTORS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
