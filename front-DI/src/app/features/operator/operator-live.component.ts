import { Component, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AuthService } from '../../core/services/auth.service';
import { CentinelaDataService } from '../../core/services/centinela-data.service';
import { Camera, Incident } from '../../core/models/database.models';

@Component({
  selector: 'app-operator-live',
  standalone: true,
  imports: [CommonModule, MatSnackBarModule],
  template: `
    <main class="m3-page operator-live-page">
      <!-- Clean Header with Mode Switcher (Focus vs 2x2 Grid) -->
      <header class="m3-page-header">
        <div>
          <span class="op-eyebrow">
            VIGILANCIA EN VIVO · {{ auth.currentUser().campus_name || 'CAMPUS CENTRAL' }}
          </span>
          <h1>Monitoreo en vivo</h1>
          <p>
            Viendo tus {{ auth.assignedCameras().length }} cámaras asignadas. Cambia entre vista enfocada o cuadrícula 2×2.
          </p>
        </div>

        <div class="live-controls-bar">
          <div class="m3-segmented" role="group" aria-label="Modo de visualización de cámaras">
            <button
              type="button"
              [class.active]="viewMode() === 'focus'"
              (click)="viewMode.set('focus')">
              <span class="material-icons-outlined" style="font-size: 17px">crop_landscape</span>
              Una cámara
            </button>
            <button
              type="button"
              [class.active]="viewMode() === 'grid'"
              (click)="viewMode.set('grid')">
              <span class="material-icons-outlined" style="font-size: 17px">grid_view</span>
              Cuadrícula 2×2
            </button>
          </div>

          <button
            type="button"
            class="m3-outlined-btn"
            (click)="toggleAudioMute()">
            <span class="material-icons-outlined" style="font-size: 18px">
              {{ isMuted() ? 'volume_off' : 'volume_up' }}
            </span>
            {{ isMuted() ? 'Audio silenciado' : 'Silenciar audio' }}
          </button>

          <button
            type="button"
            class="m3-outlined-btn"
            (click)="toggleFullscreen()">
            <span class="material-icons-outlined" style="font-size: 18px">fullscreen</span>
            Pantalla completa
          </button>
        </div>
      </header>

      <!-- Priority Alert Strip if any assigned camera currently has a pending alert -->
      @if (focusedOrAnyAlert(); as activeAlert) {
        @let alertCam = data.getCameraById(activeAlert.camera_id);
        @let alertCat = data.getCategoryById(activeAlert.category_id);
        <section class="live-alert-banner" role="alert">
          <span class="material-icons-outlined alert-ic">warning_amber</span>
          <div class="alert-copy">
            <strong>Posible alerta en {{ alertCam?.name }} ({{ alertCam?.code }})</strong>
            <span>{{ alertCat?.name }} · Detectada a las {{ activeAlert.occurred_at | date:'HH:mm:ss' }} · Requiere tu revisión</span>
          </div>
          <button type="button" class="m3-danger-btn" (click)="attendAlert(activeAlert)">
            <span class="material-icons-outlined">notifications_active</span>
            Atender alerta ahora
          </button>
        </section>
      }

      <!-- STAGE WRAPPER (Supports Fullscreen API) -->
      <section #stageContainer class="stage-container">
        <!-- MODE 1: FOCUSED SINGLE CAMERA -->
        @if (viewMode() === 'focus') {
          @let cam = focusedCamera();
          @let camAlert = getPendingAlertForCamera(cam.id);
          @let zone = data.getZoneById(cam.zone_id);

          <article class="focused-player-card m3-card">
            <header class="player-top">
              <div>
                <h2>{{ cam.name }}</h2>
                <span>{{ zone?.name || 'Campus Central' }} · {{ cam.code }}</span>
              </div>
              <div class="player-top-right">
                @if (camAlert) {
                  <span class="m3-badge badge-error"><i class="dot"></i> Alerta por revisar</span>
                } @else {
                  <span class="m3-badge badge-success"><i class="dot"></i> Todo normal</span>
                }
              </div>
            </header>

            <div
              class="focused-video-box"
              [class.is-alerting]="!!camAlert"
              [style.backgroundImage]="'linear-gradient(180deg, rgba(18,20,28,0.16), rgba(18,20,28,0.52)), url(' + cam.preview_image + ')'">
              <div class="overlay-top">
                <span class="cam-tag-pill">{{ cam.code }} · {{ cam.name | uppercase }}</span>
                <span class="live-tag-pill" [class.alert-live]="!!camAlert">
                  <i class="dot"></i>
                  {{ camAlert ? 'ALERTA ACTIVA' : 'EN VIVO' }}
                </span>
              </div>

              @if (camAlert && camAlert.bounding_box) {
                <div
                  class="live-bbox"
                  [style.top.%]="camAlert.bounding_box.top"
                  [style.left.%]="camAlert.bounding_box.left"
                  [style.width.%]="camAlert.bounding_box.width"
                  [style.height.%]="camAlert.bounding_box.height">
                  <b>{{ data.getCategoryById(camAlert.category_id)?.name }} · {{ (camAlert.confidence * 100).toFixed(0) }}%</b>
                </div>
              }

              <div class="overlay-bottom">
                <span>{{ isMuted() ? 'Audio silenciado' : 'Audio activo' }}</span>
                <span>18/11/2026 · 14:32:18</span>
              </div>
            </div>

            <!-- Simple Camera Switcher Strip (Assigned Cameras Only) -->
            <footer class="camera-switcher-strip">
              <span class="strip-label">Cambiar cámara:</span>
              <div class="strip-pills">
                @for (item of auth.assignedCameras(); track item.id) {
                  @let itemHasAlert = !!getPendingAlertForCamera(item.id);
                  <button
                    type="button"
                    class="cam-switch-pill"
                    [class.active]="item.id === cam.id"
                    [class.has-alert]="itemHasAlert"
                    (click)="selectCamera(item)">
                    <i class="pill-dot" [class.red]="itemHasAlert" [class.green]="!itemHasAlert"></i>
                    <span>{{ item.name }}</span>
                  </button>
                }
              </div>
            </footer>
          </article>
        }

        <!-- MODE 2: SIMPLE 2x2 GRID -->
        @if (viewMode() === 'grid') {
          <div class="grid-2x2">
            @for (cam of gridCameras(); track cam.id) {
              @let camAlert = getPendingAlertForCamera(cam.id);
              @let zone = data.getZoneById(cam.zone_id);
              <article class="grid-tile m3-card" [class.tile-alert]="!!camAlert">
                <div
                  class="tile-feed"
                  (click)="focusCameraFromGrid(cam)"
                  [title]="'Enfocar ' + cam.name"
                  [style.backgroundImage]="'linear-gradient(180deg, rgba(18,20,28,0.14), rgba(18,20,28,0.5)), url(' + cam.preview_image + ')'">
                  <span class="tile-status-pill" [class.is-alert]="!!camAlert">
                    <i class="dot"></i>
                    {{ camAlert ? 'Alerta por revisar' : 'Normal' }}
                  </span>
                  <span class="tile-live-pill">EN VIVO</span>

                  @if (camAlert && camAlert.bounding_box) {
                    <div
                      class="live-bbox"
                      [style.top.%]="camAlert.bounding_box.top"
                      [style.left.%]="camAlert.bounding_box.left"
                      [style.width.%]="camAlert.bounding_box.width"
                      [style.height.%]="camAlert.bounding_box.height">
                      <b>{{ (camAlert.confidence * 100).toFixed(0) }}%</b>
                    </div>
                  }

                  <span class="tile-cam-code">{{ cam.code }}</span>
                </div>

                <div class="tile-footer">
                  <div class="tile-copy" (click)="focusCameraFromGrid(cam)">
                    <strong>{{ cam.name }}</strong>
                    <span>{{ zone?.name?.split('·')?.[0]?.trim() }}</span>
                  </div>
                  @if (camAlert) {
                    <button type="button" class="m3-danger-btn tile-action-btn" (click)="attendAlert(camAlert)">
                      Atender
                    </button>
                  } @else {
                    <button type="button" class="m3-tonal-btn tile-action-btn" (click)="focusCameraFromGrid(cam)">
                      Enfocar
                    </button>
                  }
                </div>
              </article>
            }
          </div>
        }
      </section>
    </main>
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
    .live-controls-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    /* Alert Banner */
    .live-alert-banner {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 14px 18px;
      border-radius: 16px;
      background: var(--m3-error-container);
      color: var(--m3-error-ink);
      margin-bottom: 20px;
      flex-wrap: wrap;
    }
    .alert-ic {
      font-size: 26px;
    }
    .alert-copy {
      flex: 1;
      min-width: 220px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .alert-copy strong {
      font-size: 14.5px;
    }
    .alert-copy span {
      font-size: 12.5px;
    }

    .stage-container:fullscreen {
      background: var(--m3-surface);
      padding: 20px;
      overflow-y: auto;
    }

    /* Focused Player */
    .focused-player-card {
      padding: 22px 24px;
      border-radius: 20px;
      border: 1px solid var(--m3-outline-soft);
    }
    .player-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }
    .player-top h2 {
      margin: 0;
      font-size: 20px;
      font-weight: 500;
    }
    .player-top span {
      font-size: 12.5px;
      color: var(--m3-muted);
    }
    .focused-video-box {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      max-height: 520px;
      border-radius: 16px;
      background-color: #222631;
      background-size: cover;
      background-position: center;
      overflow: hidden;
    }
    .focused-video-box.is-alerting {
      box-shadow: 0 0 0 3px var(--m3-error);
    }
    .overlay-top, .overlay-bottom {
      position: absolute;
      left: 14px;
      right: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      z-index: 2;
    }
    .overlay-top { top: 14px; }
    .overlay-bottom {
      bottom: 12px;
      color: rgba(255, 255, 255, 0.9);
      font-size: 11px;
      font-weight: 600;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
    }
    .cam-tag-pill {
      padding: 6px 12px;
      border-radius: 8px;
      background: rgba(15, 20, 28, 0.78);
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.4px;
    }
    .live-tag-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 8px;
      background: rgba(16, 70, 50, 0.9);
      color: #8bf3c0;
      font-size: 11px;
      font-weight: 700;
    }
    .live-tag-pill i.dot,
    .tile-status-pill i.dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
    }
    .live-tag-pill.alert-live {
      background: rgba(179, 38, 30, 0.95);
      color: #ffffff;
    }

    .live-bbox {
      position: absolute;
      border: 2.5px solid #ef4444;
      border-radius: 8px;
      background: rgba(239, 68, 68, 0.14);
      pointer-events: none;
    }
    .live-bbox b {
      position: absolute;
      top: -24px;
      left: -2px;
      padding: 3px 7px;
      border-radius: 5px;
      background: #dc2626;
      color: #fff;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
    }

    /* Camera Switcher Strip */
    .camera-switcher-strip {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-top: 18px;
      flex-wrap: wrap;
    }
    .strip-label {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--m3-muted);
    }
    .strip-pills {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .cam-switch-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 38px;
      padding: 0 14px;
      border: 1px solid var(--m3-outline);
      border-radius: 100px;
      background: var(--m3-surface);
      color: var(--m3-ink);
      font-size: 13px;
      font-weight: 500;
      transition: all 0.15s;
    }
    .cam-switch-pill.active {
      background: var(--m3-blue-container);
      border-color: var(--m3-primary);
      color: var(--m3-brand-deep);
      font-weight: 600;
    }
    .cam-switch-pill.has-alert:not(.active) {
      border-color: var(--m3-error);
      background: var(--m3-error-container);
      color: var(--m3-error-ink);
    }
    .pill-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .pill-dot.green { background: var(--m3-success); }
    .pill-dot.red { background: var(--m3-error); }

    /* 2x2 Grid Mode */
    .grid-2x2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
    }
    .grid-tile {
      padding: 0;
      overflow: hidden;
      border-radius: 18px;
      border: 1.5px solid var(--m3-outline-soft);
    }
    .grid-tile.tile-alert {
      border-color: var(--m3-error);
    }
    .tile-feed {
      position: relative;
      aspect-ratio: 16 / 9;
      background-color: #252834;
      background-size: cover;
      background-position: center;
      cursor: pointer;
    }
    .tile-status-pill {
      position: absolute;
      top: 10px;
      left: 10px;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 7px;
      background: var(--m3-success);
      color: #ffffff;
      font-size: 10.5px;
      font-weight: 600;
    }
    .tile-status-pill.is-alert {
      background: var(--m3-error);
    }
    .tile-live-pill {
      position: absolute;
      top: 10px;
      right: 10px;
      padding: 4px 9px;
      border-radius: 7px;
      background: rgba(20, 22, 28, 0.78);
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.4px;
    }
    .tile-cam-code {
      position: absolute;
      bottom: 10px;
      left: 10px;
      color: #ffffff;
      font-size: 10.5px;
      font-weight: 700;
      text-shadow: 0 1px 3px #000;
    }
    .tile-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
    }
    .tile-copy {
      display: flex;
      flex-direction: column;
      min-width: 0;
      cursor: pointer;
    }
    .tile-copy strong {
      font-size: 14px;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tile-copy span {
      font-size: 11.5px;
      color: var(--m3-muted);
    }
    .tile-action-btn {
      min-height: 36px;
      padding: 0 14px;
    }

    @media (max-width: 820px) {
      .grid-2x2 {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class OperatorLiveComponent {
  readonly auth = inject(AuthService);
  readonly data = inject(CentinelaDataService);
  readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly snackBar = inject(MatSnackBar);

  @ViewChild('stageContainer') stageContainer?: ElementRef<HTMLElement>;

  readonly viewMode = signal<'focus' | 'grid'>('focus');
  readonly selectedCameraId = signal<number | null>(null);
  readonly isMuted = signal<boolean>(false);

  private readonly fallbackCamera: Camera = {
    id: 0,
    zone_id: 0,
    name: 'Sin cámara asignada',
    source_type: 'rtsp',
    source: '',
    fps: 15,
    captures_audio: false,
    status: 'disconnected',
    is_active: false,
    code: 'CAM-00'
  };

  readonly focusedCamera = computed<Camera>(() => {
    const assigned = this.auth.assignedCameras();
    const id = this.selectedCameraId();
    return (
      assigned.find((c) => c.id === id) ??
      assigned[0] ??
      this.data.cameras()[0] ??
      this.fallbackCamera
    );
  });

  readonly gridCameras = computed<Camera[]>(() => this.auth.assignedCameras().slice(0, 4));

  readonly focusedOrAnyAlert = computed<Incident | null>(() => {
    if (this.viewMode() === 'focus') {
      const alertOnFocused = this.getPendingAlertForCamera(this.focusedCamera().id);
      if (alertOnFocused) return alertOnFocused;
    }
    return this.auth.assignedPendingIncidents()[0] ?? null;
  });

  constructor() {
    const camId = Number(this.route.snapshot.queryParamMap.get('cameraId'));
    if (camId && this.auth.assignedCameras().some((c) => c.id === camId)) {
      this.selectedCameraId.set(camId);
    }
  }

  getPendingAlertForCamera(cameraId: number): Incident | undefined {
    return this.auth
      .assignedPendingIncidents()
      .find((i) => i.camera_id === cameraId);
  }

  selectCamera(cam: Camera): void {
    this.selectedCameraId.set(cam.id);
  }

  focusCameraFromGrid(cam: Camera): void {
    this.selectedCameraId.set(cam.id);
    this.viewMode.set('focus');
  }

  attendAlert(inc: Incident): void {
    this.router.navigate(['/operador/alertas'], { queryParams: { incidentId: inc.id } });
  }

  toggleAudioMute(): void {
    const next = !this.isMuted();
    this.isMuted.set(next);
    this.snackBar.open(next ? 'Audio de cámaras silenciado.' : 'Audio de cámaras activado.', 'OK', {
      duration: 2200,
      horizontalPosition: 'end',
      verticalPosition: 'bottom'
    });
  }

  toggleFullscreen(): void {
    const el = this.stageContainer?.nativeElement;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {
        this.snackBar.open('No se pudo activar pantalla completa en este navegador.', 'OK', {
          duration: 2500
        });
      });
    } else {
      document.exitFullscreen?.();
    }
  }
}
