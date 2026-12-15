import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AuthService } from '../../core/services/auth.service';
import { CentinelaDataService } from '../../core/services/centinela-data.service';
import { Incident, ReviewStatus } from '../../core/models/database.models';

@Component({
  selector: 'app-operator-alerts',
  standalone: true,
  imports: [CommonModule, FormsModule, MatSnackBarModule],
  template: `
    <main class="m3-page alerts-inbox-page">
      <!-- Page Header + Quick Filter Chips -->
      <header class="m3-page-header">
        <div>
          <span class="op-eyebrow">REVISIÓN RÁPIDA · TUS ZONAS ASIGNADAS</span>
          <h1>Bandeja de alertas</h1>
          <p>Selecciona una alerta para revisar la escena y decidir si requiere enviar advertencia.</p>
        </div>

        <div class="filter-chips-bar" role="tablist" aria-label="Filtrar alertas por estado">
          <button
            type="button"
            class="filter-chip chip-amber"
            [class.active]="activeFilter() === 'pending'"
            (click)="setFilter('pending')">
            <span class="material-icons-outlined">schedule</span>
            Pendientes ({{ pendingCount() }})
          </button>
          <button
            type="button"
            class="filter-chip chip-red"
            [class.active]="activeFilter() === 'confirmed'"
            (click)="setFilter('confirmed')">
            <span class="material-icons-outlined">gpp_maybe</span>
            Confirmadas ({{ confirmedCount() }})
          </button>
          <button
            type="button"
            class="filter-chip chip-neutral"
            [class.active]="activeFilter() === 'false_positive'"
            (click)="setFilter('false_positive')">
            <span class="material-icons-outlined">check_circle_outline</span>
            Descartadas ({{ dismissedCount() }})
          </button>
        </div>
      </header>

      <!-- Master-Detail Layout -->
      @if (filteredAlerts().length === 0) {
        <section class="empty-inbox-card m3-card">
          <span class="empty-shield" [class.is-calm]="activeFilter() === 'pending'">
            <span class="material-icons-outlined">
              {{ activeFilter() === 'pending' ? 'verified_user' : 'inbox' }}
            </span>
          </span>
          <h2>
            {{
              activeFilter() === 'pending'
                ? 'Todo bajo control'
                : activeFilter() === 'confirmed'
                  ? 'Sin alertas confirmadas'
                  : 'Sin alertas descartadas'
            }}
          </h2>
          <p>
            {{
              activeFilter() === 'pending'
                ? 'No hay alertas pendientes por revisar en este momento. Puedes volver a vigilar tus cámaras en vivo.'
                : 'No hay registros en esta categoría para tus zonas asignadas.'
            }}
          </p>
          <div class="empty-actions">
            <button type="button" class="m3-primary-btn" (click)="router.navigate(['/operador/monitoreo'])">
              <span class="material-icons-outlined">videocam</span>
              Ir a cámaras en vivo
            </button>
            @if (activeFilter() === 'pending') {
              <button type="button" class="m3-outlined-btn" (click)="setFilter('confirmed')">
                Ver alertas confirmadas
              </button>
            }
          </div>
        </section>
      } @else {
        <section class="master-detail-grid">
          <!-- LEFT: Alerts List -->
          <aside class="alerts-list-panel m3-card" aria-label="Lista de alertas">
            <div class="list-header">
              <strong>
                {{
                  activeFilter() === 'pending'
                    ? 'Por revisar ahora'
                    : activeFilter() === 'confirmed'
                      ? 'Confirmadas'
                      : 'Descartadas'
                }}
              </strong>
              <span>{{ filteredAlerts().length }} {{ filteredAlerts().length === 1 ? 'alerta' : 'alertas' }}</span>
            </div>

            <div class="alerts-scroll">
              @for (inc of filteredAlerts(); track inc.id) {
                @let cam = data.getCameraById(inc.camera_id);
                @let zone = data.getZoneById(cam?.zone_id ?? null);
                @let cat = data.getCategoryById(inc.category_id);
                <button
                  type="button"
                  class="alert-list-item"
                  [class.selected]="selectedIncident()?.id === inc.id"
                  (click)="selectIncident(inc)">
                  <div
                    class="item-thumb"
                    [style.backgroundImage]="'url(' + (cam?.preview_image || '') + ')'">
                    @if (inc.alarm_active) {
                      <span class="thumb-siren-dot" title="Alarma activa">
                        <span class="material-icons-outlined">campaign</span>
                      </span>
                    }
                  </div>
                  <div class="item-body">
                    <div class="item-top-row">
                      <strong>{{ cat?.name || 'Posible alerta' }}</strong>
                      <time>{{ inc.occurred_at | date:'HH:mm' }}</time>
                    </div>
                    <span class="item-loc">{{ cam?.name }} · {{ zone?.name?.split('·')?.[0]?.trim() }}</span>
                    <div class="item-bottom-row">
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
                      <span class="certainty-mini">Certeza {{ (inc.confidence * 100).toFixed(0) }}%</span>
                    </div>
                  </div>
                </button>
              }
            </div>
          </aside>

          <!-- RIGHT: Review Detail Panel -->
          @if (selectedIncident(); as inc) {
            @let cam = data.getCameraById(inc.camera_id);
            @let zone = data.getZoneById(cam?.zone_id ?? null);
            @let cat = data.getCategoryById(inc.category_id);
            <article class="review-detail-panel m3-card">
              <!-- Top bar -->
              <header class="detail-head">
                <div>
                  <div class="detail-badges">
                    <span
                      class="m3-badge"
                      [class.badge-warning]="inc.review_status === 'pending'"
                      [class.badge-error]="inc.review_status === 'confirmed'"
                      [class.badge-neutral]="inc.review_status === 'false_positive' || inc.review_status === 'system_test'">
                      <i class="dot"></i>
                      {{
                        inc.review_status === 'pending'
                          ? 'Pendiente de revisión'
                          : inc.review_status === 'confirmed'
                            ? 'Violencia confirmada'
                            : 'Descartada'
                      }}
                    </span>
                    @if (inc.alarm_active) {
                      <span class="m3-badge badge-error">
                        <span class="material-icons-outlined" style="font-size: 14px">campaign</span>
                        Alarma activa en zona
                      </span>
                    }
                  </div>
                  <h2>{{ cat?.name || 'Posible incidente detectado' }}</h2>
                  <p class="detail-sub">
                    {{ cam?.name }} ({{ cam?.code }}) · {{ zone?.name }} ·
                    {{ inc.occurred_at | date:'dd MMM yyyy, HH:mm:ss' }}
                  </p>
                </div>

                <div class="detail-head-actions">
                  @if (inc.alarm_active) {
                    <button type="button" class="m3-outlined-btn silence-btn" (click)="silenceAlarm(inc)">
                      <span class="material-icons-outlined" style="font-size: 18px">volume_off</span>
                      Silenciar alarma
                    </button>
                  }
                  <button
                    type="button"
                    class="m3-tonal-btn"
                    (click)="router.navigate(['/operador/monitoreo'], { queryParams: { cameraId: inc.camera_id } })">
                    <span class="material-icons-outlined" style="font-size: 18px">videocam</span>
                    Ver cámara en vivo
                  </button>
                </div>
              </header>

              <!-- Scene Capture Preview -->
              <div
                class="capture-preview"
                [style.backgroundImage]="'linear-gradient(180deg, rgba(18,20,28,0.14), rgba(18,20,28,0.52)), url(' + (cam?.preview_image || '') + ')'">
                <span class="capture-top-pill">{{ cam?.code }} · {{ cam?.name }}</span>
                <span class="capture-time-pill">{{ inc.occurred_at | date:'HH:mm:ss' }}</span>

                @if (inc.bounding_box) {
                  <div
                    class="capture-box"
                    [style.top.%]="inc.bounding_box.top"
                    [style.left.%]="inc.bounding_box.left"
                    [style.width.%]="inc.bounding_box.width"
                    [style.height.%]="inc.bounding_box.height">
                    <b>{{ cat?.name }} · {{ (inc.confidence * 100).toFixed(0) }}%</b>
                  </div>
                }
              </div>

              <!-- Simple Human-Friendly AI Certainty Bar -->
              <div class="certainty-card">
                <div class="certainty-copy">
                  <div>
                    <strong>Nivel de certeza de la IA: {{ certaintyLabel(inc.confidence) }}</strong>
                    <small>La IA te avisa, pero tú confirmas lo que ves en la imagen.</small>
                  </div>
                  <span class="certainty-pct">{{ (inc.confidence * 100).toFixed(0) }} %</span>
                </div>
                <div class="certainty-track">
                  <span
                    class="certainty-fill"
                    [class.high]="inc.confidence >= 0.88"
                    [style.width.%]="inc.confidence * 100"></span>
                </div>
              </div>

              <!-- Action Area for pending alerts -->
              @if (inc.review_status === 'pending') {
                <div class="operator-decision-box">
                  <div class="m3-field">
                    <label for="opNoteInput">Nota u observación breve (opcional)</label>
                    <textarea
                      id="opNoteInput"
                      rows="2"
                      [(ngModel)]="noteDraft"
                      placeholder="Ej. Se observa forcejeo en la entrada, se avisa al guardia más cercano..."></textarea>
                  </div>

                  <div class="decision-buttons">
                    <button
                      type="button"
                      class="confirm-warning-btn"
                      (click)="confirmDialogOpen.set(true)">
                      <span class="material-icons-outlined">campaign</span>
                      Confirmar violencia y enviar advertencia
                    </button>

                    <button
                      type="button"
                      class="dismiss-fp-btn"
                      (click)="dismissAlert(inc)">
                      <span class="material-icons-outlined">close</span>
                      Descartar
                    </button>
                  </div>
                </div>
              } @else {
                <!-- Read-only Decision Summary -->
                <div
                  class="decision-summary-banner"
                  [class.confirmed]="inc.review_status === 'confirmed'"
                  [class.dismissed]="inc.review_status === 'false_positive'">
                  <span class="material-icons-outlined">
                    {{ inc.review_status === 'confirmed' ? 'verified' : 'check_circle_outline' }}
                  </span>
                  <div>
                    <strong>
                      {{
                        inc.review_status === 'confirmed'
                          ? 'Violencia confirmada · Advertencia enviada al equipo de seguridad'
                          : 'Alerta descartada como falso positivo'
                      }}
                    </strong>
                    <p>
                      Atendida por {{ data.getUserById(inc.reviewed_by)?.name || 'Operador' }}
                      @if (inc.reviewed_at) {
                        · {{ inc.reviewed_at | date:'dd/MM/yyyy HH:mm' }}
                      }
                    </p>
                    @if (inc.operator_notes) {
                      <p class="saved-note">“{{ inc.operator_notes }}”</p>
                    }
                  </div>
                </div>
              }
            </article>
          }
        </section>
      }
    </main>

    <!-- Fast Confirmation Dialog for Sending Warning -->
    @if (confirmDialogOpen() && selectedIncident(); as inc) {
      <div class="m3-dialog-backdrop" (mousedown)="onBackdropClick($event)">
        <section class="m3-dialog confirm-warning-dialog" role="dialog" aria-modal="true">
          <div class="dialog-warn-icon">
            <span class="material-icons-outlined">campaign</span>
          </div>
          <h2>¿Confirmar violencia y enviar advertencia?</h2>
          <p class="dialog-body-copy">
            Se marcará el incidente en <strong>{{ data.getCameraById(inc.camera_id)?.name }}</strong> como
            <strong>violencia confirmada</strong> y se enviará una advertencia inmediata al equipo de seguridad del campus.
          </p>
          <div class="dialog-quick-actions">
            <button type="button" class="m3-outlined-btn" (click)="confirmDialogOpen.set(false)">
              Cancelar
            </button>
            <button type="button" class="m3-danger-btn" (click)="confirmAlertAndWarn(inc)">
              <span class="material-icons-outlined">send</span>
              Sí, enviar advertencia ahora
            </button>
          </div>
        </section>
      </div>
    }
  `,
  styles: [`
    .op-eyebrow {
      display: block;
      margin-bottom: 6px;
      color: var(--m3-primary);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.75px;
      text-transform: uppercase;
    }

    /* Filter Chips */
    .filter-chips-bar {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }
    .filter-chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-height: 40px;
      padding: 0 16px;
      border: 1px solid var(--m3-outline);
      border-radius: 100px;
      background: var(--m3-card);
      color: var(--m3-muted);
      font-size: 13px;
      font-weight: 600;
      transition: all 0.15s;
    }
    .filter-chip .material-icons-outlined {
      font-size: 18px;
    }
    .filter-chip.chip-amber.active {
      background: var(--m3-warning-container);
      border-color: var(--m3-warning);
      color: var(--m3-warning);
    }
    .filter-chip.chip-red.active {
      background: var(--m3-error-container);
      border-color: var(--m3-error);
      color: var(--m3-error-ink);
    }
    .filter-chip.chip-neutral.active {
      background: var(--m3-blue-soft);
      border-color: var(--m3-primary);
      color: var(--m3-blue-ink);
    }

    /* Empty State */
    .empty-inbox-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 54px 24px;
      border-radius: 24px;
      border: 1px solid var(--m3-outline-soft);
    }
    .empty-shield {
      display: grid;
      width: 68px;
      height: 68px;
      place-items: center;
      border-radius: 20px;
      background: var(--m3-blue-container);
      color: var(--m3-primary);
      margin-bottom: 16px;
    }
    .empty-shield.is-calm {
      background: var(--m3-success-container);
      color: var(--m3-success);
    }
    .empty-shield .material-icons-outlined {
      font-size: 34px;
    }
    .empty-inbox-card h2 {
      margin: 0;
      font-size: 22px;
      font-weight: 500;
    }
    .empty-inbox-card p {
      margin: 8px 0 22px;
      max-width: 440px;
      font-size: 14px;
      color: var(--m3-muted);
      line-height: 1.5;
    }
    .empty-actions {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      justify-content: center;
    }

    /* Master-Detail Grid */
    .master-detail-grid {
      display: grid;
      grid-template-columns: minmax(300px, 370px) minmax(0, 1fr);
      gap: 22px;
      align-items: start;
    }
    .alerts-list-panel {
      padding: 18px;
      border-radius: 20px;
      border: 1px solid var(--m3-outline-soft);
    }
    .list-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
      padding: 0 4px;
      font-size: 13px;
    }
    .list-header span {
      color: var(--m3-muted);
      font-size: 12px;
    }
    .alerts-scroll {
      display: grid;
      gap: 10px;
      max-height: 680px;
      overflow-y: auto;
    }
    .alert-list-item {
      display: flex;
      gap: 12px;
      width: 100%;
      padding: 12px;
      border: 1.5px solid transparent;
      border-radius: 14px;
      background: var(--m3-low);
      text-align: left;
      transition: all 0.15s;
    }
    .alert-list-item:hover {
      background: var(--m3-blue-soft);
    }
    .alert-list-item.selected {
      background: var(--m3-card);
      border-color: var(--m3-primary);
      box-shadow: 0 4px 14px rgba(24, 84, 202, 0.12);
    }
    .item-thumb {
      position: relative;
      width: 68px;
      height: 68px;
      flex: 0 0 68px;
      border-radius: 10px;
      background-color: #2c2e38;
      background-size: cover;
      background-position: center;
    }
    .thumb-siren-dot {
      position: absolute;
      top: 4px;
      right: 4px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--m3-error);
      color: #fff;
      display: grid;
      place-items: center;
    }
    .thumb-siren-dot .material-icons-outlined {
      font-size: 13px;
    }
    .item-body {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      flex: 1;
    }
    .item-top-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
    }
    .item-top-row strong {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--m3-ink);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .item-top-row time {
      font-size: 11.5px;
      color: var(--m3-muted);
      white-space: nowrap;
    }
    .item-loc {
      font-size: 12px;
      color: var(--m3-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .item-bottom-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 2px;
    }
    .certainty-mini {
      font-size: 11px;
      font-weight: 600;
      color: var(--m3-muted);
    }

    /* Right Review Panel */
    .review-detail-panel {
      padding: 24px 26px;
      border-radius: 20px;
      border: 1px solid var(--m3-outline-soft);
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .detail-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      flex-wrap: wrap;
    }
    .detail-badges {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }
    .detail-head h2 {
      margin: 0;
      font-size: 22px;
      font-weight: 500;
    }
    .detail-sub {
      margin: 5px 0 0;
      font-size: 13px;
      color: var(--m3-muted);
    }
    .detail-head-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
    }
    .silence-btn {
      border-color: var(--m3-error);
      color: var(--m3-error-ink);
    }

    /* Capture Preview */
    .capture-preview {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      max-height: 360px;
      border-radius: 16px;
      background-color: #252834;
      background-size: cover;
      background-position: center;
      overflow: hidden;
    }
    .capture-top-pill, .capture-time-pill {
      position: absolute;
      top: 12px;
      padding: 5px 11px;
      border-radius: 8px;
      background: rgba(18, 20, 28, 0.78);
      color: #ffffff;
      font-size: 11px;
      font-weight: 600;
    }
    .capture-top-pill { left: 12px; }
    .capture-time-pill { right: 12px; }
    .capture-box {
      position: absolute;
      border: 2.5px solid #ef4444;
      border-radius: 8px;
      background: rgba(239, 68, 68, 0.12);
    }
    .capture-box b {
      position: absolute;
      top: -26px;
      left: -2px;
      padding: 4px 8px;
      border-radius: 6px;
      background: #dc2626;
      color: #fff;
      font-size: 10.5px;
      font-weight: 600;
      white-space: nowrap;
    }

    /* Certainty Card */
    .certainty-card {
      padding: 16px 18px;
      border-radius: 14px;
      background: var(--m3-low);
    }
    .certainty-copy {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 10px;
    }
    .certainty-copy strong {
      display: block;
      font-size: 14px;
      color: var(--m3-ink);
    }
    .certainty-copy small {
      font-size: 12px;
      color: var(--m3-muted);
    }
    .certainty-pct {
      font-size: 22px;
      font-weight: 600;
      color: var(--m3-primary);
    }
    .certainty-track {
      height: 8px;
      border-radius: 100px;
      background: var(--m3-blue-container);
      overflow: hidden;
    }
    .certainty-fill {
      display: block;
      height: 100%;
      border-radius: 100px;
      background: var(--m3-primary);
    }
    .certainty-fill.high {
      background: var(--m3-error);
    }

    /* Decision Box */
    .operator-decision-box {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding-top: 6px;
    }
    .decision-buttons {
      display: grid;
      grid-template-columns: 1.45fr 1fr;
      gap: 12px;
    }
    .confirm-warning-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      min-height: 52px;
      padding: 0 20px;
      border: 0;
      border-radius: 14px;
      background: var(--m3-error);
      color: #ffffff;
      font-size: 14px;
      font-weight: 600;
      box-shadow: 0 4px 12px rgba(179, 38, 30, 0.24);
      transition: filter 0.15s, transform 0.15s;
    }
    .confirm-warning-btn:hover {
      filter: brightness(0.93);
      transform: translateY(-1px);
    }
    .dismiss-fp-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 52px;
      padding: 0 18px;
      border: 1.5px solid var(--m3-outline);
      border-radius: 14px;
      background: transparent;
      color: var(--m3-ink);
      font-size: 14px;
      font-weight: 600;
      transition: background 0.15s;
    }
    .dismiss-fp-btn:hover {
      background: var(--m3-low);
    }

    .decision-summary-banner {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 16px 18px;
      border-radius: 14px;
      background: var(--m3-low);
    }
    .decision-summary-banner.confirmed {
      background: var(--m3-error-container);
      color: var(--m3-error-ink);
    }
    .decision-summary-banner strong {
      display: block;
      font-size: 14px;
    }
    .decision-summary-banner p {
      margin: 4px 0 0;
      font-size: 12.5px;
      opacity: 0.9;
    }
    .saved-note {
      font-style: italic;
      margin-top: 8px !important;
    }

    /* Quick Confirm Dialog */
    .confirm-warning-dialog {
      max-width: 460px;
      text-align: center;
    }
    .dialog-warn-icon {
      display: grid;
      width: 56px;
      height: 56px;
      margin: 0 auto 14px;
      place-items: center;
      border-radius: 16px;
      background: var(--m3-error-container);
      color: var(--m3-error-ink);
    }
    .dialog-warn-icon .material-icons-outlined {
      font-size: 28px;
    }
    .confirm-warning-dialog h2 {
      margin: 0;
      font-size: 20px;
      font-weight: 500;
    }
    .dialog-body-copy {
      margin: 10px 0 22px;
      font-size: 13.5px;
      color: var(--m3-muted);
      line-height: 1.5;
    }
    .dialog-quick-actions {
      display: flex;
      justify-content: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    @media (max-width: 960px) {
      .master-detail-grid {
        grid-template-columns: 1fr;
      }
      .decision-buttons {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class OperatorAlertsComponent {
  readonly auth = inject(AuthService);
  readonly data = inject(CentinelaDataService);
  readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly snackBar = inject(MatSnackBar);

  readonly activeFilter = signal<ReviewStatus>('pending');
  readonly selectedIncidentId = signal<number | null>(null);
  readonly confirmDialogOpen = signal<boolean>(false);
  noteDraft = '';

  readonly pendingCount = computed(() =>
    this.auth.assignedIncidents().filter((i) => i.review_status === 'pending').length
  );
  readonly confirmedCount = computed(() =>
    this.auth.assignedIncidents().filter((i) => i.review_status === 'confirmed').length
  );
  readonly dismissedCount = computed(() =>
    this.auth.assignedIncidents().filter((i) => i.review_status === 'false_positive').length
  );

  readonly filteredAlerts = computed(() => {
    const status = this.activeFilter();
    return this.auth
      .assignedIncidents()
      .filter((i) => i.review_status === status)
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  });

  readonly selectedIncident = computed<Incident | null>(() => {
    const list = this.filteredAlerts();
    if (list.length === 0) return null;
    const id = this.selectedIncidentId();
    return list.find((i) => i.id === id) ?? list[0];
  });

  constructor() {
    const paramId = Number(this.route.snapshot.queryParamMap.get('incidentId'));
    if (paramId) {
      const target = this.auth.assignedIncidents().find((i) => i.id === paramId);
      if (target) {
        this.activeFilter.set(target.review_status);
        this.selectedIncidentId.set(target.id);
        this.noteDraft = target.operator_notes || '';
      }
    }

    effect(() => {
      const inc = this.selectedIncident();
      if (inc && inc.review_status !== 'pending') {
        this.noteDraft = inc.operator_notes || '';
      }
    });
  }

  setFilter(status: ReviewStatus): void {
    this.activeFilter.set(status);
    this.selectedIncidentId.set(null);
    this.noteDraft = '';
  }

  selectIncident(inc: Incident): void {
    this.selectedIncidentId.set(inc.id);
    this.noteDraft = inc.operator_notes || '';
  }

  certaintyLabel(confidence: number): string {
    if (confidence >= 0.9) return 'Muy alta';
    if (confidence >= 0.82) return 'Alta';
    return 'Media';
  }

  confirmAlertAndWarn(inc: Incident): void {
    const cleanNote = this.noteDraft.trim() || 'Violencia confirmada por el operador. Se envió advertencia a seguridad.';
    this.auth.confirmIncidentAndSendWarning(inc.id, cleanNote);
    this.confirmDialogOpen.set(false);
    this.noteDraft = '';
    this.selectedIncidentId.set(null);

    this.snackBar.open(
      'Alerta confirmada. Se envió la advertencia al equipo de seguridad.',
      'Entendido',
      { duration: 4000, horizontalPosition: 'end', verticalPosition: 'bottom' }
    );
  }

  dismissAlert(inc: Incident): void {
    const cleanNote = this.noteDraft.trim() || 'Descartado por el operador como falso positivo.';
    this.auth.dismissIncidentAsFalsePositive(inc.id, cleanNote);
    this.noteDraft = '';
    this.selectedIncidentId.set(null);

    this.snackBar.open(
      'Alerta descartada como falso positivo.',
      'Deshacer',
      { duration: 3500, horizontalPosition: 'end', verticalPosition: 'bottom' }
    ).onAction().subscribe(() => {
      this.data.reviewIncident(inc.id, 'pending');
      this.data.clearNotice();
      this.activeFilter.set('pending');
      this.selectedIncidentId.set(inc.id);
    });
  }

  silenceAlarm(inc: Incident): void {
    this.data.silenceIncidentAlarm(inc.id);
    this.data.clearNotice();
    this.snackBar.open('Alarma sonora silenciada.', 'OK', {
      duration: 3000,
      horizontalPosition: 'end',
      verticalPosition: 'bottom'
    });
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.confirmDialogOpen.set(false);
    }
  }
}
