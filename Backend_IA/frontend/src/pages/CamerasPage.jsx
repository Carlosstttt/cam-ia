import React, { useEffect, useState } from "react";
import {
  Plus,
  Search,
  Filter,
  LayoutGrid,
  List,
  MapPin,
  MoreHorizontal,
  Play,
  Square,
  Sparkles,
  Edit3,
  Trash2,
  X,
  Film,
  Eye,
  VideoOff,
} from "lucide-react";
import { apiRequest, getCameraStreamUrl, getMp4TestStreamUrl } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function CamerasPage({ globalSearch, onShowToast, refreshSignal }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const canOperate = isAdmin || user?.role === "operator";

  const [cameras, setCameras] = useState([]);
  const [zones, setZones] = useState([]);
  const [aiActiveIds, setAiActiveIds] = useState(new Set());
  const [loading, setLoading] = useState(true);

  const [localSearch, setLocalSearch] = useState("");
  const [viewMode, setViewMode] = useState("grid"); // grid | list
  const [showFilters, setShowFilters] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [zoneFilter, setZoneFilter] = useState("");

  const [openMenuId, setOpenMenuId] = useState(null);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString("es-ES", { hour12: false }));

  // Modal Crear / Editar Cámara
  const [showCamModal, setShowCamModal] = useState(false);
  const [editingCam, setEditingCam] = useState(null);
  const [camForm, setCamForm] = useState({
    zone_id: "",
    name: "",
    source_type: "webcam",
    source: "0",
    fps: 15,
    captures_audio: false,
  });
  const [newZoneName, setNewZoneName] = useState("");
  const [savingCam, setSavingCam] = useState(false);

  // Modal Ver Stream en Grande + Telemetría
  const [inspectCam, setInspectCam] = useState(null);
  const [inspectTelemetry, setInspectTelemetry] = useState(null);

  // Modal Prueba MP4
  const [showMp4Modal, setShowMp4Modal] = useState(false);
  const [mp4Path, setMp4Path] = useState("tests/test_video.mp4");
  const [mp4Streaming, setMp4Streaming] = useState(false);

  useEffect(() => {
    const t = setInterval(() => {
      setClock(new Date().toLocaleTimeString("es-ES", { hour12: false }));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const loadAll = async () => {
    try {
      const [camsRes, zonesRes, aiRes] = await Promise.all([
        apiRequest("/api/cameras?size=100"),
        apiRequest("/api/zones?size=100"),
        apiRequest("/api/ai/status"),
      ]);
      setCameras(camsRes.items || []);
      setZones(zonesRes.items || []);
      setAiActiveIds(new Set(aiRes.camaras_con_analisis_activo || []));
    } catch (err) {
      onShowToast(err.message || "Error cargando cámaras.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshSignal]);

  const zoneMap = Object.fromEntries(zones.map((z) => [z.id, z]));

  const queryText = (localSearch || globalSearch || "").trim().toLowerCase();
  const filteredCameras = cameras.filter((cam) => {
    if (statusFilter && cam.status !== statusFilter) return false;
    if (zoneFilter && String(cam.zone_id) !== zoneFilter) return false;
    if (!queryText) return true;
    const zName = zoneMap[cam.zone_id]?.name?.toLowerCase() || "";
    const zDesc = zoneMap[cam.zone_id]?.description?.toLowerCase() || "";
    return (
      cam.name.toLowerCase().includes(queryText) ||
      zName.includes(queryText) ||
      zDesc.includes(queryText) ||
      cam.source_type.toLowerCase().includes(queryText)
    );
  });

  const openAddModal = () => {
    setEditingCam(null);
    setCamForm({
      zone_id: zones[0]?.id ? String(zones[0].id) : "__new__",
      name: "",
      source_type: "webcam",
      source: "0",
      fps: 15,
      captures_audio: false,
    });
    setNewZoneName("");
    setShowCamModal(true);
  };

  const openEditModal = (cam) => {
    setEditingCam(cam);
    setCamForm({
      zone_id: String(cam.zone_id),
      name: cam.name,
      source_type: cam.source_type,
      source: cam.source,
      fps: cam.fps,
      captures_audio: cam.captures_audio,
    });
    setNewZoneName("");
    setShowCamModal(true);
    setOpenMenuId(null);
  };

  const handleSaveCamera = async (e) => {
    e.preventDefault();
    setSavingCam(true);
    try {
      let targetZoneId = Number(camForm.zone_id);
      if (camForm.zone_id === "__new__" || !targetZoneId) {
        if (!newZoneName.trim()) {
          throw new Error("Ingresa el nombre de la nueva zona.");
        }
        const createdZone = await apiRequest("/api/zones", {
          method: "POST",
          body: { name: newZoneName.trim(), description: "Zona creada desde Cámaras" },
        });
        targetZoneId = createdZone.id;
      }

      const payload = {
        zone_id: targetZoneId,
        name: camForm.name.trim(),
        source_type: camForm.source_type,
        source: camForm.source.trim(),
        fps: Number(camForm.fps),
        captures_audio: Boolean(camForm.captures_audio),
      };

      if (editingCam) {
        await apiRequest(`/api/cameras/${editingCam.id}`, { method: "PUT", body: payload });
        onShowToast(`Cámara "${payload.name}" actualizada.`, "success");
      } else {
        await apiRequest("/api/cameras", { method: "POST", body: payload });
        onShowToast(`Cámara "${payload.name}" agregada.`, "success");
      }
      setShowCamModal(false);
      await loadAll();
    } catch (err) {
      onShowToast(err.message || "Error guardando cámara.", "error");
    } finally {
      setSavingCam(false);
    }
  };

  const handleCameraAction = async (cam, action) => {
    setOpenMenuId(null);
    try {
      if (action === "start") {
        await apiRequest(`/api/cameras/${cam.id}/start`, { method: "POST" });
        onShowToast(`Captura iniciada en "${cam.name}".`, "success");
      } else if (action === "stop") {
        await apiRequest(`/api/cameras/${cam.id}/stop`, { method: "POST" });
        onShowToast(`Captura detenida en "${cam.name}".`, "info");
      } else if (action === "toggle_ai") {
        const enabled = aiActiveIds.has(cam.id);
        await apiRequest(`/api/ai/cameras/${cam.id}/${enabled ? "disable" : "enable"}`, {
          method: "POST",
        });
        onShowToast(
          `Detección IA ${enabled ? "desactivada" : "activada"} en "${cam.name}".`,
          "success"
        );
      } else if (action === "delete") {
        await apiRequest(`/api/cameras/${cam.id}`, { method: "DELETE" });
        onShowToast(`Cámara "${cam.name}" desactivada.`, "info");
      } else if (action === "inspect") {
        const telemetry = await apiRequest(`/api/cameras/${cam.id}/status`);
        setInspectTelemetry(telemetry);
        setInspectCam(cam);
      }
      await loadAll();
    } catch (err) {
      onShowToast(err.message || "No se pudo ejecutar la acción.", "error");
    }
  };

  const handleStartMp4 = async (e) => {
    e.preventDefault();
    try {
      await apiRequest("/api/cameras/test-mp4/start", {
        method: "POST",
        body: { video_path: mp4Path, fps: 15 },
      });
      setMp4Streaming(true);
      onShowToast("Stream de prueba MP4 iniciado.", "success");
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const handleStopMp4 = async () => {
    try {
      await apiRequest("/api/cameras/test-mp4/stop", { method: "POST" });
      setMp4Streaming(false);
      onShowToast("Stream MP4 detenido.", "info");
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const statusBadge = (status) => {
    if (status === "online") {
      return { dot: "bg-emerald-400", text: "EN VIVO" };
    }
    if (status === "reconnecting") {
      return { dot: "bg-amber-400 animate-pulse", text: "RECONECTANDO" };
    }
    return { dot: "bg-rose-400", text: "DESCONECTADA" };
  };

  return (
    <div className="space-y-6">
      {/* Cabecera igual al diseño de referencia */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">Cámaras</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Supervisa y administra todas las fuentes de video.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {canOperate && (
            <button
              type="button"
              onClick={() => setShowMp4Modal(true)}
              className="px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl flex items-center gap-2 transition-colors"
            >
              <Film className="w-4 h-4 text-slate-500" />
              <span>Probar MP4</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl flex items-center gap-2 shadow-sm shadow-blue-600/20 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar cámara</span>
            </button>
          )}
        </div>
      </div>

      {/* Barra de Búsqueda, Filtros y Vista Grid/Lista */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-[260px] max-w-2xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Buscar cámara o ubicación..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`px-4 py-2.5 text-sm font-medium rounded-xl border flex items-center gap-2 transition-colors ${
              showFilters || statusFilter || zoneFilter
                ? "bg-blue-50 border-blue-200 text-blue-700"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Filter className="w-4 h-4" />
            <span>Filtros</span>
          </button>
        </div>

        {/* Toggle Grid / Lista */}
        <div className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={`p-2 rounded-lg transition-colors ${
              viewMode === "grid" ? "bg-[#EFF6FF] text-[#2563EB]" : "text-slate-500 hover:text-slate-800"
            }`}
            title="Vista de cuadrícula"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`p-2 rounded-lg transition-colors ${
              viewMode === "list" ? "bg-[#EFF6FF] text-[#2563EB]" : "text-slate-500 hover:text-slate-800"
            }`}
            title="Vista de lista"
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Panel de Filtros Desplegable */}
      {showFilters && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Estado</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="">Todos</option>
              <option value="online">En vivo (online)</option>
              <option value="reconnecting">Reconectando</option>
              <option value="disconnected">Desconectada</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Zona</label>
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
            >
              <option value="">Todas las zonas</option>
              {zones.map((z) => (
                <option key={z.id} value={String(z.id)}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>
          {(statusFilter || zoneFilter) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("");
                setZoneFilter("");
              }}
              className="mt-4 text-xs font-semibold text-blue-600 hover:underline"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      )}

      {/* Contenido de Cámaras */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[1, 2].map((i) => (
            <div key={i} className="bg-white rounded-2xl border border-slate-200 h-80 animate-pulse" />
          ))}
        </div>
      ) : filteredCameras.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
          <VideoOff className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No hay cámaras para mostrar</h3>
          <p className="text-sm text-slate-500 mt-1 mb-4">
            {cameras.length === 0
              ? "Registra tu primera webcam o cámara RTSP para comenzar el monitoreo."
              : "Ajusta los filtros o el término de búsqueda."}
          </p>
          {isAdmin && cameras.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Agregar cámara
            </button>
          )}
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filteredCameras.map((cam) => {
            const badge = statusBadge(cam.status);
            const zone = zoneMap[cam.zone_id];
            const aiOn = aiActiveIds.has(cam.id);

            return (
              <div
                key={cam.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-visible hover:shadow-md transition-shadow"
              >
                {/* Viewport Video 16:9 */}
                <div
                  onClick={() => handleCameraAction(cam, "inspect")}
                  className="relative aspect-[16/10] bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-t-2xl overflow-hidden cursor-pointer group"
                >
                  {cam.status === "online" ? (
                    <img
                      src={getCameraStreamUrl(cam.id)}
                      alt={cam.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-4">
                      <VideoOff className="w-9 h-9 mb-2 opacity-60" />
                      <span className="text-xs font-medium opacity-80">
                        {cam.status === "reconnecting"
                          ? "Reconectando flujo de video..."
                          : "Cámara en reposo — Haz clic o inicia desde menú"}
                      </span>
                    </div>
                  )}

                  {/* Pill EN VIVO superior izquierda */}
                  <div className="absolute top-3 left-3 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 backdrop-blur-sm text-white text-[11px] font-semibold tracking-wide">
                      <span className={`w-2 h-2 rounded-full ${badge.dot}`} />
                      {badge.text}
                    </span>
                    {aiOn && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-blue-600/90 text-white text-[10px] font-semibold">
                        <Sparkles className="w-3 h-3" />
                        IA
                      </span>
                    )}
                  </div>

                  {/* Reloj inferior derecha */}
                  <div className="absolute bottom-3 right-3 px-2 py-0.5 rounded bg-slate-950/70 text-white/90 text-[11px] font-mono">
                    {clock}
                  </div>
                </div>

                {/* Pie de Tarjeta igual al diseño */}
                <div className="p-4 flex items-center justify-between gap-3 relative">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold text-slate-900 truncate">{cam.name}</h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1 truncate">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {zone ? `${zone.name}${zone.description ? ` · ${zone.description}` : ""}` : `Zona #${cam.zone_id}`}
                      </span>
                    </div>
                  </div>

                  {/* Menú ... */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenMenuId(openMenuId === cam.id ? null : cam.id)}
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                      title="Opciones de cámara"
                    >
                      <MoreHorizontal className="w-5 h-5" />
                    </button>

                    {openMenuId === cam.id && (
                      <div className="absolute right-0 bottom-10 w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-40 text-xs">
                        <button
                          type="button"
                          onClick={() => handleCameraAction(cam, "inspect")}
                          className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-400" />
                          Ver stream y telemetría
                        </button>
                        {canOperate && (
                          <>
                            {cam.status !== "online" ? (
                              <button
                                type="button"
                                onClick={() => handleCameraAction(cam, "start")}
                                className="w-full px-3.5 py-2 text-left text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 font-medium"
                              >
                                <Play className="w-3.5 h-3.5" />
                                Iniciar captura
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleCameraAction(cam, "stop")}
                                className="w-full px-3.5 py-2 text-left text-amber-700 hover:bg-amber-50 flex items-center gap-2 font-medium"
                              >
                                <Square className="w-3.5 h-3.5" />
                                Detener captura
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCameraAction(cam, "toggle_ai")}
                              className="w-full px-3.5 py-2 text-left text-blue-700 hover:bg-blue-50 flex items-center gap-2"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              {aiOn ? "Desactivar análisis IA" : "Activar análisis IA"}
                            </button>
                          </>
                        )}
                        {isAdmin && (
                          <>
                            <div className="my-1 border-t border-slate-100" />
                            <button
                              type="button"
                              onClick={() => openEditModal(cam)}
                              className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-slate-400" />
                              Editar cámara
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCameraAction(cam, "delete")}
                              className="w-full px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Desactivar cámara
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Vista de Lista */
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-4 py-3">Cámara</th>
                <th className="px-4 py-3">Zona</th>
                <th className="px-4 py-3">Fuente</th>
                <th className="px-4 py-3">FPS</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">IA</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredCameras.map((cam) => {
                const badge = statusBadge(cam.status);
                const aiOn = aiActiveIds.has(cam.id);
                return (
                  <tr key={cam.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">{cam.name}</td>
                    <td className="px-4 py-3 text-slate-600">{zoneMap[cam.zone_id]?.name || `Zona #${cam.zone_id}`}</td>
                    <td className="px-4 py-3 font-mono text-slate-500 max-w-[200px] truncate">
                      {cam.source_type.toUpperCase()} · {cam.source}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{cam.fps}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold">
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                        {badge.text}
                      </span>
                    </td>
                    <td className="px-4 py-3">{aiOn ? "Activa" : "Inactiva"}</td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => handleCameraAction(cam, "inspect")}
                        className="px-2 py-1 text-slate-700 hover:bg-slate-200 rounded-lg"
                      >
                        Ver
                      </button>
                      {canOperate && (
                        <button
                          type="button"
                          onClick={() => handleCameraAction(cam, cam.status === "online" ? "stop" : "start")}
                          className="px-2 py-1 text-blue-700 hover:bg-blue-50 rounded-lg font-medium"
                        >
                          {cam.status === "online" ? "Detener" : "Iniciar"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Agregar / Editar Cámara */}
      {showCamModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingCam ? "Editar Cámara" : "Agregar Nueva Cámara"}
              </h3>
              <button type="button" onClick={() => setShowCamModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCamera} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre identificador</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={camForm.name}
                  onChange={(e) => setCamForm({ ...camForm, name: e.target.value })}
                  placeholder="Ej. Acceso principal"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Zona física</label>
                  <select
                    value={camForm.zone_id}
                    onChange={(e) => setCamForm({ ...camForm, zone_id: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    {zones.map((z) => (
                      <option key={z.id} value={String(z.id)}>
                        {z.name}
                      </option>
                    ))}
                    <option value="__new__">+ Crear nueva zona...</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de fuente</label>
                  <select
                    value={camForm.source_type}
                    onChange={(e) => setCamForm({ ...camForm, source_type: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="webcam">Webcam local</option>
                    <option value="rtsp">Cámara IP (RTSP)</option>
                  </select>
                </div>
              </div>

              {(camForm.zone_id === "__new__" || zones.length === 0) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre de la nueva zona</label>
                  <input
                    type="text"
                    required
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="Ej. Edificio Central · Planta baja"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {camForm.source_type === "webcam" ? "Índice de dispositivo (ej. 0)" : "URL RTSP"}
                </label>
                <input
                  type="text"
                  required
                  value={camForm.source}
                  onChange={(e) => setCamForm({ ...camForm, source: e.target.value })}
                  placeholder={camForm.source_type === "webcam" ? "0" : "rtsp://usuario:clave@192.168.1.50:554/stream"}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">FPS (15 - 30)</label>
                  <input
                    type="number"
                    min={15}
                    max={30}
                    required
                    value={camForm.fps}
                    onChange={(e) => setCamForm({ ...camForm, fps: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 mt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={camForm.captures_audio}
                    onChange={(e) => setCamForm({ ...camForm, captures_audio: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Captura audio ambiental
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCamModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCam}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl disabled:opacity-50"
                >
                  {savingCam ? "Guardando..." : editingCam ? "Guardar cambios" : "Registrar cámara"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Inspección Stream en Vivo */}
      {inspectCam && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">{inspectCam.name}</h3>
                <p className="text-xs text-slate-500">
                  {zoneMap[inspectCam.zone_id]?.name} · {inspectCam.source_type.toUpperCase()}
                </p>
              </div>
              <button type="button" onClick={() => setInspectCam(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-950 aspect-video flex items-center justify-center">
              <img
                src={getCameraStreamUrl(inspectCam.id)}
                alt={inspectCam.name}
                className="w-full h-full object-contain"
              />
            </div>
            {inspectTelemetry && (
              <div className="p-4 bg-slate-50 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-t border-slate-200">
                <div>
                  <span className="text-slate-500 block">Estado</span>
                  <span className="font-bold text-slate-900 uppercase">{inspectTelemetry.status}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">FPS Reales</span>
                  <span className="font-bold text-slate-900">{inspectTelemetry.fps_actual}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Latencia</span>
                  <span className="font-bold text-slate-900">{inspectTelemetry.latencia_ms} ms</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Frames / Reconex.</span>
                  <span className="font-bold text-slate-900">
                    {inspectTelemetry.frames_procesados} / {inspectTelemetry.reconexiones}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Probar MP4 Local */}
      {showMp4Modal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Stream de Prueba MP4</h3>
              <button type="button" onClick={() => setShowMp4Modal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleStartMp4} className="flex gap-2">
              <input
                type="text"
                required
                value={mp4Path}
                onChange={(e) => setMp4Path(e.target.value)}
                placeholder="tests/test_video.mp4"
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl"
              >
                Iniciar
              </button>
              {mp4Streaming && (
                <button
                  type="button"
                  onClick={handleStopMp4}
                  className="px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl"
                >
                  Detener
                </button>
              )}
            </form>
            {mp4Streaming && (
              <div className="rounded-xl overflow-hidden bg-slate-950 aspect-video">
                <img src={getMp4TestStreamUrl()} alt="MP4 Test Stream" className="w-full h-full object-contain" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
