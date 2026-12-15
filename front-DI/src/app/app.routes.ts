import { Routes } from '@angular/router';
import { MainLayoutComponent } from './core/layout/main-layout.component';
import { authGuard, guestGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/login.component').then((m) => m.LoginComponent),
    title: 'Centinela · Iniciar sesión'
  },
  {
    path: '',
    component: MainLayoutComponent,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'monitoreo'
      },
      // --- ADMINISTRATOR / SUPERVISOR ROUTES ---
      {
        path: 'monitoreo',
        canActivate: [roleGuard(['admin', 'auditor'])],
        loadComponent: () =>
          import('./features/monitoring/monitoring-dashboard.component').then(
            (m) => m.MonitoringDashboardComponent
          ),
        title: 'Centinela · Panel General de Cámaras'
      },
      {
        path: 'camara-en-vivo',
        canActivate: [roleGuard(['admin', 'auditor'])],
        loadComponent: () =>
          import('./features/live-camera/live-camera.component').then(
            (m) => m.LiveCameraComponent
          ),
        title: 'Centinela · Cámara en Vivo'
      },
      {
        path: 'incidentes',
        canActivate: [roleGuard(['admin', 'auditor'])],
        loadComponent: () =>
          import('./features/incidents/incidents-history.component').then(
            (m) => m.IncidentsHistoryComponent
          ),
        title: 'Centinela · Historial y Evidencia de Incidentes'
      },
      {
        path: 'infraestructura',
        canActivate: [roleGuard(['admin', 'auditor'])],
        loadComponent: () =>
          import('./features/infrastructure/infrastructure.component').then(
            (m) => m.InfrastructureComponent
          ),
        title: 'Centinela · Cámaras, Sirenas y Zonas'
      },
      {
        path: 'configuracion-ia',
        canActivate: [roleGuard(['admin', 'auditor'])],
        loadComponent: () =>
          import('./features/alerts-config/alerts-config.component').then(
            (m) => m.AlertsConfigComponent
          ),
        title: 'Centinela · Motor IA, Protocolos y Alertas'
      },
      {
        path: 'usuarios',
        canActivate: [roleGuard(['admin', 'auditor'])],
        loadComponent: () =>
          import('./features/users-terms/users-terms.component').then(
            (m) => m.UsersTermsComponent
          ),
        title: 'Centinela · Usuarios y Términos Legales'
      },

      // --- OPERATOR ROUTES ---
      {
        path: 'operador',
        canActivate: [roleGuard(['operator'])],
        children: [
          {
            path: '',
            pathMatch: 'full',
            redirectTo: 'inicio'
          },
          {
            path: 'inicio',
            loadComponent: () =>
              import('./features/operator/operator-home.component').then(
                (m) => m.OperatorHomeComponent
              ),
            title: 'Centinela · Inicio del Turno'
          },
          {
            path: 'monitoreo',
            loadComponent: () =>
              import('./features/operator/operator-live.component').then(
                (m) => m.OperatorLiveComponent
              ),
            title: 'Centinela · Monitoreo en Vivo'
          },
          {
            path: 'alertas',
            loadComponent: () =>
              import('./features/operator/operator-alerts.component').then(
                (m) => m.OperatorAlertsComponent
              ),
            title: 'Centinela · Bandeja de Alertas'
          },
          {
            path: 'historial',
            loadComponent: () =>
              import('./features/operator/operator-history.component').then(
                (m) => m.OperatorHistoryComponent
              ),
            title: 'Centinela · Historial de Incidentes'
          },
          {
            path: 'perfil',
            loadComponent: () =>
              import('./features/operator/operator-profile.component').then(
                (m) => m.OperatorProfileComponent
              ),
            title: 'Centinela · Mi Perfil y Preferencias'
          }
        ]
      }
    ]
  },
  {
    path: '**',
    redirectTo: 'login'
  }
];
