import React, { useEffect, useState } from "react";
import { Clock, ChevronLeft, ChevronRight, Eye, X } from "lucide-react";
import { apiRequest, fetchProtectedBlobUrl } from "../api/client";

export default function HistoryPage({ globalSearch, onShowToast, refreshSignal }) {
  const [data, setData] = useState({ items: [], total: 0, page: 1, pages: 1 });
  const [page, setPage] = useState(1);
  const [reviewFilter, setReviewFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState(null);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), size: "15" });
      if (reviewFilter) params.set("review_status", reviewFilter);
      const res = await apiRequest(`/api/incidents?${params.toString()}`);
      setData(res);
    } catch (err) {
      onShowToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [page, reviewFilter, refreshSignal]);

  const query = (globalSearch || "").trim().toLowerCase();
  const rows = (data.items || []).filter((i) => {
    if (!query) return true;
    return (
      (i.camera_name || "").toLowerCase().includes(query) ||
      (i.category_name || "").toLowerCase().includes(query) ||
      (i.review_status || "").toLowerCase().includes(query) ||
      String(i.id).includes(query)
    );
  });

  const openEvidence = async (evId) => {
    try {
      const { url } = await fetchProtectedBlobUrl(`/api/evidence/${evId}/download`);
      setPreviewUrl(url);
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">Historial</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Bitácora histórica de eventos detectados, revisiones humanas y simulacros.
          </p>
        </div>

        <select
          value={reviewFilter}
          onChange={(e) => {
            setPage(1);
            setReviewFilter(e.target.value);
          }}
          className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 rounded-xl"
        >
          <option value="">Todos los estados</option>
          <option value="pending">Pendiente</option>
          <option value="confirmed">Confirmado</option>
          <option value="false_positive">Falso positivo</option>
          <option value="system_test">Simulacro (system_test)</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
            <tr>
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">Fecha / Hora</th>
              <th className="px-4 py-3">Cámara</th>
              <th className="px-4 py-3">Categoría</th>
              <th className="px-4 py-3">Severidad</th>
              <th className="px-4 py-3">Confianza</th>
              <th className="px-4 py-3">Revisión</th>
              <th className="px-4 py-3">Alarma</th>
              <th className="px-4 py-3 text-right">Evidencia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                  Cargando historial...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                  No existen registros con los filtros seleccionados.
                </td>
              </tr>
            ) : (
              rows.map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-mono text-slate-500">#{inc.id}</td>
                  <td className="px-4 py-3 text-slate-600">{new Date(inc.occurred_at).toLocaleString()}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">
                    {inc.camera_name || `Cámara #${inc.camera_id}`}
                  </td>
                  <td className="px-4 py-3 text-slate-800">{inc.category_name || inc.category_code}</td>
                  <td className="px-4 py-3 uppercase font-bold text-[11px]">{inc.severity_level || "—"}</td>
                  <td className="px-4 py-3 font-mono">{(Number(inc.confidence) * 100).toFixed(1)}%</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        inc.review_status === "confirmed"
                          ? "bg-emerald-100 text-emerald-700"
                          : inc.review_status === "false_positive"
                          ? "bg-amber-100 text-amber-800"
                          : inc.review_status === "system_test"
                          ? "bg-purple-100 text-purple-700"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {inc.review_status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {inc.alarm_active ? (
                      <span className="text-rose-600 font-bold">Activa</span>
                    ) : (
                      <span className="text-slate-500">Silenciada</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {inc.evidences?.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => openEvidence(inc.evidences[0].id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" /> Ver
                      </button>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Paginación */}
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          Total: <strong>{data.total}</strong> registros · Página {data.page} de {data.pages}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={page >= data.pages}
            onClick={() => setPage((p) => p + 1)}
            className="p-2 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {previewUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-100 flex justify-between items-center">
              <span className="text-sm font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" /> Vista previa de evidencia
              </span>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="bg-slate-950 p-4 flex justify-center">
              <img src={previewUrl} alt="Evidencia" className="max-h-[70vh] object-contain" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
