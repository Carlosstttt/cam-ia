import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AuthService } from '../../core/services/auth.service';
import { OperatorStartView } from '../../core/models/database.models';

function passwordMatchValidator(group: AbstractControl): ValidationErrors | null {
  const newPwd = group.get('newPassword')?.value;
  const confirm = group.get('confirmPassword')?.value;
  if (!newPwd || !confirm) return null;
  return newPwd === confirm ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-operator-profile',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatSlideToggleModule, MatSnackBarModule],
  template: `
    <main class="m3-page profile-page">
      <header class="m3-page-header">
        <div>
          <span class="op-eyebrow">CUENTA Y AJUSTES PERSONALES</span>
          <h1>Mi perfil y preferencias</h1>
          <p>Consulta tu información de turno, ajusta tus avisos y mantén tu cuenta segura.</p>
        </div>
      </header>

      <div class="profile-grid">
        <!-- LEFT COLUMN: Basic Operator Info + Preferences -->
        <div class="profile-col">
          <!-- Basic Info Card -->
          <section class="m3-card identity-card">
            <div class="identity-top">
              <div class="avatar-circle">{{ initials() }}</div>
              <div class="identity-copy">
                <h2>{{ auth.currentUser().name }}</h2>
                <p>{{ auth.currentUser().email }}</p>
                <div class="identity-badges">
                  <span class="m3-badge badge-success"><i class="dot"></i> {{ auth.currentRoleLabel() }} de turno</span>
                  <span class="m3-badge badge-info">{{ auth.currentUser().campus_name || 'Campus Central' }}</span>
                </div>
              </div>
            </div>

            <div class="assigned-zones-block">
              <span class="block-label">Zonas asignadas a tu turno</span>
              <div class="zones-chips">
                @for (zone of auth.assignedZones(); track zone.id) {
                  <span class="zone-pill">
                    <span class="material-icons-outlined">place</span>
                    {{ zone.name }}
                  </span>
                }
              </div>
            </div>
          </section>

          <!-- Practical Preferences with mat-slide-toggle -->
          <section class="m3-card preferences-card">
            <header class="card-section-head">
              <span class="section-ic">
                <span class="material-icons-outlined">tune</span>
              </span>
              <div>
                <h3>Preferencias de avisos</h3>
                <p>Personaliza cómo quieres recibir las alertas durante tu turno.</p>
              </div>
            </header>

            <div class="toggle-list">
              <div class="toggle-row">
                <div class="toggle-copy">
                  <strong>Sonido de alerta</strong>
                  <span>Reproducir un aviso sonoro cuando la IA detecte una posible agresión.</span>
                </div>
                <mat-slide-toggle
                  color="primary"
                  [checked]="auth.operatorPreferences().soundEnabled"
                  (change)="onToggleSound($event.checked)"
                  aria-label="Activar sonido de alerta">
                </mat-slide-toggle>
              </div>

              <div class="toggle-row">
                <div class="toggle-copy">
                  <strong>Notificaciones en pantalla</strong>
                  <span>Mostrar avisos emergentes inmediatos mientras vigilas tus cámaras.</span>
                </div>
                <mat-slide-toggle
                  color="primary"
                  [checked]="auth.operatorPreferences().screenNotifications"
                  (change)="onToggleNotifications($event.checked)"
                  aria-label="Activar notificaciones en pantalla">
                </mat-slide-toggle>
              </div>
            </div>

            <div class="initial-view-block">
              <label for="initialViewSelect">Pantalla al iniciar turno</label>
              <p>Elige qué vista quieres abrir primero cuando ingreses a Centinela.</p>
              <div class="start-view-options">
                <button
                  type="button"
                  class="view-opt-btn"
                  [class.active]="auth.operatorPreferences().initialView === 'inicio'"
                  (click)="onSelectInitialView('inicio')">
                  <span class="material-icons-outlined">home</span>
                  Inicio (Resumen)
                </button>
                <button
                  type="button"
                  class="view-opt-btn"
                  [class.active]="auth.operatorPreferences().initialView === 'monitoreo'"
                  (click)="onSelectInitialView('monitoreo')">
                  <span class="material-icons-outlined">videocam</span>
                  Monitoreo en vivo
                </button>
                <button
                  type="button"
                  class="view-opt-btn"
                  [class.active]="auth.operatorPreferences().initialView === 'alertas'"
                  (click)="onSelectInitialView('alertas')">
                  <span class="material-icons-outlined">notifications_active</span>
                  Revisar alertas
                </button>
              </div>
            </div>
          </section>
        </div>

        <!-- RIGHT COLUMN: Change Password Reactive Form -->
        <div class="profile-col">
          <section class="m3-card security-card">
            <header class="card-section-head">
              <span class="section-ic">
                <span class="material-icons-outlined">lock_reset</span>
              </span>
              <div>
                <h3>Cambiar contraseña</h3>
                <p>Usa una clave segura de al menos 8 caracteres para proteger tu acceso.</p>
              </div>
            </header>

            <form [formGroup]="passwordForm" (ngSubmit)="onSubmitPassword()" class="password-form">
              <div class="m3-field">
                <label for="currPwd">Contraseña actual</label>
                <div class="pwd-input-wrap">
                  <input
                    id="currPwd"
                    [type]="showPasswords() ? 'text' : 'password'"
                    formControlName="currentPassword"
                    placeholder="Ingresa tu contraseña actual" />
                </div>
                @if (passwordForm.controls.currentPassword.touched && passwordForm.controls.currentPassword.hasError('required')) {
                  <span class="field-error">Ingresa tu contraseña actual.</span>
                }
              </div>

              <div class="m3-field">
                <label for="newPwd">Nueva contraseña</label>
                <input
                  id="newPwd"
                  [type]="showPasswords() ? 'text' : 'password'"
                  formControlName="newPassword"
                  placeholder="Mínimo 8 caracteres" />
                @if (passwordForm.controls.newPassword.touched && passwordForm.controls.newPassword.hasError('minlength')) {
                  <span class="field-error">La nueva contraseña debe tener al menos 8 caracteres.</span>
                }
              </div>

              <div class="m3-field">
                <label for="confirmPwd">Confirmar nueva contraseña</label>
                <input
                  id="confirmPwd"
                  [type]="showPasswords() ? 'text' : 'password'"
                  formControlName="confirmPassword"
                  placeholder="Repite tu nueva contraseña" />
                @if (passwordForm.controls.confirmPassword.touched && passwordForm.hasError('passwordMismatch')) {
                  <span class="field-error">Las contraseñas no coinciden.</span>
                }
              </div>

              <label class="show-pwd-check">
                <input type="checkbox" [checked]="showPasswords()" (change)="showPasswords.set(!showPasswords())" />
                <span>Mostrar contraseñas</span>
              </label>

              <button
                type="submit"
                class="m3-primary-btn save-pwd-btn"
                [disabled]="passwordForm.invalid">
                <span class="material-icons-outlined" style="font-size: 18px">check</span>
                Actualizar contraseña
              </button>
            </form>
          </section>
        </div>
      </div>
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
    .profile-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: 22px;
      align-items: start;
    }
    .profile-col {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }
    .identity-card, .preferences-card, .security-card {
      padding: 24px;
      border-radius: 20px;
      border: 1px solid var(--m3-outline-soft);
    }
    .identity-top {
      display: flex;
      align-items: center;
      gap: 18px;
      flex-wrap: wrap;
    }
    .avatar-circle {
      display: grid;
      width: 66px;
      height: 66px;
      flex: 0 0 66px;
      place-items: center;
      border-radius: 20px;
      background: var(--m3-primary);
      color: #ffffff;
      font-size: 22px;
      font-weight: 600;
    }
    .identity-copy h2 {
      margin: 0;
      font-size: 21px;
      font-weight: 500;
    }
    .identity-copy p {
      margin: 4px 0 10px;
      font-size: 13.5px;
      color: var(--m3-muted);
    }
    .identity-badges {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .assigned-zones-block {
      margin-top: 20px;
      padding-top: 16px;
      border-top: 1px solid var(--m3-outline-soft);
    }
    .block-label {
      display: block;
      margin-bottom: 10px;
      font-size: 12px;
      font-weight: 600;
      color: var(--m3-muted);
    }
    .zones-chips {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .zone-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 100px;
      background: var(--m3-low);
      color: var(--m3-ink);
      font-size: 12.5px;
      font-weight: 500;
    }
    .zone-pill .material-icons-outlined {
      font-size: 16px;
      color: var(--m3-primary);
    }

    .card-section-head {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      margin-bottom: 18px;
    }
    .section-ic {
      display: grid;
      width: 42px;
      height: 42px;
      flex: 0 0 42px;
      place-items: center;
      border-radius: 12px;
      background: var(--m3-blue-container);
      color: var(--m3-brand-deep);
    }
    .card-section-head h3 {
      margin: 0;
      font-size: 17px;
      font-weight: 500;
    }
    .card-section-head p {
      margin: 3px 0 0;
      font-size: 12.5px;
      color: var(--m3-muted);
    }

    .toggle-list {
      display: grid;
      gap: 14px;
    }
    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--m3-low);
    }
    .toggle-copy {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .toggle-copy strong {
      font-size: 14px;
      color: var(--m3-ink);
    }
    .toggle-copy span {
      font-size: 12px;
      color: var(--m3-muted);
    }

    .initial-view-block {
      margin-top: 20px;
      padding-top: 16px;
      border-top: 1px solid var(--m3-outline-soft);
    }
    .initial-view-block label {
      display: block;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--m3-ink);
    }
    .initial-view-block p {
      margin: 3px 0 12px;
      font-size: 12px;
      color: var(--m3-muted);
    }
    .start-view-options {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .view-opt-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 12px 10px;
      border: 1.5px solid var(--m3-outline);
      border-radius: 14px;
      background: var(--m3-surface);
      color: var(--m3-muted);
      font-size: 12px;
      font-weight: 600;
      transition: all 0.15s;
    }
    .view-opt-btn.active {
      border-color: var(--m3-primary);
      background: var(--m3-blue-container);
      color: var(--m3-brand-deep);
    }

    /* Password Form */
    .password-form {
      display: grid;
      gap: 14px;
    }
    .show-pwd-check {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      color: var(--m3-muted);
      cursor: pointer;
    }
    .show-pwd-check input {
      accent-color: var(--m3-primary);
      width: 16px;
      height: 16px;
    }
    .save-pwd-btn {
      min-height: 46px;
      margin-top: 4px;
    }

    @media (max-width: 920px) {
      .profile-grid {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 560px) {
      .start-view-options {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class OperatorProfileComponent {
  readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);

  readonly showPasswords = signal<boolean>(false);

  readonly initials = computed(() => {
    const parts = this.auth.currentUser().name.trim().split(' ');
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase();
  });

  readonly passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]]
    },
    { validators: passwordMatchValidator }
  );

  onToggleSound(enabled: boolean): void {
    this.auth.updatePreferences({ soundEnabled: enabled });
    this.snackBar.open(
      enabled ? 'Sonido de alertas activado.' : 'Sonido de alertas desactivado.',
      'OK',
      { duration: 2200, horizontalPosition: 'end', verticalPosition: 'bottom' }
    );
  }

  onToggleNotifications(enabled: boolean): void {
    this.auth.updatePreferences({ screenNotifications: enabled });
    this.snackBar.open(
      enabled ? 'Notificaciones en pantalla activadas.' : 'Notificaciones en pantalla desactivadas.',
      'OK',
      { duration: 2200, horizontalPosition: 'end', verticalPosition: 'bottom' }
    );
  }

  onSelectInitialView(view: OperatorStartView): void {
    this.auth.updatePreferences({ initialView: view });
    const labels: Record<OperatorStartView, string> = {
      inicio: 'Inicio (Resumen)',
      monitoreo: 'Monitoreo en vivo',
      alertas: 'Revisar alertas'
    };
    this.snackBar.open(`Vista inicial guardada: ${labels[view]}.`, 'OK', {
      duration: 2400,
      horizontalPosition: 'end',
      verticalPosition: 'bottom'
    });
  }

  onSubmitPassword(): void {
    if (this.passwordForm.invalid) return;
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    const ok = this.auth.changePassword(currentPassword, newPassword);
    if (ok) {
      this.passwordForm.reset();
      this.snackBar.open('Tu contraseña se actualizó correctamente.', 'Entendido', {
        duration: 3500,
        horizontalPosition: 'end',
        verticalPosition: 'bottom'
      });
    }
  }
}
