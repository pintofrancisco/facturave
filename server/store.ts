import fs from 'node:fs/promises';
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

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LEGACY_JSON_PATH = path.join(DATA_DIR, 'billing-db.json');

export const CSV_PATHS = {
  settings: path.join(DATA_DIR, 'configuracion.csv'),
  clients: path.join(DATA_DIR, 'clientes.csv'),
  items: path.join(DATA_DIR, 'productos.csv'),
  invoices: path.join(DATA_DIR, 'facturas.csv'),
  invoiceItems: path.join(DATA_DIR, 'factura_items.csv'),
} as const;

const CLIENT_HEADERS = [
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

const ITEM_HEADERS = [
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

const INVOICE_HEADERS = [
  'id',
  'invoiceNumber',
  'controlNumber',
  'issueDate',
  'dueDate',
  'status',
  'clientId',
  'clientRif',
  'clientBusinessName',
  'clientTradeName',
  'clientIvaCondition',
  'clientRetentionRate',
  'clientFiscalAddress',
  'clientCity',
  'clientMunicipality',
  'clientState',
  'clientPostalCode',
  'clientPhone',
  'clientEmail',
  'paymentCondition',
  'currencyMode',
  'bcvRate',
  'applyIgtf',
  'igtfAmountPaidUsd',
  'applyRetention',
  'shipReference',
  'shipVessel',
  'shipLine',
  'shipVoyageDate',
  'shipOrigin',
  'shipShipper',
  'shipDestination',
  'shipConsignee',
  'shipPackages',
  'shipContents',
  'exemptUsd',
  'taxable16Usd',
  'taxable8Usd',
  'iva16Usd',
  'iva8Usd',
  'totalIvaUsd',
  'subtotalUsd',
  'retentionIvaUsd',
  'igtfBaseUsd',
  'igtfUsd',
  'totalUsd',
  'exemptVes',
  'taxable16Ves',
  'taxable8Ves',
  'iva16Ves',
  'iva8Ves',
  'totalIvaVes',
  'subtotalVes',
  'retentionIvaVes',
  'igtfBaseVes',
  'igtfVes',
  'totalVes',
  'notes',
  'createdAt',
  'updatedAt',
];

const INVOICE_ITEM_HEADERS = [
  'id',
  'invoiceId',
  'catalogItemId',
  'code',
  'description',
  'unit',
  'quantity',
  'unitPriceUsd',
  'discountPercent',
  'taxRate',
];

const SETTINGS_HEADERS = ['key', 'value'];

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
    fiscalAddress: 'Av. Francisco de Miranda, Torre Empresarial Parque Cristal, Piso 8, Ofic. 8-B, Urb. Los Palos Grandes',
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
      description: 'Jornada de formación presencial/remota para personal administrativo (Exento Art. 19 LIVA)',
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

async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  const tempPath = `${filePath}.${Date.now()}.tmp`;
  await fs.writeFile(tempPath, content, 'utf-8');
  await fs.rename(tempPath, filePath);
}

function serializeSettingsCsv(settings: CompanySettings): string {
  const printer = settings.printerAuth || DEFAULT_PRINTER_AUTH;
  const rows: Record<string, unknown>[] = [
    { key: 'businessName', value: settings.businessName },
    { key: 'tradeName', value: settings.tradeName },
    { key: 'rif', value: settings.rif },
    { key: 'fiscalAddress', value: settings.fiscalAddress },
    { key: 'city', value: settings.city },
    { key: 'state', value: settings.state },
    { key: 'phone', value: settings.phone },
    { key: 'email', value: settings.email },
    { key: 'website', value: settings.website || '' },
    { key: 'invoicePrefix', value: settings.invoicePrefix },
    { key: 'nextInvoiceNumber', value: settings.nextInvoiceNumber },
    { key: 'controlPrefix', value: settings.controlPrefix },
    { key: 'nextControlNumber', value: settings.nextControlNumber },
    { key: 'bcvRate', value: settings.bcvRate },
    { key: 'bcvUpdatedAt', value: settings.bcvUpdatedAt },
    { key: 'defaultIvaRate', value: settings.defaultIvaRate },
    { key: 'defaultIgtfRate', value: settings.defaultIgtfRate },
    { key: 'invoiceFooterNote', value: settings.invoiceFooterNote },
    { key: 'bankDetails', value: settings.bankDetails },
    { key: 'printer_printerName', value: printer.printerName },
    { key: 'printer_printerLegalName', value: printer.printerLegalName },
    { key: 'printer_printerRif', value: printer.printerRif },
    { key: 'printer_printerAddress', value: printer.printerAddress },
    { key: 'printer_providencia', value: printer.providencia },
    { key: 'printer_authorizationCode', value: printer.authorizationCode },
    { key: 'printer_authorizationDateRegion', value: printer.authorizationDateRegion },
    { key: 'printer_printDate', value: printer.printDate },
    { key: 'printer_printQuantity', value: printer.printQuantity },
    { key: 'printer_controlRangeFrom', value: printer.controlRangeFrom },
    { key: 'printer_controlRangeTo', value: printer.controlRangeTo },
  ];
  return serializeCsv(SETTINGS_HEADERS, rows);
}

function parseSettingsCsv(csvText: string): CompanySettings {
  const rows = parseCsv(csvText);
  const map = new Map<string, string>();
  for (const r of rows) {
    if (r.key) map.set(r.key, r.value ?? '');
  }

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
      printerLegalName: map.get('printer_printerLegalName') || DEFAULT_PRINTER_AUTH.printerLegalName,
      printerRif: map.get('printer_printerRif') || DEFAULT_PRINTER_AUTH.printerRif,
      printerAddress: map.get('printer_printerAddress') || DEFAULT_PRINTER_AUTH.printerAddress,
      providencia: map.get('printer_providencia') || DEFAULT_PRINTER_AUTH.providencia,
      authorizationCode: map.get('printer_authorizationCode') || DEFAULT_PRINTER_AUTH.authorizationCode,
      authorizationDateRegion:
        map.get('printer_authorizationDateRegion') || DEFAULT_PRINTER_AUTH.authorizationDateRegion,
      printDate: map.get('printer_printDate') || DEFAULT_PRINTER_AUTH.printDate,
      printQuantity: map.get('printer_printQuantity') || DEFAULT_PRINTER_AUTH.printQuantity,
      controlRangeFrom: map.get('printer_controlRangeFrom') || DEFAULT_PRINTER_AUTH.controlRangeFrom,
      controlRangeTo: map.get('printer_controlRangeTo') || DEFAULT_PRINTER_AUTH.controlRangeTo,
    },
  };
}

