import { Injectable, computed, inject, signal } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import { WsAlertEvent } from '../models/database.models';
import { CentinelaDataService } from './centinela-data.service';
import { TokenStorageService } from './token-storage.service';

export type WsConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

@Injectable({
  providedIn: 'root'
})
export class RealtimeAlertsService {
  private readonly tokenStorage = inject(TokenStorageService);
  private readonly data = inject(CentinelaDataService);
  private readonly snackBar = inject(MatSnackBar);

  private socket: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manuallyClosed = false;

  readonly connectionState = signal<WsConnectionState>('disconnected');
  readonly isConnected = computed(() => this.connectionState() === 'connected');
  readonly reconnectAttempts = signal<number>(0);
  readonly lastAlertEvent = signal<WsAlertEvent | null>(null);
  readonly soundAlertEnabled = signal<boolean>(true);

  private readonly _alertEvents$ = new Subject<WsAlertEvent>();
  readonly alertEvents$ = this._alertEvents$.asObservable();

  connect(): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;

    const token = this.tokenStorage.accessToken();
    if (!token) {
      this.connectionState.set('disconnected');
      return;
    }

    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.manuallyClosed = false;
    this.clearReconnectTimer();
    this.connectionState.set(
      this.reconnectAttempts() > 0 ? 'reconnecting' : 'connecting'
    );

    const wsUrl = `${environment.wsUrl}/alerts?token=${encodeURIComponent(token)}`;
    try {
      const ws = new WebSocket(wsUrl);
      this.socket = ws;

      ws.onopen = () => {
        this.connectionState.set('connected');
        this.reconnectAttempts.set(0);
        this.startHeartbeat();
      };

      ws.onmessage = (evt: MessageEvent) => {
        try {
          const payload = JSON.parse(String(evt.data)) as WsAlertEvent;
          this.handleMessage(payload);
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        // Reconnection handled in onclose
      };

      ws.onclose = (closeEvt: CloseEvent) => {
        this.stopHeartbeat();
        this.socket = null;

        // 1008 = policy violation (invalid/revoked JWT) -> stop reconnecting
        if (closeEvt.code === 1008 || this.manuallyClosed || !this.tokenStorage.accessToken()) {
          this.connectionState.set('disconnected');
          return;
        }

        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.stopHeartbeat();
    this.clearReconnectTimer();
    this.reconnectAttempts.set(0);

    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // Ignore
      }
      this.socket = null;
    }

    this.connectionState.set('disconnected');
  }

  toggleSoundAlert(): void {
    this.soundAlertEnabled.update((v) => !v);
  }

  playAlertTone(): void {
    if (!this.soundAlertEnabled() || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const playBeep = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration);
      };

      playBeep(880, 0, 0.16);
      playBeep(660, 0.2, 0.2);

      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 600);
    } catch {
      // Browser autoplay restriction or unsupported AudioContext
    }
  }

  private handleMessage(payload: WsAlertEvent): void {
    if (!payload?.event || payload.event === 'pong') return;

    if (payload.event === 'connected') {
      this.connectionState.set('connected');
      return;
    }

    if (payload.event === 'incident_detected') {
      this.data.handleRealtimeIncidentDetected(payload);
      this.lastAlertEvent.set(payload);
      this._alertEvents$.next(payload);

      const catLabel = payload.category_name || payload.category_code || 'Alerta IA';
      const camLabel = payload.camera_name || `Cámara #${payload.camera_id ?? ''}`;
      const confPct =
        payload.confidence !== undefined
          ? ` (${(Number(payload.confidence) * 100).toFixed(1)}%)`
          : '';
      const msg = `¡ALERTA EN VIVO! ${catLabel} en ${camLabel}${confPct}`;

      this.data.showNotice(msg);
      this.snackBar.open(msg, 'Ver', {
        duration: 6000,
        horizontalPosition: 'end',
        verticalPosition: 'top'
      });
      this.playAlertTone();
      return;
    }

    if (payload.event === 'alarm_silenced') {
      this.data.handleRealtimeAlarmSilenced(payload);
      this.lastAlertEvent.set(payload);
      this._alertEvents$.next(payload);
      return;
    }

    if (payload.event === 'incident_reviewed') {
      this.data.handleRealtimeIncidentReviewed(payload);
      this.lastAlertEvent.set(payload);
      this._alertEvents$.next(payload);
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = setInterval(() => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        try {
          this.socket.send('ping');
        } catch {
          // Ignore
        }
      }
    }, 25000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    const attempt = this.reconnectAttempts() + 1;
    this.reconnectAttempts.set(attempt);
    this.connectionState.set('reconnecting');

    const delayMs = Math.min(Math.round(3000 * Math.pow(1.4, attempt - 1)), 15000);
    this.reconnectTimer = setTimeout(() => {
      if (!this.manuallyClosed && this.tokenStorage.accessToken()) {
        this.connect();
      }
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
