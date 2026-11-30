// Frontend route guard: blocks private app routes when there is no active token or the role cannot access the requested route.
import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateChildFn, CanActivateFn, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { APP_ROUTE_PATHS, APP_STORAGE_KEYS } from '../constants/app.constants';
import { homeForRole, normalizeRole, roleCanAccessRoute, saveReturnUrl } from '../auth/return-url';

const hasToken = (): boolean => {
  const token = localStorage.getItem(APP_STORAGE_KEYS.token);

  return !!token && token !== 'null' && token.trim() !== '';
};

const canAccessPrivateRoute = (_route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean | UrlTree => {
  const router = inject(Router);
  const url = state.url;

  if (!hasToken()) {
    // Guarda el destino (p. ej. el enlace de evaluación) para volver tras el login.
    saveReturnUrl(url);
    return router.createUrlTree([APP_ROUTE_PATHS.login], { queryParams: { returnUrl: url } });
  }

  const role = normalizeRole(localStorage.getItem(APP_STORAGE_KEYS.role));
  if (role && !roleCanAccessRoute(role, url)) {
    // Enlace de evaluación abierto con una cuenta que no es de cliente: pedir la cuenta correcta.
    if (url.toLowerCase().startsWith('/app/requests/evaluation/')) {
      saveReturnUrl(url);
      return router.createUrlTree([APP_ROUTE_PATHS.login], { queryParams: { returnUrl: url, motivo: 'cuenta' } });
    }
    return router.createUrlTree([homeForRole(role)]);
  }

  return true;
};

export const authGuard: CanActivateFn = (route, state) => canAccessPrivateRoute(route, state);

export const authChildGuard: CanActivateChildFn = (childRoute, state) => canAccessPrivateRoute(childRoute, state);
