import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AuthService } from '../../core/services/auth.service';
import { ForgotPasswordDialogComponent } from './forgot-password-dialog.component';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    MatProgressSpinnerModule,
    MatDialogModule,
    MatSnackBarModule
  ],
  template: `
    <main class="login-page">
      <mat-card class="login-card" appearance="outlined">
        <!-- Compact Brand Identity inside Card -->
        <div class="brand-header">
          <span class="brand-mark">
            <mat-icon fontSet="material-icons-outlined">videocam</mat-icon>
          </span>
          <div class="brand-copy">
            <strong>centinela</strong>
            <small>SEGURIDAD CON IA</small>
          </div>
        </div>

        <header class="card-header">
          <h1>Iniciar sesión</h1>
          <p>Ingresa tus credenciales para acceder a tu consola de seguridad.</p>
        </header>

        @if (errorMessage()) {
          <div class="error-banner" role="alert">
            <mat-icon fontSet="material-icons-outlined">error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <form [formGroup]="loginForm" (ngSubmit)="onSubmit()" class="login-form" novalidate>
          <!-- Email Field -->
          <mat-form-field appearance="outline" class="auth-field" hideRequiredMarker>
            <mat-label>Correo electrónico</mat-label>
            <mat-icon matIconPrefix fontSet="material-icons-outlined" class="input-icon">mail</mat-icon>
            <input
              matInput
              type="email"
              formControlName="email"
              placeholder=""
              autocomplete="username" />
            @if (loginForm.controls.email.touched && loginForm.controls.email.hasError('required')) {
              <mat-error>Ingresa tu correo electrónico.</mat-error>
            }
            @if (loginForm.controls.email.touched && loginForm.controls.email.hasError('email')) {
              <mat-error>El formato del correo no es válido.</mat-error>
            }
          </mat-form-field>

          <!-- Password Field -->
          <mat-form-field appearance="outline" class="auth-field" hideRequiredMarker>
            <mat-label>Contraseña</mat-label>
            <mat-icon matIconPrefix fontSet="material-icons-outlined" class="input-icon">lock</mat-icon>
            <input
              matInput
              [type]="hidePassword() ? 'password' : 'text'"
              formControlName="password"
              placeholder=""
              autocomplete="current-password" />
            <button
              mat-icon-button
              matIconSuffix
              type="button"
              class="visibility-toggle-btn"
              [attr.aria-label]="hidePassword() ? 'Mostrar contraseña' : 'Ocultar contraseña'"
              (click)="hidePassword.set(!hidePassword())">
              <mat-icon fontSet="material-icons-outlined">
                {{ hidePassword() ? 'visibility' : 'visibility_off' }}
              </mat-icon>
            </button>
            @if (loginForm.controls.password.touched && loginForm.controls.password.hasError('required')) {
              <mat-error>Ingresa tu contraseña.</mat-error>
            }
          </mat-form-field>

          <div class="options-row">
            <mat-checkbox formControlName="rememberMe" color="primary">
              Mantener sesión iniciada
            </mat-checkbox>

            <button type="button" class="forgot-link" (click)="openForgotPassword()">
              ¿Olvidaste tu contraseña?
            </button>
          </div>

          <button
            type="submit"
            class="m3-primary-btn submit-btn"
            [disabled]="isLoading()">
            @if (isLoading()) {
              <mat-spinner diameter="20" class="btn-spinner"></mat-spinner>
              <span>Verificando acceso...</span>
            } @else {
              <span>Iniciar sesión</span>
              <mat-icon fontSet="material-icons-outlined" class="submit-arrow">arrow_forward</mat-icon>
            }
          </button>
        </form>

        <!-- Backend connection footer -->
        <section class="demo-access-section" aria-label="Información de autenticación">
          <div class="demo-divider">
            <span>Autenticación segura JWT · Vigía API</span>
          </div>
          <p class="demo-creds-hint">
            Ingresa con tu cuenta registrada en la plataforma (roles: <code>admin</code>, <code>operator</code> o <code>auditor</code>).
          </p>
        </section>
      </mat-card>
    </main>
  `,
  styles: [`
    .login-page {
      min-height: 100vh;
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
      background: var(--m3-surface);
    }

    .login-card {
      width: 100%;
      max-width: 440px;
      padding: 36px 32px 30px;
      border-radius: 24px !important;
      background: var(--m3-card) !important;
      border: 1px solid var(--m3-outline-soft) !important;
      box-shadow: 0 10px 34px rgba(10, 43, 101, 0.08);
      text-align: left;
    }

    .brand-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 24px;
    }
    .brand-mark {
      display: grid;
      width: 42px;
      height: 42px;
      flex: 0 0 42px;
      place-items: center;
      border-radius: 12px;
      background: var(--m3-primary);
      color: #ffffff;
    }
    .brand-mark mat-icon {
      width: 22px;
      height: 22px;
      font-size: 22px;
    }
    .brand-copy {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .brand-copy strong {
      font-size: 21px;
      font-weight: 500;
      color: var(--m3-brand-deep);
      line-height: 25px;
    }
    .brand-copy small {
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.7px;
      color: var(--m3-muted);
    }

    .card-header {
      margin-bottom: 22px;
    }
    .card-header h1 {
      margin: 0;
      font-size: 25px;
      font-weight: 500;
      color: var(--m3-ink);
      letter-spacing: -0.3px;
      line-height: 1.25;
    }
    .card-header p {
      margin: 6px 0 0;
      font-size: 13.5px;
      color: var(--m3-muted);
      line-height: 1.45;
    }

    .error-banner {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 14px;
      margin-bottom: 18px;
      border-radius: 12px;
      background: var(--m3-error-container);
      color: var(--m3-error-ink);
      font-size: 13px;
      line-height: 1.4;
    }
    .error-banner mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
      flex: 0 0 20px;
    }

    .login-form {
      display: flex;
      flex-direction: column;
      gap: 8px;
      text-align: left;
    }

    .auth-field {
      width: 100%;
      text-align: left;
    }

    .input-icon {
      color: var(--m3-muted);
      font-size: 20px;
      width: 20px;
      height: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .visibility-toggle-btn {
      color: var(--m3-muted);
    }
    .visibility-toggle-btn mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }

    .options-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin: -2px 0 14px;
      flex-wrap: wrap;
    }
    .forgot-link {
      border: 0;
      background: transparent;
      padding: 4px 2px;
      color: var(--m3-primary);
      font-size: 13px;
      font-weight: 500;
    }
    .forgot-link:hover {
      text-decoration: underline;
    }

    .submit-btn {
      width: 100%;
      min-height: 48px;
      border-radius: 14px;
      font-size: 14.5px;
      font-weight: 600;
    }
    .submit-arrow {
      font-size: 19px;
      width: 19px;
      height: 19px;
    }
    .btn-spinner {
      --mdc-circular-progress-active-indicator-color: #ffffff;
    }

    /* Demo Quick Access */
    .demo-access-section {
      margin-top: 24px;
    }
    .demo-divider {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 14px;
      color: var(--m3-muted);
      font-size: 11.5px;
      font-weight: 500;
    }
    .demo-divider::before,
    .demo-divider::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--m3-outline-soft);
    }
    .demo-chips-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .demo-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-height: 42px;
      padding: 8px 10px;
      border: 1px solid var(--m3-outline);
      border-radius: 12px;
      background: var(--m3-low);
      color: var(--m3-brand-deep);
      font-size: 12px;
      font-weight: 600;
      line-height: 1.2;
      transition: background 0.15s, border-color 0.15s, transform 0.15s;
    }
    .demo-chip:hover:not(:disabled) {
      background: var(--m3-blue-container);
      border-color: var(--m3-primary);
      transform: translateY(-1px);
    }
    .demo-chip:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .demo-chip mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      flex: 0 0 18px;
      color: var(--m3-primary);
    }
    .demo-chip.chip-operator mat-icon {
      color: var(--m3-success);
    }
    .demo-creds-hint {
      margin: 14px 0 0;
      text-align: center;
      font-size: 11px;
      color: var(--m3-muted);
      line-height: 1.65;
    }
    .demo-creds-hint code {
      padding: 1px 5px;
      border-radius: 5px;
      background: var(--m3-low);
      color: var(--m3-ink);
      font-size: 10.5px;
    }

    @media (max-width: 500px) {
      .login-card {
        padding: 28px 20px 24px;
        border-radius: 20px !important;
      }
      .demo-chips-row {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly hidePassword = signal<boolean>(true);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  readonly loginForm = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
    rememberMe: [true]
  });

  onSubmit(): void {
    this.errorMessage.set('');
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    const { email, password, rememberMe } = this.loginForm.getRawValue();
    this.performLogin(email, password, rememberMe);
  }

  openForgotPassword(): void {
    const ref = this.dialog.open(ForgotPasswordDialogComponent, {
      width: '440px',
      maxWidth: '94vw',
      panelClass: 'm3-mat-dialog'
    });

    ref.afterClosed().subscribe((sent) => {
      if (sent) {
        this.snackBar.open('Revisa tu bandeja de entrada para restablecer tu contraseña.', 'OK', {
          duration: 3500,
          horizontalPosition: 'end',
          verticalPosition: 'bottom'
        });
      }
    });
  }

  private performLogin(email: string, password: string, rememberMe: boolean): void {
    this.isLoading.set(true);
    this.auth.login(email, password, rememberMe).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        if (!res.success || !res.user) {
          this.errorMessage.set(
            res.errorMessage || 'Credenciales inválidas. Inténtalo nuevamente.'
          );
          return;
        }

        const firstName = res.user.name.split(' ')[0];
        this.snackBar.open(`Bienvenido/a, ${firstName}.`, 'OK', {
          duration: 2800,
          horizontalPosition: 'end',
          verticalPosition: 'bottom'
        });
        this.router.navigate([this.auth.getHomeRouteForCurrentRole()]);
      },
      error: () => {
        this.isLoading.set(false);
        this.errorMessage.set('No se pudo conectar con el servidor. Inténtalo de nuevo.');
      }
    });
  }
}
