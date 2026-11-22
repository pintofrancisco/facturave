export type RifPrefix = 'V' | 'E' | 'J' | 'G' | 'P' | 'C';

export type TaxpayerType =
  | 'Persona Natural'
  | 'Persona Jurídica'
  | 'Ente Gubernamental'
  | 'Extranjero';

export type IvaCondition =
  | 'Contribuyente Ordinario'
  | 'Contribuyente Especial'
  | 'Contribuyente Formal / Exento';

export interface Client {
  id: string;
  rifPrefix: RifPrefix;
  rifNumber: string; // e.g., "40123456-7" or "18452910"
  rifFormatted: string; // e.g., "J-40123456-7"
  taxpayerType: TaxpayerType;
  ivaCondition: IvaCondition;
  retentionRate: number; // 0, 75, or 100 (for Contribuyente Especial)
  businessName: string; // Razón Social o Nombre Completo
  tradeName?: string; // Nombre Comercial
  email: string;
  phone: string;
  state: string; // Estado de Venezuela
  municipality: string; // Municipio
  city: string; // Ciudad
  parish: string; // Parroquia / Sector
  fiscalAddress: string; // Dirección Fiscal Exacta
  postalCode?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type CatalogItemType = 'Producto' | 'Servicio';
export type TaxRateType = '16' | '8' | '0'; // 16% IVA General, 8% Alícuota Reducida, 0% Exento (E)

export interface CatalogItem {
  id: string;
  code: string; // SKU / Código
  type: CatalogItemType;
  name: string;
  description: string;
  unit: string; // Unidad, Hora, Servicio, Caja, Kg, Mes
  priceUsd: number;
  taxRate: TaxRateType;
  trackInventory: boolean;
  stock: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceStatus = 'Borrador' | 'Emitida' | 'Pagada' | 'Anulada';
export type PaymentCondition = 'Contado' | 'Crédito 15 días' | 'Crédito 30 días' | 'Crédito 45 días';
export type CurrencyMode = 'VES' | 'USD' | 'MIXTO';

export interface InvoiceLineItem {
  id: string;
  catalogItemId?: string;
  code: string;
  description: string;
  unit: string;
  quantity: number;
  unitPriceUsd: number;
  discountPercent: number;
  taxRate: TaxRateType;
}

export interface InvoiceTotals {
  exemptUsd: number;
  taxable16Usd: number;
  taxable8Usd: number;
  iva16Usd: number;
  iva8Usd: number;
  totalIvaUsd: number;
  subtotalUsd: number;
  retentionIvaUsd: number;
  igtfBaseUsd: number;
  igtfUsd: number;
  totalUsd: number;
  // Equivalent in Bolívares (VES) at BCV exchange rate
  exemptVes: number;
  taxable16Ves: number;
  taxable8Ves: number;
  iva16Ves: number;
  iva8Ves: number;
  totalIvaVes: number;
  subtotalVes: number;
  retentionIvaVes: number;
  igtfBaseVes: number;
  igtfVes: number;
  totalVes: number;
}

export interface InvoiceShippingDetails {
  reference?: string; // REFERENCIA (ej. MANEJO)
  vessel?: string; // M/N
  line?: string; // LINEA
  voyageDate?: string; // VIAJE / FECHA
  origin?: string; // ORIGEN
  shipper?: string; // EMBARCADOR
  destination?: string; // DESTINO
  consignee?: string; // CONSIGNATARIO
  packages?: string; // Nº BULTOS/SIGI
  contents?: string; // CONTENIDO
}

export interface Invoice {
  id: string;
  invoiceNumber: string; // e.g., "01295" or "FAC-000104"
  controlNumber: string; // e.g., "00-0000104"
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  status: InvoiceStatus;
  clientId: string;
  clientSnapshot: {
    rifFormatted: string;
    businessName: string;
    tradeName?: string;
    ivaCondition: IvaCondition;
    retentionRate: number;
    fiscalAddress: string;
    city: string;
    municipality: string;
    state: string;
    postalCode?: string;
    phone: string;
    email: string;
  };
  paymentCondition: PaymentCondition;
  currencyMode: CurrencyMode;
  bcvRate: number; // Bs. per 1 USD
  applyIgtf: boolean; // 3% IGTF on foreign currency cash/transfer payments
  igtfAmountPaidUsd: number; // Base in USD subject to 3% IGTF (default full total if USD)
  applyRetention: boolean; // Informative / deducted IVA retention if Contribuyente Especial
  shippingDetails?: InvoiceShippingDetails;
  items: InvoiceLineItem[];
  totals: InvoiceTotals;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PrinterAuthorization {
  printerName: string;
  printerLegalName: string;
  printerRif: string;
  printerAddress: string;
  providencia: string;
  authorizationCode: string;
  authorizationDateRegion: string;
  printDate: string;
  printQuantity: string;
  controlRangeFrom: string;
  controlRangeTo: string;
}

export interface CompanySettings {
  businessName: string;
  tradeName: string;
  rif: string;
  fiscalAddress: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  website?: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  controlPrefix: string;
  nextControlNumber: number;
  bcvRate: number;
  bcvUpdatedAt: string;
  defaultIvaRate: number; // 16
  defaultIgtfRate: number; // 3
  invoiceFooterNote: string;
  bankDetails: string;
  printerAuth?: PrinterAuthorization;
}

export interface BillingDatabase {
  settings: CompanySettings;
  clients: Client[];
  items: CatalogItem[];
  invoices: Invoice[];
}
