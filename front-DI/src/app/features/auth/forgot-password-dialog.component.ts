import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

@Component({
  selector: 'app-forgot-password-dialog',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  template: `
    <div class="forgot-dialog">
      <div class="dialog-top">
        <span class="dialog-ic">
          <span class="material-icons-outlined">lock_reset</span>
        </span>
        <div>
          <h2>Recuperar acceso</h2>
          <p>Ingresa tu correo institucional y te enviaremos un enlace para restablecer tu contraseña.</p>
        </div>
      </div>

      @if (!sent()) {
        <form [formGroup]="form" (ngSubmit)="onSend()" class="dialog-form">
          <mat-form-field appearance="outline" class="full-field" hideRequiredMarker>
            <mat-label>Correo institucional</mat-label>
            <mat-icon matIconPrefix fontSet="material-icons-outlined" class="prefix-ic">mail</mat-icon>
            <input
              matInput
              type="email"
              formControlName="email"
              placeholder=""
              autocomplete="email" />
            @if (form.controls.email.touched && form.controls.email.hasError('required')) {
              <mat-error>Ingresa tu correo electrónico.</mat-error>
            }
            @if (form.controls.email.touched && form.controls.email.hasError('email')) {
              <mat-error>Ingresa un formato de correo válido.</mat-error>
            }
          </mat-form-field>

          <div class="dialog-actions">
            <button type="button" class="m3-outlined-btn" [disabled]="sending()" (click)="dialogRef.close(false)">
              Cancelar
            </button>
            <button type="submit" class="m3-primary-btn" [disabled]="form.invalid || sending()">
              @if (sending()) {
                <mat-spinner diameter="18"></mat-spinner>
                <span>Enviando...</span>
              } @else {
                <span>Enviar enlace</span>
              }
            </button>
          </div>
        </form>
      } @else {
        <div class="sent-state">
          <span class="sent-check">
            <span class="material-icons-outlined">mark_email_read</span>
          </span>
          <h3>Enlace de recuperación enviado</h3>
          <p>
            Si <strong>{{ form.controls.email.value }}</strong> está registrado en Centinela, recibirás las instrucciones en los próximos minutos.
          </p>
          <button type="button" class="m3-primary-btn" (click)="dialogRef.close(true)">
            Entendido
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .forgot-dialog {
      padding: 24px 26px;
      max-width: 440px;
      color: var(--m3-ink);
    }
    .dialog-top {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      margin-bottom: 18px;
    }
    .dialog-ic {
      display: grid;
      width: 44px;
      height: 44px;
      flex: 0 0 44px;
      place-items: center;
      border-radius: 13px;
      background: var(--m3-blue-container);
      color: var(--m3-brand-deep);
    }
    .dialog-top h2 {
      margin: 0;
      font-size: 19px;
      font-weight: 500;
    }
    .dialog-top p {
      margin: 4px 0 0;
      font-size: 13px;
      color: var(--m3-muted);
      line-height: 1.45;
    }
    .dialog-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .full-field {
      width: 100%;
    }
    .prefix-ic {
      color: var(--m3-muted);
      font-size: 20px;
      margin-right: 8px;
      vertical-align: middle;
    }
    .dialog-actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 4px;
    }
    .sent-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 8px 0 4px;
    }
    .sent-check {
      display: grid;
      width: 54px;
      height: 54px;
      place-items: center;
      border-radius: 16px;
      background: var(--m3-success-container);
      color: var(--m3-success);
      margin-bottom: 12px;
    }
    .sent-state h3 {
      margin: 0;
      font-size: 17px;
      font-weight: 500;
    }
    .sent-state p {
      margin: 8px 0 18px;
      font-size: 13px;
      color: var(--m3-muted);
      line-height: 1.5;
    }
  `]
})
export class ForgotPasswordDialogComponent {
  readonly dialogRef = inject(MatDialogRef<ForgotPasswordDialogComponent>);
  private readonly fb = inject(FormBuilder);

  readonly sending = signal(false);
  readonly sent = signal(false);

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]]
  });

  onSend(): void {
    if (this.form.invalid || this.sending()) return;
    this.sending.set(true);
    setTimeout(() => {
      this.sending.set(false);
      this.sent.set(true);
    }, 550);
  }
}
