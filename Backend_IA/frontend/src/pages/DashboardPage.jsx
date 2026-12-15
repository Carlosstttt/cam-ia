import React, { useEffect, useState } from "react";
import {
  Video,
  BellRing,
  ShieldAlert,
  Activity,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  VolumeX,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function DashboardPage({ setActiveTab, onShowToast, refreshSignal }) {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [aiStatus, setAiStatus] = useState(null);
  const [activeIncidents, setActiveIncidents] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const [ov, cams, ai, incs] = await Promise.all([
        apiRequest("/api/stats/overview"),
        apiRequest("/api/cameras?size=50"),
        apiRequest("/api/ai/status"),
        apiRequest("/api/incidents?alarm_active=true&size=5"),
      ]);
      setOverview(ov);
      setCameras(cams.items || []);
      setAiStatus(ai);
      setActiveIncidents(incs.items || []);
    } catch (err) {
      onShowToast(err.message || "Error cargando dashboard.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshSignal]);

  const handleSilence = async (id) => {
    try {
      await apiRequest(`/api/incidents/${id}/silence`, { method: "PATCH" });
      onShowToast(`Alarma del incidente #${id} silenciada.`, "success");
      loadData();
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const onlineCameras = cameras.filter((c) => c.status === "online").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Resumen operativo en tiempo real del sistema de videovigilancia e IA.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("cameras")}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl flex items-center gap-2 shadow-sm"
          >
            <Video className="w-4 h-4" />
            Ir a Cámaras
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Cámaras en Línea</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Video className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {loading ? "—" : `${onlineCameras} / ${cameras.length}`}
          </div>
          <div className="text-xs text-slate-500 mt-1">Fuentes registradas activas</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Alarmas Activas</span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <BellRing className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-rose-600">
            {loading ? "—" : overview?.active_alarms_count ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">Requieren atención inmediata</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Incidentes Registrados</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {loading ? "—" : overview?.total_incidents ?? 0}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Confirmados: {overview?.confirmed_count ?? 0} · Pendientes: {overview?.pending_count ?? 0}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500">Motor de IA</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CheckCircle2 className={`w-4 h-4 ${aiStatus?.yolo_disponible ? "text-emerald-500" : "text-amber-500"}`} />
            <span>YOLO: {aiStatus?.yolo_disponible ? "Activo" : "No disp."}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1.5">
            MediaPipe: {aiStatus?.mediapipe_disponible ? "Activo" : "No disp."} · Respuesta prom.:{" "}
            {overview?.avg_silence_response_seconds ?? 0}s
          </div>
        </div>
      </div>

      {/* Alarmas Activas + Acceso Rápido */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Emergencias Activas</h2>
            <button
              type="button"
              onClick={() => setActiveTab("emergencies")}
              className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
            >
              Ver módulo completo <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {activeIncidents.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              No hay alarmas activas en este momento. El recinto opera con normalidad.
            </div>
          ) : (
            <div className="space-y-3">
              {activeIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="p-4 rounded-xl border border-rose-200 bg-rose-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 text-[11px] font-bold uppercase rounded-md bg-rose-100 text-rose-700">
                        {inc.severity_level || "ALERTA"}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {inc.category_name || inc.category_code}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      {inc.camera_name || `Cámara #${inc.camera_id}`} · Confianza:{" "}
                      {(Number(inc.confidence) * 100).toFixed(1)}% ·{" "}
                      {new Date(inc.occurred_at).toLocaleString()}
                    </div>
                  </div>
                  {(user?.role === "admin" || user?.role === "operator") && (
                    <button
                      type="button"
                      onClick={() => handleSilence(inc.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl flex items-center gap-1.5 shrink-0"
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                      Silenciar
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 mb-3">Estado de Cámaras</h2>
            {cameras.length === 0 ? (
              <p className="text-xs text-slate-500">Aún no hay cámaras registradas.</p>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {cameras.slice(0, 6).map((cam) => (
                  <div key={cam.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{cam.name}</div>
                      <div className="text-[11px] text-slate-500 uppercase">{cam.source_type} · {cam.fps} FPS</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded-full ${
                        cam.status === "online"
                          ? "bg-emerald-100 text-emerald-700"
                          : cam.status === "reconnecting"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {cam.status === "online" ? "En vivo" : cam.status === "reconnecting" ? "Reconectando" : "Desconectada"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("stats")}
            className="mt-4 w-full py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center justify-center gap-1.5"
          >
            <Activity className="w-3.5 h-3.5" />
            Ver analíticas completas
          </button>
        </div>
      </div>
    </div>
  );
}
