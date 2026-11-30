// Recuerda a qué ruta privada quería entrar la persona (p. ej. el enlace de evaluación
// que llegó por correo o SMS) para llevarla ahí después del login y del MFA.
import { APP_ROUTE_PATHS, APP_STORAGE_KEYS } from '../constants/app.constants';

const KEY = 'auth_return_url';

export const normalizeRole = (value: string | null | undefined): string =>
  (value || '').toUpperCase().replace(/^ROLE_/, '').trim();

export const roleCanAccessRoute = (role: string, url: string): boolean => {
  const u = url.toLowerCase();
  const r = normalizeRole(role);
  if (r === 'ADMIN') return u.includes('/app/admin/') || u.includes('/app/dashboard') || u.includes('/app/profile');
  if (r === 'PROVEEDOR') return u.includes('/app/provider/') || u.includes('/app/profile');
  return u.includes('/app/dashboard') || u.includes('/app/rfq/') || u.includes('/app/requests')
    || u.includes('/app/history') || u.includes('/app/profile');
};

/** Solo rutas internas de la app: evita redirecciones abiertas a otros sitios. */
const isSafe = (url: string | null | undefined): url is string =>
  !!url && url.startsWith('/app/') && !url.startsWith('//');

export const saveReturnUrl = (url: string | null | undefined): void => {
  if (isSafe(url)) sessionStorage.setItem(KEY, url);
};

export const peekReturnUrl = (): string | null => {
  const url = sessionStorage.getItem(KEY);
  return isSafe(url) ? url : null;
};

export const clearReturnUrl = (): void => sessionStorage.removeItem(KEY);

export const homeForRole = (role: string): string => {
  const r = normalizeRole(role);
  return r === 'ADMIN' ? APP_ROUTE_PATHS.adminDashboard : r === 'PROVEEDOR' ? APP_ROUTE_PATHS.providerDashboard : APP_ROUTE_PATHS.clientDashboard;
};

/** Destino tras iniciar sesión: la ruta pendiente si el rol puede verla; si no, su inicio. */
export const consumeReturnUrl = (role: string): string => {
  const url = peekReturnUrl();
  clearReturnUrl();
  return url && roleCanAccessRoute(role, url) ? url : homeForRole(role);
};

/** Cierra la sesión local (mismo efecto que "Cerrar sesión"). */
export const clearSession = (): void => {
  localStorage.removeItem(APP_STORAGE_KEYS.token);
  localStorage.removeItem(APP_STORAGE_KEYS.role);
  localStorage.removeItem(APP_STORAGE_KEYS.rfqCart);
  localStorage.removeItem(APP_STORAGE_KEYS.selectedProvider);
  localStorage.removeItem(APP_STORAGE_KEYS.currentSolicitudId);
  localStorage.removeItem('auth_user_email');
  localStorage.removeItem('auth_user_id');
};
