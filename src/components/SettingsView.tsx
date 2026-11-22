import { useState } from 'react';
import { Check, KeyRound, Save } from 'lucide-react';
import type { CompanySettings } from '../types/billing';
import { VENEZUELA_STATES } from '../utils/venezuela';
import { api, type AuthUser } from '../api/client';

interface SettingsViewProps {
  settings: CompanySettings;
  authUser: AuthUser;
  onSettingsUpdated: (updated: CompanySettings) => void;
}

export function SettingsView({ settings, authUser, onSettingsUpdated }: SettingsViewProps) {
  const [form, setForm] = useState<CompanySettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedFeedback(false);
    try {
      const updated = await api.updateSettings(form);
      onSettingsUpdated(updated);
      setForm(updated);
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword.length < 8) {
      setPwMessage({ type: 'err', text: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage({ type: 'err', text: 'Las contraseñas nuevas no coinciden.' });
      return;
    }

    setPwSaving(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMessage({ type: 'ok', text: 'Contraseña actualizada correctamente.' });
    } catch (err) {
      setPwMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.',
      });
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-8">
      <form onSubmit={handleSubmit} className="space-y-6">
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-md">
            {errorMsg}
          </div>
        )}

        {/* Datos Fiscales Emisor */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Datos Fiscales de la Empresa Emisora</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Esta información encabeza todas las facturas previsualizadas y los documentos PDF generados.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Razón Social (SENIAT) *
              </label>
              <input
                type="text"
                required
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nombre Comercial</label>
              <input
                type="text"
                value={form.tradeName}
                onChange={(e) => setForm({ ...form, tradeName: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">RIF Emisor *</label>
              <input
                type="text"
                required
                value={form.rif}
                onChange={(e) => setForm({ ...form, rif: e.target.value.toUpperCase() })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teléfonos</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Correo de Facturación
              </label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ciudad</label>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
                <select
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                >
                  {VENEZUELA_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Domicilio Fiscal Completo *
              </label>
              <input
                type="text"
                required
                value={form.fiscalAddress}
                onChange={(e) => setForm({ ...form, fiscalAddress: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
            </div>
          </div>
        </div>

        {/* Correlativos y Tasas */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Correlativos SENIAT y Tasa BCV</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Numeración automática de facturas, número de control e intercambio de divisas.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prefijo Factura</label>
              <input
                type="text"
                value={form.invoicePrefix}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Próximo N° Factura
              </label>
              <input
                type="number"
                min="1"
                value={form.nextInvoiceNumber}
                onChange={(e) => setForm({ ...form, nextInvoiceNumber: Number(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Prefijo Control</label>
              <input
                type="text"
                value={form.controlPrefix}
                onChange={(e) => setForm({ ...form, controlPrefix: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Próximo N° Control
              </label>
              <input
                type="number"
                min="1"
                value={form.nextControlNumber}
                onChange={(e) => setForm({ ...form, nextControlNumber: Number(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tasa BCV (Bs./USD)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={form.bcvRate}
                onChange={(e) => setForm({ ...form, bcvRate: Number(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Datos Bancarios / Pago Móvil (Visible en PDF)
            </label>
            <input
              type="text"
              value={form.bankDetails}
              onChange={(e) => setForm({ ...form, bankDetails: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nota Legal al Pie de Factura
            </label>
            <textarea
              rows={2}
              value={form.invoiceFooterNote}
              onChange={(e) => setForm({ ...form, invoiceFooterNote: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Pie de Imprenta Autorizada (Forma Libre SENIAT) */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Pie de Imprenta Autorizada (Forma Libre)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Datos de la imprenta autorizada y rango de números de control visibles en el pie del documento.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nombre Corto Imprenta</label>
              <input
                type="text"
                value={form.printerAuth?.printerName || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      printerName: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Razón Social Imprenta</label>
              <input
                type="text"
                value={form.printerAuth?.printerLegalName || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      printerLegalName: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">RIF Imprenta</label>
              <input
                type="text"
                value={form.printerAuth?.printerRif || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      printerRif: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Dirección de la Imprenta</label>
              <input
                type="text"
                value={form.printerAuth?.printerAddress || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      printerAddress: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Providencia</label>
              <input
                type="text"
                value={form.printerAuth?.providencia || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      providencia: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Autorización SENIAT</label>
              <input
                type="text"
                value={form.printerAuth?.authorizationCode || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      authorizationCode: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fecha / Región</label>
              <input
                type="text"
                value={form.printerAuth?.authorizationDateRegion || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      authorizationDateRegion: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fecha Impresión</label>
              <input
                type="text"
                value={form.printerAuth?.printDate || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      printDate: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Cantidad</label>
              <input
                type="text"
                value={form.printerAuth?.printQuantity || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      printQuantity: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Control Desde el N°</label>
              <input
                type="text"
                value={form.printerAuth?.controlRangeFrom || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      controlRangeFrom: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Control Hasta el N°</label>
              <input
                type="text"
                value={form.printerAuth?.controlRangeTo || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    printerAuth: {
                      ...(form.printerAuth || ({} as NonNullable<CompanySettings['printerAuth']>)),
                      controlRangeTo: e.target.value,
                    },
                  })
                }
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          {savedFeedback && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Check className="w-4 h-4" />
              Configuración fiscal guardada
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Guardando...' : 'Guardar Configuración'}
          </button>
        </div>
      </form>

      {/* Seguridad de Acceso */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Seguridad y Contraseña de Acceso</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Usuario activo: <span className="font-mono font-semibold text-slate-800">{authUser.username}</span>
            </p>
          </div>
        </div>

        {authUser.envManaged ? (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3.5">
            El acceso está gestionado mediante variables de entorno del servidor (<code>ADMIN_PASSWORD</code>). Para cambiar la contraseña, actualice el secreto en la configuración del entorno.
          </p>
        ) : (
          <form onSubmit={handleChangePassword} className="space-y-4">
            {pwMessage && (
              <div
                className={`text-xs px-3.5 py-2.5 rounded-md border ${
                  pwMessage.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {pwMessage.text}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contraseña Actual *
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nueva Contraseña (mín. 8 caracteres) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirmar Nueva Contraseña *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={pwSaving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4 text-amber-700" />
                {pwSaving ? 'Actualizando...' : 'Actualizar Contraseña'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
