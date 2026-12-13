import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'node:path';
import crypto from 'node:crypto';
import * as store from './server/store.ts';
import {
  changePasswordHandler,
  getAuthStatusHandler,
  loginHandler,
  logoutHandler,
  meHandler,
  requireAuth,
  setupAdminHandler,
} from './server/auth.ts';
import { generateInvoicePdfBuffer } from './server/pdfGenerator.ts';
import { calculateInvoiceTotals, formatRifInput } from './src/utils/venezuela.ts';
import type {
  CatalogItem,
  Client,
  CompanySettings,
  Invoice,
  InvoiceStatus,
} from './src/types/billing.ts';

async function startServer() {
  store.ensureSqliteSeeded();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: 'sqlite' });
  });

  // --- Public Auth Routes ---
  app.get('/api/auth/status', getAuthStatusHandler);
  app.post('/api/auth/setup', setupAdminHandler);
  app.post('/api/auth/login', loginHandler);

  // --- Protect all subsequent /api/* routes ---
  app.use('/api', requireAuth);

  app.post('/api/auth/logout', logoutHandler);
  app.get('/api/auth/me', meHandler);
  app.post('/api/auth/change-password', changePasswordHandler);

  // --- Company Settings & BCV Rate ---
  app.get('/api/settings', (_req, res) => {
    res.json(store.getSettings());
  });

  app.put('/api/settings', (req, res) => {
    const current = store.getSettings();
    const payload = req.body as Partial<CompanySettings>;
    const updated: CompanySettings = {
      ...current,
      ...payload,
      bcvRate: Math.max(0.01, Number(payload.bcvRate ?? current.bcvRate)),
      nextInvoiceNumber: Math.max(
        1,
        Number(payload.nextInvoiceNumber ?? current.nextInvoiceNumber)
      ),
      nextControlNumber: Math.max(
        1,
        Number(payload.nextControlNumber ?? current.nextControlNumber)
      ),
      bcvUpdatedAt:
        payload.bcvRate && payload.bcvRate !== current.bcvRate
          ? new Date().toISOString().slice(0, 10)
          : current.bcvUpdatedAt,
    };
    const saved = store.saveSettings(updated);
    res.json(saved);
  });

  // --- Clients (Venezuelan Fiscal Data) ---
  app.get('/api/clients', (_req, res) => {
    res.json(store.getClients());
  });

  app.post('/api/clients', (req, res) => {
    const body = req.body as Partial<Client>;
    if (!body.businessName?.trim() || !body.rifPrefix || !body.rifNumber?.trim()) {
      res.status(400).json({ error: 'Razón social y RIF/Cédula son obligatorios.' });
      return;
    }

    const rifCheck = formatRifInput(body.rifPrefix, body.rifNumber);
    if (!rifCheck.isValid) {
      res.status(400).json({ error: rifCheck.error || 'RIF inválido.' });
      return;
    }

    const duplicate = store.findClientByRif(rifCheck.formatted);
    if (duplicate) {
      res
        .status(409)
        .json({ error: `Ya existe un cliente registrado con el RIF ${rifCheck.formatted}.` });
      return;
    }

    const now = new Date().toISOString();
    const client: Client = {
      id: `cli-${crypto.randomUUID().slice(0, 8)}`,
      rifPrefix: body.rifPrefix,
      rifNumber: rifCheck.cleaned,
      rifFormatted: rifCheck.formatted,
      taxpayerType: body.taxpayerType || 'Persona Jurídica',
      ivaCondition: body.ivaCondition || 'Contribuyente Ordinario',
      retentionRate:
        body.ivaCondition === 'Contribuyente Especial'
          ? Number(body.retentionRate ?? 75)
          : 0,
      businessName: body.businessName.trim().toUpperCase(),
      tradeName: body.tradeName?.trim() || '',
      email: body.email?.trim() || '',
      phone: body.phone?.trim() || '',
      state: body.state || 'Distrito Capital',
      municipality: body.municipality?.trim() || 'Libertador',
      city: body.city?.trim() || 'Caracas',
      parish: body.parish?.trim() || '',
      fiscalAddress: body.fiscalAddress?.trim() || '',
      postalCode: body.postalCode?.trim() || '',
      notes: body.notes?.trim() || '',
      createdAt: now,
      updatedAt: now,
    };

    res.status(201).json(store.createClient(client));
  });

  app.put('/api/clients/:id', (req, res) => {
    const existing = store.getClientById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }

    const body = req.body as Partial<Client>;
    const prefix = body.rifPrefix || existing.rifPrefix;
    const rawNumber = body.rifNumber ?? existing.rifNumber;
    const rifCheck = formatRifInput(prefix, rawNumber);
    if (!rifCheck.isValid) {
      res.status(400).json({ error: rifCheck.error || 'RIF inválido.' });
      return;
    }

    const duplicate = store.findClientByRif(rifCheck.formatted, existing.id);
    if (duplicate) {
      res
        .status(409)
        .json({ error: `Otro cliente ya utiliza el RIF ${rifCheck.formatted}.` });
      return;
    }

    const ivaCondition = body.ivaCondition || existing.ivaCondition;
    const updated: Client = {
      ...existing,
      ...body,
      rifPrefix: prefix,
      rifNumber: rifCheck.cleaned,
      rifFormatted: rifCheck.formatted,
      businessName: (body.businessName ?? existing.businessName).trim().toUpperCase(),
      ivaCondition,
      retentionRate:
        ivaCondition === 'Contribuyente Especial'
          ? Number(body.retentionRate ?? existing.retentionRate ?? 75)
          : 0,
      updatedAt: new Date().toISOString(),
    };

    res.json(store.updateClient(updated));
  });

  app.delete('/api/clients/:id', (req, res) => {
    if (store.clientHasInvoices(req.params.id)) {
      res.status(400).json({
        error: 'No se puede eliminar un cliente con facturas emitidas o asociadas.',
      });
      return;
    }
    store.deleteClient(req.params.id);
    res.json({ ok: true });
  });

  // --- Catalog Items (Products & Services) ---
  app.get('/api/items', (_req, res) => {
    res.json(store.getItems());
  });

  app.post('/api/items', (req, res) => {
    const body = req.body as Partial<CatalogItem>;
    if (!body.name?.trim() || !body.code?.trim()) {
      res
        .status(400)
        .json({ error: 'Código y nombre del producto o servicio son obligatorios.' });
      return;
    }
    const now = new Date().toISOString();
    const item: CatalogItem = {
      id: `itm-${crypto.randomUUID().slice(0, 8)}`,
      code: body.code.trim().toUpperCase(),
      type: body.type || 'Producto',
      name: body.name.trim(),
      description: body.description?.trim() || '',
      unit: body.unit?.trim() || 'Unidad',
      priceUsd: Math.max(0, Number(body.priceUsd) || 0),
      taxRate: body.taxRate || '16',
      trackInventory: Boolean(body.trackInventory && body.type !== 'Servicio'),
      stock: Math.max(0, Number(body.stock) || 0),
      active: body.active !== false,
      createdAt: now,
      updatedAt: now,
    };
    res.status(201).json(store.createItem(item));
  });

  app.put('/api/items/:id', (req, res) => {
    const existing = store.getItemById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Producto o servicio no encontrado.' });
      return;
    }
    const body = req.body as Partial<CatalogItem>;
    const updated: CatalogItem = {
      ...existing,
      ...body,
      code: (body.code ?? existing.code).trim().toUpperCase(),
      priceUsd: Math.max(0, Number(body.priceUsd ?? existing.priceUsd)),
      stock: Math.max(0, Number(body.stock ?? existing.stock)),
      updatedAt: new Date().toISOString(),
    };
    res.json(store.updateItem(updated));
  });

  app.delete('/api/items/:id', (req, res) => {
    store.deleteItem(req.params.id);
    res.json({ ok: true });
  });

  // --- Invoices ---
  app.get('/api/invoices', (_req, res) => {
    res.json(store.getInvoices());
  });

  app.get('/api/invoices/:id', (req, res) => {
    const inv = store.getInvoiceById(req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }
    res.json(inv);
  });

  app.post('/api/invoices', (req, res) => {
    const body = req.body as Partial<Invoice>;
    if (!body.clientId) {
      res.status(400).json({ error: 'Debe seleccionar un cliente válido.' });
      return;
    }
    const client = store.getClientById(body.clientId);
    if (!client) {
      res.status(400).json({ error: 'Debe seleccionar un cliente válido.' });
      return;
    }
    if (!body.items || body.items.length === 0) {
      res.status(400).json({ error: 'La factura debe incluir al menos una línea.' });
      return;
    }

    const settings = store.getSettings();
    const seqInv = settings.nextInvoiceNumber;
    const seqCtrl = settings.nextControlNumber;
    const invoiceNumber =
      body.invoiceNumber?.trim() ||
      `${settings.invoicePrefix}-${String(seqInv).padStart(6, '0')}`;
    const controlNumber =
      body.controlNumber?.trim() ||
      `${settings.controlPrefix}-${String(seqCtrl).padStart(7, '0')}`;

    const bcvRate = Math.max(0.01, Number(body.bcvRate) || settings.bcvRate);
    const applyIgtf = Boolean(body.applyIgtf);
    const applyRetention = Boolean(body.applyRetention);
    const totals = calculateInvoiceTotals(body.items, {
      bcvRate,
      applyIgtf,
      igtfAmountPaidUsd: body.igtfAmountPaidUsd,
      applyRetention,
      retentionRate: client.retentionRate,
    });

    const now = new Date().toISOString();
    const invoice: Invoice = {
      id: `inv-${crypto.randomUUID().slice(0, 8)}`,
      invoiceNumber,
      controlNumber,
      issueDate: body.issueDate || now.slice(0, 10),
      dueDate: body.dueDate || now.slice(0, 10),
      status: body.status || 'Emitida',
      clientId: client.id,
      clientSnapshot: {
        rifFormatted: client.rifFormatted,
        businessName: client.businessName,
        tradeName: client.tradeName,
        ivaCondition: client.ivaCondition,
        retentionRate: client.retentionRate,
        fiscalAddress: client.fiscalAddress,
        city: client.city,
        municipality: client.municipality,
        state: client.state,
        postalCode: client.postalCode,
        phone: client.phone,
        email: client.email,
      },
      paymentCondition: body.paymentCondition || 'Contado',
      currencyMode: body.currencyMode || 'VES',
      bcvRate,
      applyIgtf,
      igtfAmountPaidUsd: applyIgtf ? totals.igtfBaseUsd : 0,
      applyRetention,
      shippingDetails: body.shippingDetails,
      items: body.items,
      totals,
      notes: body.notes?.trim() || '',
      createdAt: now,
      updatedAt: now,
    };

    const created = store.createInvoice(invoice, {
      incrementInvoiceSeq: !body.invoiceNumber?.trim(),
      incrementControlSeq: !body.controlNumber?.trim(),
    });
    res.status(201).json(created);
  });

  app.put('/api/invoices/:id', (req, res) => {
    const existing = store.getInvoiceById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }

    const body = req.body as Partial<Invoice>;
    const client = store.getClientById(body.clientId || existing.clientId);
    if (!client) {
      res.status(400).json({ error: 'Cliente inválido.' });
      return;
    }

    const items = body.items && body.items.length > 0 ? body.items : existing.items;
    const bcvRate = Math.max(0.01, Number(body.bcvRate ?? existing.bcvRate));
    const applyIgtf = body.applyIgtf ?? existing.applyIgtf;
    const applyRetention = body.applyRetention ?? existing.applyRetention;
    const totals = calculateInvoiceTotals(items, {
      bcvRate,
      applyIgtf,
      igtfAmountPaidUsd: body.igtfAmountPaidUsd ?? existing.igtfAmountPaidUsd,
      applyRetention,
      retentionRate: client.retentionRate,
    });

    const updated: Invoice = {
      ...existing,
      ...body,
      clientId: client.id,
      clientSnapshot: {
        rifFormatted: client.rifFormatted,
        businessName: client.businessName,
        tradeName: client.tradeName,
        ivaCondition: client.ivaCondition,
        retentionRate: client.retentionRate,
        fiscalAddress: client.fiscalAddress,
        city: client.city,
        municipality: client.municipality,
        state: client.state,
        postalCode: client.postalCode,
        phone: client.phone,
        email: client.email,
      },
      bcvRate,
      applyIgtf,
      igtfAmountPaidUsd: applyIgtf ? totals.igtfBaseUsd : 0,
      applyRetention,
      shippingDetails: body.shippingDetails ?? existing.shippingDetails,
      items,
      totals,
      updatedAt: new Date().toISOString(),
    };

    res.json(store.updateInvoice(updated));
  });

  app.patch('/api/invoices/:id/status', (req, res) => {
    const { status } = req.body as { status: InvoiceStatus };
    if (!['Borrador', 'Emitida', 'Pagada', 'Anulada'].includes(status)) {
      res.status(400).json({ error: 'Estado de factura inválido.' });
      return;
    }
    const updated = store.updateInvoiceStatus(req.params.id, status);
    if (!updated) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }
    res.json(updated);
  });

  app.delete('/api/invoices/:id', (req, res) => {
    const inv = store.getInvoiceById(req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }
    if (inv.status !== 'Borrador') {
      res.status(400).json({
        error:
          'Por normativa fiscal, solo se pueden eliminar borradores. Use "Anular" para facturas emitidas.',
      });
      return;
    }
    store.deleteInvoice(req.params.id);
    res.json({ ok: true });
  });

  // --- Dynamic CSV Export from SQLite ---
  app.get('/api/export/:entity', (req, res) => {
    const exported = store.exportEntityCsv(req.params.entity);
    if (!exported) {
      res.status(404).json({ error: 'Archivo CSV no encontrado.' });
      return;
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.send('\uFEFF' + exported.content);
  });

  // --- Automatic PDF Generation & Inline Browser Preview ---
  app.get('/api/invoices/:id/pdf', async (req, res) => {
    try {
      const invoice = store.getInvoiceById(req.params.id);
      if (!invoice) {
        res.status(404).json({ error: 'Factura no encontrada.' });
        return;
      }

      const settings = store.getSettings();
      const buffer = await generateInvoicePdfBuffer(invoice, settings);
      const isPreview = req.query.preview === '1';
      const filename = `${invoice.invoiceNumber}.pdf`;

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `${isPreview ? 'inline' : 'attachment'}; filename="${filename}"`
      );
      res.setHeader('Content-Length', buffer.length);
      res.send(buffer);
    } catch (err) {
      console.error('Error generating invoice PDF:', err);
      res.status(500).json({ error: 'No se pudo generar el PDF de la factura.' });
    }
  });

  // Serve Vite or static dist
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`FacturaVE server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
