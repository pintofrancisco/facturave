import fs from 'node:fs';
import path from 'node:path';
import type {
  BillingDatabase,
  CatalogItem,
  CatalogItemType,
  Client,
  CompanySettings,
  CurrencyMode,
  Invoice,
  InvoiceLineItem,
  InvoiceStatus,
  IvaCondition,
  PaymentCondition,
  RifPrefix,
  TaxpayerType,
  TaxRateType,
} from '../src/types/billing.ts';
import { calculateInvoiceTotals } from '../src/utils/venezuela.ts';
import { parseCsv, serializeCsv } from './csv.ts';
import { getDb } from './db.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');

const LEGACY_CSV_PATHS = {
  settings: path.join(DATA_DIR, 'configuracion.csv'),
  clients: path.join(DATA_DIR, 'clientes.csv'),
  items: path.join(DATA_DIR, 'productos.csv'),
  invoices: path.join(DATA_DIR, 'facturas.csv'),
  invoiceItems: path.join(DATA_DIR, 'factura_items.csv'),
};

const DEFAULT_PRINTER_AUTH = {
  printerName: 'IBENCA',
  printerLegalName: 'IMPRESOS Y SUMINISTROS DE VENEZUELA IBENCA, C.A.',
  printerRif: 'J-31212877-1',
  printerAddress: 'Zona Industrial Castillito Av. 101 C.C. 4 AM. Local 18 San Diego. Edo. Carabobo',
  providencia: 'Providencia 0071',
  authorizationCode: 'Autorización SENIAT/10/00283',
  authorizationDateRegion: '18/02/2008 REGIÓN CENTRAL',
  printDate: '14/05/2015',
  printQuantity: '500',
  controlRangeFrom: '00-0001051',
  controlRangeTo: '00-0001550',
};

