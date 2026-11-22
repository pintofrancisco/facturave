import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CatalogItem,
  Client,
  CompanySettings,
  CurrencyMode,
  Invoice,
  InvoiceLineItem,
  InvoiceShippingDetails,
  InvoiceStatus,
  PaymentCondition,
  TaxRateType,
} from '../types/billing';
import {
  calculateInvoiceTotals,
  formatDateVE,
  formatMoney,
} from '../utils/venezuela';
import {
  api,
  downloadAuthenticatedFile,
  fetchAuthenticatedBlobUrl,
} from '../api/client';
import { InvoiceSheet } from './InvoiceSheet';

interface InvoicesViewProps {
  invoices: Invoice[];
  clients: Client[];
  items: CatalogItem[];
  settings: CompanySettings;
  builderOpenSignal: number;
  previewInvoiceSignal: Invoice | null;
  onClearPreviewSignal: () => void;
  onInvoicesChanged: () => Promise<void>;
}

interface BuilderState {
  id: string | null;
  invoiceNumber: string;
  controlNumber: string;
  clientId: string;
  issueDate: string;
  dueDate: string;
  paymentCondition: PaymentCondition;
  currencyMode: CurrencyMode;
  bcvRate: number;
  applyIgtf: boolean;
  applyRetention: boolean;
  shippingDetails: InvoiceShippingDetails;
  items: InvoiceLineItem[];
  notes: string;
}

