import type { InvoiceLineItem, InvoiceTotals, RifPrefix } from '../types/billing';

export const VENEZUELA_STATES: string[] = [
  'Distrito Capital',
  'Miranda',
  'Carabobo',
  'Zulia',
  'Aragua',
  'Lara',
  'Anzoátegui',
  'Bolívar',
  'Táchira',
  'Mérida',
  'Monagas',
  'Falcón',
  'Sucre',
  'Portuguesa',
  'Barinas',
  'Nueva Esparta',
  'La Guaira',
  'Guárico',
  'Trujillo',
  'Yaracuy',
  'Apure',
  'Cojedes',
  'Delta Amacuro',
  'Amazonas',
  'Dependencias Federales',
];

export const VENEZUELA_DEFAULT_CITIES: Record<string, string[]> = {
  'Distrito Capital': ['Caracas'],
  'Miranda': ['Chacao', 'Baruta', 'El Hatillo', 'Sucre (Petare)', 'Los Teques', 'Guarenas', 'Guatire'],
  'Carabobo': ['Valencia', 'Naguanagua', 'San Diego', 'Puerto Cabello', 'Guacara'],
  'Zulia': ['Maracaibo', 'San Francisco', 'Cabimas', 'Ciudad Ojeda'],
  'Aragua': ['Maracay', 'Turmero', 'La Victoria', 'Cagua'],
  'Lara': ['Barquisimeto', 'Cabudare', 'Carora'],
  'Anzoátegui': ['Barcelona', 'Lechería', 'Puerto La Cruz', 'El Tigre'],
  'Bolívar': ['Puerto Ordaz', 'San Félix', 'Ciudad Bolívar'],
  'Táchira': ['San Cristóbal', 'Táriba', 'Rubio'],
  'Mérida': ['Mérida', 'Ejido', 'El Vigía'],
  'Nueva Esparta': ['Porlamar', 'Pampatar', 'La Asunción'],
  'La Guaira': ['La Guaira', 'Maiquetía', 'Caraballeda'],
};

export const RIF_PREFIX_LABELS: Record<RifPrefix, string> = {
  J: 'J — Persona Jurídica',
  V: 'V — Venezolano (Natural)',
  E: 'E — Extranjero Residente',
  G: 'G — Ente Gubernamental',
  P: 'P — Pasaporte',
  C: 'C — Consejo Comunal / Comuna',
};

export function formatRifInput(prefix: RifPrefix, raw: string): {
  cleaned: string;
  formatted: string;
  isValid: boolean;
  error?: string;
} {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return { cleaned: '', formatted: `${prefix}-`, isValid: false, error: 'Ingrese el número de RIF o Cédula.' };
  }

  // J, G, C always have 8 body digits + 1 check digit (9 total, or 7-8 body + 1 check)
  if (prefix === 'J' || prefix === 'G' || prefix === 'C') {
    if (digits.length < 8 || digits.length > 9) {
      return {
        cleaned: digits,
        formatted: `${prefix}-${digits}`,
        isValid: false,
        error: 'El RIF jurídico/gubernamental debe tener 8 dígitos más 1 dígito verificador (9 dígitos).',
      };
    }
    const body = digits.slice(0, -1).padStart(8, '0');
    const check = digits.slice(-1);
    return {
      cleaned: `${body}-${check}`,
      formatted: `${prefix}-${body}-${check}`,
      isValid: true,
    };
  }

  // V, E, P can be Cédula (6-8 digits) or RIF (8 body + 1 check = 9 digits)
  if (digits.length < 6 || digits.length > 9) {
    return {
      cleaned: digits,
      formatted: `${prefix}-${digits}`,
      isValid: false,
      error: 'Ingrese entre 6 y 8 dígitos (Cédula) o 9 dígitos (RIF con verificador).',
    };
  }

  if (digits.length === 9) {
    const body = digits.slice(0, 8);
    const check = digits.slice(8);
    return {
      cleaned: `${body}-${check}`,
      formatted: `${prefix}-${body}-${check}`,
      isValid: true,
    };
  }

  return {
    cleaned: digits,
    formatted: `${prefix}-${digits}`,
    isValid: true,
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateInvoiceTotals(
  items: InvoiceLineItem[],
  options: {
    bcvRate: number;
    applyIgtf: boolean;
    igtfAmountPaidUsd?: number;
    applyRetention: boolean;
    retentionRate: number;
  }
): InvoiceTotals {
  let exemptUsd = 0;
  let taxable16Usd = 0;
  let taxable8Usd = 0;

  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.unitPriceUsd) || 0);
    const disc = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
    const lineNet = round2(qty * price * (1 - disc / 100));

    if (item.taxRate === '16') {
      taxable16Usd = round2(taxable16Usd + lineNet);
    } else if (item.taxRate === '8') {
      taxable8Usd = round2(taxable8Usd + lineNet);
    } else {
      exemptUsd = round2(exemptUsd + lineNet);
    }
  }

  const iva16Usd = round2(taxable16Usd * 0.16);
  const iva8Usd = round2(taxable8Usd * 0.08);
  const totalIvaUsd = round2(iva16Usd + iva8Usd);
  const subtotalUsd = round2(exemptUsd + taxable16Usd + taxable8Usd);
  const beforeIgtfUsd = round2(subtotalUsd + totalIvaUsd);

  const retentionIvaUsd =
    options.applyRetention && options.retentionRate > 0
      ? round2(totalIvaUsd * (options.retentionRate / 100))
      : 0;

  const igtfBaseUsd = options.applyIgtf
    ? round2(
        options.igtfAmountPaidUsd && options.igtfAmountPaidUsd > 0
          ? Math.min(options.igtfAmountPaidUsd, beforeIgtfUsd)
          : beforeIgtfUsd
      )
    : 0;

  const igtfUsd = options.applyIgtf ? round2(igtfBaseUsd * 0.03) : 0;
  const totalUsd = round2(beforeIgtfUsd - retentionIvaUsd + igtfUsd);

  const rate = Math.max(0.01, Number(options.bcvRate) || 1);

  return {
    exemptUsd,
    taxable16Usd,
    taxable8Usd,
    iva16Usd,
    iva8Usd,
    totalIvaUsd,
    subtotalUsd,
    retentionIvaUsd,
    igtfBaseUsd,
    igtfUsd,
    totalUsd,
    exemptVes: round2(exemptUsd * rate),
    taxable16Ves: round2(taxable16Usd * rate),
    taxable8Ves: round2(taxable8Usd * rate),
    iva16Ves: round2(iva16Usd * rate),
    iva8Ves: round2(iva8Usd * rate),
    totalIvaVes: round2(totalIvaUsd * rate),
    subtotalVes: round2(subtotalUsd * rate),
    retentionIvaVes: round2(retentionIvaUsd * rate),
    igtfBaseVes: round2(igtfBaseUsd * rate),
    igtfVes: round2(igtfUsd * rate),
    totalVes: round2(totalUsd * rate),
  };
}

