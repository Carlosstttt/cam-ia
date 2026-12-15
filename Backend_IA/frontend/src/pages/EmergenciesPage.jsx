import React, { useEffect, useState } from "react";
import {
  BellRing,
  VolumeX,
  CheckCircle2,
  XCircle,
  FlaskConical,
  Eye,
  X,
} from "lucide-react";
import { apiRequest, fetchProtectedBlobUrl } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function EmergenciesPage({ onShowToast, refreshSignal }) {
  const { user } = useAuth();
  const canOperate = user?.role === "admin" || user?.role === "operator";

  const [incidents, setIncidents] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showSimModal, setShowSimModal] = useState(false);
  const [simForm, setSimForm] = useState({
    camera_id: "",
    category_code: "PHYSICAL_ASSAULT",
    confidence: 0.9,
    capture_snapshot: true,
  });

  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewTitle, setPreviewTitle] = useState("");

  const loadData = async () => {
    try {
      const [incRes, camRes, catRes] = await Promise.all([
        apiRequest("/api/incidents?size=50"),
        apiRequest("/api/cameras?size=100"),
        apiRequest("/api/categories"),
      ]);
      const items = (incRes.items || []).filter(
        (i) => i.alarm_active || i.review_status === "pending"
      );
      setIncidents(items);
      setCameras(camRes.items || []);
      setCategories(catRes || []);
      if (camRes.items?.length && !simForm.camera_id) {
        setSimForm((f) => ({ ...f, camera_id: String(camRes.items[0].id) }));
      }
    } catch (err) {
      onShowToast(err.message, "error");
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
      onShowToast(`Alarma #${id} silenciada.`, "success");
      loadData();
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const handleReview = async (id, review_status) => {
    try {
      await apiRequest(`/api/incidents/${id}/review`, {
        method: "PATCH",
        body: { review_status },
      });
      onShowToast(`Incidente #${id} marcado como '${review_status}'.`, "success");
      loadData();
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const handleSimulate = async (e) => {
    e.preventDefault();
    if (!simForm.camera_id) {
      onShowToast("Registra al menos una cámara primero.", "error");
      return;
    }
    try {
      await apiRequest("/api/incidents/simulate", {
        method: "POST",
        body: {
          camera_id: Number(simForm.camera_id),
          category_code: simForm.category_code,
          confidence: Number(simForm.confidence),
          capture_snapshot: simForm.capture_snapshot,
        },
      });
      onShowToast("Simulacro (system_test) generado con evidencia y alerta WebSocket.", "success");
      setShowSimModal(false);
      loadData();
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const handleViewEvidence = async (ev, title) => {
    try {
      const { url } = await fetchProtectedBlobUrl(`/api/evidence/${ev.id}/download`);
      setPreviewTitle(title);
      setPreviewUrl(url);
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">Emergencias</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Atención en tiempo real, silenciado de alarmas y validación humana de incidentes.
          </p>
        </div>
        {canOperate && (
          <button
            type="button"
            onClick={() => setShowSimModal(true)}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl flex items-center gap-2 shadow-sm"
          >
            <FlaskConical className="w-4 h-4" />
            <span>Simular emergencia (Prueba)</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 h-48 animate-pulse" />
      ) : incidents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
          <BellRing className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <h3 className="text-base font-bold text-slate-800">Sin emergencias pendientes</h3>
          <p className="text-sm text-slate-500 mt-1">
            Todas las alarmas han sido silenciadas y revisadas.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {incidents.map((inc) => (
            <div
              key={inc.id}
              className={`bg-white rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                inc.alarm_active ? "border-rose-300 shadow-sm" : "border-slate-200"
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-mono text-slate-400">#{inc.id}</span>
                  <span
                    className={`px-2 py-0.5 text-[11px] font-bold uppercase rounded-md ${
                      inc.severity_level === "critical" || inc.severity_level === "high"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {inc.severity_level || "medium"}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">
                    {inc.category_name || inc.category_code}
                  </h3>
                  {inc.alarm_active && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold animate-pulse">
                      ALARMA ACTIVA
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                    {inc.review_status}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Cámara: <strong>{inc.camera_name || `#${inc.camera_id}`}</strong> · Confianza IA:{" "}
                  <strong>{(Number(inc.confidence) * 100).toFixed(1)}%</strong> ·{" "}
                  {new Date(inc.occurred_at).toLocaleString()}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {inc.evidences?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleViewEvidence(inc.evidences[0], `Evidencia Incidente #${inc.id}`)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Ver evidencia
                  </button>
                )}

                {canOperate && inc.alarm_active && (
                  <button
                    type="button"
                    onClick={() => handleSilence(inc.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl flex items-center gap-1.5"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                    Silenciar alarma
                  </button>
                )}

                {canOperate && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleReview(inc.id, "confirmed")}
                      className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-xl flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReview(inc.id, "false_positive")}
                      className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-xl flex items-center gap-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Falso positivo
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Simular Incidente */}
      {showSimModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Simular Emergencia (system_test)</h3>
              <button type="button" onClick={() => setShowSimModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSimulate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cámara origen</label>
                <select
                  required
                  value={simForm.camera_id}
                  onChange={(e) => setSimForm({ ...simForm, camera_id: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {cameras.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Categoría</label>
                <select
                  value={simForm.category_code}
                  onChange={(e) => setSimForm({ ...simForm, category_code: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.code}>
                      {cat.name} ({cat.severity_level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confianza (0.0 - 1.0)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="1"
                  value={simForm.confidence}
                  onChange={(e) => setSimForm({ ...simForm, confidence: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowSimModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl">
                  Cancelar
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl">
                  Generar simulacro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Preview Evidencia */}
      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">{previewTitle}</span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-950 p-4 flex justify-center">
              <img src={previewUrl} alt={previewTitle} className="max-h-[70vh] object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