export function InvoicesView({
  invoices,
  clients,
  items,
  settings,
  builderOpenSignal,
  previewInvoiceSignal,
  onClearPreviewSignal,
  onInvoicesChanged,
}: InvoicesViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [mode, setMode] = useState<'list' | 'builder'>('list');
  const [lastSignal, setLastSignal] = useState(0);
  const [previewModalInvoice, setPreviewModalInvoice] = useState<Invoice | null>(null);
  const [previewTab, setPreviewTab] = useState<'sheet' | 'pdf'>('sheet');
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCatalogId, setSelectedCatalogId] = useState('');

  useEffect(() => {
    if (!previewModalInvoice || previewTab !== 'pdf') {
      setPdfBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setPdfLoading(true);
    fetchAuthenticatedBlobUrl(api.getInvoicePdfPreviewUrl(previewModalInvoice.id))
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setPdfBlobUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPdfBlobUrl(null);
      })
      .finally(() => {
        if (!cancelled) setPdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [previewModalInvoice, previewTab]);

  const createInitialBuilder = (): BuilderState => {
    const today = new Date().toISOString().slice(0, 10);
    const due = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const defaultClient = clients[0];
    const firstItem = items[0];
    return {
      id: null,
      invoiceNumber: `${settings.invoicePrefix}-${String(settings.nextInvoiceNumber).padStart(6, '0')}`,
      controlNumber: `${settings.controlPrefix}-${String(settings.nextControlNumber).padStart(7, '0')}`,
      clientId: defaultClient?.id || '',
      issueDate: today,
      dueDate: due,
      paymentCondition: 'Contado',
      currencyMode: 'VES',
      bcvRate: settings.bcvRate,
      applyIgtf: false,
      applyRetention: defaultClient?.ivaCondition === 'Contribuyente Especial',
      shippingDetails: {
        reference: 'MANEJO',
        vessel: 'N/A',
        line: 'N/A',
        voyageDate: 'N/A',
        origin: 'N/A',
        shipper: 'N/A',
        destination: defaultClient ? `${defaultClient.city.toUpperCase()}, VE` : 'CARACAS, VE',
        consignee: defaultClient?.businessName || '',
        packages: 'VARIOS',
        contents: firstItem?.name?.toUpperCase() || '',
      },
      items: firstItem
        ? [
            {
              id: `line-${Date.now()}`,
              catalogItemId: firstItem.id,
              code: firstItem.code,
              description: firstItem.name,
              unit: firstItem.unit,
              quantity: 1,
              unitPriceUsd: firstItem.priceUsd,
              discountPercent: 0,
              taxRate: firstItem.taxRate,
            },
          ]
        : [],
      notes: '',
    };
  };

  const [builder, setBuilder] = useState<BuilderState>(createInitialBuilder);

  // Open builder externally if triggered from Dashboard/Topbar
  if (builderOpenSignal !== lastSignal) {
    setLastSignal(builderOpenSignal);
    if (builderOpenSignal > 0) {
      setBuilder(createInitialBuilder());
      setErrorMsg(null);
      setMode('builder');
    }
  }

  // Open preview modal externally if triggered from Dashboard
  if (previewInvoiceSignal && previewModalInvoice?.id !== previewInvoiceSignal.id) {
    setPreviewModalInvoice(previewInvoiceSignal);
    setPreviewTab('sheet');
    onClearPreviewSignal();
  }

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.controlNumber.toLowerCase().includes(q) ||
        inv.clientSnapshot.businessName.toLowerCase().includes(q) ||
        inv.clientSnapshot.rifFormatted.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === builder.clientId) || clients[0],
    [clients, builder.clientId]
  );

  const liveDraftInvoice: Invoice = useMemo(() => {
    const clientSnap = selectedClient
      ? {
          rifFormatted: selectedClient.rifFormatted,
          businessName: selectedClient.businessName,
          tradeName: selectedClient.tradeName,
          ivaCondition: selectedClient.ivaCondition,
          retentionRate: selectedClient.retentionRate,
          fiscalAddress: selectedClient.fiscalAddress,
          city: selectedClient.city,
          municipality: selectedClient.municipality,
          state: selectedClient.state,
          postalCode: selectedClient.postalCode,
          phone: selectedClient.phone,
          email: selectedClient.email,
        }
      : {
          rifFormatted: 'J-00000000-0',
          businessName: 'SELECCIONE UN CLIENTE',
          ivaCondition: 'Contribuyente Ordinario' as const,
          retentionRate: 0,
          fiscalAddress: '—',
          city: '—',
          municipality: '—',
          state: '—',
          postalCode: '',
          phone: '—',
          email: '—',
        };

    const totals = calculateInvoiceTotals(builder.items, {
      bcvRate: builder.bcvRate,
      applyIgtf: builder.applyIgtf,
      applyRetention: builder.applyRetention,
      retentionRate: clientSnap.retentionRate,
    });

    return {
      id: builder.id || 'preview',
      invoiceNumber: builder.invoiceNumber,
      controlNumber: builder.controlNumber,
      issueDate: builder.issueDate,
      dueDate: builder.dueDate,
      status: 'Emitida',
      clientId: builder.clientId,
      clientSnapshot: clientSnap,
      paymentCondition: builder.paymentCondition,
      currencyMode: builder.currencyMode,
      bcvRate: builder.bcvRate,
      applyIgtf: builder.applyIgtf,
      igtfAmountPaidUsd: builder.applyIgtf ? totals.igtfBaseUsd : 0,
      applyRetention: builder.applyRetention,
      shippingDetails: builder.shippingDetails,
      items: builder.items,
      totals,
      notes: builder.notes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [builder, selectedClient]);

  const openNewBuilder = () => {
    setBuilder(createInitialBuilder());
    setErrorMsg(null);
    setMode('builder');
  };

  const openEditBuilder = (inv: Invoice) => {
    setBuilder({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      controlNumber: inv.controlNumber,
      clientId: inv.clientId,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      paymentCondition: inv.paymentCondition,
      currencyMode: inv.currencyMode,
      bcvRate: inv.bcvRate,
      applyIgtf: inv.applyIgtf,
      applyRetention: inv.applyRetention,
      shippingDetails: inv.shippingDetails || {
        reference: 'MANEJO',
        vessel: 'N/A',
        line: 'N/A',
        voyageDate: 'N/A',
        origin: 'N/A',
        shipper: 'N/A',
        destination: `${inv.clientSnapshot.city}, VE`,
        consignee: inv.clientSnapshot.businessName,
        packages: 'VARIOS',
        contents: '',
      },
      items: inv.items.map((l) => ({ ...l })),
      notes: inv.notes || '',
    });
    setErrorMsg(null);
    setMode('builder');
  };

  const addCatalogLine = (catalogId: string) => {
    const found = items.find((i) => i.id === catalogId);
    if (!found) return;
    setBuilder((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          catalogItemId: found.id,
          code: found.code,
          description: found.description ? `${found.name} — ${found.description}` : found.name,
          unit: found.unit,
          quantity: 1,
          unitPriceUsd: found.priceUsd,
          discountPercent: 0,
          taxRate: found.taxRate,
        },
      ],
    }));
    setSelectedCatalogId('');
  };

  const addBlankLine = () => {
    setBuilder((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `line-${Date.now()}`,
          code: 'SRV-00',
          description: '',
          unit: 'Unidad',
          quantity: 1,
          unitPriceUsd: 0,
          discountPercent: 0,
          taxRate: '16',
        },
      ],
    }));
  };

  const updateLine = (lineId: string, patch: Partial<InvoiceLineItem>) => {
    setBuilder((prev) => ({
      ...prev,
      items: prev.items.map((l) => (l.id === lineId ? { ...l, ...patch } : l)),
    }));
  };

  const removeLine = (lineId: string) => {
    setBuilder((prev) => ({
      ...prev,
      items: prev.items.filter((l) => l.id !== lineId),
    }));
  };

  const saveInvoice = async (targetStatus: InvoiceStatus, openPdfAfter = false) => {
    setErrorMsg(null);
    if (!builder.clientId) {
      setErrorMsg('Debe seleccionar un cliente registrado.');
      return;
    }
    if (builder.items.length === 0) {
      setErrorMsg('Agregue al menos un producto o servicio a la factura.');
      return;
    }
    if (builder.items.some((i) => !i.description.trim())) {
      setErrorMsg('Todas las líneas deben tener una descripción.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Partial<Invoice> = {
        invoiceNumber: builder.id ? builder.invoiceNumber : undefined,
        controlNumber: builder.id ? builder.controlNumber : undefined,
        clientId: builder.clientId,
        issueDate: builder.issueDate,
        dueDate: builder.dueDate,
        status: targetStatus,
        paymentCondition: builder.paymentCondition,
        currencyMode: builder.currencyMode,
        bcvRate: builder.bcvRate,
        applyIgtf: builder.applyIgtf,
        applyRetention: builder.applyRetention,
        shippingDetails: builder.shippingDetails,
        items: builder.items,
        notes: builder.notes,
      };

      const saved = builder.id
        ? await api.updateInvoice(builder.id, payload)
        : await api.createInvoice(payload);

      await onInvoicesChanged();
      setMode('list');
      if (openPdfAfter) {
        setPreviewModalInvoice(saved);
        setPreviewTab('pdf');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la factura.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (inv: Invoice, status: InvoiceStatus) => {
    setErrorMsg(null);
    try {
      await api.updateInvoiceStatus(inv.id, status);
      await onInvoicesChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al actualizar estado.');
    }
  };

  const handleDeleteDraft = async (inv: Invoice) => {
    setErrorMsg(null);
    try {
      await api.deleteInvoice(inv.id);
      await onInvoicesChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al eliminar borrador.');
    }
  };

  const renderStatus = (status: InvoiceStatus) => {
    switch (status) {
      case 'Pagada':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Pagada
          </span>
        );
      case 'Emitida':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <Clock className="w-3.5 h-3.5" />
            Emitida
          </span>
        );
      case 'Anulada':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
            <XCircle className="w-3.5 h-3.5" />
            Anulada
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <FileText className="w-3.5 h-3.5" />
            Borrador
          </span>
        );
    }
  };

  if (mode === 'builder') {
    return (
      <div className="space-y-5">
        {/* Builder Header */}
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {builder.id ? `Editar Factura ${builder.invoiceNumber}` : 'Emitir Nueva Factura'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Previsualización fiscal en vivo y generación automática de PDF SENIAT.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Volver al listado
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => saveInvoice('Borrador', false)}
              className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 cursor-pointer disabled:opacity-60"
            >
              Guardar Borrador
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => saveInvoice('Emitida', true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-700 rounded-md hover:bg-amber-800 cursor-pointer disabled:opacity-60"
            >
              <FileText className="w-4 h-4" />
              {submitting ? 'Generando...' : 'Emitir y Ver PDF'}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-md">
            {errorMsg}
          </div>
        )}

        {/* Split-Pane: Form (Left) + Live Browser Preview (Right) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-6 space-y-5">
            {/* Client & Dates */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="text-xs font-bold text-slate-900">1. Cliente y Datos de Emisión</div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cliente (Razón Social / RIF) *
                </label>
                <select
                  value={builder.clientId}
                  onChange={(e) => {
                    const cli = clients.find((c) => c.id === e.target.value);
                    setBuilder({
                      ...builder,
                      clientId: e.target.value,
                      applyRetention: cli?.ivaCondition === 'Contribuyente Especial',
                      shippingDetails: {
                        ...builder.shippingDetails,
                        destination: cli ? `${cli.city.toUpperCase()}, VE` : builder.shippingDetails.destination,
                        consignee: cli ? cli.businessName : builder.shippingDetails.consignee,
                      },
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                >
                  {clients.length === 0 && <option value="">No hay clientes registrados</option>}
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.rifFormatted} — {c.businessName}
                    </option>
                  ))}
                </select>
                {selectedClient && (
                  <div className="mt-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5">
                    <div className="font-medium text-slate-800">
                      {selectedClient.ivaCondition}
                      {selectedClient.retentionRate > 0 && ` · Retención ${selectedClient.retentionRate}%`}
                    </div>
                    <div className="mt-0.5">
                      {selectedClient.fiscalAddress}, {selectedClient.city}, Edo. {selectedClient.state}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">N° Factura</label>
                  <input
                    type="text"
                    value={builder.invoiceNumber}
                    onChange={(e) => setBuilder({ ...builder, invoiceNumber: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">N° Control</label>
                  <input
                    type="text"
                    value={builder.controlNumber}
                    onChange={(e) => setBuilder({ ...builder, controlNumber: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Emisión</label>
                  <input
                    type="date"
                    value={builder.issueDate}
                    onChange={(e) => setBuilder({ ...builder, issueDate: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Vencimiento</label>
                  <input
                    type="date"
                    value={builder.dueDate}
                    onChange={(e) => setBuilder({ ...builder, dueDate: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Condición de Pago
                  </label>
                  <select
                    value={builder.paymentCondition}
                    onChange={(e) =>
                      setBuilder({ ...builder, paymentCondition: e.target.value as PaymentCondition })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs bg-white"
                  >
                    <option value="Contado">Contado</option>
                    <option value="Crédito 15 días">Crédito 15 días</option>
                    <option value="Crédito 30 días">Crédito 30 días</option>
                    <option value="Crédito 45 días">Crédito 45 días</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Moneda de Pago
                  </label>
                  <select
                    value={builder.currencyMode}
                    onChange={(e) => {
                      const cm = e.target.value as CurrencyMode;
                      setBuilder({
                        ...builder,
                        currencyMode: cm,
                        applyIgtf: cm === 'USD',
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs bg-white"
                  >
                    <option value="VES">Bolívares (VES)</option>
                    <option value="USD">Divisas (USD)</option>
                    <option value="MIXTO">Mixto (VES + USD)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tasa BCV (Bs./USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={builder.bcvRate}
                    onChange={(e) =>
                      setBuilder({ ...builder, bcvRate: Math.max(0.01, Number(e.target.value) || 0.01) })
                    }
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={builder.applyIgtf}
                    onChange={(e) => setBuilder({ ...builder, applyIgtf: e.target.checked })}
                    className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                  />
                  Aplicar IGTF (3% pago en divisas)
                </label>

                {selectedClient && selectedClient.retentionRate > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={builder.applyRetention}
                      onChange={(e) => setBuilder({ ...builder, applyRetention: e.target.checked })}
                      className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                    />
                    Aplicar Retención IVA ({selectedClient.retentionRate}%)
                  </label>
                )}
              </div>
            </div>

            {/* Datos de Despacho / Forma Libre */}
            <details className="bg-white border border-slate-200 rounded-lg p-5 group">
              <summary className="text-xs font-bold text-slate-900 cursor-pointer select-none flex items-center justify-between">
                <span>2. Datos de Despacho / Logística (Forma Libre)</span>
                <span className="text-[11px] font-normal text-slate-500">
                  Referencia, Origen, Destino, Bultos
                </span>
              </summary>
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Referencia</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.reference || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, reference: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">M/N</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.vessel || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, vessel: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Línea</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.line || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, line: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Viaje / Fecha</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.voyageDate || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, voyageDate: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Origen</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.origin || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, origin: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Embarcador</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.shipper || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, shipper: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Destino</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.destination || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, destination: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Consignatario</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.consignee || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, consignee: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">N° Bultos / SIGI</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.packages || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, packages: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
                <div className="col-span-2 sm:col-span-3">
                  <label className="block text-[11px] text-slate-600 mb-1">Contenido</label>
                  <input
                    type="text"
                    value={builder.shippingDetails.contents || ''}
                    onChange={(e) =>
                      setBuilder({
                        ...builder,
                        shippingDetails: { ...builder.shippingDetails, contents: e.target.value },
                      })
                    }
                    className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs uppercase"
                  />
                </div>
              </div>
            </details>

            {/* Line Items */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">3. Productos y Servicios</div>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedCatalogId}
                    onChange={(e) => {
                      if (e.target.value) addCatalogLine(e.target.value);
                    }}
                    className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs bg-white max-w-[230px]"
                  >
                    <option value="">+ Agregar desde catálogo...</option>
                    {items.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        [{cat.code}] {cat.name} (${cat.priceUsd.toFixed(2)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={addBlankLine}
                    className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    + Línea manual
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {builder.items.map((line, index) => (
                  <div
                    key={line.id}
                    className="border border-slate-200 rounded-md p-3 bg-slate-50/50 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500">
                        Ítem #{index + 1} · {line.code || 'MANUAL'}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeLine(line.id)}
                        className="text-slate-400 hover:text-red-700 p-1 cursor-pointer"
                        title="Quitar línea"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={line.code}
                          onChange={(e) => updateLine(line.id, { code: e.target.value })}
                          placeholder="Código"
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-9">
                        <input
                          type="text"
                          value={line.description}
                          onChange={(e) => updateLine(line.id, { description: e.target.value })}
                          placeholder="Descripción del producto o servicio..."
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Cant.</label>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.id, { quantity: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Unidad</label>
                        <input
                          type="text"
                          value={line.unit}
                          onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Precio ($)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.unitPriceUsd}
                          onChange={(e) =>
                            updateLine(line.id, {
                              unitPriceUsd: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">Desc. %</label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={line.discountPercent}
                          onChange={(e) =>
                            updateLine(line.id, {
                              discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">IVA</label>
                        <select
                          value={line.taxRate}
                          onChange={(e) =>
                            updateLine(line.id, { taxRate: e.target.value as TaxRateType })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="16">16%</option>
                          <option value="8">8%</option>
                          <option value="0">Exento (E)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observaciones / Condiciones adicionales
                </label>
                <textarea
                  rows={2}
                  value={builder.notes}
                  onChange={(e) => setBuilder({ ...builder, notes: e.target.value })}
                  placeholder="Referencia de transferencia, orden de compra o garantía..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Right Pane: Live Browser Preview */}
          <div className="xl:col-span-6 space-y-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-slate-700">
                Previsualización en Vivo (Formato Fiscal)
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Total: {formatMoney(liveDraftInvoice.totals.totalUsd, 'USD')} ·{' '}
                {formatMoney(liveDraftInvoice.totals.totalVes, 'VES')}
              </span>
            </div>
            <InvoiceSheet invoice={liveDraftInvoice} settings={settings} compact />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por N° factura, control, RIF o cliente..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['all', 'Emitida', 'Pagada', 'Borrador', 'Anulada'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? 'Todas' : st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(api.exportCsvUrl('facturas'), 'facturas.csv')
            }
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={openNewBuilder}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nueva Factura
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-md flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="text-red-600 hover:text-red-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Factura / Control</th>
                <th className="py-3 px-4">Cliente (RIF)</th>
                <th className="py-3 px-4">Fecha / Tasa BCV</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Total USD</th>
                <th className="py-3 px-4 text-right">Total Bolívares</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No hay facturas que coincidan con el filtro seleccionado.
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap align-top">
                      <div className="font-mono font-bold text-slate-900">{inv.invoiceNumber}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Ctrl {inv.controlNumber}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-xs">
                      <div className="font-semibold text-slate-900 truncate">
                        {inv.clientSnapshot.businessName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {inv.clientSnapshot.rifFormatted} · {inv.paymentCondition}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <div className="font-mono tabular-nums text-slate-800">
                        {formatDateVE(inv.issueDate)}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        Bs. {inv.bcvRate.toFixed(2)} / USD
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      {renderStatus(inv.status)}
                    </td>
                    <td className="py-3.5 px-4 text-right align-top font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatMoney(inv.totals.totalUsd, 'USD')}
                    </td>
                    <td className="py-3.5 px-4 text-right align-top font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatMoney(inv.totals.totalVes, 'VES')}
                    </td>
                    <td className="py-3.5 px-4 text-right align-top whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => {
                            setPreviewModalInvoice(inv);
                            setPreviewTab('sheet');
                          }}
                          title="Previsualizar en navegador"
                          className="p-1.5 rounded text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              api.getInvoicePdfDownloadUrl(inv.id),
                              `${inv.invoiceNumber}.pdf`
                            )
                          }
                          title="Descargar PDF automático"
                          className="p-1.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {inv.status === 'Borrador' && (
                          <button
                            onClick={() => openEditBuilder(inv)}
                            title="Editar borrador"
                            className="p-1.5 rounded text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {(inv.status === 'Emitida' || inv.status === 'Borrador') && (
                          <button
                            onClick={() => handleStatusChange(inv, 'Pagada')}
                            title="Marcar como Pagada"
                            className="p-1.5 rounded text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        {inv.status !== 'Anulada' && inv.status !== 'Borrador' && (
                          <button
                            onClick={() => handleStatusChange(inv, 'Anulada')}
                            title="Anular factura"
                            className="p-1.5 rounded text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                        {inv.status === 'Borrador' && (
                          <button
                            onClick={() => handleDeleteDraft(inv)}
                            title="Eliminar borrador"
                            className="p-1.5 rounded text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Browser & Real PDF Preview Modal */}
      {previewModalInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-slate-100 border border-slate-300 rounded-lg shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Bar */}
            <div className="no-print bg-white border-b border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <div>
                  <div className="text-sm font-bold text-slate-900 font-mono">
                    {previewModalInvoice.invoiceNumber}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {previewModalInvoice.clientSnapshot.businessName} ·{' '}
                    {previewModalInvoice.clientSnapshot.rifFormatted}
                  </div>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('sheet')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      previewTab === 'sheet'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Vista Navegador
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('pdf')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      previewTab === 'pdf'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Documento PDF Real
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewTab('sheet');
                    setTimeout(() => window.print(), 100);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadAuthenticatedFile(
                      api.getInvoicePdfDownloadUrl(previewModalInvoice.id),
                      `${previewModalInvoice.invoiceNumber}.pdf`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-700 rounded-md hover:bg-amber-800 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModalInvoice(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {previewTab === 'sheet' ? (
                <InvoiceSheet invoice={previewModalInvoice} settings={settings} />
              ) : (
                <div className="bg-white border border-slate-200 rounded-md overflow-hidden h-[72vh] flex items-center justify-center">
                  {pdfLoading ? (
                    <span className="text-xs text-slate-500">Generando vista PDF...</span>
                  ) : pdfBlobUrl ? (
                    <iframe
                      title={`PDF ${previewModalInvoice.invoiceNumber}`}
                      src={pdfBlobUrl}
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <span className="text-xs text-red-600">
                      No se pudo cargar la previsualización PDF.
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
