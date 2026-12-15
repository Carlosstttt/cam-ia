import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "./api/client";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { useAlertsWebSocket } from "./hooks/useAlertsWebSocket";
import Layout from "./components/Layout";
import ToastContainer from "./components/Toast";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import CamerasPage from "./pages/CamerasPage";
import AIDetectionPage from "./pages/AIDetectionPage";
import EmergenciesPage from "./pages/EmergenciesPage";
import MapPage from "./pages/MapPage";
import HistoryPage from "./pages/HistoryPage";
import EvidencePage from "./pages/EvidencePage";
import StatsPage from "./pages/StatsPage";
import UsersPage from "./pages/UsersPage";
import ContactsPage from "./pages/ContactsPage";
import SecurityPlansPage from "./pages/SecurityPlansPage";
import ChatbotPage from "./pages/ChatbotPage";

function AppShell() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState("cameras");
  const [globalSearch, setGlobalSearch] = useState("");
  const [toasts, setToasts] = useState([]);
  const [systemOnline, setSystemOnline] = useState(true);
  const [activeAlarmsCount, setActiveAlarmsCount] = useState(0);
  const [recentAlerts, setRecentAlerts] = useState([]);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (arg1, arg2 = "info") => {
      const normalized =
        typeof arg1 === "object" && arg1 !== null
          ? {
              type: arg1.type === "warning" ? "alert" : arg1.type || "info",
              message: arg1.title
                ? arg1.message
                  ? `${arg1.title} — ${arg1.message}`
                  : arg1.title
                : arg1.message || "",
            }
          : { type: arg2 === "warning" ? "alert" : arg2, message: String(arg1 || "") };

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, ...normalized }]);
      setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast]
  );

  const fetchSystemStatus = useCallback(async () => {
    if (!user) return;
    try {
      const [health, activeInc] = await Promise.all([
        fetch((import.meta.env.VITE_API_BASE_URL || "") + "/health/ready")
          .then((r) => r.ok)
          .catch(() => false),
        apiRequest("/api/incidents?alarm_active=true&size=10").catch(() => ({
          total: 0,
          items: [],
        })),
      ]);
      setSystemOnline(Boolean(health));
      setActiveAlarmsCount(activeInc?.total ?? activeInc?.items?.length ?? 0);
      setRecentAlerts(activeInc?.items || []);
    } catch {
      setSystemOnline(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    fetchSystemStatus();
    const interval = setInterval(fetchSystemStatus, 30000);
    return () => clearInterval(interval);
  }, [user, fetchSystemStatus, refreshSignal]);

  const handleWsMessage = useCallback(
    (payload) => {
      if (!payload || payload.type === "pong") return;
      setRefreshSignal((s) => s + 1);
      if (payload.type === "incident" || payload.event === "incident_created") {
        const msg =
          payload.message ||
          `Nueva alerta detectada${payload.camera_name ? ` en ${payload.camera_name}` : ""}`;
        showToast(msg, "alert");
      }
    },
    [showToast]
  );

  const wsConnected = useAlertsWebSocket(Boolean(user), handleWsMessage);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verificando sesión de SAFE VISION...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activeTab) {
      case "dashboard":
        return (
          <DashboardPage
            setActiveTab={setActiveTab}
            onShowToast={showToast}
            refreshSignal={refreshSignal}
          />
        );
      case "cameras":
        return (
          <CamerasPage
            globalSearch={globalSearch}
            onShowToast={showToast}
            refreshSignal={refreshSignal}
          />
        );
      case "ai":
        return <AIDetectionPage onShowToast={showToast} />;
      case "emergencies":
        return <EmergenciesPage onShowToast={showToast} refreshSignal={refreshSignal} />;
      case "map":
        return <MapPage onShowToast={showToast} refreshSignal={refreshSignal} />;
      case "history":
        return (
          <HistoryPage
            globalSearch={globalSearch}
            onShowToast={showToast}
            refreshSignal={refreshSignal}
          />
        );
      case "evidence":
        return <EvidencePage onShowToast={showToast} refreshSignal={refreshSignal} />;
      case "stats":
        return <StatsPage onShowToast={showToast} refreshSignal={refreshSignal} />;
      case "users":
        return <UsersPage globalSearch={globalSearch} onShowToast={showToast} />;
      case "contacts":
        return <ContactsPage globalSearch={globalSearch} onShowToast={showToast} />;
      case "plans":
        return <SecurityPlansPage onShowToast={showToast} />;
      case "chatbot":
        return <ChatbotPage onNavigate={setActiveTab} />;
      default:
        return (
          <CamerasPage
            globalSearch={globalSearch}
            onShowToast={showToast}
            refreshSignal={refreshSignal}
          />
        );
    }
  };

  return (
    <>
      <Layout
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        activeAlarmsCount={activeAlarmsCount}
        systemOnline={systemOnline}
        wsConnected={wsConnected}
        recentAlerts={recentAlerts}
        globalSearch={globalSearch}
        setGlobalSearch={setGlobalSearch}
        onShowToast={showToast}
      >
        {renderPage()}
      </Layout>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
