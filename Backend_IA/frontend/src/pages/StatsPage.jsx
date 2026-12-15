import React, { useEffect, useState } from "react";
import { BarChart2, Clock, ShieldCheck, AlertOctagon } from "lucide-react";
import { apiRequest } from "../api/client";

export default function StatsPage({ onShowToast, refreshSignal }) {
  const [overview, setOverview] = useState(null);
  const [byHour, setByHour] = useState([]);
  const [byCategory, setByCategory] = useState([]);
  const [falseAlarms, setFalseAlarms] = useState(null);

  useEffect(() => {
    Promise.all([
      apiRequest("/api/stats/overview"),
      apiRequest("/api/stats/by-hour"),
      apiRequest("/api/stats/by-category"),
      apiRequest("/api/stats/false-alarms"),
    ])
      .then(([ov, hr, cat, fa]) => {
        setOverview(ov);
        setByHour(hr || []);
        setByCategory(cat || []);
        setFalseAlarms(fa);
      })
      .catch((err) => onShowToast(err.message, "error"));
  }, [refreshSignal]);

  const maxCat = Math.max(1, ...byCategory.map((c) => c.total_incidents));
  const maxHour = Math.max(1, ...byHour.map((h) => h.total_incidents));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">Estadísticas</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Indicadores y vistas analíticas de PostgreSQL (excluye registros de simulacro <code>system_test</code>).
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
            <span>Total Incidentes Reales</span>
            <BarChart2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{overview?.total_incidents ?? 0}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
            <span>Confirmados</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600">{falseAlarms?.confirmed_count ?? 0}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
            <span>Tasa Falsas Alarmas</span>
            <AlertOctagon className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-600">
            {falseAlarms?.false_alarm_percentage ?? 0}%
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-2">
            <span>Tiempo Prom. Atención</span>
            <Clock className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {overview?.avg_silence_response_seconds ?? 0}s
          </div>
        </div>
      </div>

      {/* Gráficas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Por categoría */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-4">Incidentes por Categoría</h2>
          <div className="space-y-3">
            {byCategory.map((c) => (
              <div key={c.category_id} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-800">{c.category_name}</span>
                  <span className="font-mono text-slate-500">{c.total_incidents}</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      c.severity_level === "critical"
                        ? "bg-rose-500"
                        : c.severity_level === "high"
                        ? "bg-amber-500"
                        : "bg-blue-500"
                    }`}
                    style={{ width: `${Math.round((c.total_incidents / maxCat) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Por franja horaria */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <h2 className="text-base font-bold text-slate-900 mb-4">Incidentes por Franja Horaria</h2>
          {byHour.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No hay incidentes registrados aún en la vista horaria.
            </div>
          ) : (
            <div className="flex items-end gap-2 h-48 pt-4">
              {byHour.map((h) => (
                <div key={h.hour_of_day} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-bold text-slate-600">{h.total_incidents}</span>
                  <div
                    className="w-full max-w-[32px] bg-[#2563EB] rounded-t-lg transition-all"
                    style={{ height: `${Math.max(8, Math.round((h.total_incidents / maxHour) * 100))}%` }}
                  />
                  <span className="text-[10px] text-slate-500 font-mono">
                    {String(h.hour_of_day).padStart(2, "0")}h
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