function createSeedDatabase(): BillingDatabase {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const settings: CompanySettings = {
    businessName: 'SOLUCIONES TECNOLÓGICAS ANDINA C.A.',
    tradeName: 'Andina Tech & Servicios',
    rif: 'J-40982341-5',
    fiscalAddress:
      'Av. Francisco de Miranda, Torre Empresarial Parque Cristal, Piso 8, Ofic. 8-B, Urb. Los Palos Grandes',
    city: 'Caracas',
    state: 'Distrito Capital',
    phone: '+58 212-2854410 / +58 414-3219800',
    email: 'facturacion@andinatech.com.ve',
    website: 'www.andinatech.com.ve',
    invoicePrefix: 'FAC',
    nextInvoiceNumber: 105,
    controlPrefix: '00',
    nextControlNumber: 105,
    bcvRate: 45.82,
    bcvUpdatedAt: today,
    defaultIvaRate: 16,
    defaultIgtfRate: 3,
    invoiceFooterNote: 'NOTA: IVA CALCULADO SEGÚN ARTº 10 DE LA LEY DEL I.V.A.',
    bankDetails:
      'Banco Mercantil Cta. Cte. 0105-0021-45-1098432109 · Pago Móvil: 0105 · J-40982341-5 · 0414-3219800',
    printerAuth: { ...DEFAULT_PRINTER_AUTH },
  };

  const clients: Client[] = [
    {
      id: 'cli-1',
      rifPrefix: 'J',
      rifNumber: '30458912-4',
      rifFormatted: 'J-30458912-4',
      taxpayerType: 'Persona Jurídica',
      ivaCondition: 'Contribuyente Especial',
      retentionRate: 75,
      businessName: 'DISTRIBUIDORA CENTRAL DE ALIMENTOS C.A.',
      tradeName: 'Disceal',
      email: 'cuentasporpagar@disceal.com.ve',
      phone: '+58 241-8572230',
      state: 'Carabobo',
      municipality: 'Valencia',
      city: 'Valencia',
      parish: 'San José',
      fiscalAddress: 'Av. Bolívar Norte, Centro Profesional Camoruco, Piso 4, Local 4-A',
      postalCode: '2001',
      notes: 'Agente de retención IVA 75%. Enviar comprobante de retención en 5 días hábiles.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cli-2',
      rifPrefix: 'J',
      rifNumber: '41209834-9',
      rifFormatted: 'J-41209834-9',
      taxpayerType: 'Persona Jurídica',
      ivaCondition: 'Contribuyente Ordinario',
      retentionRate: 0,
      businessName: 'INVERSIONES MÉDICAS LOS ALTOS S.R.L.',
      tradeName: 'Clínica Los Altos',
      email: 'administracion@clinicalosaltos.ve',
      phone: '+58 412-6549012',
      state: 'Miranda',
      municipality: 'Chacao',
      city: 'Caracas',
      parish: 'Chacao',
      fiscalAddress: 'Calle Páez con Av. José Félix Sosa, Edif. Torre Británica, Planta Baja',
      postalCode: '1060',
      notes: 'Servicios médicos exentos cuando aplique.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cli-3',
      rifPrefix: 'V',
      rifNumber: '17845210-2',
      rifFormatted: 'V-17845210-2',
      taxpayerType: 'Persona Natural',
      ivaCondition: 'Contribuyente Ordinario',
      retentionRate: 0,
      businessName: 'CARLOS EDUARDO MENDOZA RIVAS',
      tradeName: 'Consultora Mendoza & Asociados',
      email: 'cmendoza@mendozaconsult.com.ve',
      phone: '+58 424-7123456',
      state: 'Mérida',
      municipality: 'Libertador',
      city: 'Mérida',
      parish: 'El Llano',
      fiscalAddress: 'Av. 3 Independencia entre Calles 25 y 26, Edif. El Paseo, Piso 2, Ofic. 204',
      postalCode: '5101',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cli-4',
      rifPrefix: 'J',
      rifNumber: '50192837-1',
      rifFormatted: 'J-50192837-1',
      taxpayerType: 'Persona Jurídica',
      ivaCondition: 'Contribuyente Ordinario',
      retentionRate: 0,
      businessName: 'CONSTRUCTORA OCCIDENTE ZULIA C.A.',
      tradeName: 'Conozca',
      email: 'compras@conozca.com.ve',
      phone: '+58 261-7981140',
      state: 'Zulia',
      municipality: 'Maracaibo',
      city: 'Maracaibo',
      parish: 'Olegario Villalobos',
      fiscalAddress: 'Av. 4 Bella Vista con Calle 72, Torre Ejecutiva, Piso 6, Ofic. 6-C',
      postalCode: '4002',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cli-5',
      rifPrefix: 'G',
      rifNumber: '20004512-8',
      rifFormatted: 'G-20004512-8',
      taxpayerType: 'Ente Gubernamental',
      ivaCondition: 'Contribuyente Formal / Exento',
      retentionRate: 100,
      businessName: 'INSTITUTO MUNICIPAL DE INNOVACIÓN Y TECNOLOGÍA',
      tradeName: 'IMIT Baruta',
      email: 'tesoreria@imitbaruta.gob.ve',
      phone: '+58 212-9061200',
      state: 'Miranda',
      municipality: 'Baruta',
      city: 'Caracas',
      parish: 'Nuestra Señora del Rosario',
      fiscalAddress: 'Calle Sucre, Casco Histórico de Baruta, Edif. Sede Administrativa, Piso 2',
      postalCode: '1080',
      createdAt: now,
      updatedAt: now,
    },
  ];

  const items: CatalogItem[] = [
    {
      id: 'itm-1',
      code: 'SRV-DEV-01',
      type: 'Servicio',
      name: 'Desarrollo de Módulo Web Empresarial',
      description: 'Implementación a medida de módulo administrativo, API REST y reportes PDF',
      unit: 'Servicio',
      priceUsd: 850.0,
      taxRate: '16',
      trackInventory: false,
      stock: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'itm-2',
      code: 'SRV-SOP-02',
      type: 'Servicio',
      name: 'Soporte Técnico y Mantenimiento Mensual',
      description: 'Póliza mensual de monitoreo de servidores, respaldos y asistencia remota',
      unit: 'Mes',
      priceUsd: 240.0,
      taxRate: '16',
      trackInventory: false,
      stock: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'itm-3',
      code: 'SRV-CAP-03',
      type: 'Servicio',
      name: 'Capacitación Técnica y Adiestramiento',
      description:
        'Jornada de formación presencial/remota para personal administrativo (Exento Art. 19 LIVA)',
      unit: 'Hora',
      priceUsd: 45.0,
      taxRate: '0',
      trackInventory: false,
      stock: 0,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'itm-4',
      code: 'PRD-POS-10',
      type: 'Producto',
      name: 'Impresora Térmica Fiscal 80mm USB/LAN',
      description: 'Impresora térmica de alta velocidad 260mm/s compatible con sistemas de facturación',
      unit: 'Unidad',
      priceUsd: 195.0,
      taxRate: '16',
      trackInventory: true,
      stock: 14,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'itm-5',
      code: 'PRD-UPS-11',
      type: 'Producto',
      name: 'UPS Respaldo Eléctrico 1500VA / 900W',
      description: 'Regulador de voltaje con batería de respaldo para estaciones de trabajo y redes',
      unit: 'Unidad',
      priceUsd: 165.0,
      taxRate: '16',
      trackInventory: true,
      stock: 8,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'itm-6',
      code: 'PRD-RED-12',
      type: 'Producto',
      name: 'Router Empresarial Gigabit Dual-WAN',
      description: 'Balanceo de carga multi-ISP con VPN integrada y firewall corporativo',
      unit: 'Unidad',
      priceUsd: 210.0,
      taxRate: '16',
      trackInventory: true,
      stock: 5,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'itm-7',
      code: 'PRD-MED-15',
      type: 'Producto',
      name: 'Insumo Papel Térmico 80x80mm (Caja x50)',
      description: 'Caja de 50 rollos térmicos de alta sensibilidad libres de BPA',
      unit: 'Caja',
      priceUsd: 48.0,
      taxRate: '16',
      trackInventory: true,
      stock: 32,
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const buildSampleInvoice = (
    id: string,
    invoiceNumber: string,
    controlNumber: string,
    daysAgo: number,
    status: Invoice['status'],
    client: Client,
    currencyMode: Invoice['currencyMode'],
    applyIgtf: boolean,
    applyRetention: boolean,
    lineItems: Invoice['items'],
    notes?: string
  ): Invoice => {
    const issue = new Date(Date.now() - daysAgo * 86400000);
    const due = new Date(issue.getTime() + 15 * 86400000);
    const issueDate = issue.toISOString().slice(0, 10);
    const dueDate = due.toISOString().slice(0, 10);
    const totals = calculateInvoiceTotals(lineItems, {
      bcvRate: settings.bcvRate,
      applyIgtf,
      applyRetention,
      retentionRate: client.retentionRate,
    });

    return {
      id,
      invoiceNumber,
      controlNumber,
      issueDate,
      dueDate,
      status,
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
      paymentCondition: status === 'Pagada' ? 'Contado' : 'Crédito 15 días',
      currencyMode,
      bcvRate: settings.bcvRate,
      applyIgtf,
      igtfAmountPaidUsd: applyIgtf ? totals.igtfBaseUsd : 0,
      applyRetention,
      shippingDetails: {
        reference: 'MANEJO',
        vessel: 'N/A',
        line: 'N/A',
        voyageDate: 'N/A',
        origin: 'N/A',
        shipper: 'N/A',
        destination: `${client.city.toUpperCase()}, VE`,
        consignee: client.businessName,
        packages: 'VARIOS',
        contents: lineItems[0]?.description?.slice(0, 40).toUpperCase() || 'SERVICIOS / PRODUCTOS',
      },
      items: lineItems,
      totals,
      notes,
      createdAt: issue.toISOString(),
      updatedAt: issue.toISOString(),
    };
  };

  const invoices: Invoice[] = [
    buildSampleInvoice(
      'inv-101',
      'FAC-000101',
      '00-0000101',
      12,
      'Pagada',
      clients[0],
      'VES',
      false,
      true,
      [
        {
          id: 'li-1',
          catalogItemId: 'itm-1',
          code: 'SRV-DEV-01',
          description: 'Desarrollo de Módulo Web Empresarial — Control de Inventario',
          unit: 'Servicio',
          quantity: 1,
          unitPriceUsd: 850,
          discountPercent: 0,
          taxRate: '16',
        },
        {
          id: 'li-2',
          catalogItemId: 'itm-3',
          code: 'SRV-CAP-03',
          description: 'Capacitación Técnica y Adiestramiento (6 horas)',
          unit: 'Hora',
          quantity: 6,
          unitPriceUsd: 45,
          discountPercent: 0,
          taxRate: '0',
        },
      ],
      'Pago recibido vía transferencia Banco Mercantil. Retención IVA 75% aplicada por Contribuyente Especial.'
    ),
    buildSampleInvoice(
      'inv-102',
      'FAC-000102',
      '00-0000102',
      6,
      'Emitida',
      clients[1],
      'USD',
      true,
      false,
      [
        {
          id: 'li-3',
          catalogItemId: 'itm-4',
          code: 'PRD-POS-10',
          description: 'Impresora Térmica Fiscal 80mm USB/LAN',
          unit: 'Unidad',
          quantity: 2,
          unitPriceUsd: 195,
          discountPercent: 5,
          taxRate: '16',
        },
        {
          id: 'li-4',
          catalogItemId: 'itm-7',
          code: 'PRD-MED-15',
          description: 'Insumo Papel Térmico 80x80mm (Caja x50)',
          unit: 'Caja',
          quantity: 3,
          unitPriceUsd: 48,
          discountPercent: 0,
          taxRate: '16',
        },
      ],
      'Incluye percepción de IGTF (3%) por pago en divisas.'
    ),
    buildSampleInvoice(
      'inv-103',
      'FAC-000103',
      '00-0000103',
      3,
      'Pagada',
      clients[3],
      'VES',
      false,
      false,
      [
        {
          id: 'li-5',
          catalogItemId: 'itm-5',
          code: 'PRD-UPS-11',
          description: 'UPS Respaldo Eléctrico 1500VA / 900W',
          unit: 'Unidad',
          quantity: 3,
          unitPriceUsd: 165,
          discountPercent: 0,
          taxRate: '16',
        },
        {
          id: 'li-6',
          catalogItemId: 'itm-6',
          code: 'PRD-RED-12',
          description: 'Router Empresarial Gigabit Dual-WAN',
          unit: 'Unidad',
          quantity: 1,
          unitPriceUsd: 210,
          discountPercent: 0,
          taxRate: '16',
        },
      ],
      'Equipos entregados con garantía de 12 meses.'
    ),
    buildSampleInvoice(
      'inv-104',
      'FAC-000104',
      '00-0000104',
      1,
      'Borrador',
      clients[2],
      'MIXTO',
      false,
      false,
      [
        {
          id: 'li-7',
          catalogItemId: 'itm-2',
          code: 'SRV-SOP-02',
          description: 'Soporte Técnico y Mantenimiento Mensual (Noviembre)',
          unit: 'Mes',
          quantity: 1,
          unitPriceUsd: 240,
          discountPercent: 0,
          taxRate: '16',
        },
      ],
      'Pendiente por confirmar modalidad de pago.'
    ),
  ];

  return { settings, clients, items, invoices };
}

function readLegacyCsvDatabase(): BillingDatabase | null {
  const hasCsv =
    fs.existsSync(LEGACY_CSV_PATHS.settings) &&
    fs.existsSync(LEGACY_CSV_PATHS.clients) &&
    fs.existsSync(LEGACY_CSV_PATHS.items) &&
    fs.existsSync(LEGACY_CSV_PATHS.invoices) &&
    fs.existsSync(LEGACY_CSV_PATHS.invoiceItems);

  if (!hasCsv) return null;

  try {
    const settingsRows = parseCsv(fs.readFileSync(LEGACY_CSV_PATHS.settings, 'utf-8'));
    const map = new Map<string, string>();
    for (const r of settingsRows) {
      if (r.key) map.set(r.key, r.value ?? '');
    }

    const settings: CompanySettings = {
      businessName: map.get('businessName') || '',
      tradeName: map.get('tradeName') || '',
      rif: map.get('rif') || '',
      fiscalAddress: map.get('fiscalAddress') || '',
      city: map.get('city') || '',
      state: map.get('state') || '',
      phone: map.get('phone') || '',
      email: map.get('email') || '',
      website: map.get('website') || '',
      invoicePrefix: map.get('invoicePrefix') || 'FAC',
      nextInvoiceNumber: Number(map.get('nextInvoiceNumber')) || 1,
      controlPrefix: map.get('controlPrefix') || '00',
      nextControlNumber: Number(map.get('nextControlNumber')) || 1,
      bcvRate: Number(map.get('bcvRate')) || 1,
      bcvUpdatedAt: map.get('bcvUpdatedAt') || new Date().toISOString().slice(0, 10),
      defaultIvaRate: Number(map.get('defaultIvaRate')) || 16,
      defaultIgtfRate: Number(map.get('defaultIgtfRate')) || 3,
      invoiceFooterNote: map.get('invoiceFooterNote') || '',
      bankDetails: map.get('bankDetails') || '',
      printerAuth: {
        printerName: map.get('printer_printerName') || DEFAULT_PRINTER_AUTH.printerName,
        printerLegalName:
          map.get('printer_printerLegalName') || DEFAULT_PRINTER_AUTH.printerLegalName,
        printerRif: map.get('printer_printerRif') || DEFAULT_PRINTER_AUTH.printerRif,
        printerAddress: map.get('printer_printerAddress') || DEFAULT_PRINTER_AUTH.printerAddress,
        providencia: map.get('printer_providencia') || DEFAULT_PRINTER_AUTH.providencia,
        authorizationCode:
          map.get('printer_authorizationCode') || DEFAULT_PRINTER_AUTH.authorizationCode,
        authorizationDateRegion:
          map.get('printer_authorizationDateRegion') ||
          DEFAULT_PRINTER_AUTH.authorizationDateRegion,
        printDate: map.get('printer_printDate') || DEFAULT_PRINTER_AUTH.printDate,
        printQuantity: map.get('printer_printQuantity') || DEFAULT_PRINTER_AUTH.printQuantity,
        controlRangeFrom:
          map.get('printer_controlRangeFrom') || DEFAULT_PRINTER_AUTH.controlRangeFrom,
        controlRangeTo: map.get('printer_controlRangeTo') || DEFAULT_PRINTER_AUTH.controlRangeTo,
      },
    };

    const clients: Client[] = parseCsv(fs.readFileSync(LEGACY_CSV_PATHS.clients, 'utf-8')).map(
      (r) => ({
        id: r.id,
        rifPrefix: (r.rifPrefix || 'J') as RifPrefix,
        rifNumber: r.rifNumber || '',
        rifFormatted: r.rifFormatted || '',
        taxpayerType: (r.taxpayerType || 'Persona Jurídica') as TaxpayerType,
        ivaCondition: (r.ivaCondition || 'Contribuyente Ordinario') as IvaCondition,
        retentionRate: Number(r.retentionRate) || 0,
        businessName: r.businessName || '',
        tradeName: r.tradeName || '',
        email: r.email || '',
        phone: r.phone || '',
        state: r.state || '',
        municipality: r.municipality || '',
        city: r.city || '',
        parish: r.parish || '',
        fiscalAddress: r.fiscalAddress || '',
        postalCode: r.postalCode || '',
        notes: r.notes || '',
        createdAt: r.createdAt || '',
        updatedAt: r.updatedAt || '',
      })
    );

    const items: CatalogItem[] = parseCsv(fs.readFileSync(LEGACY_CSV_PATHS.items, 'utf-8')).map(
      (r) => ({
        id: r.id,
        code: r.code || '',
        type: (r.type || 'Producto') as CatalogItemType,
        name: r.name || '',
        description: r.description || '',
        unit: r.unit || 'Unidad',
        priceUsd: Number(r.priceUsd) || 0,
        taxRate: (r.taxRate || '16') as TaxRateType,
        trackInventory: r.trackInventory === 'true',
        stock: Number(r.stock) || 0,
        active: r.active !== 'false',
        createdAt: r.createdAt || '',
        updatedAt: r.updatedAt || '',
      })
    );

    const itemRows = parseCsv(fs.readFileSync(LEGACY_CSV_PATHS.invoiceItems, 'utf-8'));
    const itemsByInvoice = new Map<string, InvoiceLineItem[]>();
    for (const r of itemRows) {
      const line: InvoiceLineItem = {
        id: r.id,
        catalogItemId: r.catalogItemId || undefined,
        code: r.code || '',
        description: r.description || '',
        unit: r.unit || 'Unidad',
        quantity: Number(r.quantity) || 0,
        unitPriceUsd: Number(r.unitPriceUsd) || 0,
        discountPercent: Number(r.discountPercent) || 0,
        taxRate: (r.taxRate || '16') as TaxRateType,
      };
      const arr = itemsByInvoice.get(r.invoiceId) || [];
      arr.push(line);
      itemsByInvoice.set(r.invoiceId, arr);
    }

    const invoices: Invoice[] = parseCsv(fs.readFileSync(LEGACY_CSV_PATHS.invoices, 'utf-8')).map(
      (r) => ({
        id: r.id,
        invoiceNumber: r.invoiceNumber || '',
        controlNumber: r.controlNumber || '',
        issueDate: r.issueDate || '',
        dueDate: r.dueDate || '',
        status: (r.status || 'Emitida') as InvoiceStatus,
        clientId: r.clientId || '',
        clientSnapshot: {
          rifFormatted: r.clientRif || '',
          businessName: r.clientBusinessName || '',
          tradeName: r.clientTradeName || '',
          ivaCondition: (r.clientIvaCondition || 'Contribuyente Ordinario') as IvaCondition,
          retentionRate: Number(r.clientRetentionRate) || 0,
          fiscalAddress: r.clientFiscalAddress || '',
          city: r.clientCity || '',
          municipality: r.clientMunicipality || '',
          state: r.clientState || '',
          postalCode: r.clientPostalCode || '',
          phone: r.clientPhone || '',
          email: r.clientEmail || '',
        },
        paymentCondition: (r.paymentCondition || 'Contado') as PaymentCondition,
        currencyMode: (r.currencyMode || 'VES') as CurrencyMode,
        bcvRate: Number(r.bcvRate) || 1,
        applyIgtf: r.applyIgtf === 'true',
        igtfAmountPaidUsd: Number(r.igtfAmountPaidUsd) || 0,
        applyRetention: r.applyRetention === 'true',
        shippingDetails: {
          reference: r.shipReference || '',
          vessel: r.shipVessel || '',
          line: r.shipLine || '',
          voyageDate: r.shipVoyageDate || '',
          origin: r.shipOrigin || '',
          shipper: r.shipShipper || '',
          destination: r.shipDestination || '',
          consignee: r.shipConsignee || '',
          packages: r.shipPackages || '',
          contents: r.shipContents || '',
        },
        items: itemsByInvoice.get(r.id) || [],
        totals: {
          exemptUsd: Number(r.exemptUsd) || 0,
          taxable16Usd: Number(r.taxable16Usd) || 0,
          taxable8Usd: Number(r.taxable8Usd) || 0,
          iva16Usd: Number(r.iva16Usd) || 0,
          iva8Usd: Number(r.iva8Usd) || 0,
          totalIvaUsd: Number(r.totalIvaUsd) || 0,
          subtotalUsd: Number(r.subtotalUsd) || 0,
          retentionIvaUsd: Number(r.retentionIvaUsd) || 0,
          igtfBaseUsd: Number(r.igtfBaseUsd) || 0,
          igtfUsd: Number(r.igtfUsd) || 0,
          totalUsd: Number(r.totalUsd) || 0,
          exemptVes: Number(r.exemptVes) || 0,
          taxable16Ves: Number(r.taxable16Ves) || 0,
          taxable8Ves: Number(r.taxable8Ves) || 0,
          iva16Ves: Number(r.iva16Ves) || 0,
          iva8Ves: Number(r.iva8Ves) || 0,
          totalIvaVes: Number(r.totalIvaVes) || 0,
          subtotalVes: Number(r.subtotalVes) || 0,
          retentionIvaVes: Number(r.retentionIvaVes) || 0,
          igtfBaseVes: Number(r.igtfBaseVes) || 0,
          igtfVes: Number(r.igtfVes) || 0,
          totalVes: Number(r.totalVes) || 0,
        },
        notes: r.notes || '',
        createdAt: r.createdAt || '',
        updatedAt: r.updatedAt || '',
      })
    );

    return { settings, clients, items, invoices };
  } catch {
    return null;
  }
}

let initialized = false;

export function ensureSqliteSeeded(): void {
  if (initialized) return;
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM settings').get() as { cnt: number };

  if (countRow.cnt === 0) {
    const initial = readLegacyCsvDatabase() || createSeedDatabase();
    const tx = db.transaction((data: BillingDatabase) => {
      saveSettingsSync(data.settings);
      for (const c of data.clients) {
        insertClientSync(c);
      }
      for (const item of data.items) {
        insertItemSync(item);
      }
      for (const inv of data.invoices) {
        insertInvoiceSync(inv);
      }
    });
    tx(initial);
  }

  initialized = true;
}

// --- Settings ---
function saveSettingsSync(settings: CompanySettings): void {
  const db = getDb();
  const printer = settings.printerAuth || DEFAULT_PRINTER_AUTH;
  const pairs: Array<[string, string]> = [
    ['businessName', settings.businessName],
    ['tradeName', settings.tradeName],
    ['rif', settings.rif],
    ['fiscalAddress', settings.fiscalAddress],
    ['city', settings.city],
    ['state', settings.state],
    ['phone', settings.phone],
    ['email', settings.email],
    ['website', settings.website || ''],
    ['invoicePrefix', settings.invoicePrefix],
    ['nextInvoiceNumber', String(settings.nextInvoiceNumber)],
    ['controlPrefix', settings.controlPrefix],
    ['nextControlNumber', String(settings.nextControlNumber)],
    ['bcvRate', String(settings.bcvRate)],
    ['bcvUpdatedAt', settings.bcvUpdatedAt],
    ['defaultIvaRate', String(settings.defaultIvaRate)],
    ['defaultIgtfRate', String(settings.defaultIgtfRate)],
    ['invoiceFooterNote', settings.invoiceFooterNote],
    ['bankDetails', settings.bankDetails],
    ['printer_printerName', printer.printerName],
    ['printer_printerLegalName', printer.printerLegalName],
    ['printer_printerRif', printer.printerRif],
    ['printer_printerAddress', printer.printerAddress],
    ['printer_providencia', printer.providencia],
    ['printer_authorizationCode', printer.authorizationCode],
    ['printer_authorizationDateRegion', printer.authorizationDateRegion],
    ['printer_printDate', printer.printDate],
    ['printer_printQuantity', printer.printQuantity],
    ['printer_controlRangeFrom', printer.controlRangeFrom],
    ['printer_controlRangeTo', printer.controlRangeTo],
  ];

  const stmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  for (const [k, v] of pairs) {
    stmt.run(k, v);
  }
}

export function getSettings(): CompanySettings {
  ensureSqliteSeeded();
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const map = new Map<string, string>();
  for (const r of rows) map.set(r.key, r.value);

  return {
    businessName: map.get('businessName') || '',
    tradeName: map.get('tradeName') || '',
    rif: map.get('rif') || '',
    fiscalAddress: map.get('fiscalAddress') || '',
    city: map.get('city') || '',
    state: map.get('state') || '',
    phone: map.get('phone') || '',
    email: map.get('email') || '',
    website: map.get('website') || '',
    invoicePrefix: map.get('invoicePrefix') || 'FAC',
    nextInvoiceNumber: Number(map.get('nextInvoiceNumber')) || 1,
    controlPrefix: map.get('controlPrefix') || '00',
    nextControlNumber: Number(map.get('nextControlNumber')) || 1,
    bcvRate: Number(map.get('bcvRate')) || 1,
    bcvUpdatedAt: map.get('bcvUpdatedAt') || new Date().toISOString().slice(0, 10),
    defaultIvaRate: Number(map.get('defaultIvaRate')) || 16,
    defaultIgtfRate: Number(map.get('defaultIgtfRate')) || 3,
    invoiceFooterNote: map.get('invoiceFooterNote') || '',
    bankDetails: map.get('bankDetails') || '',
    printerAuth: {
      printerName: map.get('printer_printerName') || DEFAULT_PRINTER_AUTH.printerName,
      printerLegalName:
        map.get('printer_printerLegalName') || DEFAULT_PRINTER_AUTH.printerLegalName,
      printerRif: map.get('printer_printerRif') || DEFAULT_PRINTER_AUTH.printerRif,
      printerAddress: map.get('printer_printerAddress') || DEFAULT_PRINTER_AUTH.printerAddress,
      providencia: map.get('printer_providencia') || DEFAULT_PRINTER_AUTH.providencia,
      authorizationCode:
        map.get('printer_authorizationCode') || DEFAULT_PRINTER_AUTH.authorizationCode,
      authorizationDateRegion:
        map.get('printer_authorizationDateRegion') || DEFAULT_PRINTER_AUTH.authorizationDateRegion,
      printDate: map.get('printer_printDate') || DEFAULT_PRINTER_AUTH.printDate,
      printQuantity: map.get('printer_printQuantity') || DEFAULT_PRINTER_AUTH.printQuantity,
      controlRangeFrom:
        map.get('printer_controlRangeFrom') || DEFAULT_PRINTER_AUTH.controlRangeFrom,
      controlRangeTo: map.get('printer_controlRangeTo') || DEFAULT_PRINTER_AUTH.controlRangeTo,
    },
  };
}

export function saveSettings(settings: CompanySettings): CompanySettings {
  ensureSqliteSeeded();
  const db = getDb();
  const tx = db.transaction((s: CompanySettings) => saveSettingsSync(s));
  tx(settings);
  return getSettings();
}

// --- Clients ---
interface ClientRow {
  id: string;
  rif_prefix: string;
  rif_number: string;
  rif_formatted: string;
  taxpayer_type: string;
  iva_condition: string;
  retention_rate: number;
  business_name: string;
  trade_name: string;
  email: string;
  phone: string;
  state: string;
  municipality: string;
  city: string;
  parish: string;
  fiscal_address: string;
  postal_code: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

function mapClientRow(r: ClientRow): Client {
  return {
    id: r.id,
    rifPrefix: r.rif_prefix as RifPrefix,
    rifNumber: r.rif_number,
    rifFormatted: r.rif_formatted,
    taxpayerType: r.taxpayer_type as TaxpayerType,
    ivaCondition: r.iva_condition as IvaCondition,
    retentionRate: Number(r.retention_rate) || 0,
    businessName: r.business_name,
    tradeName: r.trade_name,
    email: r.email,
    phone: r.phone,
    state: r.state,
    municipality: r.municipality,
    city: r.city,
    parish: r.parish,
    fiscalAddress: r.fiscal_address,
    postalCode: r.postal_code,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function insertClientSync(c: Client): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO clients (
      id, rif_prefix, rif_number, rif_formatted, taxpayer_type, iva_condition,
      retention_rate, business_name, trade_name, email, phone, state,
      municipality, city, parish, fiscal_address, postal_code, notes,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    c.id,
    c.rifPrefix,
    c.rifNumber,
    c.rifFormatted,
    c.taxpayerType,
    c.ivaCondition,
    c.retentionRate,
    c.businessName,
    c.tradeName || '',
    c.email,
    c.phone,
    c.state,
    c.municipality,
    c.city,
    c.parish,
    c.fiscalAddress,
    c.postalCode || '',
    c.notes || '',
    c.createdAt,
    c.updatedAt
  );
}

export function getClients(): Client[] {
  ensureSqliteSeeded();
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM clients ORDER BY created_at DESC')
    .all() as ClientRow[];
  return rows.map(mapClientRow);
}

export function getClientById(id: string): Client | null {
  ensureSqliteSeeded();
  const db = getDb();
  const row = db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as ClientRow | undefined;
  return row ? mapClientRow(row) : null;
}

export function findClientByRif(rifFormatted: string, excludeId?: string): Client | null {
  ensureSqliteSeeded();
  const db = getDb();
  const row = excludeId
    ? (db
        .prepare('SELECT * FROM clients WHERE LOWER(rif_formatted) = LOWER(?) AND id != ?')
        .get(rifFormatted, excludeId) as ClientRow | undefined)
    : (db
        .prepare('SELECT * FROM clients WHERE LOWER(rif_formatted) = LOWER(?)')
        .get(rifFormatted) as ClientRow | undefined);
  return row ? mapClientRow(row) : null;
}

export function createClient(client: Client): Client {
  ensureSqliteSeeded();
  insertClientSync(client);
  return client;
}

export function updateClient(client: Client): Client {
  ensureSqliteSeeded();
  const db = getDb();
  db.prepare(
    `UPDATE clients SET
      rif_prefix = ?, rif_number = ?, rif_formatted = ?, taxpayer_type = ?,
      iva_condition = ?, retention_rate = ?, business_name = ?, trade_name = ?,
      email = ?, phone = ?, state = ?, municipality = ?, city = ?, parish = ?,
      fiscal_address = ?, postal_code = ?, notes = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    client.rifPrefix,
    client.rifNumber,
    client.rifFormatted,
    client.taxpayerType,
    client.ivaCondition,
    client.retentionRate,
    client.businessName,
    client.tradeName || '',
    client.email,
    client.phone,
    client.state,
    client.municipality,
    client.city,
    client.parish,
    client.fiscalAddress,
    client.postalCode || '',
    client.notes || '',
    client.updatedAt,
    client.id
  );
  return client;
}

export function clientHasInvoices(clientId: string): boolean {
  ensureSqliteSeeded();
  const db = getDb();
  const row = db
    .prepare('SELECT 1 AS found FROM invoices WHERE client_id = ? LIMIT 1')
    .get(clientId);
  return Boolean(row);
}

export function deleteClient(id: string): void {
  ensureSqliteSeeded();
  const db = getDb();
  db.prepare('DELETE FROM clients WHERE id = ?').run(id);
}

// --- Catalog Items ---
interface CatalogItemRow {
  id: string;
  code: string;
  type: string;
  name: string;
  description: string;
  unit: string;
  price_usd: number;
  tax_rate: string;
  track_inventory: number;
  stock: number;
  active: number;
  created_at: string;
  updated_at: string;
}

function mapCatalogRow(r: CatalogItemRow): CatalogItem {
  return {
    id: r.id,
    code: r.code,
    type: r.type as CatalogItemType,
    name: r.name,
    description: r.description,
    unit: r.unit,
    priceUsd: Number(r.price_usd) || 0,
    taxRate: r.tax_rate as TaxRateType,
    trackInventory: Boolean(r.track_inventory),
    stock: Number(r.stock) || 0,
    active: Boolean(r.active),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function insertItemSync(item: CatalogItem): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO catalog_items (
      id, code, type, name, description, unit, price_usd, tax_rate,
      track_inventory, stock, active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    item.id,
    item.code,
    item.type,
    item.name,
    item.description,
    item.unit,
    item.priceUsd,
    item.taxRate,
    item.trackInventory ? 1 : 0,
    item.stock,
    item.active ? 1 : 0,
    item.createdAt,
    item.updatedAt
  );
}

export function getItems(): CatalogItem[] {
  ensureSqliteSeeded();
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM catalog_items ORDER BY created_at DESC')
    .all() as CatalogItemRow[];
  return rows.map(mapCatalogRow);
}

export function getItemById(id: string): CatalogItem | null {
  ensureSqliteSeeded();
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM catalog_items WHERE id = ?')
    .get(id) as CatalogItemRow | undefined;
  return row ? mapCatalogRow(row) : null;
}

export function createItem(item: CatalogItem): CatalogItem {
  ensureSqliteSeeded();
  insertItemSync(item);
  return item;
}

export function updateItem(item: CatalogItem): CatalogItem {
  ensureSqliteSeeded();
  const db = getDb();
  db.prepare(
    `UPDATE catalog_items SET
      code = ?, type = ?, name = ?, description = ?, unit = ?,
      price_usd = ?, tax_rate = ?, track_inventory = ?, stock = ?,
      active = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    item.code,
    item.type,
    item.name,
    item.description,
    item.unit,
    item.priceUsd,
    item.taxRate,
    item.trackInventory ? 1 : 0,
    item.stock,
    item.active ? 1 : 0,
    item.updatedAt,
    item.id
  );
  return item;
}

export function deleteItem(id: string): void {
  ensureSqliteSeeded();
  const db = getDb();
  db.prepare('DELETE FROM catalog_items WHERE id = ?').run(id);
}

// --- Invoices ---
interface InvoiceRow {
  id: string;
  invoice_number: string;
  control_number: string;
  issue_date: string;
  due_date: string;
  status: string;
  client_id: string;
  client_rif: string;
  client_business_name: string;
  client_trade_name: string;
  client_iva_condition: string;
  client_retention_rate: number;
  client_fiscal_address: string;
  client_city: string;
  client_municipality: string;
  client_state: string;
  client_postal_code: string;
  client_phone: string;
  client_email: string;
  payment_condition: string;
  currency_mode: string;
  bcv_rate: number;
  apply_igtf: number;
  igtf_amount_paid_usd: number;
  apply_retention: number;
  ship_reference: string;
  ship_vessel: string;
  ship_line: string;
  ship_voyage_date: string;
  ship_origin: string;
  ship_shipper: string;
  ship_destination: string;
  ship_consignee: string;
  ship_packages: string;
  ship_contents: string;
  exempt_usd: number;
  taxable16_usd: number;
  taxable8_usd: number;
  iva16_usd: number;
  iva8_usd: number;
  total_iva_usd: number;
  subtotal_usd: number;
  retention_iva_usd: number;
  igtf_base_usd: number;
  igtf_usd: number;
  total_usd: number;
  exempt_ves: number;
  taxable16_ves: number;
  taxable8_ves: number;
  iva16_ves: number;
  iva8_ves: number;
  total_iva_ves: number;
  subtotal_ves: number;
  retention_iva_ves: number;
  igtf_base_ves: number;
  igtf_ves: number;
  total_ves: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface InvoiceItemRow {
  id: string;
  invoice_id: string;
  sort_order: number;
  catalog_item_id: string;
  code: string;
  description: string;
  unit: string;
  quantity: number;
  unit_price_usd: number;
  discount_percent: number;
  tax_rate: string;
}

function mapInvoiceRow(r: InvoiceRow, lines: InvoiceLineItem[]): Invoice {
  return {
    id: r.id,
    invoiceNumber: r.invoice_number,
    controlNumber: r.control_number,
    issueDate: r.issue_date,
    dueDate: r.due_date,
    status: r.status as InvoiceStatus,
    clientId: r.client_id,
    clientSnapshot: {
      rifFormatted: r.client_rif,
      businessName: r.client_business_name,
      tradeName: r.client_trade_name,
      ivaCondition: r.client_iva_condition as IvaCondition,
      retentionRate: Number(r.client_retention_rate) || 0,
      fiscalAddress: r.client_fiscal_address,
      city: r.client_city,
      municipality: r.client_municipality,
      state: r.client_state,
      postalCode: r.client_postal_code,
      phone: r.client_phone,
      email: r.client_email,
    },
    paymentCondition: r.payment_condition as PaymentCondition,
    currencyMode: r.currency_mode as CurrencyMode,
    bcvRate: Number(r.bcv_rate) || 1,
    applyIgtf: Boolean(r.apply_igtf),
    igtfAmountPaidUsd: Number(r.igtf_amount_paid_usd) || 0,
    applyRetention: Boolean(r.apply_retention),
    shippingDetails: {
      reference: r.ship_reference,
      vessel: r.ship_vessel,
      line: r.ship_line,
      voyageDate: r.ship_voyage_date,
      origin: r.ship_origin,
      shipper: r.ship_shipper,
      destination: r.ship_destination,
      consignee: r.ship_consignee,
      packages: r.ship_packages,
      contents: r.ship_contents,
    },
    items: lines,
    totals: {
      exemptUsd: Number(r.exempt_usd) || 0,
      taxable16Usd: Number(r.taxable16_usd) || 0,
      taxable8Usd: Number(r.taxable8_usd) || 0,
      iva16Usd: Number(r.iva16_usd) || 0,
      iva8Usd: Number(r.iva8_usd) || 0,
      totalIvaUsd: Number(r.total_iva_usd) || 0,
      subtotalUsd: Number(r.subtotal_usd) || 0,
      retentionIvaUsd: Number(r.retention_iva_usd) || 0,
      igtfBaseUsd: Number(r.igtf_base_usd) || 0,
      igtfUsd: Number(r.igtf_usd) || 0,
      totalUsd: Number(r.total_usd) || 0,
      exemptVes: Number(r.exempt_ves) || 0,
      taxable16Ves: Number(r.taxable16_ves) || 0,
      taxable8Ves: Number(r.taxable8_ves) || 0,
      iva16Ves: Number(r.iva16_ves) || 0,
      iva8Ves: Number(r.iva8_ves) || 0,
      totalIvaVes: Number(r.total_iva_ves) || 0,
      subtotalVes: Number(r.subtotal_ves) || 0,
      retentionIvaVes: Number(r.retention_iva_ves) || 0,
      igtfBaseVes: Number(r.igtf_base_ves) || 0,
      igtfVes: Number(r.igtf_ves) || 0,
      totalVes: Number(r.total_ves) || 0,
    },
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function insertInvoiceSync(inv: Invoice): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO invoices (
      id, invoice_number, control_number, issue_date, due_date, status,
      client_id, client_rif, client_business_name, client_trade_name,
      client_iva_condition, client_retention_rate, client_fiscal_address,
      client_city, client_municipality, client_state, client_postal_code,
      client_phone, client_email, payment_condition, currency_mode, bcv_rate,
      apply_igtf, igtf_amount_paid_usd, apply_retention,
      ship_reference, ship_vessel, ship_line, ship_voyage_date, ship_origin,
      ship_shipper, ship_destination, ship_consignee, ship_packages, ship_contents,
      exempt_usd, taxable16_usd, taxable8_usd, iva16_usd, iva8_usd,
      total_iva_usd, subtotal_usd, retention_iva_usd, igtf_base_usd, igtf_usd, total_usd,
      exempt_ves, taxable16_ves, taxable8_ves, iva16_ves, iva8_ves,
      total_iva_ves, subtotal_ves, retention_iva_ves, igtf_base_ves, igtf_ves, total_ves,
      notes, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )`
  ).run(
    inv.id,
    inv.invoiceNumber,
    inv.controlNumber,
    inv.issueDate,
    inv.dueDate,
    inv.status,
    inv.clientId,
    inv.clientSnapshot.rifFormatted,
    inv.clientSnapshot.businessName,
    inv.clientSnapshot.tradeName || '',
    inv.clientSnapshot.ivaCondition,
    inv.clientSnapshot.retentionRate,
    inv.clientSnapshot.fiscalAddress,
    inv.clientSnapshot.city,
    inv.clientSnapshot.municipality,
    inv.clientSnapshot.state,
    inv.clientSnapshot.postalCode || '',
    inv.clientSnapshot.phone,
    inv.clientSnapshot.email,
    inv.paymentCondition,
    inv.currencyMode,
    inv.bcvRate,
    inv.applyIgtf ? 1 : 0,
    inv.igtfAmountPaidUsd,
    inv.applyRetention ? 1 : 0,
    inv.shippingDetails?.reference || '',
    inv.shippingDetails?.vessel || '',
    inv.shippingDetails?.line || '',
    inv.shippingDetails?.voyageDate || '',
    inv.shippingDetails?.origin || '',
    inv.shippingDetails?.shipper || '',
    inv.shippingDetails?.destination || '',
    inv.shippingDetails?.consignee || '',
    inv.shippingDetails?.packages || '',
    inv.shippingDetails?.contents || '',
    inv.totals.exemptUsd,
    inv.totals.taxable16Usd,
    inv.totals.taxable8Usd,
    inv.totals.iva16Usd,
    inv.totals.iva8Usd,
    inv.totals.totalIvaUsd,
    inv.totals.subtotalUsd,
    inv.totals.retentionIvaUsd,
    inv.totals.igtfBaseUsd,
    inv.totals.igtfUsd,
    inv.totals.totalUsd,
    inv.totals.exemptVes,
    inv.totals.taxable16Ves,
    inv.totals.taxable8Ves,
    inv.totals.iva16Ves,
    inv.totals.iva8Ves,
    inv.totals.totalIvaVes,
    inv.totals.subtotalVes,
    inv.totals.retentionIvaVes,
    inv.totals.igtfBaseVes,
    inv.totals.igtfVes,
    inv.totals.totalVes,
    inv.notes || '',
    inv.createdAt,
    inv.updatedAt
  );

  const lineStmt = db.prepare(
    `INSERT INTO invoice_items (
      id, invoice_id, sort_order, catalog_item_id, code, description,
      unit, quantity, unit_price_usd, discount_percent, tax_rate
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  inv.items.forEach((line, idx) => {
    lineStmt.run(
      line.id,
      inv.id,
      idx,
      line.catalogItemId || '',
      line.code,
      line.description,
      line.unit,
      line.quantity,
      line.unitPriceUsd,
      line.discountPercent || 0,
      line.taxRate
    );
  });
}

export function getInvoices(): Invoice[] {
  ensureSqliteSeeded();
  const db = getDb();
  const invRows = db
    .prepare('SELECT * FROM invoices ORDER BY created_at DESC')
    .all() as InvoiceRow[];
  const lineRows = db
    .prepare('SELECT * FROM invoice_items ORDER BY sort_order ASC')
    .all() as InvoiceItemRow[];

  const linesByInvoice = new Map<string, InvoiceLineItem[]>();
  for (const r of lineRows) {
    const line: InvoiceLineItem = {
      id: r.id,
      catalogItemId: r.catalog_item_id || undefined,
      code: r.code,
      description: r.description,
      unit: r.unit,
      quantity: Number(r.quantity) || 0,
      unitPriceUsd: Number(r.unit_price_usd) || 0,
      discountPercent: Number(r.discount_percent) || 0,
      taxRate: r.tax_rate as TaxRateType,
    };
    const arr = linesByInvoice.get(r.invoice_id) || [];
    arr.push(line);
    linesByInvoice.set(r.invoice_id, arr);
  }

  return invRows.map((r) => mapInvoiceRow(r, linesByInvoice.get(r.id) || []));
}

export function getInvoiceById(id: string): Invoice | null {
  ensureSqliteSeeded();
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM invoices WHERE id = ?')
    .get(id) as InvoiceRow | undefined;
  if (!row) return null;

  const lineRows = db
    .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC')
    .all(id) as InvoiceItemRow[];

  const lines: InvoiceLineItem[] = lineRows.map((r) => ({
    id: r.id,
    catalogItemId: r.catalog_item_id || undefined,
    code: r.code,
    description: r.description,
    unit: r.unit,
    quantity: Number(r.quantity) || 0,
    unitPriceUsd: Number(r.unit_price_usd) || 0,
    discountPercent: Number(r.discount_percent) || 0,
    taxRate: r.tax_rate as TaxRateType,
  }));

  return mapInvoiceRow(row, lines);
}

export function createInvoice(
  inv: Invoice,
  options: { incrementInvoiceSeq: boolean; incrementControlSeq: boolean }
): Invoice {
  ensureSqliteSeeded();
  const db = getDb();

  const tx = db.transaction(() => {
    insertInvoiceSync(inv);

    if (options.incrementInvoiceSeq) {
      db.prepare(
        "UPDATE settings SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'nextInvoiceNumber'"
      ).run();
    }
    if (options.incrementControlSeq) {
      db.prepare(
        "UPDATE settings SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'nextControlNumber'"
      ).run();
    }

    if (inv.status !== 'Borrador' && inv.status !== 'Anulada') {
      const deductStmt = db.prepare(
        'UPDATE catalog_items SET stock = MAX(0, stock - ?), updated_at = ? WHERE id = ? AND track_inventory = 1'
      );
      for (const line of inv.items) {
        if (line.catalogItemId) {
          deductStmt.run(line.quantity, inv.updatedAt, line.catalogItemId);
        }
      }
    }
  });

  tx();
  return inv;
}

export function updateInvoice(inv: Invoice): Invoice {
  ensureSqliteSeeded();
  const db = getDb();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE invoices SET
        invoice_number = ?, control_number = ?, issue_date = ?, due_date = ?, status = ?,
        client_id = ?, client_rif = ?, client_business_name = ?, client_trade_name = ?,
        client_iva_condition = ?, client_retention_rate = ?, client_fiscal_address = ?,
        client_city = ?, client_municipality = ?, client_state = ?, client_postal_code = ?,
        client_phone = ?, client_email = ?, payment_condition = ?, currency_mode = ?, bcv_rate = ?,
        apply_igtf = ?, igtf_amount_paid_usd = ?, apply_retention = ?,
        ship_reference = ?, ship_vessel = ?, ship_line = ?, ship_voyage_date = ?, ship_origin = ?,
        ship_shipper = ?, ship_destination = ?, ship_consignee = ?, ship_packages = ?, ship_contents = ?,
        exempt_usd = ?, taxable16_usd = ?, taxable8_usd = ?, iva16_usd = ?, iva8_usd = ?,
        total_iva_usd = ?, subtotal_usd = ?, retention_iva_usd = ?, igtf_base_usd = ?, igtf_usd = ?, total_usd = ?,
        exempt_ves = ?, taxable16_ves = ?, taxable8_ves = ?, iva16_ves = ?, iva8_ves = ?,
        total_iva_ves = ?, subtotal_ves = ?, retention_iva_ves = ?, igtf_base_ves = ?, igtf_ves = ?, total_ves = ?,
        notes = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      inv.invoiceNumber,
      inv.controlNumber,
      inv.issueDate,
      inv.dueDate,
      inv.status,
      inv.clientId,
      inv.clientSnapshot.rifFormatted,
      inv.clientSnapshot.businessName,
      inv.clientSnapshot.tradeName || '',
      inv.clientSnapshot.ivaCondition,
      inv.clientSnapshot.retentionRate,
      inv.clientSnapshot.fiscalAddress,
      inv.clientSnapshot.city,
      inv.clientSnapshot.municipality,
      inv.clientSnapshot.state,
      inv.clientSnapshot.postalCode || '',
      inv.clientSnapshot.phone,
      inv.clientSnapshot.email,
      inv.paymentCondition,
      inv.currencyMode,
      inv.bcvRate,
      inv.applyIgtf ? 1 : 0,
      inv.igtfAmountPaidUsd,
      inv.applyRetention ? 1 : 0,
      inv.shippingDetails?.reference || '',
      inv.shippingDetails?.vessel || '',
      inv.shippingDetails?.line || '',
      inv.shippingDetails?.voyageDate || '',
      inv.shippingDetails?.origin || '',
      inv.shippingDetails?.shipper || '',
      inv.shippingDetails?.destination || '',
      inv.shippingDetails?.consignee || '',
      inv.shippingDetails?.packages || '',
      inv.shippingDetails?.contents || '',
      inv.totals.exemptUsd,
      inv.totals.taxable16Usd,
      inv.totals.taxable8Usd,
      inv.totals.iva16Usd,
      inv.totals.iva8Usd,
      inv.totals.totalIvaUsd,
      inv.totals.subtotalUsd,
      inv.totals.retentionIvaUsd,
      inv.totals.igtfBaseUsd,
      inv.totals.igtfUsd,
      inv.totals.totalUsd,
      inv.totals.exemptVes,
      inv.totals.taxable16Ves,
      inv.totals.taxable8Ves,
      inv.totals.iva16Ves,
      inv.totals.iva8Ves,
      inv.totals.totalIvaVes,
      inv.totals.subtotalVes,
      inv.totals.retentionIvaVes,
      inv.totals.igtfBaseVes,
      inv.totals.igtfVes,
      inv.totals.totalVes,
      inv.notes || '',
      inv.updatedAt,
      inv.id
    );

    db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(inv.id);

    const lineStmt = db.prepare(
      `INSERT INTO invoice_items (
        id, invoice_id, sort_order, catalog_item_id, code, description,
        unit, quantity, unit_price_usd, discount_percent, tax_rate
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    inv.items.forEach((line, idx) => {
      lineStmt.run(
        line.id,
        inv.id,
        idx,
        line.catalogItemId || '',
        line.code,
        line.description,
        line.unit,
        line.quantity,
        line.unitPriceUsd,
        line.discountPercent || 0,
        line.taxRate
      );
    });
  });

  tx();
  return inv;
}

export function updateInvoiceStatus(id: string, status: InvoiceStatus): Invoice | null {
  ensureSqliteSeeded();
  const db = getDb();
  const updatedAt = new Date().toISOString();
  const info = db
    .prepare('UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?')
    .run(status, updatedAt, id);
  if (info.changes === 0) return null;
  return getInvoiceById(id);
}

export function deleteInvoice(id: string): void {
  ensureSqliteSeeded();
  const db = getDb();
  db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
}

// --- Dynamic CSV Export from SQLite ---
export function exportEntityCsv(
  entity: string
): { filename: string; content: string } | null {
  ensureSqliteSeeded();

  if (entity === 'clientes') {
    const clients = getClients();
    const headers = [
      'id',
      'rifPrefix',
      'rifNumber',
      'rifFormatted',
      'taxpayerType',
      'ivaCondition',
      'retentionRate',
      'businessName',
      'tradeName',
      'email',
      'phone',
      'state',
      'municipality',
      'city',
      'parish',
      'fiscalAddress',
      'postalCode',
      'notes',
      'createdAt',
      'updatedAt',
    ];
    return {
      filename: 'clientes.csv',
      content: serializeCsv(
        headers,
        clients.map((c) => ({ ...c }))
      ),
    };
  }

  if (entity === 'productos') {
    const items = getItems();
    const headers = [
      'id',
      'code',
      'type',
      'name',
      'description',
      'unit',
      'priceUsd',
      'taxRate',
      'trackInventory',
      'stock',
      'active',
      'createdAt',
      'updatedAt',
    ];
    return {
      filename: 'productos.csv',
      content: serializeCsv(
        headers,
        items.map((i) => ({ ...i }))
      ),
    };
  }

  if (entity === 'facturas') {
    const invoices = getInvoices();
    const headers = [
      'id',
      'invoiceNumber',
      'controlNumber',
      'issueDate',
      'dueDate',
      'status',
      'clientId',
      'clientRif',
      'clientBusinessName',
      'paymentCondition',
      'currencyMode',
      'bcvRate',
      'subtotalUsd',
      'totalIvaUsd',
      'retentionIvaUsd',
      'igtfUsd',
      'totalUsd',
      'subtotalVes',
      'totalIvaVes',
      'totalVes',
      'notes',
    ];
    return {
      filename: 'facturas.csv',
      content: serializeCsv(
        headers,
        invoices.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          controlNumber: inv.controlNumber,
          issueDate: inv.issueDate,
          dueDate: inv.dueDate,
          status: inv.status,
          clientId: inv.clientId,
          clientRif: inv.clientSnapshot.rifFormatted,
          clientBusinessName: inv.clientSnapshot.businessName,
          paymentCondition: inv.paymentCondition,
          currencyMode: inv.currencyMode,
          bcvRate: inv.bcvRate,
          subtotalUsd: inv.totals.subtotalUsd,
          totalIvaUsd: inv.totals.totalIvaUsd,
          retentionIvaUsd: inv.totals.retentionIvaUsd,
          igtfUsd: inv.totals.igtfUsd,
          totalUsd: inv.totals.totalUsd,
          subtotalVes: inv.totals.subtotalVes,
          totalIvaVes: inv.totals.totalIvaVes,
          totalVes: inv.totals.totalVes,
          notes: inv.notes || '',
        }))
      ),
    };
  }

  return null;
}
