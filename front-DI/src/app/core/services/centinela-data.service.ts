import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, catchError, map, of, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TokenStorageService } from './token-storage.service';
import {
  AIOperationalMetrics,
  AIStatusResponse,
  Camera,
  CameraCreate,
  CameraStatusResponse,
  CameraUpdate,
  CategoryUpdate,
  ContactType,
  EmergencyContact,
  EmergencyContactCreate,
  EmergencyContactUpdate,
  Evidence,
  FalseAlarmStats,
  Incident,
  IncidentCategory,
  IncidentReviewRequest,
  IncidentSimulateRequest,
  LogoutResponse,
  MP4TestStreamRequest,
  NotificationLog,
  NotificationStatus,
  PaginatedResponse,
  Protocol,
  ProtocolCreate,
  ProtocolUpdate,
  ReviewStatus,
  Siren,
  SirenCommandResponse,
  SirenCreate,
  SirenUpdate,
  StatsByCategoryItem,
  StatsByHourItem,
  StatsOverview,
  TermsAcceptance,
  TermsAcceptRequest,
  TermsAndConditions,
  TermsCreate,
  TokenResponse,
  User,
  UserCreate,
  UserRole,
  UserStatus,
  UserTermsStatusResponse,
  UserUpdate,
  WsAlertEvent,
  Zone,
  ZoneCreate,
  ZoneUpdate
} from '../models/database.models';

@Injectable({
  providedIn: 'root'
})
export class CentinelaDataService {
  private readonly http = inject(HttpClient);
  private readonly snackBar = inject(MatSnackBar);
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly apiUrl = environment.apiUrl;

  // UI Theme & Banner Notice State
  readonly darkMode = signal<boolean>(false);
  readonly noticeMessage = signal<string>('');

  // --- LOADING SIGNALS ---
  readonly loadingZones = signal<boolean>(false);
  readonly loadingCameras = signal<boolean>(false);
  readonly loadingSirens = signal<boolean>(false);
  readonly loadingCategories = signal<boolean>(false);
  readonly loadingProtocols = signal<boolean>(false);
  readonly loadingContacts = signal<boolean>(false);
  readonly loadingNotifications = signal<boolean>(false);
  readonly loadingUsers = signal<boolean>(false);
  readonly loadingTerms = signal<boolean>(false);
  readonly loadingIncidents = signal<boolean>(false);
  readonly loadingStats = signal<boolean>(false);

  // --- 4. USERS & TERMS (Connected to /api/users & /api/terms) ---
  readonly users = signal<User[]>([]);

  readonly currentUser = signal<User>({
    id: 0,
    name: 'Invitado',
    email: '',
    role: 'operator',
    status: 'active',
    created_at: new Date().toISOString()
  });

  readonly termsStatus = signal<UserTermsStatusResponse | null>(null);
  readonly activeCurrentTerms = signal<TermsAndConditions | null>(null);
  readonly termsLoading = signal<boolean>(false);
  readonly termsSubmitting = signal<boolean>(false);
  readonly termsError = signal<string>('');

  readonly termsList = signal<TermsAndConditions[]>([]);
  readonly termsAcceptances = signal<TermsAcceptance[]>([]);

  // --- 1. INFRASTRUCTURE (Connected to /api/zones, /api/cameras, /api/sirens) ---
  readonly zones = signal<Zone[]>([]);
  readonly cameras = signal<Camera[]>([]);
  readonly sirens = signal<Siren[]>([]);

  // --- 2. INCIDENTS & EVIDENCE (Connected to /api/categories, /api/incidents, /api/evidence) ---
  readonly categories = signal<IncidentCategory[]>([]);
  readonly incidents = signal<Incident[]>([]);
  readonly evidenceList = signal<Evidence[]>([]);

  // --- 3. ALERTS & PROTOCOLS (Connected to /api/protocols, /api/contacts, /api/notifications) ---
  readonly protocols = signal<Protocol[]>([]);
  readonly emergencyContacts = signal<EmergencyContact[]>([]);
  readonly notifications = signal<NotificationLog[]>([]);

  // --- 5. STATS & AI METRICS (Connected to /api/stats/* & /api/ai/metrics) ---
  readonly statsOverview = signal<StatsOverview>({
    total_incidents: 0,
    pending_count: 0,
    confirmed_count: 0,
    false_positive_count: 0,
    active_alarms_count: 0,
    avg_silence_response_seconds: 0
  });
  readonly statsByHour = signal<StatsByHourItem[]>([]);
  readonly statsByCategory = signal<StatsByCategoryItem[]>([]);
  readonly falseAlarmStats = signal<FalseAlarmStats>({
    confirmed_count: 0,
    false_positive_count: 0,
    total_evaluated: 0,
    false_alarm_percentage: 0
  });
  readonly aiMetrics = signal<AIOperationalMetrics>({
    confirmed_true_positives: 0,
    false_positives: 0,
    pending_review: 0,
    total_evaluated: 0,
    operational_precision: null,
    note: ''
  });
  readonly hourlyAlerts = signal<number[]>(Array(24).fill(0));

  // --- 6. AI PIPELINE & MP4 TEST STREAM STATE ---
  readonly aiStatus = signal<AIStatusResponse | null>(null);
  readonly aiEnabledCameraIds = signal<number[]>([]);
  readonly mp4TestActive = signal<boolean>(false);
  readonly mp4TestStatus = signal<CameraStatusResponse | null>(null);
  readonly mp4TestStreamNonce = signal<number>(Date.now());

  // --- COMPUTED SELECTORS ---
  readonly pendingIncidents = computed(() =>
    this.incidents().filter((i) => i.review_status === 'pending')
  );

  readonly priorityIncident = computed(() => {
    const pending = this.pendingIncidents();
    return pending.length > 0 ? pending[0] : null;
  });

  readonly activeAlarmsCount = computed(
    () => this.incidents().filter((i) => i.alarm_active).length
  );

  readonly currentTerms = computed<TermsAndConditions | null>(
    () =>
      this.activeCurrentTerms() ??
      this.termsList().find((t) => t.is_current) ??
      this.termsList()[0] ??
      null
  );

  readonly hasCurrentUserAcceptedTerms = computed(() => {
    const status = this.termsStatus();
    if (!status) return true;
    return !status.has_current_terms || status.accepted;
  });

  readonly mustShowTermsModal = computed(() => {
    const status = this.termsStatus();
    return (
      !!status &&
      status.has_current_terms &&
      !status.accepted &&
      !!this.activeCurrentTerms()
    );
  });

  // --- UI FEEDBACK HELPERS ---
  showNotice(msg: string): void {
    this.noticeMessage.set(msg);
  }

  clearNotice(): void {
    this.noticeMessage.set('');
  }

  notifySuccess(msg: string): void {
    this.showNotice(msg);
    this.snackBar.open(msg, 'OK', {
      duration: 3200,
      horizontalPosition: 'end',
      verticalPosition: 'bottom'
    });
  }

  notifyError(err: unknown, fallback: string): string {
    const message = this.extractHttpErrorMessage(err, fallback);
    this.snackBar.open(message, 'Cerrar', {
      duration: 5000,
      horizontalPosition: 'end',
      verticalPosition: 'bottom'
    });
    return message;
  }