function serializeClientsCsv(clients: Client[]): string {
  return serializeCsv(
    CLIENT_HEADERS,
    clients.map((c) => ({
      id: c.id,
      rifPrefix: c.rifPrefix,
      rifNumber: c.rifNumber,
      rifFormatted: c.rifFormatted,
      taxpayerType: c.taxpayerType,
      ivaCondition: c.ivaCondition,
      retentionRate: c.retentionRate,
      businessName: c.businessName,
      tradeName: c.tradeName || '',
      email: c.email,
      phone: c.phone,
      state: c.state,
      municipality: c.municipality,
      city: c.city,
      parish: c.parish,
      fiscalAddress: c.fiscalAddress,
      postalCode: c.postalCode || '',
      notes: c.notes || '',
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }))
  );
}

function parseClientsCsv(csvText: string): Client[] {
  return parseCsv(csvText).map((r) => ({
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
  }));
}

function serializeItemsCsv(items: CatalogItem[]): string {
  return serializeCsv(
    ITEM_HEADERS,
    items.map((i) => ({
      id: i.id,
      code: i.code,
      type: i.type,
      name: i.name,
      description: i.description,
      unit: i.unit,
      priceUsd: i.priceUsd,
      taxRate: i.taxRate,
      trackInventory: i.trackInventory ? 'true' : 'false',
      stock: i.stock,
      active: i.active ? 'true' : 'false',
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
    }))
  );
}

