import { useMemo, useState } from 'react';
import { Download, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import type { Client, IvaCondition, RifPrefix, TaxpayerType } from '../types/billing';
import {
  formatRifInput,
  RIF_PREFIX_LABELS,
  VENEZUELA_DEFAULT_CITIES,
  VENEZUELA_STATES,
} from '../utils/venezuela';
import { api, downloadAuthenticatedFile } from '../api/client';

interface ClientsViewProps {
  clients: Client[];
  onClientsChanged: () => Promise<void>;
}

interface ClientFormState {
  rifPrefix: RifPrefix;
  rifNumber: string;
  taxpayerType: TaxpayerType;
  ivaCondition: IvaCondition;
  retentionRate: number;
  businessName: string;
  tradeName: string;
  email: string;
  phone: string;
  state: string;
  municipality: string;
  city: string;
  parish: string;
  fiscalAddress: string;
  postalCode: string;
  notes: string;
}

const EMPTY_FORM: ClientFormState = {
  rifPrefix: 'J',
  rifNumber: '',
  taxpayerType: 'Persona Jurídica',
  ivaCondition: 'Contribuyente Ordinario',
  retentionRate: 0,
  businessName: '',
  tradeName: '',
  email: '',
  phone: '+58 ',
  state: 'Distrito Capital',
  municipality: 'Libertador',
  city: 'Caracas',
  parish: '',
  fiscalAddress: '',
  postalCode: '',
  notes: '',
};

export function ClientsView({ clients, onClientsChanged }: ClientsViewProps) {
  const [search, setSearch] = useState('');
  const [conditionFilter, setConditionFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ClientFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (conditionFilter !== 'all' && c.ivaCondition !== conditionFilter) return false;
      if (!q) return true;
      return (
        c.businessName.toLowerCase().includes(q) ||
        c.rifFormatted.toLowerCase().includes(q) ||
        (c.tradeName || '').toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q)
      );
    });
  }, [clients, search, conditionFilter]);

  const rifPreview = useMemo(
    () => formatRifInput(form.rifPrefix, form.rifNumber),
    [form.rifPrefix, form.rifNumber]
  );

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (client: Client) => {
    setEditingId(client.id);
    setForm({
      rifPrefix: client.rifPrefix,
      rifNumber: client.rifNumber,
      taxpayerType: client.taxpayerType,
      ivaCondition: client.ivaCondition,
      retentionRate: client.retentionRate,
      businessName: client.businessName,
      tradeName: client.tradeName || '',
      email: client.email,
      phone: client.phone,
      state: client.state,
      municipality: client.municipality,
      city: client.city,
      parish: client.parish,
      fiscalAddress: client.fiscalAddress,
      postalCode: client.postalCode || '',
      notes: client.notes || '',
    });
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!rifPreview.isValid) {
      setErrorMsg(rifPreview.error || 'RIF o Cédula inválido.');
      return;
    }
    if (!form.businessName.trim() || !form.fiscalAddress.trim()) {
      setErrorMsg('Razón Social y Dirección Fiscal son obligatorios según normativa SENIAT.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await api.updateClient(editingId, form);
      } else {
        await api.createClient(form);
      }
      await onClientsChanged();
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (client: Client) => {
    setErrorMsg(null);
    try {
      await api.deleteClient(client.id);
      await onClientsChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo eliminar el cliente.');
    }
  };

  const suggestedCities = VENEZUELA_DEFAULT_CITIES[form.state] || [];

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
              placeholder="Buscar por RIF, razón social, ciudad..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'Contribuyente Ordinario', label: 'Ordinarios' },
              { id: 'Contribuyente Especial', label: 'Especiales' },
              { id: 'Contribuyente Formal / Exento', label: 'Formales' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setConditionFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  conditionFilter === tab.id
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
              downloadAuthenticatedFile(api.exportCsvUrl('clientes'), 'clientes.csv')
            }
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Registrar Cliente
          </button>
        </div>
      </div>

      {errorMsg && !modalOpen && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-md flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="text-red-600 hover:text-red-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Clients Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">RIF / Cédula</th>
                <th className="py-3 px-4">Razón Social y Contacto</th>
                <th className="py-3 px-4">Condición IVA</th>
                <th className="py-3 px-4">Ubicación Fiscal</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    No se encontraron clientes con los criterios aplicados.
                  </td>
                </tr>
              ) : (
                filteredClients.map((client) => (
                  <tr key={client.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap align-top">
                      <div className="font-mono font-bold text-slate-900">
                        {client.rifFormatted}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{client.taxpayerType}</div>
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-xs">
                      <div className="font-semibold text-slate-900">{client.businessName}</div>
                      {client.tradeName && (
                        <div className="text-[11px] text-amber-700 font-medium">
                          {client.tradeName}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {client.phone} <span aria-hidden="true">·</span> {client.email || 'Sin correo'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      <div className="font-medium text-slate-800">{client.ivaCondition}</div>
                      {client.ivaCondition === 'Contribuyente Especial' && (
                        <div className="text-[11px] font-mono text-amber-700 mt-0.5">
                          Retención IVA: {client.retentionRate}%
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-sm">
                      <div className="font-medium text-slate-800">
                        {client.city}, Mun. {client.municipality} <span aria-hidden="true">·</span>{' '}
                        Edo. {client.state}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                        {client.fiscalAddress}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right align-top whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openEdit(client)}
                          title="Editar datos fiscales"
                          className="p-1.5 rounded text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(client)}
                          title="Eliminar cliente"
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

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-3xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingId ? 'Editar Datos Fiscales del Cliente' : 'Registrar Cliente (SENIAT Venezuela)'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Complete el RIF, condición frente al IVA y domicilio fiscal completo para emisión de facturas.
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {errorMsg && (
                <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-md">
                  {errorMsg}
                </div>
              )}

              {/* Identificación Fiscal */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Prefijo RIF / C.I.
                  </label>
                  <select
                    value={form.rifPrefix}
                    onChange={(e) => {
                      const prefix = e.target.value as RifPrefix;
                      const autoType: TaxpayerType =
                        prefix === 'J'
                          ? 'Persona Jurídica'
                          : prefix === 'G'
                            ? 'Ente Gubernamental'
                            : prefix === 'E' || prefix === 'P'
                              ? 'Extranjero'
                              : 'Persona Natural';
                      setForm({ ...form, rifPrefix: prefix, taxpayerType: autoType });
                    }}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  >
                    {(Object.keys(RIF_PREFIX_LABELS) as RifPrefix[]).map((p) => (
                      <option key={p} value={p}>
                        {RIF_PREFIX_LABELS[p]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Número de RIF / Cédula *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.rifNumber}
                    onChange={(e) => setForm({ ...form, rifNumber: e.target.value })}
                    placeholder="Ej: 40123456-7 o 18452910"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                  <div
                    className={`mt-1 text-[11px] font-mono ${
                      rifPreview.isValid ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    Formato: {rifPreview.formatted}
                  </div>
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Condición frente al IVA (SENIAT)
                  </label>
                  <select
                    value={form.ivaCondition}
                    onChange={(e) => {
                      const cond = e.target.value as IvaCondition;
                      setForm({
                        ...form,
                        ivaCondition: cond,
                        retentionRate: cond === 'Contribuyente Especial' ? 75 : 0,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  >
                    <option value="Contribuyente Ordinario">Contribuyente Ordinario</option>
                    <option value="Contribuyente Especial">Contribuyente Especial (Agente Retención)</option>
                    <option value="Contribuyente Formal / Exento">Contribuyente Formal / Exento</option>
                  </select>
                </div>
              </div>

              {form.ivaCondition === 'Contribuyente Especial' && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-md p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-amber-900">
                      Agente de Retención del IVA
                    </div>
                    <div className="text-[11px] text-amber-800">
                      Indique el porcentaje de retención aplicable (75% estándar o 100%).
                    </div>
                  </div>
                  <select
                    value={form.retentionRate}
                    onChange={(e) => setForm({ ...form, retentionRate: Number(e.target.value) })}
                    className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-mono font-semibold text-slate-900"
                  >
                    <option value={75}>Retención 75%</option>
                    <option value={100}>Retención 100%</option>
                  </select>
                </div>
              )}

              {/* Razón Social y Contacto */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Razón Social o Nombre Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.businessName}
                    onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                    placeholder="Ej: INVERSIONES CARACAS C.A."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nombre Comercial (Opcional)
                  </label>
                  <input
                    type="text"
                    value={form.tradeName}
                    onChange={(e) => setForm({ ...form, tradeName: e.target.value })}
                    placeholder="Ej: Inversiones Caracas"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Teléfono de Contacto *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+58 412-0000000 / +58 212-0000000"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Correo Electrónico de Facturación
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="administracion@empresa.com.ve"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
              </div>

              {/* Ubicación Geográfica Venezuela */}
              <div className="pt-2 border-t border-slate-200 space-y-4">
                <div className="text-xs font-semibold text-slate-800">
                  Domicilio Fiscal (Venezuela)
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Estado *</label>
                    <select
                      value={form.state}
                      onChange={(e) => {
                        const newState = e.target.value;
                        const cities = VENEZUELA_DEFAULT_CITIES[newState] || [];
                        setForm({
                          ...form,
                          state: newState,
                          city: cities[0] || form.city,
                        });
                      }}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                    >
                      {VENEZUELA_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Municipio *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.municipality}
                      onChange={(e) => setForm({ ...form, municipality: e.target.value })}
                      placeholder="Ej: Chacao"
                      className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Ciudad *</label>
                    <input
                      type="text"
                      required
                      list="ve-cities-list"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder="Ej: Caracas"
                      className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                    />
                    <datalist id="ve-cities-list">
                      {suggestedCities.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Parroquia / Sector
                    </label>
                    <input
                      type="text"
                      value={form.parish}
                      onChange={(e) => setForm({ ...form, parish: e.target.value })}
                      placeholder="Ej: El Rosal"
                      className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-9">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Dirección Fiscal Exacta (Av. / Calle / Edificio / Piso / Local) *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.fiscalAddress}
                      onChange={(e) => setForm({ ...form, fiscalAddress: e.target.value })}
                      placeholder="Av. Principal, Edif. Centro Empresarial, Piso 3, Oficina 3-A"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Zona Postal
                    </label>
                    <input
                      type="text"
                      value={form.postalCode}
                      onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                      placeholder="1060"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Notas Internas (Opcional)
                  </label>
                  <input
                    type="text"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Condiciones especiales, persona de contacto, etc."
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                  />
                </div>
              </div>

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
                  {submitting ? 'Guardando...' : editingId ? 'Actualizar Cliente' : 'Guardar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