export function formatNumberVE(amount: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function formatMoney(amount: number, currency: 'USD' | 'VES'): string {
  const formatted = formatNumberVE(amount);
  return currency === 'USD' ? `$ ${formatted}` : `Bs. ${formatted}`;
}

export function formatDateVE(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('T')[0].split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// Convert amount to Spanish words for Venezuelan legal invoices
export function numeroALetras(amount: number, currencyLabel = 'BOLÍVARES'): string {
  const n = Math.max(0, round2(amount));
  const entero = Math.floor(n);
  const centavos = Math.round((n - entero) * 100);
  const centavosStr = String(centavos).padStart(2, '0');

  if (entero === 0) {
    return `CERO ${currencyLabel} CON ${centavosStr}/100`;
  }

  const unidades = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
  const especiales = [
    'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE',
    'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE',
  ];
  const decenas = [
    '', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA',
    'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA',
  ];
  const centenas = [
    '', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS',
    'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS',
  ];

  function convertirGrupo(num: number): string {
    if (num === 0) return '';
    if (num === 100) return 'CIEN';

    let texto = '';
    const c = Math.floor(num / 100);
    const resto = num % 100;

    if (c > 0) texto += centenas[c];

    if (resto > 0) {
      if (texto) texto += ' ';
      if (resto < 10) {
        texto += unidades[resto];
      } else if (resto < 20) {
        texto += especiales[resto - 10];
      } else if (resto < 30 && resto > 20) {
        texto += 'VEINTI' + unidades[resto - 20];
      } else {
        const d = Math.floor(resto / 10);
        const u = resto % 10;
        texto += decenas[d];
        if (u > 0) texto += ' Y ' + unidades[u];
      }
    }
    return texto;
  }

  const millones = Math.floor(entero / 1000000);
  const miles = Math.floor((entero % 1000000) / 1000);
  const unidadesResto = entero % 1000;

  const partes: string[] = [];
  if (millones > 0) {
    partes.push(millones === 1 ? 'UN MILLÓN' : `${convertirGrupo(millones)} MILLONES`);
  }
  if (miles > 0) {
    partes.push(miles === 1 ? 'MIL' : `${convertirGrupo(miles)} MIL`);
  }
  if (unidadesResto > 0) {
    partes.push(convertirGrupo(unidadesResto));
  }

  const literal = partes.join(' ');
  const de = entero % 1000000 === 0 && millones > 0 ? 'DE ' : '';
  return `${literal} ${de}${currencyLabel} CON ${centavosStr}/100`;
}