function parseItemsCsv(csvText: string): CatalogItem[] {
  return parseCsv(csvText).map((r) => ({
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
  }));
}

function serializeInvoicesCsv(invoices: Invoice[]): { invoicesCsv: string; itemsCsv: string } {
  const invoiceRows: Record<string, unknown>[] = [];
  const lineRows: Record<string, unknown>[] = [];

  for (const inv of invoices) {
    invoiceRows.push({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      controlNumber: inv.controlNumber,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      status: inv.status,
      clientId: inv.clientId,
      clientRif: inv.clientSnapshot.rifFormatted,
      clientBusinessName: inv.clientSnapshot.businessName,
      clientTradeName: inv.clientSnapshot.tradeName || '',
      clientIvaCondition: inv.clientSnapshot.ivaCondition,
      clientRetentionRate: inv.clientSnapshot.retentionRate,
      clientFiscalAddress: inv.clientSnapshot.fiscalAddress,
      clientCity: inv.clientSnapshot.city,
      clientMunicipality: inv.clientSnapshot.municipality,
      clientState: inv.clientSnapshot.state,
      clientPostalCode: inv.clientSnapshot.postalCode || '',
      clientPhone: inv.clientSnapshot.phone,
      clientEmail: inv.clientSnapshot.email,
      paymentCondition: inv.paymentCondition,
      currencyMode: inv.currencyMode,
      bcvRate: inv.bcvRate,
      applyIgtf: inv.applyIgtf ? 'true' : 'false',
      igtfAmountPaidUsd: inv.igtfAmountPaidUsd,
      applyRetention: inv.applyRetention ? 'true' : 'false',
      shipReference: inv.shippingDetails?.reference || '',
      shipVessel: inv.shippingDetails?.vessel || '',
      shipLine: inv.shippingDetails?.line || '',
      shipVoyageDate: inv.shippingDetails?.voyageDate || '',
      shipOrigin: inv.shippingDetails?.origin || '',
      shipShipper: inv.shippingDetails?.shipper || '',
      shipDestination: inv.shippingDetails?.destination || '',
      shipConsignee: inv.shippingDetails?.consignee || '',
      shipPackages: inv.shippingDetails?.packages || '',
      shipContents: inv.shippingDetails?.contents || '',
      exemptUsd: inv.totals.exemptUsd,
      taxable16Usd: inv.totals.taxable16Usd,
      taxable8Usd: inv.totals.taxable8Usd,
      iva16Usd: inv.totals.iva16Usd,
      iva8Usd: inv.totals.iva8Usd,
      totalIvaUsd: inv.totals.totalIvaUsd,
      subtotalUsd: inv.totals.subtotalUsd,
      retentionIvaUsd: inv.totals.retentionIvaUsd,
      igtfBaseUsd: inv.totals.igtfBaseUsd,
      igtfUsd: inv.totals.igtfUsd,
      totalUsd: inv.totals.totalUsd,
      exemptVes: inv.totals.exemptVes,
      taxable16Ves: inv.totals.taxable16Ves,
      taxable8Ves: inv.totals.taxable8Ves,
      iva16Ves: inv.totals.iva16Ves,
      iva8Ves: inv.totals.iva8Ves,
      totalIvaVes: inv.totals.totalIvaVes,
      subtotalVes: inv.totals.subtotalVes,
      retentionIvaVes: inv.totals.retentionIvaVes,
      igtfBaseVes: inv.totals.igtfBaseVes,
      igtfVes: inv.totals.igtfVes,
      totalVes: inv.totals.totalVes,
      notes: inv.notes || '',
      createdAt: inv.createdAt,
      updatedAt: inv.updatedAt,
    });

    for (const line of inv.items) {
      lineRows.push({
        id: line.id,
        invoiceId: inv.id,
        catalogItemId: line.catalogItemId || '',
        code: line.code,
        description: line.description,
        unit: line.unit,
        quantity: line.quantity,
        unitPriceUsd: line.unitPriceUsd,
        discountPercent: line.discountPercent,
        taxRate: line.taxRate,
      });
    }
  }

  return {
    invoicesCsv: serializeCsv(INVOICE_HEADERS, invoiceRows),
    itemsCsv: serializeCsv(INVOICE_ITEM_HEADERS, lineRows),
  };
}

