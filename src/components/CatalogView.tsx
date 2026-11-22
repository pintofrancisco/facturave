import { useMemo, useState } from 'react';
import { Download, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import type { CatalogItem, CatalogItemType, TaxRateType } from '../types/billing';
import { formatMoney } from '../utils/venezuela';
import { api, downloadAuthenticatedFile } from '../api/client';

interface CatalogViewProps {
  items: CatalogItem[];
  bcvRate: number;
  onItemsChanged: () => Promise<void>;
}

interface ItemFormState {
  code: string;
  type: CatalogItemType;
  name: string;
  description: string;
  unit: string;
  priceUsd: string;
  taxRate: TaxRateType;
  trackInventory: boolean;
  stock: string;
}

const EMPTY_FORM: ItemFormState = {
  code: '',
  type: 'Producto',
  name: '',
  description: '',
  unit: 'Unidad',
  priceUsd: '',
  taxRate: '16',
  trackInventory: true,
  stock: '0',
};

export function CatalogView({ items, bcvRate, onItemsChanged }: CatalogViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CatalogItemType>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ItemFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [items, search, typeFilter]);

  const openCreate = (defaultType: CatalogItemType = 'Producto') => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      type: defaultType,
      unit: defaultType === 'Servicio' ? 'Servicio' : 'Unidad',
      trackInventory: defaultType === 'Producto',
    });
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (item: CatalogItem) => {
    setEditingId(item.id);
    setForm({
      code: item.code,
      type: item.type,
      name: item.name,
      description: item.description,
      unit: item.unit,
      priceUsd: String(item.priceUsd),
      taxRate: item.taxRate,
      trackInventory: item.trackInventory,
      stock: String(item.stock),
    });
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const price = parseFloat(form.priceUsd);
    if (!form.code.trim() || !form.name.trim() || !Number.isFinite(price) || price < 0) {
      setErrorMsg('Código, nombre y precio válido en USD son obligatorios.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Partial<CatalogItem> = {
        code: form.code.trim().toUpperCase(),
        type: form.type,
        name: form.name.trim(),
        description: form.description.trim(),
        unit: form.unit.trim() || 'Unidad',
        priceUsd: price,
        taxRate: form.taxRate,
        trackInventory: form.type === 'Producto' ? form.trackInventory : false,
        stock: form.type === 'Producto' && form.trackInventory ? Math.max(0, Number(form.stock) || 0) : 0,
      };
      if (editingId) {
        await api.updateItem(editingId, payload);
      } else {
        await api.createItem(payload);
      }
      await onItemsChanged();
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el elemento.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteItem(id);
      await onItemsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar el elemento.');
    }
  };

  const taxLabel = (rate: TaxRateType) => {
    if (rate === '0') return 'Exento (E)';
    if (rate === '8') return 'IVA Reducido 8%';
    return 'IVA General 16%';
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código SKU, nombre o descripción..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'all', label: `Todos (${items.length})` },
              {
                id: 'Producto',
                label: `Productos (${items.filter((i) => i.type === 'Producto').length})`,
              },
              {
                id: 'Servicio',
                label: `Servicios (${items.filter((i) => i.type === 'Servicio').length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id as 'all' | CatalogItemType)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  typeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(api.exportCsvUrl('productos'), 'productos.csv')
            }
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => openCreate(typeFilter === 'Servicio' ? 'Servicio' : 'Producto')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo Producto / Servicio
          </button>
        </div>
      </div>

      {/* Catalog Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Código / Tipo</th>
                <th className="py-3 px-4">Producto o Servicio</th>
                <th className="py-3 px-4">Unidad</th>
                <th className="py-3 px-4">Alícuota IVA</th>
                <th className="py-3 px-4 text-right">Existencia</th>
                <th className="py-3 px-4 text-right">Precio USD</th>
                <th className="py-3 px-4 text-right">Equiv. Bs. (BCV)</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No hay productos o servicios registrados con ese filtro.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap align-top">
                      <div className="font-mono font-semibold text-slate-900">{item.code}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{item.type}</div>
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-md">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      {item.description && (
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                          {item.description}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top text-slate-600 whitespace-nowrap">
                      {item.unit}
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          item.taxRate === '0' ? 'text-slate-600' : 'text-slate-900'
                        }`}
                      >
                        {taxLabel(item.taxRate)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right align-top font-mono tabular-nums whitespace-nowrap">
                      {item.type === 'Servicio' || !item.trackInventory ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span className={item.stock <= 3 ? 'text-amber-700 font-semibold' : 'text-slate-800'}>
                          {item.stock}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right align-top font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatMoney(item.priceUsd, 'USD')}
                    </td>
                    <td className="py-3.5 px-4 text-right align-top font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatMoney(item.priceUsd * bcvRate, 'VES')}
                    </td>
                    <td className="py-3.5 px-4 text-right align-top whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEdit(item)}
                          title="Editar"
                          className="p-1.5 rounded text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(item.id)}
                          title="Eliminar"
                          className="p-1.5 rounded text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'Editar Producto / Servicio' : 'Nuevo Producto o Servicio'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {errorMsg && (
                <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-md">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tipo *</label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-md">
                    {(['Producto', 'Servicio'] as CatalogItemType[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            type: t,
                            unit: t === 'Servicio' ? 'Servicio' : 'Unidad',
                            trackInventory: t === 'Producto',
                          })
                        }
                        className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                          form.type === t
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Código / SKU *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder={form.type === 'Servicio' ? 'SRV-001' : 'PRD-001'}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nombre del {form.type} *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ej: Consultoría Contable Mensual / Impresora Fiscal"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descripción para Factura
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Detalle técnico o alcance que aparecerá en la factura PDF..."
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unidad</label>
                  <input
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder="Unidad / Hora / Mes"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Precio Unitario (USD) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.priceUsd}
                    onChange={(e) => setForm({ ...form, priceUsd: e.target.value })}
                    placeholder="0.00"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Alícuota IVA
                  </label>
                  <select
                    value={form.taxRate}
                    onChange={(e) => setForm({ ...form, taxRate: e.target.value as TaxRateType })}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  >
                    <option value="16">IVA General (16%)</option>
                    <option value="8">Alícuota Reducida (8%)</option>
                    <option value="0">Exento (E)</option>
                  </select>
                </div>
              </div>

              {form.type === 'Producto' && (
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.trackInventory}
                      onChange={(e) => setForm({ ...form, trackInventory: e.target.checked })}
                      className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                    />
                    Controlar inventario disponible
                  </label>

                  {form.trackInventory && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600">Stock actual:</span>
                      <input
                        type="number"
                        min="0"
                        value={form.stock}
                        onChange={(e) => setForm({ ...form, stock: e.target.value })}
                        className="w-24 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-mono tabular-nums"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-md hover:bg-amber-800 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Guardando...' : editingId ? 'Actualizar' : 'Guardar en Catálogo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
