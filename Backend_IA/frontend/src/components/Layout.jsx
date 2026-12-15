import React, { useEffect, useRef, useState } from "react";
import {
  LayoutGrid,
  Video,
  Sparkles,
  BellRing,
  Map as MapIcon,
  Clock,
  Folder,
  BarChart2,
  Users,
  Phone,
  ShieldCheck,
  MessageSquare,
  Search,
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  Shield,
  KeyRound,
  FileText,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiRequest } from "../api/client";

const ROLE_LABELS = {
  admin: "Administrador",
  operator: "Operador",
  auditor: "Auditor",
};

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "US";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Layout({
  activeTab,
  setActiveTab,
  activeAlarmsCount,
  systemOnline,
  wsConnected,
  recentAlerts,
  globalSearch,
  setGlobalSearch,
  onShowToast,
  children,
}) {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [showBellMenu, setShowBellMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current_password: "", new_password: "" });
  const [pwdSaving, setPwdSaving] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navItems = [
    { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
    { id: "cameras", label: "Cámaras", icon: Video },
    { id: "ai", label: "Detección IA", icon: Sparkles },
    { id: "emergencies", label: "Emergencias", icon: BellRing, badge: activeAlarmsCount },
    { id: "map", label: "Mapa", icon: MapIcon },
    { id: "history", label: "Historial", icon: Clock },
    { id: "evidence", label: "Evidencias", icon: Folder },
    { id: "stats", label: "Estadísticas", icon: BarChart2 },
    { id: "users", label: "Usuarios", icon: Users },
    { id: "contacts", label: "Contactos", icon: Phone },
    { id: "plans", label: "Planes de seguridad", icon: ShieldCheck },
    { id: "chatbot", label: "Chatbot", icon: MessageSquare },
  ];

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwdSaving(true);
    try {
      await apiRequest("/api/auth/change-password", {
        method: "POST",
        body: pwdForm,
      });
      onShowToast("Contraseña actualizada exitosamente.", "success");
      setShowPwdModal(false);
      setPwdForm({ current_password: "", new_password: "" });
    } catch (err) {
      onShowToast(err.message || "Error al cambiar contraseña.", "error");
    } finally {
      setPwdSaving(false);
    }
  };

  const initials = getInitials(user?.name || user?.email);

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Sidebar Izquierdo */}
      <aside
        className={`${
          collapsed ? "w-20" : "w-64"
        } bg-white border-r border-slate-200 flex flex-col justify-between transition-all duration-200 shrink-0 sticky top-0 h-screen z-30`}
      >
        <div>
          {/* Logo Header */}
          <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-[#2563EB] flex items-center justify-center text-white shrink-0 shadow-sm">
                <Shield className="w-5 h-5" />
              </div>
              {!collapsed && (
                <div className="leading-tight truncate">
                  <div className="text-[15px] font-bold tracking-tight text-slate-900">SAFE VISION</div>
                  <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">
                    INTELLIGENT SECURITY
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800 transition-colors"
              title={collapsed ? "Expandir menú" : "Colapsar menú"}
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>

          {/* Lista de Navegación */}
          <nav className="p-3 space-y-1 overflow-y-auto max-h-[calc(100vh-148px)]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] transition-colors ${
                    isActive
                      ? "bg-[#EFF6FF] text-[#2563EB] font-semibold"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium"
                  }`}
                  title={collapsed ? item.label : undefined}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? "text-[#2563EB]" : "text-slate-500"}`} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </div>
                  {!collapsed && typeof item.badge === "number" && item.badge > 0 && (
                    <span className="ml-2 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-rose-100 text-rose-600">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Usuario */}
        <div className="p-3 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2 px-1 py-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#2563EB] font-bold text-xs flex items-center justify-center shrink-0">
                {initials}
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{user?.name || "Usuario"}</div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {ROLE_LABELS[user?.role] || user?.role}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={logout}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Contenedor Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          {/* Buscador Global */}
          <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchRef}
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Buscar cámaras, incidentes..."
              className="w-full pl-10 pr-14 py-2 text-sm bg-slate-50/70 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400 bg-white border border-slate-200 rounded px-1.5 py-0.5">
              ⌘ K
            </span>
          </div>

          {/* Estado y Controles Derecha */}
          <div className="flex items-center gap-4 shrink-0">
            {/* Estado del sistema */}
            <div
              className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-700"
              title={wsConnected ? "API y WebSocket en tiempo real conectados" : "API conectada (WS reconectando)"}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  systemOnline ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              <span>{systemOnline ? "Sistema en línea" : "Sistema sin conexión"}</span>
            </div>

            {/* Campana de Notificaciones */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowBellMenu((v) => !v);
                  setShowUserMenu(false);
                }}
                className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
                title="Notificaciones recientes"
              >
                <Bell className="w-[18px] h-[18px]" />
                {(activeAlarmsCount > 0 || recentAlerts.length > 0) && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-1.5 right-1.5 ring-2 ring-white" />
                )}
              </button>

              {showBellMenu && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-slate-200 shadow-xl p-3 z-50">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-900">Alertas Recientes (Tiempo Real)</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowBellMenu(false);
                        setActiveTab("emergencies");
                      }}
                      className="text-[11px] font-medium text-blue-600 hover:underline"
                    >
                      Ver todas
                    </button>
                  </div>
                  {recentAlerts.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">No hay eventos recientes en esta sesión.</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {recentAlerts.slice(0, 6).map((a, idx) => (
                        <div key={idx} className="p-2 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                          <div className="font-semibold text-slate-800">{a.category_name || a.event}</div>
                          <div className="text-slate-500 text-[11px]">
                            {a.camera_name ? `${a.camera_name} · ` : ""}
                            {a.timestamp ? new Date(a.timestamp).toLocaleTimeString() : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Avatar + Menú Usuario */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowUserMenu((v) => !v);
                  setShowBellMenu(false);
                }}
                className="flex items-center gap-1.5 pl-1 pr-2 py-1 rounded-xl hover:bg-slate-100 transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-[#EFF6FF] text-[#2563EB] font-bold text-xs flex items-center justify-center">
                  {initials}
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {showUserMenu && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl border border-slate-200 shadow-xl py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <div className="text-xs font-semibold text-slate-900 truncate">{user?.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      setShowPwdModal(true);
                    }}
                    className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-slate-400" />
                    Cambiar contraseña
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      setActiveTab("plans");
                    }}
                    className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    Términos y Planes
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full px-4 py-2 text-left text-xs text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Cerrar sesión
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Área de Contenido */}
        <main className="flex-1 p-6 md:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Botón Flotante "Asistente IA" como en el diseño */}
      {activeTab !== "chatbot" && (
        <button
          type="button"
          onClick={() => setActiveTab("chatbot")}
          className="fixed bottom-6 right-6 z-30 bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium text-sm px-4 py-2.5 rounded-xl shadow-lg shadow-blue-600/25 flex items-center gap-2 transition-all"
        >
          <Sparkles className="w-4 h-4" />
          <span>Asistente IA</span>
        </button>
      )}

      {/* Modal Cambio de Contraseña */}
      {showPwdModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">Cambiar Contraseña</h3>
              <button type="button" onClick={() => setShowPwdModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contraseña actual</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwdForm.current_password}
                  onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nueva contraseña</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwdForm.new_password}
                  onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPwdModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pwdSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl disabled:opacity-50"
                >
                  {pwdSaving ? "Guardando..." : "Actualizar contraseña"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
