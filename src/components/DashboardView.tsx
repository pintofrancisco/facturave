import { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Plus,
  RefreshCw,
  Users,
  XCircle,
} from 'lucide-react';
import type { CatalogItem, Client, CompanySettings, Invoice } from '../types/billing';
import { formatDateVE, formatMoney } from '../utils/venezuela';
import { api, downloadAuthenticatedFile } from '../api/client';

interface DashboardViewProps {
  settings: CompanySettings;
  clients: Client[];
  items: CatalogItem[];
  invoices: Invoice[];
  onUpdateBcvRate: (newRate: number) => Promise<void>;
  onNavigate: (tab: 'invoices' | 'clients' | 'catalog' | 'settings') => void;
  onNewInvoice: () => void;
  onPreviewInvoice: (invoice: Invoice) => void;
}

export function DashboardView({
  settings,
  clients,
  items,
  invoices,
  onUpdateBcvRate,
  onNavigate,
  onNewInvoice,
  onPreviewInvoice,
}: DashboardViewProps) {
  const [rateInput, setRateInput] = useState(String(settings.bcvRate));
  const [savingRate, setSavingRate] = useState(false);

  const activeInvoices = invoices.filter((i) => i.status !== 'Anulada');
  const paidInvoices = invoices.filter((i) => i.status === 'Pagada');
  const pendingInvoices = invoices.filter((i) => i.status === 'Emitida');

  const totalCollectedUsd = paidInvoices.reduce((acc, inv) => acc + inv.totals.totalUsd, 0);
  const totalPendingUsd = pendingInvoices.reduce((acc, inv) => acc + inv.totals.totalUsd, 0);
  const totalIvaUsd = activeInvoices.reduce((acc, inv) => acc + inv.totals.totalIvaUsd, 0);
  const totalRetainedUsd = activeInvoices.reduce(
    (acc, inv) => acc + inv.totals.retentionIvaUsd,
    0
  );

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(rateInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setSavingRate(true);
    try {
      await onUpdateBcvRate(parsed);
    } finally {
      setSavingRate(false);
    }
  };

  const renderStatus = (status: Invoice['status']) => {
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

  return (
    <div className="space-y-6">
      {/* Top Context & Quick BCV Exchange Rate Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {settings.businessName}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
            <span className="font-mono font-medium text-slate-700">RIF {settings.rif}</span>
            <span aria-hidden="true">·</span>
            <span>
              {settings.city}, {settings.state}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Próxima factura: {settings.invoicePrefix}-
              {String(settings.nextInvoiceNumber).padStart(6, '0')}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveRate} className="flex flex-wrap items-center gap-2.5">
          <label htmlFor="bcv-quick-rate" className="text-xs font-medium text-slate-600">
            Tasa BCV (Bs. / USD):
          </label>
          <input
            id="bcv-quick-rate"
            type="number"
            step="0.01"
            min="0.01"
            value={rateInput}
            onChange={(e) => setRateInput(e.target.value)}
            className="w-28 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
          />
          <button
            type="submit"
            disabled={savingRate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${savingRate ? 'animate-spin' : ''}`} />
            Actualizar tasa
          </button>
          <button
            type="button"
            onClick={onNewInvoice}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nueva Factura
          </button>
        </form>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Total Cobrado</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatMoney(totalCollectedUsd, 'USD')}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
            {formatMoney(totalCollectedUsd * settings.bcvRate, 'VES')} <span aria-hidden="true">·</span>{' '}
            {paidInvoices.length} facturas
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Cuentas por Cobrar</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700">
            {formatMoney(totalPendingUsd, 'USD')}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
            {formatMoney(totalPendingUsd * settings.bcvRate, 'VES')} <span aria-hidden="true">·</span>{' '}
            {pendingInvoices.length} emitidas
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Débito Fiscal (IVA)</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatMoney(totalIvaUsd, 'USD')}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
            Retenciones aplicadas: {formatMoney(totalRetainedUsd, 'USD')}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Directorio y Catálogo</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {clients.length} clientes
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {items.filter((i) => i.type === 'Producto').length} productos{' '}
            <span aria-hidden="true">·</span> {items.filter((i) => i.type === 'Servicio').length}{' '}
            servicios
          </div>
        </div>
      </div>

      {/* Recent Invoices Table + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-9 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Facturas Recientes</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Previsualización inmediata en navegador y descarga PDF vectorial
              </p>
            </div>
            <button
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-amber-700 hover:text-amber-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver todas ({invoices.length})
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Factura / Control</th>
                  <th className="py-2.5 px-4">Cliente (RIF)</th>
                  <th className="py-2.5 px-4">Emisión</th>
                  <th className="py-2.5 px-4">Estado</th>
                  <th className="py-2.5 px-4 text-right">Total USD</th>
                  <th className="py-2.5 px-4 text-right">Total Bs.</th>
                  <th className="py-2.5 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {invoices.slice(0, 6).map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900">
                        {inv.invoiceNumber}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Ctrl {inv.controlNumber}
                      </div>
                    </td>
                    <td className="py-3 px-4 max-w-[230px]">
                      <div className="font-medium text-slate-900 truncate">
                        {inv.clientSnapshot.businessName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {inv.clientSnapshot.rifFormatted}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateVE(inv.issueDate)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">{renderStatus(inv.status)}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatMoney(inv.totals.totalUsd, 'USD')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatMoney(inv.totals.totalVes, 'VES')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => onPreviewInvoice(inv)}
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
                          title="Descargar PDF"
                          className="p-1.5 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Side Navigation Shortcuts */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Accesos Directos</h2>
          <div className="space-y-2">
            <button
              onClick={onNewInvoice}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 rounded-md hover:border-amber-600/50 hover:bg-amber-50/40 transition-colors cursor-pointer"
            >
              <span>Emitir Nueva Factura</span>
              <Plus className="w-4 h-4 text-amber-700" />
            </button>
            <button
              onClick={() => onNavigate('clients')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 rounded-md hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <span>Gestionar Clientes (RIF)</span>
              <Users className="w-4 h-4 text-slate-500" />
            </button>
            <button
              onClick={() => onNavigate('catalog')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 rounded-md hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <span>Productos y Servicios</span>
              <FileText className="w-4 h-4 text-slate-500" />
            </button>
            <button
              onClick={() => onNavigate('settings')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 rounded-md hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <span>Correlativos y SENIAT</span>
              <RefreshCw className="w-4 h-4 text-slate-500" />
            </button>
          </div>
          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
            Última actualización tasa BCV:{' '}
            <span className="font-mono text-slate-700">{formatDateVE(settings.bcvUpdatedAt)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
