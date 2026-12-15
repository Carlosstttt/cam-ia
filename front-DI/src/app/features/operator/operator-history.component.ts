import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSidenavModule } from '@angular/material/sidenav';
import { AuthService } from '../../core/services/auth.service';
import { CentinelaDataService } from '../../core/services/centinela-data.service';
import { Incident } from '../../core/models/database.models';

type DateRangeFilter = 'TODAY' | 'LAST_7_DAYS' | 'ALL';
type ResolutionFilter = 'ALL' | 'confirmed' | 'false_positive';

@Component({
  selector: 'app-operator-history',
  standalone: true,
  imports: [CommonModule, FormsModule, MatSidenavModule],
  template: `
    <mat-sidenav-container class="history-sidenav-container" [hasBackdrop]="true">
      <mat-sidenav
        #detailDrawer
        mode="over"
        position="end"
        [opened]="!!selectedIncident()"
        (closedStart)="selectedIncident.set(null)"
        class="history-detail-drawer">
        @if (selectedIncident(); as inc) {
          @let cam = data.getCameraById(inc.camera_id);
          @let zone = data.getZoneById(cam?.zone_id ?? null);
          @let cat = data.getCategoryById(inc.category_id);
          @let notifs = data.getNotificationsByIncidentId(inc.id);

          <div class="drawer-content">
            <header class="drawer-head">
              <div>
                <span class="drawer-eyebrow">RESUMEN DEL INCIDENTE · SOLO LECTURA</span>
                <h2>{{ cat?.name || 'Incidente revisado' }}</h2>
              </div>
              <button
                type="button"
                class="drawer-close-btn"
                aria-label="Cerrar panel"
                (click)="selectedIncident.set(null)">
                <span class="material-icons-outlined">close</span>
              </button>
            </header>

            <div class="drawer-status-row">
              <span
                class="m3-badge"
                [class.badge-error]="inc.review_status === 'confirmed'"
                [class.badge-neutral]="inc.review_status === 'false_positive' || inc.review_status === 'system_test'">
                <i class="dot"></i>
                {{ inc.review_status === 'confirmed' ? 'Violencia confirmada' : 'Descartado (falso positivo)' }}
              </span>
              <span class="drawer-date">{{ inc.occurred_at | date:'dd MMM yyyy · HH:mm:ss' }}</span>
            </div>

            <div
              class="drawer-capture"
              [style.backgroundImage]="'linear-gradient(180deg, rgba(18,20,28,0.12), rgba(18,20,28,0.48)), url(' + (cam?.preview_image || '') + ')'">
              <span class="drawer-cam-badge">{{ cam?.code }} · {{ cam?.name }}</span>
            </div>

            <section class="drawer-info-card">
              <div class="info-line">
                <span>Ubicación</span>
                <strong>{{ zone?.name || 'Campus Central' }}</strong>
              </div>
              <div class="info-line">
                <span>Cámara</span>
                <strong>{{ cam?.name }} ({{ cam?.code }})</strong>
              </div>
              <div class="info-line">
                <span>Certeza de la IA</span>
                <strong>{{ (inc.confidence * 100).toFixed(0) }} %</strong>
              </div>
              <div class="info-line">
                <span>Atendido por</span>
                <strong>{{ data.getUserById(inc.reviewed_by)?.name || 'Operador de turno' }}</strong>
              </div>
              @if (inc.reviewed_at) {
                <div class="info-line">
                  <span>Hora de resolución</span>
                  <strong>{{ inc.reviewed_at | date:'dd/MM/yyyy HH:mm' }}</strong>
                </div>
              }
            </section>

            <section class="drawer-action-card" [class.is-confirmed]="inc.review_status === 'confirmed'">
              <span class="material-icons-outlined">
                {{ inc.review_status === 'confirmed' ? 'campaign' : 'check_circle_outline' }}
              </span>
              <div>
                <strong>Acción tomada</strong>
                <p>
                  @if (inc.review_status === 'confirmed') {
                    Se confirmó el incidente y se notificó al equipo de seguridad
                    ({{ notifs.length > 0 ? notifs.length + ' aviso(s) enviado(s)' : 'advertencia registrada' }}).
                  } @else {
                    Se descartó la alerta como falso positivo y no requirió despacho de emergencia.
                  }
                </p>
              </div>
            </section>

            <section class="drawer-notes-card">
              <strong>Observaciones del operador</strong>
              <p>{{ inc.operator_notes || 'Sin observaciones adicionales registradas.' }}</p>
            </section>
          </div>
        }
      </mat-sidenav>

      <mat-sidenav-content class="history-main-content">
        <main class="m3-page">
          <header class="m3-page-header">
            <div>
              <span class="op-eyebrow">REGISTRO DE TURNOS · SOLO LECTURA</span>
              <h1>Historial de incidentes</h1>
              <p>Consulta las alertas que ya fueron revisadas y haz clic en cualquiera para ver su resumen.</p>
            </div>

            <!-- Friendly Date Filter Pills -->
            <div class="m3-segmented" role="group" aria-label="Filtrar por fecha">
              <button type="button" [class.active]="dateFilter() === 'TODAY'" (click)="dateFilter.set('TODAY')">
                Hoy
              </button>
              <button type="button" [class.active]="dateFilter() === 'LAST_7_DAYS'" (click)="dateFilter.set('LAST_7_DAYS')">
                Últimos 7 días
              </button>
              <button type="button" [class.active]="dateFilter() === 'ALL'" (click)="dateFilter.set('ALL')">
                Todos
              </button>
            </div>
          </header>

          <!-- Clean Search & Resolution Filter Bar -->
          <section class="history-filters m3-card">
            <div class="search-box">
              <span class="material-icons-outlined">search</span>
              <input
                type="text"
                [ngModel]="searchText()"
                (ngModelChange)="searchText.set($event)"
                placeholder="Buscar por cámara, lugar o comentario..." />
            </div>

            <div class="resolution-chips">
              <button
                type="button"
                class="res-chip"
                [class.active]="resolutionFilter() === 'ALL'"
                (click)="resolutionFilter.set('ALL')">
                Todas las resoluciones
              </button>
              <button
                type="button"
                class="res-chip"
                [class.active]="resolutionFilter() === 'confirmed'"
                (click)="resolutionFilter.set('confirmed')">
                Confirmadas
              </button>
              <button
                type="button"
                class="res-chip"
                [class.active]="resolutionFilter() === 'false_positive'"
                (click)="resolutionFilter.set('false_positive')">
                Descartadas
              </button>
            </div>
          </section>

          <!-- Clean Scannable List / Table -->
          @if (filteredHistory().length > 0) {
            <section class="m3-table-wrapper history-table-card">
              <table class="m3-table">
                <thead>
                  <tr>
                    <th>Fecha y hora</th>
                    <th>Evento detectado</th>
                    <th>Cámara y ubicación</th>
                    <th>Resolución</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (inc of filteredHistory(); track inc.id) {
                    @let cam = data.getCameraById(inc.camera_id);
                    @let zone = data.getZoneById(cam?.zone_id ?? null);
                    @let cat = data.getCategoryById(inc.category_id);
                    <tr class="clickable-row" (click)="selectedIncident.set(inc)">
                      <td>
                        <strong>{{ inc.occurred_at | date:'dd MMM yyyy' }}</strong>
                        <div class="sub-muted">{{ inc.occurred_at | date:'HH:mm' }} h</div>
                      </td>
                      <td>
                        <strong>{{ cat?.name || 'Incidente' }}</strong>
                        <div class="sub-muted">Certeza IA: {{ (inc.confidence * 100).toFixed(0) }}%</div>
                      </td>
                      <td>
                        <strong>{{ cam?.name }}</strong>
                        <div class="sub-muted">{{ zone?.name?.split('·')?.[0]?.trim() }} · {{ cam?.code }}</div>
                      </td>
                      <td>
                        <span
                          class="m3-badge"
                          [class.badge-error]="inc.review_status === 'confirmed'"
                          [class.badge-neutral]="inc.review_status === 'false_positive' || inc.review_status === 'system_test'">
                          <i class="dot"></i>
                          {{ inc.review_status === 'confirmed' ? 'Confirmada' : 'Descartada' }}
                        </span>
                      </td>
                      <td style="text-align: right">
                        <button
                          type="button"
                          class="m3-outlined-btn"
                          (click)="$event.stopPropagation(); selectedIncident.set(inc)">
                          Ver resumen
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </section>
          } @else {
            <section class="empty-history m3-card">
              <span class="material-icons-outlined empty-ic">history</span>
              <h3>No hay incidentes revisados en este periodo</h3>
              <p>Prueba cambiando el filtro de fechas o borrando el texto de búsqueda.</p>
            </section>
          }
        </main>
      </mat-sidenav-content>
    </mat-sidenav-container>
  `,
  styles: [`
    .history-sidenav-container {
      flex: 1;
      background: transparent;
      min-height: calc(100dvh - 80px);
    }
    .history-main-content {
      background: transparent;
    }
    .history-detail-drawer {
      width: min(440px, 92vw);
      background: var(--m3-card);
      color: var(--m3-ink);
      border-left: 1px solid var(--m3-outline-soft);
    }
    .drawer-content {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .drawer-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
    }
    .drawer-eyebrow {
      display: block;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.75px;
      color: var(--m3-primary);
      margin-bottom: 4px;
    }
    .drawer-head h2 {
      margin: 0;
      font-size: 20px;
      font-weight: 500;
      line-height: 1.3;
    }
    .drawer-close-btn {
      display: grid;
      width: 36px;
      height: 36px;
      flex: 0 0 36px;
      place-items: center;
      border: 0;
      border-radius: 50%;
      background: var(--m3-low);
      color: var(--m3-muted);
    }
    .drawer-status-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .drawer-date {
      font-size: 12px;
      color: var(--m3-muted);
    }
    .drawer-capture {
      position: relative;
      height: 190px;
      border-radius: 14px;
      background-color: #252834;
      background-size: cover;
      background-position: center;
      overflow: hidden;
    }
    .drawer-cam-badge {
      position: absolute;
      bottom: 10px;
      left: 10px;
      padding: 4px 10px;
      border-radius: 7px;
      background: rgba(15, 20, 28, 0.78);
      color: #fff;
      font-size: 11px;
      font-weight: 600;
    }
    .drawer-info-card {
      padding: 16px;
      border-radius: 14px;
      background: var(--m3-low);
      display: grid;
      gap: 10px;
    }
    .info-line {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
    }
    .info-line span {
      color: var(--m3-muted);
    }
    .info-line strong {
      text-align: right;
    }
    .drawer-action-card {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--m3-blue-soft);
      color: var(--m3-blue-ink);
    }
    .drawer-action-card.is-confirmed {
      background: var(--m3-error-container);
      color: var(--m3-error-ink);
    }
    .drawer-action-card strong {
      display: block;
      font-size: 13.5px;
    }
    .drawer-action-card p {
      margin: 4px 0 0;
      font-size: 12.5px;
      line-height: 1.45;
    }
    .drawer-notes-card {
      padding: 14px 16px;
      border-radius: 14px;
      border: 1px solid var(--m3-outline-soft);
    }
    .drawer-notes-card strong {
      display: block;
      font-size: 12.5px;
      color: var(--m3-muted);
      margin-bottom: 6px;
    }
    .drawer-notes-card p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.5;
    }

    /* Main Content Styles */
    .op-eyebrow {
      display: block;
      margin-bottom: 6px;
      color: var(--m3-primary);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.75px;
      text-transform: uppercase;
    }
    .history-filters {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 16px 20px;
      margin-bottom: 18px;
      border: 1px solid var(--m3-outline-soft);
      flex-wrap: wrap;
    }
    .search-box {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1;
      min-width: 240px;
      padding: 0 14px;
      min-height: 42px;
      border: 1px solid var(--m3-outline);
      border-radius: 100px;
      background: var(--m3-surface);
    }
    .search-box .material-icons-outlined {
      color: var(--m3-muted);
      font-size: 20px;
    }
    .search-box input {
      border: 0;
      background: transparent;
      color: var(--m3-ink);
      font: inherit;
      font-size: 13.5px;
      width: 100%;
    }
    .search-box input:focus {
      outline: none;
    }
    .resolution-chips {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .res-chip {
      min-height: 36px;
      padding: 0 14px;
      border: 1px solid var(--m3-outline);
      border-radius: 100px;
      background: transparent;
      color: var(--m3-muted);
      font-size: 12.5px;
      font-weight: 600;
    }
    .res-chip.active {
      background: var(--m3-blue-container);
      border-color: var(--m3-primary);
      color: var(--m3-brand-deep);
    }
    .history-table-card {
      border: 1px solid var(--m3-outline-soft);
    }
    .clickable-row {
      cursor: pointer;
    }
    .sub-muted {
      margin-top: 3px;
      font-size: 12px;
      color: var(--m3-muted);
    }
    .empty-history {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 46px 20px;
      border: 1px solid var(--m3-outline-soft);
    }
    .empty-ic {
      font-size: 42px;
      color: var(--m3-muted);
      margin-bottom: 10px;
    }
    .empty-history h3 {
      margin: 0;
      font-size: 17px;
      font-weight: 500;
    }
    .empty-history p {
      margin: 6px 0 0;
      font-size: 13px;
      color: var(--m3-muted);
    }
  `]
})
export class OperatorHistoryComponent {
  readonly auth = inject(AuthService);
  readonly data = inject(CentinelaDataService);

