import type {
  CatalogItem,
  Client,
  CompanySettings,
  Invoice,
  InvoiceStatus,
} from '../types/billing';

export interface AuthStatus {
  configured: boolean;
  envManaged: boolean;
}

export interface AuthUser {
  username: string;
  role: 'admin';
  envManaged: boolean;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

// Session token held strictly in JS memory (never persisted to localStorage/sessionStorage)
let memoryAuthToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function request<T>(url: string, options?: RequestInit, skipAuthRedirect = false): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };

  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (res.status === 401 && !skipAuthRedirect) {
    memoryAuthToken = null;
    unauthorizedHandler?.();
  }

  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore parse error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchAuthenticatedBlobUrl(url: string): Promise<string> {
  const headers: Record<string, string> = {};
  if (memoryAuthToken) {
    headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const res = await fetch(url, { headers });
  if (res.status === 401) {
    memoryAuthToken = null;
    unauthorizedHandler?.();
    throw new Error('Sesión expirada.');
  }
  if (!res.ok) {
    throw new Error(`No se pudo descargar el archivo (${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadAuthenticatedFile(url: string, filename: string): Promise<void> {
  const blobUrl = await fetchAuthenticatedBlobUrl(url);
  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }
}

export const api = {
  // Auth
  getAuthStatus: () => request<AuthStatus>('/api/auth/status', undefined, true),
  setupAdmin: (username: string, password: string) =>
    request<AuthResponse>(
      '/api/auth/setup',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      },
      true
    ),
  login: (username: string, password: string) =>
    request<AuthResponse>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      },
      true
    ),
  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, true).catch(() => ({
      ok: true,
    })),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // Settings
  getSettings: () => request<CompanySettings>('/api/settings'),
  updateSettings: (payload: Partial<CompanySettings>) =>
    request<CompanySettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Clients
  getClients: () => request<Client[]>('/api/clients'),
  createClient: (payload: Partial<Client>) =>
    request<Client>('/api/clients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateClient: (id: string, payload: Partial<Client>) =>
    request<Client>(`/api/clients/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteClient: (id: string) =>
    request<{ ok: boolean }>(`/api/clients/${id}`, {
      method: 'DELETE',
    }),

  // Catalog Items
  getItems: () => request<CatalogItem[]>('/api/items'),
  createItem: (payload: Partial<CatalogItem>) =>
    request<CatalogItem>('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateItem: (id: string, payload: Partial<CatalogItem>) =>
    request<CatalogItem>(`/api/items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteItem: (id: string) =>
    request<{ ok: boolean }>(`/api/items/${id}`, {
      method: 'DELETE',
    }),

  // Invoices
  getInvoices: () => request<Invoice[]>('/api/invoices'),
  createInvoice: (payload: Partial<Invoice>) =>
    request<Invoice>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateInvoice: (id: string, payload: Partial<Invoice>) =>
    request<Invoice>(`/api/invoices/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateInvoiceStatus: (id: string, status: InvoiceStatus) =>
    request<Invoice>(`/api/invoices/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  deleteInvoice: (id: string) =>
    request<{ ok: boolean }>(`/api/invoices/${id}`, {
      method: 'DELETE',
    }),

  // Protected Binary / CSV Routes
  getInvoicePdfPreviewUrl: (id: string) => `/api/invoices/${id}/pdf?preview=1`,
  getInvoicePdfDownloadUrl: (id: string) => `/api/invoices/${id}/pdf`,
  exportCsvUrl: (entity: 'clientes' | 'productos' | 'facturas') => `/api/export/${entity}`,
};
