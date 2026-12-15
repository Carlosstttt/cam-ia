import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { CentinelaDataService } from './centinela-data.service';
import { TokenStorageService } from './token-storage.service';
import {
  Camera,
  Incident,
  OperatorPreferences,
  User,
  UserRole,
  Zone
} from '../models/database.models';

export interface LoginResult {
  success: boolean;
  user?: User;
  token?: string;
  errorMessage?: string;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly data = inject(CentinelaDataService);
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly router = inject(Router);

  readonly currentUser = this.data.currentUser;
  readonly isAuthenticated = this.tokenStorage.isAuthenticated;
  readonly accessToken = this.tokenStorage.accessToken;

  readonly operatorPreferences = signal<OperatorPreferences>({
    soundEnabled: true,
    screenNotifications: true,
    initialView: 'inicio'
  });

  readonly isOperator = computed(() => this.currentUser().role === 'operator');
  readonly isAdmin = computed(
    () => this.currentUser().role === 'admin' || this.currentUser().role === 'auditor'
  );

  readonly currentRoleLabel = computed(() => {
    const role = this.currentUser().role;
    if (role === 'operator') return 'Operador';
    if (role === 'admin') return 'Administrador';
    return 'Auditor';
  });

  readonly assignedZoneIds = computed<number[]>(() => {
    const user = this.currentUser();
    if (user.role !== 'operator') {
      return this.data.zones().map((z) => z.id);
    }
    return user.assigned_zone_ids ?? [1, 2, 4];
  });

  readonly assignedZones = computed<Zone[]>(() => {
    const ids = this.assignedZoneIds();
    return this.data.zones().filter((z) => ids.includes(z.id) && z.is_active);
  });

  readonly assignedCameras = computed<Camera[]>(() => {
    const ids = this.assignedZoneIds();
    return this.data.cameras().filter((c) => ids.includes(c.zone_id) && c.is_active);
  });

  readonly assignedOnlineCameras = computed<Camera[]>(() =>
    this.assignedCameras().filter((c) => c.status === 'online')
  );

  readonly assignedIncidents = computed<Incident[]>(() => {
    const camIds = new Set(this.assignedCameras().map((c) => c.id));
    return this.data.incidents().filter((inc) => camIds.has(inc.camera_id));
  });

  readonly assignedPendingIncidents = computed<Incident[]>(() =>
    this.assignedIncidents().filter((inc) => inc.review_status === 'pending')
  );

  readonly assignedReviewedTodayCount = computed<number>(() =>
    this.assignedIncidents().filter(
      (inc) => inc.review_status !== 'pending' && inc.occurred_at.startsWith('2026-11-18')
    ).length
  );

  constructor() {
    this.restoreSessionFromStorage();
  }

  /**
   * Authenticates against POST /api/auth/login, stores JWT, and verifies profile via GET /api/auth/me.
   */
  login(email: string, password: string, rememberMe = true): Observable<LoginResult> {
    return this.data.loginWithCredentials(email, password).pipe(
      tap((tokenRes) => {
        this.tokenStorage.saveSession(
          tokenRes.access_token,
          tokenRes.refresh_token,
          tokenRes.user,
          rememberMe
        );
        this.data.currentUser.set(tokenRes.user);
        this.data.clearNotice();
      }),
      switchMap((tokenRes) =>
        this.data.fetchAuthenticatedUser().pipe(
          tap((me) => {
            this.tokenStorage.updateStoredUser(me);
          }),
          map((me) => ({
            success: true,
            user: me,
            token: tokenRes.access_token
          })),
          catchError(() =>
            of<LoginResult>({
              success: true,
              user: tokenRes.user,
              token: tokenRes.access_token
            })
          )
        )
      ),
      catchError((err: HttpErrorResponse) => {
        this.tokenStorage.clearSession();
        let errorMessage = 'El correo o la contraseña no son correctos.';
        if (err.status === 0) {
          errorMessage = 'No se pudo conectar con el servidor Vigía (http://localhost:8000).';
        } else if (err.status === 403) {
          errorMessage =
            err.error?.detail ||
            'Esta cuenta se encuentra desactivada. Contacta al administrador del sistema.';
        } else if (typeof err.error?.detail === 'string') {
          errorMessage = err.error.detail;
        }
        return of<LoginResult>({
          success: false,
          errorMessage
        });
      })
    );
  }

  logout(): void {
    if (this.tokenStorage.accessToken()) {
      this.data.logoutSession().subscribe();
    }
    this.tokenStorage.clearSession();
    this.data.resetSessionState();
    this.router.navigate(['/login']);
  }

  hasRole(allowedRoles: UserRole[]): boolean {
    return this.isAuthenticated() && allowedRoles.includes(this.currentUser().role);
  }

  getHomeRouteForCurrentRole(): string {
    if (!this.isAuthenticated()) {
      return '/login';
    }
    if (this.isOperator()) {
      const pref = this.operatorPreferences().initialView;
      if (pref === 'monitoreo') return '/operador/monitoreo';
      if (pref === 'alertas') return '/operador/alertas';
      return '/operador/inicio';
    }
    return '/monitoreo';
  }

  updatePreferences(partial: Partial<OperatorPreferences>): void {
    this.operatorPreferences.update((curr) => ({ ...curr, ...partial }));
  }

  confirmIncidentAndSendWarning(incidentId: number, notes?: string): void {
    const inc = this.data.incidents().find((i) => i.id === incidentId);
    this.data.reviewIncident(incidentId, 'confirmed', notes);
    this.data.clearNotice();

    if (inc) {
      const now = new Date().toISOString();
      const activeContacts = this.data
        .emergencyContacts()
        .filter((c) => c.is_active && c.receives_email && c.email);

      activeContacts.forEach((contact, idx) => {
        this.data.notifications.update((list) => [
          {
            id: Math.max(...list.map((n) => n.id), 900) + 1 + idx,
            incident_id: incidentId,
            contact_id: contact.id,
            recipient_email: contact.email!,
            status: 'sent',
            error: null,
            sent_at: now
          },
          ...list
        ]);
      });

      const cam = this.data.getCameraById(inc.camera_id);
      if (cam) {
        this.data.sirens.update((sList) =>
          sList.map((s) => (s.zone_id === cam.zone_id && s.is_active ? { ...s, is_sounding: true } : s))
        );
      }
    }
  }

  dismissIncidentAsFalsePositive(incidentId: number, notes?: string): void {
    this.data.reviewIncident(incidentId, 'false_positive', notes);
    this.data.clearNotice();
  }

  changePassword(currentPassword: string, newPassword: string): boolean {
    if (!currentPassword || newPassword.length < 8) return false;
    return true;
  }

  private restoreSessionFromStorage(): void {
    const stored = this.tokenStorage.loadStoredSession();
    if (!stored) return;

    if (stored.user.status !== 'active') {
      this.tokenStorage.clearSession();
      return;
    }

    this.data.currentUser.set(stored.user);
    this.data.fetchAuthenticatedUser().subscribe({
      next: (user) => {
        this.tokenStorage.updateStoredUser(user);
      },
      error: () => {
        // 401 is handled by authInterceptor; keep local session on transient network error
      }
    });
  }
}
