// ============================================================================
// Database Models — Aligned 1:1 with Vigía FastAPI Schemas & PostgreSQL Enums
// ============================================================================

// --- ENUMS (10 exact PostgreSQL enums from Backend_IA/app/models/enums.py) ---
export type UserRole = 'admin' | 'operator' | 'auditor';
export type UserStatus = 'active' | 'inactive';
export type VideoSourceType = 'webcam' | 'rtsp';
export type HardwareConnectionType = 'serial' | 'bluetooth';
export type ConnectionStatus = 'online' | 'reconnecting' | 'disconnected';
export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';
export type ReviewStatus = 'pending' | 'confirmed' | 'false_positive' | 'system_test';
export type EvidenceType = 'image' | 'video' | 'audio';
export type ContactType = 'police' | 'medical_brigade' | 'executive' | 'guard' | 'other';
export type NotificationStatus = 'sent' | 'failed';

// ============================================================================
// 1. INFRASTRUCTURE DOMAIN
// ============================================================================

export interface Zone {
  id: number;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface Camera {
  id: number;
  zone_id: number;
  name: string;
  source_type: VideoSourceType;
  source: string;
  fps: number;
  captures_audio: boolean;
  status: ConnectionStatus;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  // UI preview helpers (for live video simulation / display)
  code?: string;
  preview_image?: string;
}

export interface Siren {
  id: number;
  zone_id: number | null;
  name: string;
  connection_type: HardwareConnectionType;
  port: string | null;
  bluetooth_address: string | null;
  status: ConnectionStatus;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  // UI runtime state
  is_sounding?: boolean;
}

// ============================================================================
// 2. INCIDENTS & EVIDENCE DOMAIN
// ============================================================================

export interface IncidentCategory {
  id: number;
  code: string;
  name: string;
  severity_level: SeverityLevel;
  confidence_threshold: number; // numeric(3, 2) e.g. 0.85
  persistence_ms: number;       // int e.g. 1500
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface Evidence {
  id: number;
  incident_id: number;
  type: EvidenceType;
  file_path: string;
  created_at: string;           // timestamptz
  // UI preview helpers
  duration_seconds?: number;
  thumbnail_url?: string;
}

export interface Incident {
  id: number;
  camera_id: number;
  category_id: number;
  confidence: number;           // numeric(5, 4) e.g. 0.9420
  occurred_at: string;          // timestamptz ISO string
  alarm_active: boolean;
  silenced_by: number | null;   // FK -> users.id
  silenced_at: string | null;   // timestamptz
  review_status: ReviewStatus;
  reviewed_by: number | null;   // FK -> users.id
  reviewed_at?: string | null;
  created_at?: string;
  updated_at?: string;
  // Enriched dashboard fields from IncidentResponse
  camera_name?: string | null;
  zone_id?: number | null;
  category_code?: string | null;
  category_name?: string | null;
  severity_level?: SeverityLevel | null;
  evidences?: Evidence[];
  // UI helpers
  operator_notes?: string | null;
  bounding_box?: { top: number; left: number; width: number; height: number };
}

// ============================================================================
// 3. ALERTS & PROTOCOLS DOMAIN
// ============================================================================

export interface Protocol {
  id: number;
  category_id: number;
  title: string;
  steps: string;                // text (newline-separated steps)
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface EmergencyContact {
  id: number;
  name: string;
  type: ContactType;
  phone: string | null;
  email: string | null;
  receives_email: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface NotificationLog {
  id: number;
  incident_id: number;
  contact_id: number | null;
  recipient_email: string;
  status: NotificationStatus;
  sent_at: string;              // timestamptz
  // Optional UI diagnostic helper
  error?: string | null;
}

// ============================================================================
// 4. USERS, AUTH & TERMS DOMAIN
// ============================================================================

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  created_at: string;           // timestamptz
  updated_at?: string;
  deleted_at?: string | null;
  // Frontend session metadata (aligned with campus/zone assignment)
  campus_name?: string;
  assigned_zone_ids?: number[];
}

export type OperatorStartView = 'inicio' | 'monitoreo' | 'alertas';

export interface OperatorPreferences {
  soundEnabled: boolean;
  screenNotifications: boolean;
  initialView: OperatorStartView;
}

export interface TermsAndConditions {
  id: number;
  version: string;
  title: string;
  content: string;
  is_current: boolean;
  published_at: string;         // timestamptz
  created_at: string;           // timestamptz
  updated_at?: string;
}

export interface TermsAcceptance {
  id: number;
  user_id: number;
  terms_id: number;
  accepted: boolean;
  accepted_at: string;          // timestamptz
}

export interface UserTermsStatusResponse {
  has_current_terms: boolean;
  current_terms_id: number | null;
  current_version: string | null;
  accepted: boolean;
  accepted_at: string | null;
}

export interface TermsAcceptRequest {
  accepted: boolean;
}

// --- AUTH DTOs (Backend_IA/app/schemas/auth.py) ---

export interface LoginRequest {
  email?: string;
  username?: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface RefreshTokenRequest {
  refresh_token: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface LogoutResponse {
  message: string;
  revoked: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  size: number;
  pages: number;
}

// --- REST CREATE / UPDATE / COMMAND DTOs (Aligned with Backend_IA/app/schemas/) ---

export interface ZoneCreate {
  name: string;
  description: string | null;
  is_active: boolean;
}

export interface ZoneUpdate {
  name?: string;
  description?: string | null;
  is_active?: boolean;
}

export interface CameraCreate {
  zone_id: number;
  name: string;
  source_type: VideoSourceType;
  source: string;
  fps: number;
  captures_audio: boolean;
  is_active: boolean;
}

export interface CameraUpdate {
  zone_id?: number;
  name?: string;
  source_type?: VideoSourceType;
  source?: string;
  fps?: number;
  captures_audio?: boolean;
  is_active?: boolean;
}

export interface CameraStatusResponse {
  id: number;
  name: string;
  status: ConnectionStatus;
  is_active: boolean;
  fps_actual: number;
  latencia_ms: number;
  frames_procesados: number;
  reconexiones: number;
  captura_activa: boolean;
  ultimo_error: string | null;
}

export interface SirenCreate {
  zone_id: number | null;
  name: string;
  connection_type: HardwareConnectionType;
  port: string | null;
  bluetooth_address: string | null;
  is_active: boolean;
}

export interface SirenUpdate {
  zone_id?: number | null;
  name?: string;
  connection_type?: HardwareConnectionType;
  port?: string | null;
  bluetooth_address?: string | null;
  is_active?: boolean;
}

export interface SirenCommandResponse {
  siren_id: number;
  name: string;
  action: string;
  status: ConnectionStatus;
  hardware_mode: string;
  detail: string;
}

export interface CategoryUpdate {
  name?: string;
  severity_level?: SeverityLevel;
  confidence_threshold?: number;
  persistence_ms?: number;
  is_active?: boolean;
}

export interface ProtocolCreate {
  category_id: number;
  title: string;
  steps: string;
  is_active: boolean;
}

export interface ProtocolUpdate {
  category_id?: number;
  title?: string;
  steps?: string;
  is_active?: boolean;
}

export interface EmergencyContactCreate {
  name: string;
  type: ContactType;
  phone: string | null;
  email: string | null;
  receives_email: boolean;
  is_active: boolean;
}

export interface EmergencyContactUpdate {
  name?: string;
  type?: ContactType;
  phone?: string | null;
  email?: string | null;
  receives_email?: boolean;
  is_active?: boolean;
}

export interface UserCreate {
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  password: string;
}

export interface UserUpdate {
  name?: string;
  email?: string;
  role?: UserRole;
  status?: UserStatus;
  password?: string;
}

export interface TermsCreate {
  version: string;
  title: string;
  content: string;
  is_current: boolean;
}

// --- INCIDENTS, STATS & AI METRICS DTOs ---

export interface IncidentSimulateRequest {
  camera_id: number;
  category_code?: string;
  confidence?: number;
  capture_snapshot?: boolean;
}

export interface IncidentReviewRequest {
  review_status: ReviewStatus;
  category_id?: number | null;
}

export interface StatsOverview {
  total_incidents: number;
  pending_count: number;
  confirmed_count: number;
  false_positive_count: number;
  active_alarms_count: number;
  avg_silence_response_seconds: number;
}

export interface StatsByHourItem {
  hour_of_day: number;
  total_incidents: number;
}

export interface StatsByCategoryItem {
  category_id: number;
  category_code: string;
  category_name: string;
  severity_level: SeverityLevel;
  total_incidents: number;
}

export interface FalseAlarmStats {
  confirmed_count: number;
  false_positive_count: number;
  total_evaluated: number;
  false_alarm_percentage: number;
}

export interface AIOperationalMetrics {
  confirmed_true_positives: number;
  false_positives: number;
  pending_review: number;
  total_evaluated: number;
  operational_precision: number | null;
  note: string;
}

export interface AIStatusResponse {
  sistema: string;
  device: string;
  yolo_disponible: boolean;
  mediapipe_disponible: boolean;
  camaras_con_analisis_activo: number[];
  metricas: Record<string, unknown>;
}

export interface MP4TestStreamRequest {
  video_path: string;
  fps: number;
}

export interface WsAlertEvent {
  event: 'connected' | 'pong' | 'incident_detected' | 'alarm_silenced' | 'incident_reviewed' | string;
  timestamp?: string;
  channel?: string;
  user?: string;
  role?: string;
  incident_id?: number;
  camera_id?: number;
  camera_name?: string | null;
  zone_id?: number | null;
  category_id?: number;
  category_code?: string | null;
  category_name?: string | null;
  severity_level?: SeverityLevel | null;
  confidence?: number;
  alarm_active?: boolean;
  review_status?: ReviewStatus;
  occurred_at?: string;
  silenced_by?: number | null;
  silenced_at?: string | null;
  reviewed_by?: number | null;
}