  readonly dateFilter = signal<DateRangeFilter>('LAST_7_DAYS');
  readonly resolutionFilter = signal<ResolutionFilter>('ALL');
  readonly searchText = signal<string>('');
  readonly selectedIncident = signal<Incident | null>(null);

  readonly filteredHistory = computed(() => {
    const range = this.dateFilter();
    const res = this.resolutionFilter();
    const query = this.searchText().trim().toLowerCase();
    // Reference "today" matching mock system clock (2026-11-18)
    const refToday = new Date('2026-11-18T23:59:59-05:00').getTime();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    return this.auth
      .assignedIncidents()
      .filter((inc) => inc.review_status !== 'pending')
      .filter((inc) => {
        if (res !== 'ALL' && inc.review_status !== res) return false;
        if (range === 'TODAY' && !inc.occurred_at.startsWith('2026-11-18')) return false;
        if (range === 'LAST_7_DAYS') {
          const ts = new Date(inc.occurred_at).getTime();
          if (refToday - ts > sevenDaysMs) return false;
        }
        if (query) {
          const cam = this.data.getCameraById(inc.camera_id);
          const zone = this.data.getZoneById(cam?.zone_id ?? null);
          const cat = this.data.getCategoryById(inc.category_id);
          const text = `${cam?.name} ${cam?.code} ${zone?.name} ${cat?.name} ${inc.operator_notes || ''}`.toLowerCase();
          if (!text.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  });
}
