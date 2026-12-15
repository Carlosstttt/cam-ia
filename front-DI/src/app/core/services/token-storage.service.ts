import { Injectable, computed, signal } from '@angular/core';
import { User } from '../models/database.models';

export interface StoredAuthSession {
  access_token: string;
  refresh_token: string;
  user: User;
  rememberMe: boolean;
  issuedAt: string;
}

const SESSION_STORAGE_KEY = 'centinela_auth_session_v1';

@Injectable({
  providedIn: 'root'
})
export class TokenStorageService {
  private readonly _accessToken = signal<string | null>(null);
  private readonly _refreshToken = signal<string | null>(null);

  readonly accessToken = this._accessToken.asReadonly();
  readonly refreshToken = this._refreshToken.asReadonly();
  readonly isAuthenticated = computed(() => !!this._accessToken());

  loadStoredSession(): StoredAuthSession | null {
    try {
      const raw =
        window.localStorage.getItem(SESSION_STORAGE_KEY) ||
        window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw) as StoredAuthSession;
      if (!parsed?.access_token || !parsed?.user) {
        this.clearSession();
        return null;
      }

      this._accessToken.set(parsed.access_token);
      this._refreshToken.set(parsed.refresh_token || null);
      return parsed;
    } catch {
      this.clearSession();
      return null;
    }
  }

  saveSession(
    accessToken: string,
    refreshToken: string,
    user: User,
    rememberMe: boolean
  ): void {
    this._accessToken.set(accessToken);
    this._refreshToken.set(refreshToken);

    const payload: StoredAuthSession = {
      access_token: accessToken,
      refresh_token: refreshToken,
      user,
      rememberMe,
      issuedAt: new Date().toISOString()
    };

    this.clearStorageOnly();
    try {
      const storage = rememberMe ? window.localStorage : window.sessionStorage;
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or SSR errors
    }
  }

  updateStoredUser(user: User): void {
    try {
      const rawLocal = window.localStorage.getItem(SESSION_STORAGE_KEY);
      const rawSession = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      const raw = rawLocal || rawSession;
      if (!raw) return;

      const parsed = JSON.parse(raw) as StoredAuthSession;
      const updated: StoredAuthSession = { ...parsed, user };
      const storage = rawLocal ? window.localStorage : window.sessionStorage;
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore
    }
  }

  clearSession(): void {
    this._accessToken.set(null);
    this._refreshToken.set(null);
    this.clearStorageOnly();
  }

  private clearStorageOnly(): void {
    try {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}
