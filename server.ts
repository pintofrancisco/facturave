import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { CSV_PATHS, loadDatabase, saveDatabase } from './server/store.ts';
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
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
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
  app.get('/api/settings', async (_req, res) => {
    const db = await loadDatabase();
    res.json(db.settings);
  });

  app.put('/api/settings', async (req, res) => {
    const db = await loadDatabase();
    const payload = req.body as Partial<CompanySettings>;
    const updated: CompanySettings = {
      ...db.settings,
      ...payload,
      bcvRate: Math.max(0.01, Number(payload.bcvRate ?? db.settings.bcvRate)),
      nextInvoiceNumber: Math.max(1, Number(payload.nextInvoiceNumber ?? db.settings.nextInvoiceNumber)),
      nextControlNumber: Math.max(1, Number(payload.nextControlNumber ?? db.settings.nextControlNumber)),
      bcvUpdatedAt:
        payload.bcvRate && payload.bcvRate !== db.settings.bcvRate
          ? new Date().toISOString().slice(0, 10)
          : db.settings.bcvUpdatedAt,
    };
    db.settings = updated;
    await saveDatabase(db);
    res.json(updated);
  });

  // --- Clients (Venezuelan Fiscal Data) ---
  app.get('/api/clients', async (_req, res) => {
    const db = await loadDatabase();
    res.json(db.clients);
  });

  app.post('/api/clients', async (req, res) => {
    const db = await loadDatabase();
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

    const duplicate = db.clients.find(
      (c) => c.rifFormatted.toUpperCase() === rifCheck.formatted.toUpperCase()
    );
    if (duplicate) {
      res.status(409).json({ error: `Ya existe un cliente registrado con el RIF ${rifCheck.formatted}.` });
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

    db.clients.unshift(client);
    await saveDatabase(db);
    res.status(201).json(client);
  });

  app.put('/api/clients/:id', async (req, res) => {
    const db = await loadDatabase();
    const index = db.clients.findIndex((c) => c.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Cliente no encontrado.' });
      return;
    }

    const body = req.body as Partial<Client>;
    const existing = db.clients[index];
    const prefix = body.rifPrefix || existing.rifPrefix;
    const rawNumber = body.rifNumber ?? existing.rifNumber;
    const rifCheck = formatRifInput(prefix, rawNumber);
    if (!rifCheck.isValid) {
      res.status(400).json({ error: rifCheck.error || 'RIF inválido.' });
      return;
    }

    const duplicate = db.clients.find(
      (c) =>
        c.id !== existing.id &&
        c.rifFormatted.toUpperCase() === rifCheck.formatted.toUpperCase()
    );
    if (duplicate) {
      res.status(409).json({ error: `Otro cliente ya utiliza el RIF ${rifCheck.formatted}.` });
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

    db.clients[index] = updated;
    await saveDatabase(db);
    res.json(updated);
  });

  app.delete('/api/clients/:id', async (req, res) => {
    const db = await loadDatabase();
    const hasInvoices = db.invoices.some((inv) => inv.clientId === req.params.id);
    if (hasInvoices) {
      res.status(400).json({
        error: 'No se puede eliminar un cliente con facturas emitidas o asociadas.',
      });
      return;
    }
    db.clients = db.clients.filter((c) => c.id !== req.params.id);
    await saveDatabase(db);
    res.json({ ok: true });
  });

  // --- Catalog Items (Products & Services) ---
  app.get('/api/items', async (_req, res) => {
    const db = await loadDatabase();
    res.json(db.items);
  });

  app.post('/api/items', async (req, res) => {
    const db = await loadDatabase();
    const body = req.body as Partial<CatalogItem>;
    if (!body.name?.trim() || !body.code?.trim()) {
      res.status(400).json({ error: 'Código y nombre del producto o servicio son obligatorios.' });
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
    db.items.unshift(item);
    await saveDatabase(db);
    res.status(201).json(item);
  });

  app.put('/api/items/:id', async (req, res) => {
    const db = await loadDatabase();
    const index = db.items.findIndex((i) => i.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Producto o servicio no encontrado.' });
      return;
    }
    const existing = db.items[index];
    const body = req.body as Partial<CatalogItem>;
    const updated: CatalogItem = {
      ...existing,
      ...body,
      code: (body.code ?? existing.code).trim().toUpperCase(),
      priceUsd: Math.max(0, Number(body.priceUsd ?? existing.priceUsd)),
      stock: Math.max(0, Number(body.stock ?? existing.stock)),
      updatedAt: new Date().toISOString(),
    };
    db.items[index] = updated;
    await saveDatabase(db);
    res.json(updated);
  });

  app.delete('/api/items/:id', async (req, res) => {
    const db = await loadDatabase();
    db.items = db.items.filter((i) => i.id !== req.params.id);
    await saveDatabase(db);
    res.json({ ok: true });
  });

  // --- Invoices ---
  app.get('/api/invoices', async (_req, res) => {
    const db = await loadDatabase();
    res.json(db.invoices);
  });

  app.get('/api/invoices/:id', async (req, res) => {
    const db = await loadDatabase();
    const inv = db.invoices.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }
    res.json(inv);
  });

  app.post('/api/invoices', async (req, res) => {
    const db = await loadDatabase();
    const body = req.body as Partial<Invoice>;
    const client = db.clients.find((c) => c.id === body.clientId);
    if (!client) {
      res.status(400).json({ error: 'Debe seleccionar un cliente válido.' });
      return;
    }
    if (!body.items || body.items.length === 0) {
      res.status(400).json({ error: 'La factura debe incluir al menos una línea.' });
      return;
    }

    const seqInv = db.settings.nextInvoiceNumber;
    const seqCtrl = db.settings.nextControlNumber;
    const invoiceNumber =
      body.invoiceNumber?.trim() ||
      `${db.settings.invoicePrefix}-${String(seqInv).padStart(6, '0')}`;
    const controlNumber =
      body.controlNumber?.trim() ||
      `${db.settings.controlPrefix}-${String(seqCtrl).padStart(7, '0')}`;

    const bcvRate = Math.max(0.01, Number(body.bcvRate) || db.settings.bcvRate);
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

    if (!body.invoiceNumber?.trim()) {
      db.settings.nextInvoiceNumber = seqInv + 1;
    }
    if (!body.controlNumber?.trim()) {
      db.settings.nextControlNumber = seqCtrl + 1;
    }

    // Deduct stock for tracked products when emitted/paid
    if (invoice.status !== 'Borrador' && invoice.status !== 'Anulada') {
      for (const line of invoice.items) {
        if (!line.catalogItemId) continue;
        const cat = db.items.find((i) => i.id === line.catalogItemId);
        if (cat && cat.trackInventory) {
          cat.stock = Math.max(0, cat.stock - line.quantity);
        }
      }
    }

    db.invoices.unshift(invoice);
    await saveDatabase(db);
    res.status(201).json(invoice);
  });

  app.put('/api/invoices/:id', async (req, res) => {
    const db = await loadDatabase();
    const index = db.invoices.findIndex((i) => i.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }

    const existing = db.invoices[index];
    const body = req.body as Partial<Invoice>;
    const client = db.clients.find((c) => c.id === (body.clientId || existing.clientId));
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

    db.invoices[index] = updated;
    await saveDatabase(db);
    res.json(updated);
  });

  app.patch('/api/invoices/:id/status', async (req, res) => {
    const db = await loadDatabase();
    const index = db.invoices.findIndex((i) => i.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }
    const { status } = req.body as { status: InvoiceStatus };
    if (!['Borrador', 'Emitida', 'Pagada', 'Anulada'].includes(status)) {
      res.status(400).json({ error: 'Estado de factura inválido.' });
      return;
    }
    db.invoices[index] = {
      ...db.invoices[index],
      status,
      updatedAt: new Date().toISOString(),
    };
    await saveDatabase(db);
    res.json(db.invoices[index]);
  });

  app.delete('/api/invoices/:id', async (req, res) => {
    const db = await loadDatabase();
    const inv = db.invoices.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Factura no encontrada.' });
      return;
    }
    if (inv.status !== 'Borrador') {
      res.status(400).json({
        error: 'Por normativa fiscal, solo se pueden eliminar borradores. Use "Anular" para facturas emitidas.',
      });
      return;
    }
    db.invoices = db.invoices.filter((i) => i.id !== req.params.id);
    await saveDatabase(db);
    res.json({ ok: true });
  });

  // --- CSV Direct Download ---
  app.get('/api/export/:entity', async (req, res) => {
    const entity = req.params.entity;
    const map: Record<string, { file: string; downloadName: string }> = {
      clientes: { file: CSV_PATHS.clients, downloadName: 'clientes.csv' },
      productos: { file: CSV_PATHS.items, downloadName: 'productos.csv' },
      facturas: { file: CSV_PATHS.invoices, downloadName: 'facturas.csv' },
      factura_items: { file: CSV_PATHS.invoiceItems, downloadName: 'factura_items.csv' },
      configuracion: { file: CSV_PATHS.settings, downloadName: 'configuracion.csv' },
    };
    const target = map[entity];
    if (!target) {
      res.status(404).json({ error: 'Archivo CSV no encontrado.' });
      return;
    }
    await loadDatabase();
    const content = await fs.readFile(target.file, 'utf-8');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${target.downloadName}"`);
    res.send('\uFEFF' + content);
  });

  // --- Automatic PDF Generation & Inline Browser Preview ---
  app.get('/api/invoices/:id/pdf', async (req, res) => {
    try {
      const db = await loadDatabase();
      const invoice = db.invoices.find((i) => i.id === req.params.id);
      if (!invoice) {
        res.status(404).json({ error: 'Factura no encontrada.' });
        return;
      }

      const buffer = await generateInvoicePdfBuffer(invoice, db.settings);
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
