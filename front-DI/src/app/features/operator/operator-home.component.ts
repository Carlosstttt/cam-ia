import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { CentinelaDataService } from '../../core/services/centinela-data.service';
import { Incident } from '../../core/models/database.models';

@Component({
  selector: 'app-operator-home',
  standalone: true,
  imports: [CommonModule],
  template: `
    <main class="m3-page operator-home">
      <!-- Personalized Greeting & General Status -->
      <section class="greeting-header">
        <div class="greeting-copy">
          <span class="greeting-eyebrow">TURNO ACTIVO · {{ auth.currentUser().campus_name || 'CAMPUS CENTRAL' }}</span>
          <h1>Hola, {{ firstName() }}</h1>
          <p>
            @if (pendingCount() > 0) {
              Tienes <strong>{{ pendingCount() }} {{ pendingCount() === 1 ? 'alerta pendiente' : 'alertas pendientes' }}</strong> por revisar en tus zonas asignadas.
            } @else {
              Todo bajo control. Tus cámaras están vigilando con normalidad.
            }
          </p>
        </div>

        <div class="status-pills-row">
          <span class="system-ok-pill">
            <span class="material-icons-outlined">verified_user</span>
            Sistema operativo
          </span>
          <span class="time-pill">
            <span class="material-icons-outlined">schedule</span>
            18 nov 2026 · 14:32
          </span>
        </div>
      </section>

      <!-- 3 Clear Summary Cards -->
      <section class="summary-cards-grid" aria-label="Resumen del turno">
        <!-- Card 1: Assigned Cameras Online -->
        <article class="summary-card card-cameras">
          <div class="card-top">
            <span class="card-label">Cámaras asignadas en línea</span>
            <span class="card-icon icon-green">
              <span class="material-icons-outlined">videocam</span>
            </span>
          </div>
          <div class="card-big-number">
            {{ auth.assignedOnlineCameras().length }}
            <span class="number-denom">/ {{ auth.assignedCameras().length }}</span>
          </div>
          <div class="card-footer-text">
            <span class="m3-badge badge-success"><i class="dot"></i> Normal</span>
            <span>{{ assignedZoneSummary() }}</span>
          </div>
        </article>

        <!-- Card 2: Pending Alerts (Highlighted when > 0) -->
        <article
          class="summary-card card-pending"
          [class.has-pending]="pendingCount() > 0"
          [class.all-clear]="pendingCount() === 0"
          (click)="router.navigate(['/operador/alertas'])">
          <div class="card-top">
            <span class="card-label">Alertas pendientes por revisar</span>
            <span class="card-icon" [class.icon-amber]="pendingCount() > 0" [class.icon-green]="pendingCount() === 0">
              <span class="material-icons-outlined">
                {{ pendingCount() > 0 ? 'notification_important' : 'check_circle' }}
              </span>
            </span>
          </div>
          <div class="card-big-number">{{ pendingCount() }}</div>
          <div class="card-footer-text">
            @if (pendingCount() > 0) {
              <span class="m3-badge badge-warning"><i class="dot"></i> Requiere tu revisión</span>
              <span>Clic para atender ahora</span>
            } @else {
              <span class="m3-badge badge-success"><i class="dot"></i> Todo bajo control</span>
              <span>Sin alertas pendientes</span>
            }
          </div>
        </article>

        <!-- Card 3: Alerts Handled Today -->
        <article class="summary-card card-handled">
          <div class="card-top">
            <span class="card-label">Alertas atendidas hoy</span>
            <span class="card-icon icon-blue">
              <span class="material-icons-outlined">task_alt</span>
            </span>
          </div>
          <div class="card-big-number">{{ auth.assignedReviewedTodayCount() }}</div>
          <div class="card-footer-text">
            <span class="m3-badge badge-info">Turno de hoy</span>
            <span>Confirmadas y descartadas</span>
          </div>
        </article>
      </section>

      <!-- Prominent Quick Actions -->
      <section class="quick-actions-banner m3-card" aria-label="Accesos rápidos">
        <div class="qa-copy">
          <h2>¿Qué deseas hacer ahora?</h2>
          <p>Accede directamente a tus cámaras o atiende las alertas con un solo clic.</p>
        </div>
        <div class="qa-buttons">
          <button
            type="button"
            class="qa-btn qa-btn-primary"
            (click)="router.navigate(['/operador/monitoreo'])">
            <span class="material-icons-outlined">videocam</span>
            <span>Ir a cámaras en vivo</span>
          </button>
          <button
            type="button"
            class="qa-btn"
            [class.qa-btn-urgent]="pendingCount() > 0"
            [class.qa-btn-tonal]="pendingCount() === 0"
            (click)="router.navigate(['/operador/alertas'])">
            <span class="material-icons-outlined">notifications_active</span>
            <span>Revisar alertas pendientes</span>
            @if (pendingCount() > 0) {
              <span class="qa-pill-badge">{{ pendingCount() }}</span>
            }
          </button>
        </div>
      </section>

      <!-- Mini List of Recent Alerts (Last 4) -->
      <section class="recent-alerts-section m3-card">
        <header class="section-head">
          <div>
            <h2>Alertas recientes</h2>
            <p>Últimos avisos detectados en tus zonas asignadas para actuar de inmediato.</p>
          </div>
          <button
            type="button"
            class="m3-outlined-btn"
            (click)="router.navigate(['/operador/alertas'])">
            Ver todas las alertas
            <span class="material-icons-outlined" style="font-size: 17px">arrow_forward</span>
          </button>
        </header>

        @if (recentAlerts().length > 0) {
          <div class="recent-alerts-list">
            @for (inc of recentAlerts(); track inc.id) {
              @let cam = data.getCameraById(inc.camera_id);
              @let zone = data.getZoneById(cam?.zone_id ?? null);
              @let cat = data.getCategoryById(inc.category_id);
              <div class="alert-row" [class.is-pending]="inc.review_status === 'pending'" (click)="openAlert(inc)">
                <span
                  class="alert-status-icon"
                  [class.tone-amber]="inc.review_status === 'pending'"
                  [class.tone-red]="inc.review_status === 'confirmed'"
                  [class.tone-neutral]="inc.review_status === 'false_positive' || inc.review_status === 'system_test'">
                  <span class="material-icons-outlined">
                    {{
                      inc.review_status === 'pending'
                        ? 'warning_amber'
                        : inc.review_status === 'confirmed'
                          ? 'gpp_maybe'
                          : 'check_circle_outline'
                    }}
                  </span>
                </span>

                <div class="alert-info">
                  <div class="alert-title-line">
                    <strong>{{ cat?.name || 'Posible incidente' }}</strong>
                    <span
                      class="m3-badge"
                      [class.badge-warning]="inc.review_status === 'pending'"
                      [class.badge-error]="inc.review_status === 'confirmed'"
                      [class.badge-neutral]="inc.review_status === 'false_positive' || inc.review_status === 'system_test'">
                      <i class="dot"></i>
                      {{
                        inc.review_status === 'pending'
                          ? 'Por revisar'
                          : inc.review_status === 'confirmed'
                            ? 'Confirmada'
                            : 'Descartada'
                      }}
                    </span>
                  </div>
                  <span class="alert-meta">
                    {{ cam?.name }} ({{ cam?.code }}) · {{ zone?.name }} · {{ inc.occurred_at | date:'HH:mm' }} h
                  </span>
                </div>

                <button
                  type="button"
                  [class]="inc.review_status === 'pending' ? 'm3-primary-btn' : 'm3-outlined-btn'"
                  (click)="$event.stopPropagation(); openAlert(inc)">
                  {{ inc.review_status === 'pending' ? 'Revisar alerta' : 'Ver resumen' }}
                  <span class="material-icons-outlined" style="font-size: 17px">arrow_forward</span>
                </button>
              </div>
            }
          </div>
        } @else {
          <div class="friendly-empty">
            <span class="empty-circle">
              <span class="material-icons-outlined">verified_user</span>
            </span>
            <h3>Todo bajo control</h3>
            <p>No se han registrado alertas recientes en tus cámaras asignadas.</p>
          </div>
        }
      </section>
    </main>
  `,
  styles: [`
    .greeting-header {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 20px;
      margin-bottom: 24px;
      flex-wrap: wrap;
    }
    .greeting-eyebrow {
      display: block;
      margin-bottom: 6px;
      color: var(--m3-primary);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.75px;
      text-transform: uppercase;
    }
    .greeting-copy h1 {
      margin: 0;
      font-size: clamp(26px, 2.3vw, 32px);
      font-weight: 400;
      color: var(--m3-ink);
      letter-spacing: -0.4px;
    }
    .greeting-copy p {
      margin: 6px 0 0;
      font-size: 14.5px;
      color: var(--m3-muted);
    }
    .status-pills-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .system-ok-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-height: 36px;
      padding: 0 14px;
      border-radius: 100px;
      background: var(--m3-success-container);
      color: var(--m3-success);
      font-size: 12.5px;
      font-weight: 600;
    }
    .system-ok-pill .material-icons-outlined {
      font-size: 18px;
    }
    .time-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-height: 36px;
      padding: 0 14px;
      border: 1px solid var(--m3-outline);
      border-radius: 100px;
      background: var(--m3-card);
      color: var(--m3-ink);
      font-size: 12.5px;
      font-weight: 500;
    }
    .time-pill .material-icons-outlined {
      font-size: 18px;
      color: var(--m3-primary);
    }

    /* 3 Summary Cards */
    .summary-cards-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 18px;
      margin-bottom: 22px;
    }
    .summary-card {
      display: flex;
      flex-direction: column;
      min-height: 152px;
      padding: 20px 22px;
      border-radius: 20px;
      background: var(--m3-card);
      border: 1px solid var(--m3-outline-soft);
      transition: transform 0.16s, box-shadow 0.16s;
    }
    .card-pending {
      cursor: pointer;
    }
    .card-pending:hover {
      transform: translateY(-2px);
      box-shadow: 0 8px 22px rgba(18, 20, 28, 0.08);
    }
    .card-pending.has-pending {
      background: var(--m3-warning-container);
      border-color: rgba(178, 94, 2, 0.25);
    }
    .card-pending.all-clear {
      background: var(--m3-success-container);
      border-color: rgba(23, 100, 71, 0.2);
    }
    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .card-label {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--m3-ink);
    }
    .card-icon {
      display: grid;
      width: 40px;
      height: 40px;
      flex: 0 0 40px;
      place-items: center;
      border-radius: 12px;
    }
    .icon-green {
      background: var(--m3-success-container);
      color: var(--m3-success);
    }
    .icon-amber {
      background: rgba(178, 94, 2, 0.16);
      color: var(--m3-warning);
    }
    .icon-blue {
      background: var(--m3-blue-container);
      color: var(--m3-primary);
    }
    .card-big-number {
      margin: 12px 0 10px;
      font-size: 36px;
      font-weight: 500;
      line-height: 1.1;
      color: var(--m3-ink);
    }
    .number-denom {
      font-size: 20px;
      font-weight: 400;
      color: var(--m3-muted);
    }
    .card-footer-text {
      margin-top: auto;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--m3-muted);
    }

    /* Quick Actions Banner */
    .quick-actions-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      padding: 22px 26px;
      border-radius: 20px;
      background: var(--m3-blue-soft);
      margin-bottom: 24px;
      flex-wrap: wrap;
    }
    .qa-copy h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 500;
      color: var(--m3-brand-deep);
    }
    .qa-copy p {
      margin: 4px 0 0;
      font-size: 13px;
      color: var(--m3-blue-ink);
    }
    .qa-buttons {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .qa-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      min-height: 48px;
      padding: 0 22px;
      border: 0;
      border-radius: 14px;
      font-size: 14px;
      font-weight: 600;
      transition: transform 0.15s, box-shadow 0.15s;
    }
    .qa-btn:hover {
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.14);
    }
    .qa-btn-primary {
      background: var(--m3-primary);
      color: var(--m3-on-primary);
    }
    .qa-btn-urgent {
      background: var(--m3-error);
      color: #ffffff;
    }
    .qa-btn-tonal {
      background: var(--m3-card);
      color: var(--m3-brand-deep);
      border: 1px solid var(--m3-outline);
    }
    .qa-pill-badge {
      padding: 2px 8px;
      border-radius: 100px;
      background: rgba(255, 255, 255, 0.24);
      font-size: 12px;
      font-weight: 700;
    }

    /* Recent Alerts List */
    .recent-alerts-section {
      padding: 22px 24px;
      border-radius: 20px;
      border: 1px solid var(--m3-outline-soft);
    }
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 18px;
      flex-wrap: wrap;
    }
    .section-head h2 {
      margin: 0;
      font-size: 19px;
      font-weight: 500;
    }
    .section-head p {
      margin: 4px 0 0;
      font-size: 12.5px;
      color: var(--m3-muted);
    }
    .recent-alerts-list {
      display: grid;
      gap: 12px;
    }
    .alert-row {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--m3-low);
      border: 1px solid transparent;
      cursor: pointer;
      transition: background 0.15s, border-color 0.15s;
      flex-wrap: wrap;
    }
    .alert-row:hover {
      border-color: var(--m3-outline);
    }
    .alert-row.is-pending {
      background: var(--m3-surface);
      border-color: rgba(178, 94, 2, 0.35);
    }
    .alert-status-icon {
      display: grid;
      width: 42px;
      height: 42px;
      flex: 0 0 42px;
      place-items: center;
      border-radius: 12px;
    }
    .tone-amber {
      background: var(--m3-warning-container);
      color: var(--m3-warning);
    }
    .tone-red {
      background: var(--m3-error-container);
      color: var(--m3-error-ink);
    }
    .tone-neutral {
      background: var(--m3-card);
      color: var(--m3-muted);
    }
    .alert-info {
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: 1;
      min-width: 200px;
    }
    .alert-title-line {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .alert-title-line strong {
      font-size: 14.5px;
      font-weight: 600;
      color: var(--m3-ink);
    }
    .alert-meta {
      font-size: 12.5px;
      color: var(--m3-muted);
    }

    .friendly-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 36px 20px;
    }
    .empty-circle {
      display: grid;
      width: 56px;
      height: 56px;
      place-items: center;
      border-radius: 50%;
      background: var(--m3-success-container);
      color: var(--m3-success);
      margin-bottom: 12px;
    }
    .friendly-empty h3 {
      margin: 0;
      font-size: 17px;
      font-weight: 500;
    }
    .friendly-empty p {
      margin: 6px 0 0;
      font-size: 13px;
      color: var(--m3-muted);
    }

    @media (max-width: 960px) {
      .summary-cards-grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class OperatorHomeComponent {
  readonly auth = inject(AuthService);
  readonly data = inject(CentinelaDataService);
  readonly router = inject(Router);

  readonly firstName = computed(() => this.auth.currentUser().name.split(' ')[0]);
  readonly pendingCount = computed(() => this.auth.assignedPendingIncidents().length);

  readonly assignedZoneSummary = computed(() => {
    const count = this.auth.assignedZones().length;
    return `${count} ${count === 1 ? 'zona asignada' : 'zonas asignadas'}`;
  });

  readonly recentAlerts = computed(() => {
    const all = [...this.auth.assignedIncidents()];
    // Show pending alerts first, then most recent
    all.sort((a, b) => {
      if (a.review_status === 'pending' && b.review_status !== 'pending') return -1;
      if (a.review_status !== 'pending' && b.review_status === 'pending') return 1;
      return b.occurred_at.localeCompare(a.occurred_at);
    });
    return all.slice(0, 4);
  });

  openAlert(inc: Incident): void {
    this.router.navigate(['/operador/alertas'], { queryParams: { incidentId: inc.id } });
  }
}
