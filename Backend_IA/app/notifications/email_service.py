"""
Servicio de Notificaciones por Correo Electrónico (SMTP) — Vigía RF-10.
Despacha correos a los contactos de emergencia activos y registra cada resultado
('sent' o 'failed') en la tabla `notifications`, guardando detalles de fallo en logs (RNF-08).
"""
import smtplib
from email.message import EmailMessage
from typing import List, Dict, Any
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.enums import NotificationStatus
from app.repositories.contact_repository import ContactRepository, NotificationRepository
from app.services.audit_service import AuditService


class EmailNotificationService:
    @staticmethod
    def _send_smtp(to_email: str, subject: str, body: str) -> tuple[bool, str | None]:
        """Envía un correo electrónico vía SMTP cuando está habilitado en .env."""
        if not settings.EMAIL_NOTIFICATIONS_ENABLED:
            return False, "EMAIL_NOTIFICATIONS_ENABLED=false en configuración (.env)"

        if not settings.SMTP_HOST or not settings.SMTP_USER or not settings.SMTP_PASSWORD:
            return False, "Credenciales SMTP incompletas en configuración (.env)"

        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = settings.SMTP_FROM_EMAIL
        msg["To"] = to_email
        msg.set_content(body)

        try:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
                if settings.SMTP_USE_TLS:
                    server.starttls()
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                server.send_message(msg)
            return True, None
        except Exception as exc:
            return False, str(exc)

    @classmethod
    def notify_incident(
        cls,
        db: Session,
        incident_id: int,
        category_name: str,
        severity: str,
        camera_name: str,
        confidence: float,
        occurred_at_str: str,
    ) -> List[Dict[str, Any]]:
        """Envía alertas por correo a todos los contactos habilitados y registra en `notifications`."""
        contact_repo = ContactRepository(db)
        notif_repo = NotificationRepository(db)
        recipients = contact_repo.get_active_email_recipients()

        results = []
        subject = f"[VIGÍA ALERTA {severity.upper()}] {category_name} en {camera_name}"
        body = (
            f"Se ha detectado un incidente en el sistema Vigía.\n\n"
            f"- Incidente ID: {incident_id}\n"
            f"- Categoría: {category_name} (Severidad: {severity})\n"
            f"- Cámara: {camera_name}\n"
            f"- Confianza IA: {confidence:.2%}\n"
            f"- Fecha/Hora: {occurred_at_str}\n\n"
            f"Ingrese al panel de monitoreo para revisar la evidencia y gestionar la alarma."
        )

        for contact in recipients:
            sent_ok, error_detail = cls._send_smtp(contact.email, subject, body)
            status = NotificationStatus.SENT if sent_ok else NotificationStatus.FAILED

            if not sent_ok:
                AuditService.log_event(
                    accion="EMAIL_DISPATCH_FAILED",
                    entidad="notifications",
                    entidad_id=incident_id,
                    detalles=f"Destino={contact.email} | Motivo={error_detail}",
                )

            record = notif_repo.create(
                incident_id=incident_id,
                contact_id=contact.id,
                recipient_email=contact.email,
                status=status,
            )
            results.append({
                "notification_id": record.id,
                "recipient_email": record.recipient_email,
                "status": record.status.value,
            })

        return results