  private extractHttpErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0) {
        return 'No se pudo conectar con el servidor Vigía (http://localhost:8000).';
      }
      if (err.status === 403) {
        return (
          (typeof err.error?.detail === 'string' && err.error.detail) ||
          'No tienes permisos suficientes para realizar esta acción.'
        );
      }
      const detail = err.error?.detail;
      if (typeof detail === 'string' && detail.trim()) {
        return detail;
      }
      if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0];
        const loc = Array.isArray(first?.loc) ? first.loc : [];
        const field = loc.length > 0 ? String(loc[loc.length - 1]) : '';
        const msg = typeof first?.msg === 'string' ? first.msg : fallback;
        return field ? `Error en "${field}": ${msg}` : msg;
      }
    }
    return fallback;
  }

  toggleDarkMode(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('dark-mode', next);
    }
  }

  // --- AUTH & TERMS HTTP METHODS ---
  loginWithCredentials(email: string, password: string): Observable<TokenResponse> {
    return this.http.post<TokenResponse>(`${this.apiUrl}/auth/login`, {
      email: email.trim().toLowerCase(),
      password
    });
  }

  fetchAuthenticatedUser(): Observable<User> {
    return this.http.get<User>(`${this.apiUrl}/auth/me`).pipe(
      tap((user) => {
        this.currentUser.set(user);
        this.upsertUser(user);
      })
    );
  }

  logoutSession(): Observable<LogoutResponse | null> {
    return this.http
      .post<LogoutResponse>(`${this.apiUrl}/auth/logout`, {})
      .pipe(catchError(() => of(null)));
  }

  loadMyTermsStatus(): Observable<UserTermsStatusResponse> {
    this.termsLoading.set(true);
    this.termsError.set('');
    return this.http
      .get<UserTermsStatusResponse>(`${this.apiUrl}/terms/my-status`)
      .pipe(
        switchMap((status) => {
          this.termsStatus.set(status);
          if (status.accepted && status.current_terms_id && status.accepted_at) {
            this.upsertAcceptance({
              id: status.current_terms_id,
              user_id: this.currentUser().id,
              terms_id: status.current_terms_id,
              accepted: true,
              accepted_at: status.accepted_at
            });
          }
          if (!status.has_current_terms) {
            this.activeCurrentTerms.set(null);
            this.termsLoading.set(false);
            return of(status);
          }
          return this.loadCurrentTerms().pipe(
            tap(() => this.termsLoading.set(false)),
            switchMap(() => of(status)),
            catchError(() => {
              this.termsLoading.set(false);
              return of(status);
            })
          );
        }),
        catchError((err) => {
          this.termsLoading.set(false);
          const msg = this.extractHttpErrorMessage(
            err,
            'No se pudo verificar el estado de términos y condiciones.'
          );
          this.termsError.set(msg);
          return of({
            has_current_terms: false,
            current_terms_id: null,
            current_version: null,
            accepted: true,
            accepted_at: null
          });
        })
      );
  }

  loadCurrentTerms(): Observable<TermsAndConditions> {
    return this.http.get<TermsAndConditions>(`${this.apiUrl}/terms/current`).pipe(
      tap((terms) => {
        this.activeCurrentTerms.set(terms);
        this.termsList.update((list) => {
          const others = list
            .filter((t) => t.id !== terms.id)
            .map((t) => ({ ...t, is_current: false }));
          return [terms, ...others];
        });
      })
    );
  }

  loadTermsVersions(): Observable<TermsAndConditions[]> {
    this.loadingTerms.set(true);
    return this.http.get<TermsAndConditions[]>(`${this.apiUrl}/terms`).pipe(
      tap((versions) => {
        this.termsList.set(versions);
        const current = versions.find((t) => t.is_current) ?? null;
        if (current) {
          this.activeCurrentTerms.set(current);
        }
        this.loadingTerms.set(false);
      }),
      catchError((err) => {
        this.loadingTerms.set(false);
        this.notifyError(err, 'No se pudieron cargar las versiones de Términos y Condiciones.');
        return of([]);
      })
    );
  }

  publishNewTermsVersion(
    version: string,
    title: string,
    content: string,
    isCurrent = true
  ): Observable<TermsAndConditions> {
    const payload: TermsCreate = {
      version: version.trim(),
      title: title.trim(),
      content: content.trim(),
      is_current: isCurrent
    };
    return this.http.post<TermsAndConditions>(`${this.apiUrl}/terms`, payload).pipe(
      tap((created) => {
        this.termsList.update((list) => {
          const updatedExisting = created.is_current
            ? list.map((t) => ({ ...t, is_current: false }))
            : list;
          return [created, ...updatedExisting];
        });
        if (created.is_current) {
          this.activeCurrentTerms.set(created);
          this.loadMyTermsStatus().subscribe();
        }
        this.notifySuccess(
          `Nueva versión "${created.version}" publicada${created.is_current ? ' como vigente' : ''}.`
        );
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo publicar la nueva versión de Términos y Condiciones.');
        return throwError(() => err);
      })
    );
  }

  acceptTermsById(termsId: number): Observable<TermsAcceptance> {
    this.termsSubmitting.set(true);
    this.termsError.set('');
    const body: TermsAcceptRequest = { accepted: true };
    return this.http
      .post<TermsAcceptance>(`${this.apiUrl}/terms/${termsId}/accept`, body)
      .pipe(
        tap((acceptance) => {
          this.termsSubmitting.set(false);
          this.termsStatus.update((prev) =>
            prev
              ? {
                  ...prev,
                  accepted: acceptance.accepted,
                  accepted_at: acceptance.accepted_at
                }
              : {
                  has_current_terms: true,
                  current_terms_id: acceptance.terms_id,
                  current_version: this.currentTerms()?.version ?? null,
                  accepted: acceptance.accepted,
                  accepted_at: acceptance.accepted_at
                }
          );
          this.upsertAcceptance(acceptance);
          this.notifySuccess(
            `Términos y condiciones (${this.currentTerms()?.version ?? ''}) aceptados por ${this.currentUser().name}.`
          );
        }),
        catchError((err) => {
          this.termsSubmitting.set(false);
          const msg = this.notifyError(
            err,
            'No se pudo registrar la aceptación de términos.'
          );
          this.termsError.set(msg);
          return throwError(() => err);
        })
      );
  }

  acceptCurrentTerms(): void {
    const termsId = this.termsStatus()?.current_terms_id ?? this.currentTerms()?.id;
    if (!termsId) return;
    this.acceptTermsById(termsId).subscribe({
      error: () => {
        // Error state already handled via snackBar & termsError
      }
    });
  }

  // ============================================================================
  // 1. INFRASTRUCTURE REST API (/api/zones, /api/cameras, /api/sirens)
  // ============================================================================

  loadZones(params?: {
    page?: number;
    size?: number;
    is_active?: boolean;
  }): Observable<Zone[]> {
    this.loadingZones.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.is_active !== undefined) {
      httpParams = httpParams.set('is_active', String(params.is_active));
    }

    return this.http
      .get<PaginatedResponse<Zone>>(`${this.apiUrl}/zones`, { params: httpParams })
      .pipe(
        map((res) => res.items ?? []),
        tap((items) => {
          this.zones.set(items);
          this.loadingZones.set(false);
        }),
        catchError((err) => {
          this.loadingZones.set(false);
          this.notifyError(err, 'No se pudieron cargar las zonas.');
          return of([]);
        })
      );
  }

  createZone(payload: ZoneCreate): Observable<Zone> {
    return this.http.post<Zone>(`${this.apiUrl}/zones`, payload).pipe(
      tap((created) => {
        this.zones.update((list) => [...list, created]);
        this.notifySuccess(`Zona "${created.name}" creada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo crear la zona.');
        return throwError(() => err);
      })
    );
  }

  updateZone(id: number, payload: ZoneUpdate): Observable<Zone> {
    return this.http.put<Zone>(`${this.apiUrl}/zones/${id}`, payload).pipe(
      tap((updated) => {
        this.zones.update((list) => list.map((z) => (z.id === id ? updated : z)));
        this.notifySuccess(`Zona "${updated.name}" actualizada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo actualizar la zona.');
        return throwError(() => err);
      })
    );
  }

  deleteZone(id: number): Observable<Zone> {
    return this.http.delete<Zone>(`${this.apiUrl}/zones/${id}`).pipe(
      tap((deleted) => {
        this.zones.update((list) => list.map((z) => (z.id === id ? deleted : z)));
        this.notifySuccess(`Zona "${deleted.name}" desactivada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo desactivar la zona.');
        return throwError(() => err);
      })
    );
  }

  saveZone(zone: ZoneCreate & { id?: number }): Observable<Zone> {
    const payload: ZoneCreate = {
      name: zone.name.trim(),
      description: zone.description?.trim() || null,
      is_active: zone.is_active
    };
    return zone.id ? this.updateZone(zone.id, payload) : this.createZone(payload);
  }

  loadCameras(params?: {
    page?: number;
    size?: number;
    zone_id?: number;
    is_active?: boolean;
  }): Observable<Camera[]> {
    this.loadingCameras.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.zone_id !== undefined) {
      httpParams = httpParams.set('zone_id', String(params.zone_id));
    }
    if (params?.is_active !== undefined) {
      httpParams = httpParams.set('is_active', String(params.is_active));
    }

    return this.http
      .get<PaginatedResponse<Camera>>(`${this.apiUrl}/cameras`, { params: httpParams })
      .pipe(
        map((res) => (res.items ?? []).map((c) => this.decorateCamera(c))),
        tap((items) => {
          this.cameras.set(items);
          this.loadingCameras.set(false);
        }),
        catchError((err) => {
          this.loadingCameras.set(false);
          this.notifyError(err, 'No se pudieron cargar las cámaras.');
          return of([]);
        })
      );
  }

  createCamera(payload: CameraCreate): Observable<Camera> {
    return this.http.post<Camera>(`${this.apiUrl}/cameras`, payload).pipe(
      map((c) => this.decorateCamera(c)),
      tap((created) => {
        this.cameras.update((list) => [...list, created]);
        this.notifySuccess(`Cámara "${created.name}" (${created.code}) registrada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo registrar la cámara.');
        return throwError(() => err);
      })
    );
  }

  updateCamera(id: number, payload: CameraUpdate): Observable<Camera> {
    return this.http.put<Camera>(`${this.apiUrl}/cameras/${id}`, payload).pipe(
      map((c) => this.decorateCamera(c)),
      tap((updated) => {
        this.cameras.update((list) => list.map((c) => (c.id === id ? updated : c)));
        this.notifySuccess(`Cámara "${updated.name}" actualizada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo actualizar la cámara.');
        return throwError(() => err);
      })
    );
  }

  deleteCamera(id: number): Observable<Camera> {
    return this.http.delete<Camera>(`${this.apiUrl}/cameras/${id}`).pipe(
      map((c) => this.decorateCamera(c)),
      tap((deleted) => {
        this.cameras.update((list) => list.map((c) => (c.id === id ? deleted : c)));
        this.notifySuccess(`Cámara "${deleted.name}" desactivada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo desactivar la cámara.');
        return throwError(() => err);
      })
    );
  }

  saveCamera(camera: CameraCreate & { id?: number }): Observable<Camera> {
    const payload: CameraCreate = {
      zone_id: Number(camera.zone_id),
      name: camera.name.trim(),
      source_type: camera.source_type,
      source: camera.source.trim(),
      fps: Number(camera.fps),
      captures_audio: Boolean(camera.captures_audio),
      is_active: Boolean(camera.is_active)
    };
    return camera.id
      ? this.updateCamera(camera.id, payload)
      : this.createCamera(payload);
  }

  startCamera(id: number): Observable<CameraStatusResponse> {
    return this.http
      .post<CameraStatusResponse>(`${this.apiUrl}/cameras/${id}/start`, {})
      .pipe(
        tap((res) => {
          this.cameras.update((list) =>
            list.map((c) => (c.id === id ? { ...c, status: res.status } : c))
          );
          this.notifySuccess(
            `Captura iniciada en "${res.name}" (estado: ${res.status}).`
          );
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo iniciar la captura de la cámara.');
          return throwError(() => err);
        })
      );
  }

  stopCamera(id: number): Observable<CameraStatusResponse> {
    return this.http
      .post<CameraStatusResponse>(`${this.apiUrl}/cameras/${id}/stop`, {})
      .pipe(
        tap((res) => {
          this.cameras.update((list) =>
            list.map((c) => (c.id === id ? { ...c, status: res.status } : c))
          );
          this.notifySuccess(
            `Captura detenida en "${res.name}" (estado: ${res.status}).`
          );
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo detener la captura de la cámara.');
          return throwError(() => err);
        })
      );
  }

  loadSirens(params?: {
    page?: number;
    size?: number;
    zone_id?: number;
    is_active?: boolean;
  }): Observable<Siren[]> {
    this.loadingSirens.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.zone_id !== undefined) {
      httpParams = httpParams.set('zone_id', String(params.zone_id));
    }
    if (params?.is_active !== undefined) {
      httpParams = httpParams.set('is_active', String(params.is_active));
    }

    return this.http
      .get<PaginatedResponse<Siren>>(`${this.apiUrl}/sirens`, { params: httpParams })
      .pipe(
        map((res) => {
          const prevMap = new Map(this.sirens().map((s) => [s.id, s.is_sounding ?? false]));
          return (res.items ?? []).map((s) => ({
            ...s,
            is_sounding: prevMap.get(s.id) ?? false
          }));
        }),
        tap((items) => {
          this.sirens.set(items);
          this.loadingSirens.set(false);
        }),
        catchError((err) => {
          this.loadingSirens.set(false);
          this.notifyError(err, 'No se pudieron cargar las sirenas.');
          return of([]);
        })
      );
  }

  createSiren(payload: SirenCreate): Observable<Siren> {
    return this.http.post<Siren>(`${this.apiUrl}/sirens`, payload).pipe(
      map((s) => ({ ...s, is_sounding: false })),
      tap((created) => {
        this.sirens.update((list) => [...list, created]);
        this.notifySuccess(`Sirena "${created.name}" registrada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo registrar la sirena.');
        return throwError(() => err);
      })
    );
  }

  updateSiren(id: number, payload: SirenUpdate): Observable<Siren> {
    return this.http.put<Siren>(`${this.apiUrl}/sirens/${id}`, payload).pipe(
      tap((updated) => {
        this.sirens.update((list) =>
          list.map((s) =>
            s.id === id ? { ...updated, is_sounding: s.is_sounding ?? false } : s
          )
        );
        this.notifySuccess(`Sirena "${updated.name}" actualizada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo actualizar la sirena.');
        return throwError(() => err);
      })
    );
  }

  deleteSiren(id: number): Observable<Siren> {
    return this.http.delete<Siren>(`${this.apiUrl}/sirens/${id}`).pipe(
      tap((deleted) => {
        this.sirens.update((list) =>
          list.map((s) => (s.id === id ? { ...deleted, is_sounding: false } : s))
        );
        this.notifySuccess(`Sirena "${deleted.name}" desactivada.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo desactivar la sirena.');
        return throwError(() => err);
      })
    );
  }

  saveSiren(siren: SirenCreate & { id?: number }): Observable<Siren> {
    const payload: SirenCreate = {
      zone_id: siren.zone_id ? Number(siren.zone_id) : null,
      name: siren.name.trim(),
      connection_type: siren.connection_type,
      port: siren.port?.trim() || null,
      bluetooth_address: siren.bluetooth_address?.trim() || null,
      is_active: Boolean(siren.is_active)
    };
    return siren.id
      ? this.updateSiren(siren.id, payload)
      : this.createSiren(payload);
  }

  activateSiren(id: number): Observable<SirenCommandResponse> {
    return this.http
      .post<SirenCommandResponse>(`${this.apiUrl}/sirens/${id}/activate`, {})
      .pipe(
        tap((res) => {
          this.sirens.update((list) =>
            list.map((s) =>
              s.id === id ? { ...s, status: res.status, is_sounding: true } : s
            )
          );
          this.notifySuccess(
            res.detail || `Sirena "${res.name}" activada (${res.hardware_mode}).`
          );
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo activar la sirena.');
          return throwError(() => err);
        })
      );
  }

  deactivateSiren(id: number): Observable<SirenCommandResponse> {
    return this.http
      .post<SirenCommandResponse>(`${this.apiUrl}/sirens/${id}/deactivate`, {})
      .pipe(
        tap((res) => {
          this.sirens.update((list) =>
            list.map((s) =>
              s.id === id ? { ...s, status: res.status, is_sounding: false } : s
            )
          );
          this.notifySuccess(
            res.detail || `Sirena "${res.name}" desactivada (${res.hardware_mode}).`
          );
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo desactivar la sirena.');
          return throwError(() => err);
        })
      );
  }

  toggleSirenTest(sirenId: number): void {
    const target = this.sirens().find((s) => s.id === sirenId);
    const req$ = target?.is_sounding
      ? this.deactivateSiren(sirenId)
      : this.activateSiren(sirenId);
    req$.subscribe({ error: () => {} });
  }

  // ============================================================================
  // 2. ALERTS CONFIG REST API (/api/categories, /api/protocols, /api/contacts, /api/notifications)
  // ============================================================================

  loadCategories(includeInactive = true): Observable<IncidentCategory[]> {
    this.loadingCategories.set(true);
    const params = new HttpParams().set(
      'include_inactive',
      String(includeInactive)
    );
    return this.http
      .get<IncidentCategory[]>(`${this.apiUrl}/categories`, { params })
      .pipe(
        map((list) =>
          (list ?? []).map((cat) => ({
            ...cat,
            confidence_threshold: Number(cat.confidence_threshold)
          }))
        ),
        tap((items) => {
          this.categories.set(items);
          this.loadingCategories.set(false);
        }),
        catchError((err) => {
          this.loadingCategories.set(false);
          this.notifyError(err, 'No se pudieron cargar las categorías IA.');
          return of([]);
        })
      );
  }

  updateCategory(id: number, payload: CategoryUpdate): Observable<IncidentCategory> {
    return this.http
      .put<IncidentCategory>(`${this.apiUrl}/categories/${id}`, payload)
      .pipe(
        map((cat) => ({
          ...cat,
          confidence_threshold: Number(cat.confidence_threshold)
        })),
        tap((updated) => {
          this.categories.update((list) =>
            list.map((c) => (c.id === id ? updated : c))
          );
          this.notifySuccess(`Categoría IA "${updated.name}" actualizada.`);
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo actualizar la categoría IA.');
          return throwError(() => err);
        })
      );
  }

  loadProtocols(params?: {
    page?: number;
    size?: number;
    category_id?: number;
    is_active?: boolean;
  }): Observable<Protocol[]> {
    this.loadingProtocols.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.category_id !== undefined) {
      httpParams = httpParams.set('category_id', String(params.category_id));
    }
    if (params?.is_active !== undefined) {
      httpParams = httpParams.set('is_active', String(params.is_active));
    }

    return this.http
      .get<PaginatedResponse<Protocol>>(`${this.apiUrl}/protocols`, {
        params: httpParams
      })
      .pipe(
        map((res) => res.items ?? []),
        tap((items) => {
          this.protocols.set(items);
          this.loadingProtocols.set(false);
        }),
        catchError((err) => {
          this.loadingProtocols.set(false);
          this.notifyError(err, 'No se pudieron cargar los protocolos operativos.');
          return of([]);
        })
      );
  }

  createProtocol(payload: ProtocolCreate): Observable<Protocol> {
    return this.http.post<Protocol>(`${this.apiUrl}/protocols`, payload).pipe(
      tap((created) => {
        this.protocols.update((list) => [...list, created]);
        this.notifySuccess(`Protocolo "${created.title}" creado.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo crear el protocolo.');
        return throwError(() => err);
      })
    );
  }

  updateProtocol(id: number, payload: ProtocolUpdate): Observable<Protocol> {
    return this.http
      .put<Protocol>(`${this.apiUrl}/protocols/${id}`, payload)
      .pipe(
        tap((updated) => {
          this.protocols.update((list) =>
            list.map((p) => (p.id === id ? updated : p))
          );
          this.notifySuccess(`Protocolo "${updated.title}" actualizado.`);
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo actualizar el protocolo.');
          return throwError(() => err);
        })
      );
  }

  deleteProtocol(id: number): Observable<Protocol> {
    return this.http.delete<Protocol>(`${this.apiUrl}/protocols/${id}`).pipe(
      tap((deleted) => {
        this.protocols.update((list) =>
          list.map((p) => (p.id === id ? deleted : p))
        );
        this.notifySuccess(`Protocolo "${deleted.title}" desactivado.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo desactivar el protocolo.');
        return throwError(() => err);
      })
    );
  }

  saveProtocol(protocol: ProtocolCreate & { id?: number }): Observable<Protocol> {
    const payload: ProtocolCreate = {
      category_id: Number(protocol.category_id),
      title: protocol.title.trim(),
      steps: protocol.steps.trim(),
      is_active: Boolean(protocol.is_active)
    };
    return protocol.id
      ? this.updateProtocol(protocol.id, payload)
      : this.createProtocol(payload);
  }

  loadEmergencyContacts(params?: {
    page?: number;
    size?: number;
    type?: ContactType;
    is_active?: boolean;
  }): Observable<EmergencyContact[]> {
    this.loadingContacts.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.type !== undefined) {
      httpParams = httpParams.set('type', params.type);
    }
    if (params?.is_active !== undefined) {
      httpParams = httpParams.set('is_active', String(params.is_active));
    }

    return this.http
      .get<PaginatedResponse<EmergencyContact>>(`${this.apiUrl}/contacts`, {
        params: httpParams
      })
      .pipe(
        map((res) => res.items ?? []),
        tap((items) => {
          this.emergencyContacts.set(items);
          this.loadingContacts.set(false);
        }),
        catchError((err) => {
          this.loadingContacts.set(false);
          this.notifyError(err, 'No se pudieron cargar los contactos de emergencia.');
          return of([]);
        })
      );
  }

  createEmergencyContact(
    payload: EmergencyContactCreate
  ): Observable<EmergencyContact> {
    return this.http
      .post<EmergencyContact>(`${this.apiUrl}/contacts`, payload)
      .pipe(
        tap((created) => {
          this.emergencyContacts.update((list) => [...list, created]);
          this.notifySuccess(`Contacto de emergencia "${created.name}" registrado.`);
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo registrar el contacto de emergencia.');
          return throwError(() => err);
        })
      );
  }

  updateEmergencyContact(
    id: number,
    payload: EmergencyContactUpdate
  ): Observable<EmergencyContact> {
    return this.http
      .put<EmergencyContact>(`${this.apiUrl}/contacts/${id}`, payload)
      .pipe(
        tap((updated) => {
          this.emergencyContacts.update((list) =>
            list.map((c) => (c.id === id ? updated : c))
          );
          this.notifySuccess(`Contacto "${updated.name}" actualizado.`);
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo actualizar el contacto de emergencia.');
          return throwError(() => err);
        })
      );
  }

  deleteEmergencyContact(id: number): Observable<EmergencyContact> {
    return this.http
      .delete<EmergencyContact>(`${this.apiUrl}/contacts/${id}`)
      .pipe(
        tap((deleted) => {
          this.emergencyContacts.update((list) =>
            list.map((c) => (c.id === id ? deleted : c))
          );
          this.notifySuccess(`Contacto "${deleted.name}" desactivado.`);
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo desactivar el contacto de emergencia.');
          return throwError(() => err);
        })
      );
  }

  saveEmergencyContact(
    contact: EmergencyContactCreate & { id?: number }
  ): Observable<EmergencyContact> {
    const payload: EmergencyContactCreate = {
      name: contact.name.trim(),
      type: contact.type,
      phone: contact.phone?.trim() || null,
      email: contact.email?.trim() || null,
      receives_email: Boolean(contact.receives_email),
      is_active: Boolean(contact.is_active)
    };
    return contact.id
      ? this.updateEmergencyContact(contact.id, payload)
      : this.createEmergencyContact(payload);
  }

  loadNotifications(params?: {
    page?: number;
    size?: number;
    incident_id?: number;
    status?: NotificationStatus;
  }): Observable<NotificationLog[]> {
    this.loadingNotifications.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.incident_id !== undefined) {
      httpParams = httpParams.set('incident_id', String(params.incident_id));
    }
    if (params?.status !== undefined) {
      httpParams = httpParams.set('status', params.status);
    }

    return this.http
      .get<PaginatedResponse<NotificationLog>>(`${this.apiUrl}/notifications`, {
        params: httpParams
      })
      .pipe(
        map((res) => res.items ?? []),
        tap((items) => {
          this.notifications.set(items);
          this.loadingNotifications.set(false);
        }),
        catchError((err) => {
          this.loadingNotifications.set(false);
          this.notifyError(err, 'No se pudo cargar el historial de notificaciones.');
          return of([]);
        })
      );
  }

  // ============================================================================
  // 3. USERS REST API (/api/users)
  // ============================================================================

  loadUsers(params?: {
    page?: number;
    size?: number;
    role?: UserRole;
    status?: UserStatus;
  }): Observable<User[]> {
    this.loadingUsers.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.role !== undefined) {
      httpParams = httpParams.set('role', params.role);
    }
    if (params?.status !== undefined) {
      httpParams = httpParams.set('status', params.status);
    }

    return this.http
      .get<PaginatedResponse<User>>(`${this.apiUrl}/users`, { params: httpParams })
      .pipe(
        map((res) => res.items ?? []),
        tap((items) => {
          this.users.set(items);
          this.loadingUsers.set(false);
        }),
        catchError((err) => {
          this.loadingUsers.set(false);
          this.notifyError(err, 'No se pudieron cargar los usuarios.');
          return of([]);
        })
      );
  }

  createUser(payload: UserCreate): Observable<User> {
    return this.http.post<User>(`${this.apiUrl}/users`, payload).pipe(
      tap((created) => {
        this.users.update((list) => [...list, created]);
        this.notifySuccess(`Usuario "${created.name}" registrado.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo registrar el usuario.');
        return throwError(() => err);
      })
    );
  }

  updateUser(id: number, payload: UserUpdate): Observable<User> {
    return this.http.put<User>(`${this.apiUrl}/users/${id}`, payload).pipe(
      tap((updated) => {
        this.users.update((list) => list.map((u) => (u.id === id ? updated : u)));
        if (this.currentUser().id === id) {
          this.currentUser.update((curr) => ({ ...curr, ...updated }));
        }
        this.notifySuccess(`Usuario "${updated.name}" actualizado.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo actualizar el usuario.');
        return throwError(() => err);
      })
    );
  }

  deleteUser(id: number): Observable<User> {
    return this.http.delete<User>(`${this.apiUrl}/users/${id}`).pipe(
      tap((deleted) => {
        this.users.update((list) => list.map((u) => (u.id === id ? deleted : u)));
        this.notifySuccess(`Usuario "${deleted.name}" desactivado.`);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudo desactivar el usuario.');
        return throwError(() => err);
      })
    );
  }

  // --- BOOTSTRAP DATA LOADER ---
  loadInitialWorkspaceData(isAdminOrAuditor: boolean): void {
    this.loadZones().subscribe();
    this.loadCameras().subscribe();
    this.loadSirens().subscribe();
    this.loadCategories().subscribe();
    this.loadProtocols().subscribe();
    this.loadEmergencyContacts().subscribe();
    this.loadNotifications().subscribe();
    this.loadIncidents().subscribe();
    this.loadAIStatus().subscribe();
    this.loadAllStatsAndAIMetrics();
    this.loadMyTermsStatus().subscribe();
    if (isAdminOrAuditor) {
      this.loadUsers().subscribe();
      this.loadTermsVersions().subscribe();
    }
  }

  resetSessionState(): void {
    this.termsStatus.set(null);
    this.activeCurrentTerms.set(null);
    this.termsError.set('');
    this.termsLoading.set(false);
    this.termsSubmitting.set(false);
    this.users.set([]);
    this.termsList.set([]);
    this.termsAcceptances.set([]);
    this.zones.set([]);
    this.cameras.set([]);
    this.sirens.set([]);
    this.categories.set([]);
    this.incidents.set([]);
    this.evidenceList.set([]);
    this.protocols.set([]);
    this.emergencyContacts.set([]);
    this.notifications.set([]);
    this.statsOverview.set({
      total_incidents: 0,
      pending_count: 0,
      confirmed_count: 0,
      false_positive_count: 0,
      active_alarms_count: 0,
      avg_silence_response_seconds: 0
    });
    this.statsByHour.set([]);
    this.statsByCategory.set([]);
    this.falseAlarmStats.set({
      confirmed_count: 0,
      false_positive_count: 0,
      total_evaluated: 0,
      false_alarm_percentage: 0
    });
    this.aiMetrics.set({
      confirmed_true_positives: 0,
      false_positives: 0,
      pending_review: 0,
      total_evaluated: 0,
      operational_precision: null,
      note: ''
    });
    this.hourlyAlerts.set(Array(24).fill(0));
    this.aiStatus.set(null);
    this.aiEnabledCameraIds.set([]);
    this.mp4TestActive.set(false);
    this.mp4TestStatus.set(null);
    this.clearNotice();
  }

  // --- LOOKUP HELPERS ---
  getZoneById(id: number | null): Zone | undefined {
    if (id === null) return undefined;
    return this.zones().find((z) => z.id === id);
  }

  getCameraById(id: number): Camera | undefined {
    return this.cameras().find((c) => c.id === id);
  }

  getCategoryById(id: number): IncidentCategory | undefined {
    return this.categories().find((c) => c.id === id);
  }

  getUserById(id: number | null): User | undefined {
    if (id === null) return undefined;
    return this.users().find((u) => u.id === id);
  }

  getProtocolByCategoryId(categoryId: number): Protocol | undefined {
    return this.protocols().find((p) => p.category_id === categoryId && p.is_active);
  }

  getEvidenceByIncidentId(incidentId: number): Evidence[] {
    return this.evidenceList().filter((e) => e.incident_id === incidentId);
  }

  getNotificationsByIncidentId(incidentId: number): NotificationLog[] {
    return this.notifications().filter((n) => n.incident_id === incidentId);
  }

  // ============================================================================
  // 4. INCIDENTS & EVIDENCE REST API (/api/incidents, /api/evidence)
  // ============================================================================

  loadIncidents(params?: {
    page?: number;
    size?: number;
    camera_id?: number;
    zone_id?: number;
    category_id?: number;
    review_status?: ReviewStatus;
    alarm_active?: boolean;
    start_date?: string;
    end_date?: string;
  }): Observable<Incident[]> {
    this.loadingIncidents.set(true);
    let httpParams = new HttpParams()
      .set('page', String(params?.page ?? 1))
      .set('size', String(params?.size ?? 100));
    if (params?.camera_id !== undefined) {
      httpParams = httpParams.set('camera_id', String(params.camera_id));
    }
    if (params?.zone_id !== undefined) {
      httpParams = httpParams.set('zone_id', String(params.zone_id));
    }
    if (params?.category_id !== undefined) {
      httpParams = httpParams.set('category_id', String(params.category_id));
    }
    if (params?.review_status !== undefined) {
      httpParams = httpParams.set('review_status', params.review_status);
    }
    if (params?.alarm_active !== undefined) {
      httpParams = httpParams.set('alarm_active', String(params.alarm_active));
    }
    if (params?.start_date) {
      httpParams = httpParams.set('start_date', params.start_date);
    }
    if (params?.end_date) {
      httpParams = httpParams.set('end_date', params.end_date);
    }

    return this.http
      .get<PaginatedResponse<Incident>>(`${this.apiUrl}/incidents`, {
        params: httpParams
      })
      .pipe(
        map((res) => (res.items ?? []).map((inc) => this.normalizeIncident(inc))),
        tap((items) => {
          this.incidents.set(items);
          const embeddedEvidences: Evidence[] = [];
          for (const inc of items) {
            if (Array.isArray(inc.evidences)) {
              embeddedEvidences.push(...inc.evidences);
            }
          }
          if (embeddedEvidences.length > 0) {
            this.mergeEvidences(embeddedEvidences);
          }
          this.loadingIncidents.set(false);
        }),
        catchError((err) => {
          this.loadingIncidents.set(false);
          this.notifyError(err, 'No se pudo cargar el historial de incidentes.');
          return of([]);
        })
      );
  }

  getIncidentByIdApi(incidentId: number): Observable<Incident> {
    return this.http
      .get<Incident>(`${this.apiUrl}/incidents/${incidentId}`)
      .pipe(
        map((inc) => this.normalizeIncident(inc)),
        tap((inc) => {
          this.upsertIncident(inc);
          if (Array.isArray(inc.evidences) && inc.evidences.length > 0) {
            this.mergeEvidences(inc.evidences);
          }
        }),
        catchError((err) => {
          this.notifyError(err, `No se pudo obtener el detalle del incidente #${incidentId}.`);
          return throwError(() => err);
        })
      );
  }

  simulateIncident(
    payload?: Partial<IncidentSimulateRequest>
  ): Observable<Incident> {
    const activeCameras = this.cameras().filter((c) => c.is_active);
    const activeCategories = this.categories().filter((c) => c.is_active);
    const defaultCam = activeCameras[0] ?? this.cameras()[0];
    const defaultCat = activeCategories[0] ?? this.categories()[0];

    const cameraId = payload?.camera_id ?? defaultCam?.id;
    if (!cameraId) {
      this.notifyError(
        null,
        'Registra al menos una cámara antes de simular un incidente.'
      );
      return throwError(() => new Error('No cameras available'));
    }

    const body: IncidentSimulateRequest = {
      camera_id: cameraId,
      category_code: payload?.category_code ?? defaultCat?.code ?? 'PHYSICAL_ASSAULT',
      confidence: payload?.confidence ?? Number((0.86 + Math.random() * 0.12).toFixed(4)),
      capture_snapshot: payload?.capture_snapshot ?? true
    };

    return this.http
      .post<Incident>(`${this.apiUrl}/incidents/simulate`, body)
      .pipe(
        map((inc) => this.normalizeIncident(inc)),
        tap((created) => {
          this.upsertIncident(created);
          if (Array.isArray(created.evidences) && created.evidences.length > 0) {
            this.mergeEvidences(created.evidences);
          }
          this.loadAllStatsAndAIMetrics();
          this.notifySuccess(
            `Incidente simulado #${created.id} generado (${created.category_name || body.category_code}).`
          );
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo simular el incidente en el backend.');
          return throwError(() => err);
        })
      );
  }

  silenceIncidentAlarm$(incidentId: number): Observable<Incident> {
    return this.http
      .patch<Incident>(`${this.apiUrl}/incidents/${incidentId}/silence`, {})
      .pipe(
        map((inc) => this.normalizeIncident(inc)),
        tap((updated) => {
          this.upsertIncident(updated);
          const cam = this.getCameraById(updated.camera_id);
          const zoneId = updated.zone_id ?? cam?.zone_id ?? null;
          if (zoneId !== null) {
            this.sirens.update((sirens) =>
              sirens.map((s) => (s.zone_id === zoneId ? { ...s, is_sounding: false } : s))
            );
          }
          this.loadAllStatsAndAIMetrics();
          this.notifySuccess(
            `Sirena silenciada para el incidente #${incidentId} por ${this.currentUser().name}.`
          );
        }),
        catchError((err) => {
          this.notifyError(err, `No se pudo silenciar la alarma del incidente #${incidentId}.`);
          return throwError(() => err);
        })
      );
  }

  silenceIncidentAlarm(incidentId: number): void {
    this.silenceIncidentAlarm$(incidentId).subscribe({ error: () => {} });
  }

  reviewIncident$(
    incidentId: number,
    status: ReviewStatus,
    notes?: string,
    categoryId?: number | null
  ): Observable<Incident> {
    const body: IncidentReviewRequest = {
      review_status: status,
      ...(categoryId ? { category_id: categoryId } : {})
    };
    return this.http
      .patch<Incident>(`${this.apiUrl}/incidents/${incidentId}/review`, body)
      .pipe(
        map((inc) => {
          const normalized = this.normalizeIncident(inc);
          return notes !== undefined ? { ...normalized, operator_notes: notes } : normalized;
        }),
        tap((updated) => {
          this.upsertIncident(updated);
          this.loadAllStatsAndAIMetrics();
          const label =
            status === 'confirmed'
              ? 'CONFIRMADO'
              : status === 'false_positive'
                ? 'FALSO POSITIVO'
                : status === 'system_test'
                  ? 'PRUEBA DE SISTEMA'
                  : 'PENDIENTE';
          this.notifySuccess(`Incidente #${incidentId} actualizado a: ${label}.`);
        }),
        catchError((err) => {
          this.notifyError(err, `No se pudo actualizar la revisión del incidente #${incidentId}.`);
          return throwError(() => err);
        })
      );
  }

  reviewIncident(incidentId: number, status: ReviewStatus, notes?: string): void {
    this.reviewIncident$(incidentId, status, notes).subscribe({ error: () => {} });
  }

  loadIncidentEvidence(incidentId: number): Observable<Evidence[]> {
    return this.http
      .get<Evidence[]>(`${this.apiUrl}/incidents/${incidentId}/evidence`)
      .pipe(
        tap((items) => {
          this.evidenceList.update((current) => [
            ...current.filter((e) => e.incident_id !== incidentId),
            ...items
          ]);
        }),
        catchError((err) => {
          this.notifyError(err, `No se pudieron cargar las evidencias del incidente #${incidentId}.`);
          return of([]);
        })
      );
  }

  downloadEvidence(evidenceId: number): Observable<Blob> {
    return this.http
      .get(`${this.apiUrl}/evidence/${evidenceId}/download`, {
        responseType: 'blob'
      })
      .pipe(
        catchError((err) => {
          this.notifyError(err, `No se pudo descargar la evidencia #${evidenceId}.`);
          return throwError(() => err);
        })
      );
  }

  triggerEvidenceDownload(evidence: Evidence): void {
    this.downloadEvidence(evidence.id).subscribe({
      next: (blob) => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        const parts = evidence.file_path.split(/[/\\]/);
        const filename = parts[parts.length - 1] || `evidencia_${evidence.id}`;
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        this.notifySuccess(`Evidencia descargada: ${filename}`);
      },
      error: () => {
        // Error already notified via MatSnackBar
      }
    });
  }

  // ============================================================================
  // 5. STATS & AI METRICS REST API (/api/stats/*, /api/ai/metrics)
  // ============================================================================

  loadStatsOverview(): Observable<StatsOverview> {
    this.loadingStats.set(true);
    return this.http.get<StatsOverview>(`${this.apiUrl}/stats/overview`).pipe(
      tap((res) => {
        this.statsOverview.set(res);
        this.loadingStats.set(false);
      }),
      catchError((err) => {
        this.loadingStats.set(false);
        this.notifyError(err, 'No se pudieron cargar las estadísticas generales.');
        return of(this.statsOverview());
      })
    );
  }

  loadStatsByHour(): Observable<StatsByHourItem[]> {
    return this.http.get<StatsByHourItem[]>(`${this.apiUrl}/stats/by-hour`).pipe(
      tap((rows) => {
        this.statsByHour.set(rows ?? []);
        const buckets = Array(24).fill(0);
        for (const r of rows ?? []) {
          const h = Number(r.hour_of_day);
          if (h >= 0 && h < 24) {
            buckets[h] = Number(r.total_incidents) || 0;
          }
        }
        this.hourlyAlerts.set(buckets);
      }),
      catchError((err) => {
        this.notifyError(err, 'No se pudieron cargar las estadísticas por hora.');
        return of([]);
      })
    );
  }

  loadStatsByCategory(): Observable<StatsByCategoryItem[]> {
    return this.http
      .get<StatsByCategoryItem[]>(`${this.apiUrl}/stats/by-category`)
      .pipe(
        tap((rows) => this.statsByCategory.set(rows ?? [])),
        catchError((err) => {
          this.notifyError(err, 'No se pudieron cargar las estadísticas por categoría.');
          return of([]);
        })
      );
  }

  loadFalseAlarmStats(): Observable<FalseAlarmStats> {
    return this.http
      .get<FalseAlarmStats>(`${this.apiUrl}/stats/false-alarms`)
      .pipe(
        tap((res) => this.falseAlarmStats.set(res)),
        catchError((err) => {
          this.notifyError(err, 'No se pudo cargar la tasa de falsas alarmas.');
          return of(this.falseAlarmStats());
        })
      );
  }

  loadAIMetrics(): Observable<AIOperationalMetrics> {
    return this.http
      .get<AIOperationalMetrics>(`${this.apiUrl}/ai/metrics`)
      .pipe(
        tap((res) => this.aiMetrics.set(res)),
        catchError((err) => {
          this.notifyError(err, 'No se pudieron cargar las métricas operativas de IA.');
          return of(this.aiMetrics());
        })
      );
  }

  loadAllStatsAndAIMetrics(): void {
    this.loadStatsOverview().subscribe();
    this.loadStatsByHour().subscribe();
    this.loadStatsByCategory().subscribe();
    this.loadFalseAlarmStats().subscribe();
    this.loadAIMetrics().subscribe();
  }

  // ============================================================================
  // 6. AI PER CAMERA, STREAM URLS & MP4 TEST MODE
  // ============================================================================

  loadAIStatus(): Observable<AIStatusResponse | null> {
    return this.http.get<AIStatusResponse>(`${this.apiUrl}/ai/status`).pipe(
      tap((status) => {
        this.aiStatus.set(status);
        this.aiEnabledCameraIds.set(status.camaras_con_analisis_activo ?? []);
      }),
      catchError(() => of(null))
    );
  }

  isCameraAIEnabled(cameraId: number): boolean {
    return this.aiEnabledCameraIds().includes(cameraId);
  }

  enableCameraAI(cameraId: number): Observable<{ message: string }> {
    return this.http
      .post<{ message: string }>(`${this.apiUrl}/ai/cameras/${cameraId}/enable`, {})
      .pipe(
        tap((res) => {
          this.aiEnabledCameraIds.update((ids) =>
            ids.includes(cameraId) ? ids : [...ids, cameraId]
          );
          this.notifySuccess(
            res.message || `Análisis IA activado para cámara #${cameraId}.`
          );
        }),
        catchError((err) => {
          this.notifyError(err, `No se pudo activar la IA en cámara #${cameraId}.`);
          return throwError(() => err);
        })
      );
  }

  disableCameraAI(cameraId: number): Observable<{ message: string }> {
    return this.http
      .post<{ message: string }>(`${this.apiUrl}/ai/cameras/${cameraId}/disable`, {})
      .pipe(
        tap((res) => {
          this.aiEnabledCameraIds.update((ids) => ids.filter((id) => id !== cameraId));
          this.notifySuccess(
            res.message || `Análisis IA desactivado para cámara #${cameraId}.`
          );
        }),
        catchError((err) => {
          this.notifyError(err, `No se pudo desactivar la IA en cámara #${cameraId}.`);
          return throwError(() => err);
        })
      );
  }

  startMp4TestStream(
    videoPath: string,
    fps = 15
  ): Observable<CameraStatusResponse> {
    const body: MP4TestStreamRequest = {
      video_path: videoPath.trim(),
      fps: Number(fps)
    };
    return this.http
      .post<CameraStatusResponse>(`${this.apiUrl}/cameras/test-mp4/start`, body)
      .pipe(
        tap((res) => {
          this.mp4TestStatus.set(res);
          this.mp4TestStreamNonce.set(Date.now());
          this.mp4TestActive.set(true);
          this.notifySuccess(`Stream de prueba MP4 iniciado (${body.video_path}).`);
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo iniciar el stream de prueba MP4.');
          return throwError(() => err);
        })
      );
  }

  stopMp4TestStream(): Observable<{ message: string }> {
    return this.http
      .post<{ message: string }>(`${this.apiUrl}/cameras/test-mp4/stop`, {})
      .pipe(
        tap((res) => {
          this.mp4TestActive.set(false);
          this.mp4TestStatus.set(null);
          this.notifySuccess(res.message || 'Stream de prueba MP4 detenido.');
        }),
        catchError((err) => {
          this.notifyError(err, 'No se pudo detener el stream de prueba MP4.');
          return throwError(() => err);
        })
      );
  }

  getCameraStreamUrl(cameraId: number, cacheBuster?: number): string {
    const token = this.tokenStorage.accessToken() ?? '';
    const tokenParam = `token=${encodeURIComponent(token)}`;
    const tParam = cacheBuster ? `&t=${cacheBuster}` : '';
    return `${this.apiUrl}/cameras/${cameraId}/stream?${tokenParam}${tParam}`;
  }

  getMp4TestStreamUrl(): string {
    return `${this.apiUrl}/cameras/test-mp4/stream?t=${this.mp4TestStreamNonce()}`;
  }

  // ============================================================================
  // 7. REALTIME WEBSOCKET EVENT HANDLERS
  // ============================================================================

  handleRealtimeIncidentDetected(evt: WsAlertEvent): void {
    if (!evt.incident_id) return;

    const matchedCategory = this.categories().find(
      (c) =>
        (evt.category_id && c.id === evt.category_id) ||
        (evt.category_code && c.code === evt.category_code)
    );

    const optimistic: Incident = {
      id: evt.incident_id,
      camera_id: evt.camera_id ?? 0,
      category_id: evt.category_id ?? matchedCategory?.id ?? 0,
      confidence: Number(evt.confidence ?? 0),
      occurred_at: evt.occurred_at || evt.timestamp || new Date().toISOString(),
      alarm_active: evt.alarm_active ?? true,
      silenced_by: null,
      silenced_at: null,
      review_status: evt.review_status ?? 'pending',
      reviewed_by: null,
      reviewed_at: null,
      camera_name: evt.camera_name ?? null,
      zone_id: evt.zone_id ?? null,
      category_code: evt.category_code ?? null,
      category_name: evt.category_name ?? matchedCategory?.name ?? null,
      severity_level: evt.severity_level ?? matchedCategory?.severity_level ?? null
    };

    this.upsertIncident(optimistic);

    if (evt.zone_id !== undefined && evt.zone_id !== null && optimistic.alarm_active) {
      this.sirens.update((sList) =>
        sList.map((s) =>
          s.is_active && (s.zone_id === evt.zone_id || s.zone_id === null)
            ? { ...s, is_sounding: true }
            : s
        )
      );
    }

    // Hydrate full incident + evidences from PostgreSQL and refresh stats
    this.getIncidentByIdApi(evt.incident_id).subscribe({ error: () => {} });
    this.loadAllStatsAndAIMetrics();
  }

  handleRealtimeAlarmSilenced(evt: WsAlertEvent): void {
    if (!evt.incident_id) return;
    this.incidents.update((list) =>
      list.map((inc) =>
        inc.id === evt.incident_id
          ? {
              ...inc,
              alarm_active: evt.alarm_active ?? false,
              silenced_by: evt.silenced_by ?? inc.silenced_by,
              silenced_at: evt.silenced_at ?? inc.silenced_at
            }
          : inc
      )
    );
    const target = this.incidents().find((i) => i.id === evt.incident_id);
    const zoneId = target?.zone_id ?? this.getCameraById(target?.camera_id ?? -1)?.zone_id ?? null;
    if (zoneId !== null) {
      this.sirens.update((sList) =>
        sList.map((s) =>
          s.zone_id === zoneId || s.zone_id === null ? { ...s, is_sounding: false } : s
        )
      );
    }
    this.loadAllStatsAndAIMetrics();
  }

  handleRealtimeIncidentReviewed(evt: WsAlertEvent): void {
    if (!evt.incident_id) return;
    this.incidents.update((list) =>
      list.map((inc) =>
        inc.id === evt.incident_id
          ? {
              ...inc,
              review_status: evt.review_status ?? inc.review_status,
              reviewed_by: evt.reviewed_by ?? inc.reviewed_by,
              category_id: evt.category_id ?? inc.category_id
            }
          : inc
      )
    );
    this.loadAllStatsAndAIMetrics();
  }

  private normalizeIncident(inc: Incident): Incident {
    return {
      ...inc,
      confidence: Number(inc.confidence)
    };
  }

  private upsertIncident(inc: Incident): void {
    this.incidents.update((list) => {
      const exists = list.some((i) => i.id === inc.id);
      return exists
        ? list.map((i) => (i.id === inc.id ? { ...i, ...inc } : i))
        : [inc, ...list];
    });
  }

  private mergeEvidences(incoming: Evidence[]): void {
    this.evidenceList.update((current) => {
      const mapById = new Map<number, Evidence>(current.map((e) => [e.id, e]));
      for (const ev of incoming) {
        mapById.set(ev.id, ev);
      }
      return Array.from(mapById.values());
    });
  }

  private decorateCamera(cam: Camera): Camera {
    return {
      ...cam,
      code: cam.code || `CAM-${String(cam.id).padStart(2, '0')}`
    };
  }

  private upsertUser(user: User): void {
    this.users.update((list) => {
      const exists = list.some((u) => u.id === user.id);
      return exists ? list.map((u) => (u.id === user.id ? { ...u, ...user } : u)) : [user, ...list];
    });
  }

  private upsertAcceptance(acceptance: TermsAcceptance): void {
    this.termsAcceptances.update((list) => {
      const idx = list.findIndex(
        (a) => a.user_id === acceptance.user_id && a.terms_id === acceptance.terms_id
      );
      if (idx >= 0) {
        return list.map((a, i) => (i === idx ? acceptance : a));
      }
      return [acceptance, ...list];
    });
  }
}
