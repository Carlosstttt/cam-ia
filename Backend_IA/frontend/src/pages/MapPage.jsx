import React, { useEffect, useState } from "react";
import { MapPin, Video, BellRing, Plus, X, Volume2, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

export default function MapPage({ onShowToast, refreshSignal }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [zones, setZones] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [sirens, setSirens] = useState([]);
  const [activeIncidents, setActiveIncidents] = useState([]);
  const [showZoneModal, setShowZoneModal] = useState(false);
  const [zoneForm, setZoneForm] = useState({ name: "", description: "" });

  const loadData = async () => {
    try {
      const [z, c, s, i] = await Promise.all([
        apiRequest("/api/zones?size=100"),
        apiRequest("/api/cameras?size=100"),
        apiRequest("/api/sirens?size=100"),
        apiRequest("/api/incidents?alarm_active=true&size=50"),
      ]);
      setZones(z.items || []);
      setCameras(c.items || []);
      setSirens(s.items || []);
      setActiveIncidents(i.items || []);
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshSignal]);

  const handleCreateZone = async (e) => {
    e.preventDefault();
    try {
      await apiRequest("/api/zones", { method: "POST", body: zoneForm });
      onShowToast(`Zona "${zoneForm.name}" registrada.`, "success");
      setShowZoneModal(false);
      setZoneForm({ name: "", description: "" });
      loadData();
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  const handleDeleteZone = async (zone) => {
    try {
      await apiRequest(`/api/zones/${zone.id}`, { method: "DELETE" });
      onShowToast(`Zona "${zone.name}" desactivada.`, "info");
      loadData();
    } catch (err) {
      onShowToast(err.message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">Mapa de Zonas</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Distribución espacial del recinto, cámaras, sirenas y alertas por zona.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowZoneModal(true)}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar zona</span>
          </button>
        )}
      </div>

      {zones.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-500">
          No hay zonas registradas todavía.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {zones.map((z) => {
            const zCams = cameras.filter((c) => c.zone_id === z.id);
            const zSirens = sirens.filter((s) => s.zone_id === z.id || s.zone_id === null);
            const zAlerts = activeIncidents.filter((i) => i.zone_id === z.id);

            return (
              <div
                key={z.id}
                className={`bg-white rounded-2xl border p-5 space-y-4 ${
                  zAlerts.length > 0 ? "border-rose-300 ring-2 ring-rose-100" : "border-slate-200"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-blue-600" />
                      <h3 className="text-base font-bold text-slate-900">{z.name}</h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{z.description || "Sin descripción espacial"}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {zAlerts.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-bold flex items-center gap-1">
                        <BellRing className="w-3 h-3" /> {zAlerts.length}
                      </span>
                    )}
                    {isAdmin && z.is_active && (
                      <button
                        type="button"
                        onClick={() => handleDeleteZone(z)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        title="Desactivar zona"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex items-center justify-between text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5 text-slate-400" /> Cámaras asignadas
                    </span>
                    <span className="font-bold text-slate-900">{zCams.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {zCams.map((c) => (
                      <span
                        key={c.id}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                          c.status === "online"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {c.name}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-slate-600 pt-1">
                    <span className="flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-slate-400" /> Sirenas activas
                    </span>
                    <span className="font-bold text-slate-900">{zSirens.length}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showZoneModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Nueva Zona del Recinto</h3>
              <button type="button" onClick={() => setShowZoneModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateZone} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre</label>
                <input
                  type="text"
                  required
                  value={zoneForm.name}
                  onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                  placeholder="Ej. Edificio Central"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción</label>
                <input
                  type="text"
                  value={zoneForm.description}
                  onChange={(e) => setZoneForm({ ...zoneForm, description: e.target.value })}
                  placeholder="Planta baja / Pasillo Norte"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowZoneModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl"
                >
                  Guardar zona
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
