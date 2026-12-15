import { Routes } from '@angular/router';
import { AdminLayoutComponent } from './layout/admin-layout/admin-layout.component';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { guestGuard } from './core/guards/guest.guard';
import { featureGuard } from './core/guards/feature.guard';
import { AuthService } from './core/services/auth.service';
import { homePathFor } from './core/auth/home-path';
import { inject } from '@angular/core';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () =>
      import('./features/landing/landing.component').then((m) => m.LandingComponent),
    title: 'Sistema de Repuestos Lincoln | Cotiza tus repuestos',
  },
  ...(['terminos', 'privacidad', 'cookies'] as const).map((doc) => ({
    path: doc,
    data: { doc },
    loadComponent: () =>
      import('./features/legal/legal-page.component').then((m) => m.LegalPageComponent),
    title: `${{ terminos: 'Términos y Condiciones', privacidad: 'Política de Privacidad', cookies: 'Cookies' }[doc]} | Sistema de Repuestos Lincoln`,
  })),
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/login/login.component').then((m) => m.LoginComponent),
    title: 'Iniciar Sesión | Sistema de Repuestos',
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password.component').then(
        (m) => m.ForgotPasswordComponent,
      ),
    title: 'Recuperar Contraseña | Sistema de Repuestos',
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/auth/reset-password/reset-password.component').then(
        (m) => m.ResetPasswordComponent,
      ),
    title: 'Restablecer Contraseña | Sistema de Repuestos',
  },
  {
    path: '',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: 'dashboard',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'MANAGER', 'WAREHOUSE'] },
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
        title: 'Inicio | Sistema de Repuestos',
      },
      {
        path: 'proformas',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'MANAGER', 'SELLER'] },
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./features/proformas/proformas-list.component').then(
                (m) => m.ProformasListComponent,
              ),
            title: 'Listado de Proformas | Sistema de Repuestos',
          },
          {
            path: 'create',
            loadComponent: () =>
              import('./features/proformas/components/cotizador/cotizador.component').then(
                (m) => m.CotizadorComponent,
              ),
            title: 'Cotizador Rápido F2 | Sistema de Repuestos',
          },
        ],
      },
      {
        path: 'sales',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'MANAGER', 'SELLER'] },
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./features/sales/sales-list.component').then((m) => m.SalesListComponent),
            title: 'Historial de Ventas & Auditoría | Sistema de Repuestos',
          },
          {
            path: 'checkout',
            loadComponent: () =>
              import('./features/checkout/checkout.component').then((m) => m.CheckoutComponent),
            title: 'Checkout & Emisión Mostrador | Sistema de Repuestos',
          },
          {
            path: 'checkout/:proformaId',
            loadComponent: () =>
              import('./features/checkout/checkout.component').then((m) => m.CheckoutComponent),
            title: 'Checkout Proforma | Sistema de Repuestos',
          },
        ],
      },

      {
        path: 'promotions',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'MANAGER'] },
        loadComponent: () =>
          import('./features/promotions/promotions-list.component').then(
            (m) => m.PromotionsListComponent,
          ),
        title: 'Promociones & Descuentos Especiales | Sistema de Repuestos',
      },
      {
        path: 'catalog',
        loadComponent: () =>
          import('./features/catalog/catalog-list.component').then((m) => m.CatalogListComponent),
        title: 'Catálogo e Inventario | Sistema de Repuestos',
      },
      {
        path: 'bulk-import',
        canActivate: [roleGuard, featureGuard('bulkProductImport')],
        data: { roles: ['ADMIN', 'MANAGER'] },
        loadComponent: () =>
          import('./features/bulk-import/bulk-import.component').then((m) => m.BulkImportComponent),
        title: 'Carga Masiva de Productos | Sistema de Repuestos',
      },
      {
        path: 'price-history',
        canActivate: [roleGuard, featureGuard('priceHistory')],
        data: { roles: ['ADMIN', 'MANAGER', 'SELLER'] },
        loadComponent: () =>
          import('./features/price-history/price-history.component').then((m) => m.PriceHistoryComponent),
        title: 'Historial de Precios | Sistema de Repuestos',
      },
      {
        path: 'customers',
        loadComponent: () =>
          import('./features/customers/customers-list.component').then(
            (m) => m.CustomersListComponent,
          ),
        title: 'Clientes | Sistema de Repuestos',
      },
      {
        path: 'prospects',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'MANAGER', 'SELLER'] },
        loadComponent: () =>
          import('./features/prospects/prospects-list.component').then(
            (m) => m.ProspectsListComponent,
          ),
        title: 'Prospectos de Talleres | Sistema de Repuestos',
      },
      {
        path: 'web-quotes',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'MANAGER', 'SELLER'] },
        loadComponent: () =>
          import('./features/web-quotes/web-quotes-list.component').then(
            (m) => m.WebQuotesListComponent,
          ),
        title: 'Cotizaciones Web | Sistema de Repuestos',
      },
      {
        path: 'approvals',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'MANAGER'] },
        loadComponent: () =>
          import('./features/approvals/approvals-list.component').then(
            (m) => m.ApprovalsListComponent,
          ),
        title: 'Bandeja de Aprobaciones | Sistema de Repuestos',
      },
      {
        path: 'users',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN'] },
        loadComponent: () =>
          import('./features/users/users-list.component').then((m) => m.UsersListComponent),
        title: 'Usuarios y Perfiles | Sistema de Repuestos',
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => homePathFor(inject(AuthService).currentUser()?.role),
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
