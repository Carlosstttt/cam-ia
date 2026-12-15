import React, { useEffect, useState } from "react";
import { Folder, Download, Trash2, Image as ImageIcon, Film, Eye, X } from "lucide-react";
import { apiRequest, fetchProtectedBlobUrl } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function EvidencePage({ onShowToast, refreshSignal }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [evidences, setEvidences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);

  const loadEvidences = async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/api/incidents?size=50");
      const list = [];
      for (const inc of res.items || []) {
        for (const ev of inc.evidences || []) {
          list.push({
            ...ev,
            camera_name: inc.camera_name,
            category_name: inc.category_name,
            review_status: inc.review_status,
          });
        }
      }
      setEvidences(list);
    } catch (err) {
      onShowToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvidences();
  }, [refreshSignal]);

  const handleOpen = async (ev) => {
    try {
      const { url, mime } = await fetchProtectedBlobUrl(`/api/evidence/${ev.id}/download`);
      setPreview({ ...ev, url, mime });
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const handleDownload = async (ev) => {
    try {
      const { url } = await fetchProtectedBlobUrl(`/api/evidence/${ev.id}/download`);
      const a = document.createElement("a");
      a.href = url;
      a.download = ev.file_path.split("/").pop() || `evidencia_${ev.id}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const handleCleanup = async () => {
    try {
      const res = await apiRequest("/api/evidence/cleanup", { method: "POST" });
      onShowToast(
        `Retención ejecutada (${res.retention_days} días): ${res.deleted_records} registros limpiados.`,
        "success"
      );
      loadEvidences();
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">Evidencias</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Repositorio forense privado de capturas e instantáneas asociadas a incidentes.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={handleCleanup}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4 text-slate-500" />
            Aplicar política de retención
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 h-48 animate-pulse" />
      ) : evidences.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
          <Folder className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500">No hay evidencias almacenadas todavía.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {evidences.map((ev) => (
            <div key={ev.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    {ev.type === "video" ? <Film className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">
                      Incidente #{ev.incident_id} · {ev.category_name || "Evento"}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{ev.camera_name || "Cámara"}</div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase text-slate-600">
                  {ev.type}
                </span>
              </div>

              <div className="text-[11px] font-mono text-slate-400 truncate">{ev.file_path}</div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-400">{new Date(ev.created_at).toLocaleDateString()}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpen(ev)}
                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> Abrir
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(ev)}
                    className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">
                Evidencia #{preview.id} — Incidente #{preview.incident_id}
              </span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(preview.url);
                  setPreview(null);
                }}
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="bg-slate-950 p-4 flex justify-center">
              {preview.type === "video" ? (
                <video src={preview.url} controls className="max-h-[70vh] w-full" />
              ) : (
                <img src={preview.url} alt="Evidencia" className="max-h-[70vh] object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
