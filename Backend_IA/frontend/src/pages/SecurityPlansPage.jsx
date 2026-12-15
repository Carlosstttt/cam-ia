import { useCallback, useEffect, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Edit3,
  FileText,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

const SEVERITY_BADGES = {
  low: "bg-slate-100 text-slate-700",
  medium: "bg-amber-50 text-amber-700",
  high: "bg-orange-50 text-orange-700",
  critical: "bg-red-50 text-red-700",
};

export default function SecurityPlansPage({ onShowToast }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const canOperate = user?.role === "admin" || user?.role === "operator";

  const [tab, setTab] = useState("protocols");
  const [loading, setLoading] = useState(true);

  const [protocols, setProtocols] = useState([]);
  const [categories, setCategories] = useState([]);
  const [sirens, setSirens] = useState([]);
  const [zones, setZones] = useState([]);
  const [currentTerm, setCurrentTerm] = useState(null);
  const [termStatus, setTermStatus] = useState(null);

  // Protocol modal
  const [protocolModal, setProtocolModal] = useState(false);
  const [editingProtocol, setEditingProtocol] = useState(null);
  const [protocolForm, setProtocolForm] = useState({
    category_id: "",
    title: "",
    steps: "",
    is_active: true,
  });

  // Category modal
  const [editingCategory, setEditingCategory] = useState(null);
  const [catForm, setCatForm] = useState({
    severity_level: "high",
    confidence_threshold: 0.7,
    persistence_ms: 1500,
    is_active: true,
  });

  // Siren modal
  const [sirenModal, setSirenModal] = useState(false);
  const [sirenForm, setSirenForm] = useState({
    name: "",
    zone_id: "",
    connection_type: "serial",
    port: "COM3",
    bluetooth_address: "",
    is_active: true,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [protRes, catRes, sirenRes, zoneRes, termRes, myTermRes] = await Promise.all([
        apiRequest("/api/protocols?size=100"),
        apiRequest("/api/categories"),
        apiRequest("/api/sirens?size=100"),
        apiRequest("/api/zones?size=100"),
        apiRequest("/api/terms/current").catch(() => null),
        apiRequest("/api/terms/my-status").catch(() => null),
      ]);
      setProtocols(protRes?.items || []);
      setCategories(Array.isArray(catRes) ? catRes : catRes?.items || []);
      setSirens(sirenRes?.items || []);
      setZones(zoneRes?.items || []);
      setCurrentTerm(termRes);
      setTermStatus(myTermRes);
    } catch (err) {
      onShowToast?.({
        type: "error",
        title: "Error al cargar planes de seguridad",
        message: err.message,
      });
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const zoneMap = Object.fromEntries(zones.map((z) => [z.id, z]));

  const handleSaveProtocol = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        category_id: Number(protocolForm.category_id),
        title: protocolForm.title.trim(),
        steps: protocolForm.steps.trim(),
        is_active: Boolean(protocolForm.is_active),
      };
      if (editingProtocol) {
        await apiRequest(`/api/protocols/${editingProtocol.id}`, {
          method: "PUT",
          body: payload,
        });
        onShowToast?.({ type: "success", title: "Protocolo actualizado" });
      } else {
        await apiRequest("/api/protocols", { method: "POST", body: payload });
        onShowToast?.({ type: "success", title: "Protocolo creado" });
      }
      setProtocolModal(false);
      await loadAll();
    } catch (err) {
      onShowToast?.({ type: "error", title: "Error al guardar protocolo", message: err.message });
    }
  };

  const handleDeleteProtocol = async (p) => {
    if (!window.confirm(`¿Eliminar el protocolo "${p.title}"?`)) return;
    try {
      await apiRequest(`/api/protocols/${p.id}`, { method: "DELETE" });
      onShowToast?.({ type: "success", title: "Protocolo eliminado" });
      await loadAll();
    } catch (err) {
      onShowToast?.({ type: "error", title: "No se pudo eliminar", message: err.message });
    }
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!editingCategory) return;
    try {
      await apiRequest(`/api/categories/${editingCategory.id}`, {
        method: "PUT",
        body: {
          severity_level: catForm.severity_level,
          confidence_threshold: Number(catForm.confidence_threshold),
          persistence_ms: Number(catForm.persistence_ms),
          is_active: Boolean(catForm.is_active),
        },
      });
      onShowToast?.({
        type: "success",
        title: "Umbrales actualizados",
        message: `Categoría ${editingCategory.name} actualizada.`,
      });
      setEditingCategory(null);
      await loadAll();
    } catch (err) {
      onShowToast?.({ type: "error", title: "Error al actualizar categoría", message: err.message });
    }
  };

  const handleCreateSiren = async (e) => {
    e.preventDefault();
    try {
      await apiRequest("/api/sirens", {
        method: "POST",
        body: {
          name: sirenForm.name.trim(),
          zone_id: sirenForm.zone_id ? Number(sirenForm.zone_id) : null,
          connection_type: sirenForm.connection_type,
          port: sirenForm.connection_type === "serial" ? sirenForm.port.trim() || null : null,
          bluetooth_address:
            sirenForm.connection_type === "bluetooth"
              ? sirenForm.bluetooth_address.trim() || null
              : null,
          is_active: Boolean(sirenForm.is_active),
        },
      });
      onShowToast?.({ type: "success", title: "Sirena registrada" });
      setSirenModal(false);
      await loadAll();
    } catch (err) {
      onShowToast?.({ type: "error", title: "Error al registrar sirena", message: err.message });
    }
  };

  const handleSirenAction = async (siren, action) => {
    try {
      await apiRequest(`/api/sirens/${siren.id}/${action}`, { method: "POST" });
      onShowToast?.({
        type: action === "activate" ? "warning" : "success",
        title: action === "activate" ? "Sirena activada" : "Sirena silenciada",
        message: `${siren.name} (${action})`,
      });
      await loadAll();
    } catch (err) {
      onShowToast?.({ type: "error", title: "Error en sirena", message: err.message });
    }
  };

  const handleDeleteSiren = async (siren) => {
    if (!window.confirm(`¿Eliminar la sirena "${siren.name}"?`)) return;
    try {
      await apiRequest(`/api/sirens/${siren.id}`, { method: "DELETE" });
      onShowToast?.({ type: "success", title: "Sirena eliminada" });
      await loadAll();
    } catch (err) {
      onShowToast?.({ type: "error", title: "Error al eliminar sirena", message: err.message });
    }
  };

  const handleAcceptTerms = async () => {
    if (!currentTerm?.id) return;
    try {
      await apiRequest(`/api/terms/${currentTerm.id}/accept`, {
        method: "POST",
        body: { accepted: true },
      });
      onShowToast?.({
        type: "success",
        title: "Términos aceptados",
        message: `Versión ${currentTerm.version} aceptada correctamente.`,
      });
      await loadAll();
    } catch (err) {
      onShowToast?.({ type: "error", title: "No se pudo aceptar", message: err.message });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Planes de seguridad
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Protocolos de respuesta, umbrales de detección IA, sirenas Arduino y términos legales.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" />
          Actualizar
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {[
          { id: "protocols", label: "Protocolos de acción", icon: ShieldCheck },
          { id: "categories", label: "Umbrales IA", icon: Sliders },
          { id: "sirens", label: "Sirenas Arduino", icon: BellRing },
          { id: "terms", label: "Términos y privacidad", icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                tab === item.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Cargando configuración de seguridad...
        </div>
      ) : (
        <>
          {/* PROTOCOLS */}
          {tab === "protocols" && (
            <div className="space-y-4">
              {isAdmin && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProtocol(null);
                      setProtocolForm({
                        category_id: categories[0]?.id || "",
                        title: "",
                        steps: "",
                        is_active: true,
                      });
                      setProtocolModal(true);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" />
                    Nuevo protocolo
                  </button>
                </div>
              )}

              {protocols.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                  No hay protocolos registrados aún.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {protocols.map((p) => {
                    const cat = categoryMap[p.category_id];
                    return (
                      <div
                        key={p.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                              {cat?.name || `Categoría #${p.category_id}`}
                            </span>
                            <h3 className="mt-2 text-base font-semibold text-slate-900">
                              {p.title}
                            </h3>
                          </div>
                          {isAdmin && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProtocol(p);
                                  setProtocolForm({
                                    category_id: p.category_id,
                                    title: p.title,
                                    steps: p.steps,
                                    is_active: p.is_active,
                                  });
                                  setProtocolModal(true);
                                }}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProtocol(p)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>
                        <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">
                          {p.steps}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* CATEGORIES / AI THRESHOLDS */}
          {tab === "categories" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                          SEVERITY_BADGES[c.severity_level] || "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {c.severity_level}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          c.is_active ? "text-emerald-600" : "text-slate-400"
                        }`}
                      >
                        {c.is_active ? "Activa" : "Deshabilitada"}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900">{c.name}</h3>
                    <p className="text-xs text-slate-500">Código: {c.code}</p>

                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs">
                      <div>
                        <span className="text-slate-500">Confianza mínima</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {Math.round((c.confidence_threshold || 0) * 100)}%
                        </p>
                      </div>
                      <div>
                        <span className="text-slate-500">Persistencia</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {c.persistence_ms} ms
                        </p>
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(c);
                        setCatForm({
                          severity_level: c.severity_level,
                          confidence_threshold: c.confidence_threshold,
                          persistence_ms: c.persistence_ms,
                          is_active: c.is_active,
                        });
                      }}
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      Ajustar umbrales
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* SIRENS */}
          {tab === "sirens" && (
            <div className="space-y-4">
              {isAdmin && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSirenModal(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" />
                    Registrar sirena
                  </button>
                </div>
              )}

              {sirens.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                  No hay sirenas configuradas.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {sirens.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">{s.name}</h3>
                          <p className="text-xs text-slate-500">
                            {s.zone_id ? zoneMap[s.zone_id]?.name || `Zona #${s.zone_id}` : "Sin zona asignada"} ·{" "}
                            {s.connection_type === "serial"
                              ? `Serial (${s.port || "—"})`
                              : `Bluetooth (${s.bluetooth_address || "—"})`}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            s.connection_status === "online"
                              ? "bg-emerald-50 text-emerald-700"
                              : s.connection_status === "reconnecting"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {s.connection_status || "disconnected"}
                        </span>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {canOperate && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSirenAction(s, "activate")}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                            >
                              <Volume2 className="h-3.5 w-3.5" />
                              Activar alarma
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSirenAction(s, "deactivate")}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <VolumeX className="h-3.5 w-3.5" />
                              Silenciar
                            </button>
                          </>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSiren(s)}
                            className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TERMS */}
          {tab === "terms" && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              {currentTerm ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                    <div>
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                        Versión {currentTerm.version}
                      </span>
                      <h3 className="mt-1 text-lg font-semibold text-slate-900">
                        {currentTerm.title}
                      </h3>
                    </div>
                    {termStatus?.accepted ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        Aceptado por tu cuenta
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleAcceptTerms}
                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                      >
                        Aceptar términos vigentes
                      </button>
                    )}
                  </div>
                  <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
                    {currentTerm.content}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  No hay una versión vigente de Términos y Condiciones publicada.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {/* Protocol Modal */}
      {protocolModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingProtocol ? "Editar protocolo" : "Nuevo protocolo"}
              </h2>
              <button
                type="button"
                onClick={() => setProtocolModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProtocol} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Categoría de incidente
                </label>
                <select
                  required
                  value={protocolForm.category_id}
                  onChange={(e) =>
                    setProtocolForm({ ...protocolForm, category_id: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.severity_level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Título</label>
                <input
                  type="text"
                  required
                  value={protocolForm.title}
                  onChange={(e) => setProtocolForm({ ...protocolForm, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Pasos operativos
                </label>
                <textarea
                  rows={5}
                  required
                  value={protocolForm.steps}
                  onChange={(e) => setProtocolForm({ ...protocolForm, steps: e.target.value })}
                  placeholder="1. Verificar cámara en vivo&#10;2. Activar sirena preventiva..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProtocolModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-semibold text-slate-900">
                Ajustar {editingCategory.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCategory} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Severidad</label>
                <select
                  value={catForm.severity_level}
                  onChange={(e) => setCatForm({ ...catForm, severity_level: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Confianza mínima ({Math.round(catForm.confidence_threshold * 100)}%)
                </label>
                <input
                  type="range"
                  min="0.1"
                  max="0.99"
                  step="0.05"
                  value={catForm.confidence_threshold}
                  onChange={(e) =>
                    setCatForm({ ...catForm, confidence_threshold: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Persistencia temporal (ms)
                </label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={catForm.persistence_ms}
                  onChange={(e) =>
                    setCatForm({ ...catForm, persistence_ms: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={catForm.is_active}
                  onChange={(e) => setCatForm({ ...catForm, is_active: e.target.checked })}
                />
                Categoría activa
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white"
                >
                  Guardar umbrales
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Siren Modal */}
      {sirenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-semibold text-slate-900">Nueva sirena Arduino</h2>
              <button
                type="button"
                onClick={() => setSirenModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSiren} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Nombre</label>
                <input
                  type="text"
                  required
                  value={sirenForm.name}
                  onChange={(e) => setSirenForm({ ...sirenForm, name: e.target.value })}
                  placeholder="Sirena Edificio Central"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Zona</label>
                <select
                  value={sirenForm.zone_id}
                  onChange={(e) => setSirenForm({ ...sirenForm, zone_id: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="">Sin zona asignada</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Conexión</label>
                <select
                  value={sirenForm.connection_type}
                  onChange={(e) =>
                    setSirenForm({ ...sirenForm, connection_type: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="serial">USB Serial</option>
                  <option value="bluetooth">Bluetooth</option>
                </select>
              </div>
              {sirenForm.connection_type === "serial" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Puerto</label>
                  <input
                    type="text"
                    value={sirenForm.port}
                    onChange={(e) => setSirenForm({ ...sirenForm, port: e.target.value })}
                    placeholder="COM3 o /dev/ttyUSB0"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Dirección Bluetooth
                  </label>
                  <input
                    type="text"
                    value={sirenForm.bluetooth_address}
                    onChange={(e) =>
                      setSirenForm({ ...sirenForm, bluetooth_address: e.target.value })
                    }
                    placeholder="00:1A:7D:DA:71:13"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSirenModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white"
                >
                  Registrar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
