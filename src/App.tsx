import { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { CatalogItem, Client, CompanySettings, Invoice } from './types/billing';
import {
  api,
  setAuthToken,
  setUnauthorizedHandler,
  type AuthResponse,
  type AuthStatus,
  type AuthUser,
} from './api/client';
import { DashboardView } from './components/DashboardView';
import { InvoicesView } from './components/InvoicesView';
import { ClientsView } from './components/ClientsView';
import { CatalogView } from './components/CatalogView';
import { SettingsView } from './components/SettingsView';
import { LoginView } from './components/LoginView';

type TabId = 'dashboard' | 'invoices' | 'clients' | 'catalog' | 'settings';

const TAB_LABELS: Record<TabId, string> = {
  dashboard: 'Resumen Ejecutivo',
  invoices: 'Facturación y PDF',
  clients: 'Clientes Fiscales',
  catalog: 'Productos y Servicios',
  settings: 'Configuración Fiscal',
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [builderOpenSignal, setBuilderOpenSignal] = useState(0);
  const [previewInvoiceSignal, setPreviewInvoiceSignal] = useState<Invoice | null>(null);

  const handleSignOut = useCallback(async () => {
    await api.logout();
    setAuthToken(null);
    setAuthUser(null);
    setSettings(null);
    setClients([]);
    setItems([]);
    setInvoices([]);
    setMobileMenuOpen(false);
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setAuthUser(null);
      setSettings(null);
      setClients([]);
      setItems([]);
      setInvoices([]);
      api.getAuthStatus().then(setAuthStatus).catch(() => {});
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    api
      .getAuthStatus()
      .then((status) => setAuthStatus(status))
      .catch(() => setAuthStatus({ configured: true, envManaged: false }))
      .finally(() => setAuthChecking(false));
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [s, c, it, inv] = await Promise.all([
        api.getSettings(),
        api.getClients(),
        api.getItems(),
        api.getInvoices(),
      ]);
      setSettings(s);
      setClients(c);
      setItems(it);
      setInvoices(inv);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error conectando con el servidor.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleAuthenticated = (auth: AuthResponse) => {
    setAuthToken(auth.token);
    setAuthUser(auth.user);
    setAuthStatus({ configured: true, envManaged: auth.user.envManaged });
    setActiveTab('dashboard');
    fetchAll();
  };

  const refreshClients = async () => {
    const data = await api.getClients();
    setClients(data);
  };

  const refreshItems = async () => {
    const data = await api.getItems();
    setItems(data);
  };

  const refreshInvoices = async () => {
    const [inv, s, it] = await Promise.all([
      api.getInvoices(),
      api.getSettings(),
      api.getItems(),
    ]);
    setInvoices(inv);
    setSettings(s);
    setItems(it);
  };

  const handleUpdateBcvRate = async (newRate: number) => {
    const updated = await api.updateSettings({ bcvRate: newRate });
    setSettings(updated);
  };

  const triggerNewInvoice = () => {
    setActiveTab('invoices');
    setBuilderOpenSignal((n) => n + 1);
    setMobileMenuOpen(false);
  };

  const triggerPreviewInvoice = (invoice: Invoice) => {
    setActiveTab('invoices');
    setPreviewInvoiceSignal(invoice);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-xs font-medium text-slate-500">Verificando estado de seguridad...</div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <LoginView
        authStatus={authStatus || { configured: true, envManaged: false }}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const navItems: { id: TabId; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
    { id: 'invoices', label: 'Facturas', icon: FileText, count: invoices.length },
    { id: 'clients', label: 'Clientes', icon: Users, count: clients.length },
    { id: 'catalog', label: 'Productos y Servicios', icon: Package, count: items.length },
    { id: 'settings', label: 'Configuración', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            FacturaVE
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-50 text-amber-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-700' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs space-y-3">
          {settings && (
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-800 truncate">
                {settings.tradeName || settings.businessName}
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                {settings.rif} <span aria-hidden="true">·</span> Bs. {settings.bcvRate.toFixed(2)}/USD
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="font-mono text-[11px] text-slate-600 truncate">
              {authUser.username}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-red-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-lg font-bold tracking-tight text-slate-900">FacturaVE</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                      active
                        ? 'bg-amber-50 text-amber-800'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 ${active ? 'text-amber-700' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && (
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="font-mono text-slate-600 truncate">{authUser.username}</span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-red-700"
              >
                <LogOut className="w-3.5 h-3.5" />
                Salir
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (Strict Contextual Breadcrumb + Single Primary Action) */}
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Panel Fiscal</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {TAB_LABELS[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {settings && (
              <span className="hidden md:inline text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                BCV Bs. {settings.bcvRate.toFixed(2)}
              </span>
            )}
            <button
              type="button"
              onClick={triggerNewInvoice}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva Factura
            </button>
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {loading ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((k) => (
                  <div key={k} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : loadError || !settings ? (
            <div className="bg-white border border-red-200 rounded-lg p-8 text-center space-y-3">
              <p className="text-sm font-medium text-red-700">
                {loadError || 'No se pudo cargar la configuración del sistema.'}
              </p>
              <button
                type="button"
                onClick={fetchAll}
                className="px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  settings={settings}
                  clients={clients}
                  items={items}
                  invoices={invoices}
                  onUpdateBcvRate={handleUpdateBcvRate}
                  onNavigate={setActiveTab}
                  onNewInvoice={triggerNewInvoice}
                  onPreviewInvoice={triggerPreviewInvoice}
                />
              )}

              {activeTab === 'invoices' && (
                <InvoicesView
                  invoices={invoices}
                  clients={clients}
                  items={items}
                  settings={settings}
                  builderOpenSignal={builderOpenSignal}
                  previewInvoiceSignal={previewInvoiceSignal}
                  onClearPreviewSignal={() => setPreviewInvoiceSignal(null)}
                  onInvoicesChanged={refreshInvoices}
                />
              )}

              {activeTab === 'clients' && (
                <ClientsView clients={clients} onClientsChanged={refreshClients} />
              )}

              {activeTab === 'catalog' && (
                <CatalogView
                  items={items}
                  bcvRate={settings.bcvRate}
                  onItemsChanged={refreshItems}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  authUser={authUser}
                  onSettingsUpdated={setSettings}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