function parseInvoicesCsv(invoicesText: string, invoiceItemsText: string): Invoice[] {
  const itemRows = parseCsv(invoiceItemsText);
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

  return parseCsv(invoicesText).map((r) => ({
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
  }));
}

let cachedDb: BillingDatabase | null = null;

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function loadDatabase(): Promise<BillingDatabase> {
  if (cachedDb) return cachedDb;
  await fs.mkdir(DATA_DIR, { recursive: true });

  const csvReady =
    (await fileExists(CSV_PATHS.settings)) &&
    (await fileExists(CSV_PATHS.clients)) &&
    (await fileExists(CSV_PATHS.items)) &&
    (await fileExists(CSV_PATHS.invoices)) &&
    (await fileExists(CSV_PATHS.invoiceItems));

  if (csvReady) {
    const [settingsText, clientsText, itemsText, invoicesText, invoiceItemsText] =
      await Promise.all([
        fs.readFile(CSV_PATHS.settings, 'utf-8'),
        fs.readFile(CSV_PATHS.clients, 'utf-8'),
        fs.readFile(CSV_PATHS.items, 'utf-8'),
        fs.readFile(CSV_PATHS.invoices, 'utf-8'),
        fs.readFile(CSV_PATHS.invoiceItems, 'utf-8'),
      ]);

    cachedDb = {
      settings: parseSettingsCsv(settingsText),
      clients: parseClientsCsv(clientsText),
      items: parseItemsCsv(itemsText),
      invoices: parseInvoicesCsv(invoicesText, invoiceItemsText),
    };
    return cachedDb;
  }

  // Migrate from legacy JSON if present, otherwise seed fresh data into CSV files
  let initialDb: BillingDatabase;
  if (await fileExists(LEGACY_JSON_PATH)) {
    const raw = await fs.readFile(LEGACY_JSON_PATH, 'utf-8');
    initialDb = JSON.parse(raw) as BillingDatabase;
    if (!initialDb.settings.printerAuth) {
      initialDb.settings.printerAuth = { ...DEFAULT_PRINTER_AUTH };
    }
    await saveDatabase(initialDb);
    await fs.unlink(LEGACY_JSON_PATH).catch(() => {});
  } else {
    initialDb = createSeedDatabase();
    await saveDatabase(initialDb);
  }

  return initialDb;
}

export async function saveDatabase(db: BillingDatabase): Promise<void> {
  cachedDb = db;
  await fs.mkdir(DATA_DIR, { recursive: true });

  const settingsCsv = serializeSettingsCsv(db.settings);
  const clientsCsv = serializeClientsCsv(db.clients);
  const itemsCsv = serializeItemsCsv(db.items);
  const { invoicesCsv, itemsCsv: invoiceItemsCsv } = serializeInvoicesCsv(db.invoices);

  await Promise.all([
    atomicWriteFile(CSV_PATHS.settings, settingsCsv),
    atomicWriteFile(CSV_PATHS.clients, clientsCsv),
    atomicWriteFile(CSV_PATHS.items, itemsCsv),
    atomicWriteFile(CSV_PATHS.invoices, invoicesCsv),
    atomicWriteFile(CSV_PATHS.invoiceItems, invoiceItemsCsv),
  ]);
}
