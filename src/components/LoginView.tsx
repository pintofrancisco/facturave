import { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { api, type AuthResponse, type AuthStatus } from '../api/client';

interface LoginViewProps {
  authStatus: AuthStatus;
  onAuthenticated: (auth: AuthResponse) => void;
}

export function LoginView({ authStatus, onAuthenticated }: LoginViewProps) {
  const isSetup = !authStatus.configured;
  const [username, setUsername] = useState(isSetup ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setErrorMsg('Ingrese su usuario y contraseña.');
      return;
    }

    if (isSetup) {
      if (password.length < 8) {
        setErrorMsg('La contraseña debe tener al menos 8 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Las contraseñas no coinciden.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const response = isSetup
        ? await api.setupAdmin(cleanUser, password)
        : await api.login(cleanUser, password);
      onAuthenticated(response);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo validar el acceso. Intente nuevamente.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-7 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900">FacturaVE</span>
            {isSetup ? (
              <ShieldCheck className="w-5 h-5 text-amber-700" />
            ) : (
              <Lock className="w-5 h-5 text-amber-700" />
            )}
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            {isSetup ? 'Configurar Acceso Inicial' : 'Iniciar Sesión'}
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {isSetup
              ? 'Defina el usuario y contraseña del administrador para proteger los clientes, productos, facturas y archivos CSV.'
              : 'Ingrese sus credenciales para acceder al panel fiscal y a la gestión de facturación.'}
          </p>
        </div>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-md">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-slate-700 mb-1">
              Usuario
            </label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ej: admin"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
              Contraseña
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                required
                minLength={isSetup ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetup ? 'Mínimo 8 caracteres' : 'Ingrese su contraseña'}
                className="w-full rounded-md border border-slate-300 pl-3 pr-10 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isSetup && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Confirmar Contraseña
              </label>
              <input
                id="auth-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita la contraseña"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-xs font-semibold rounded-md bg-amber-700 text-white hover:bg-amber-800 transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting
              ? 'Verificando...'
              : isSetup
                ? 'Crear Administrador y Entrar'
                : 'Iniciar Sesión'}
          </button>
        </form>

        <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-400 text-center">
          Acceso protegido · Datos respaldados en servidor
        </div>
      </div>
    </div>
  );
}
