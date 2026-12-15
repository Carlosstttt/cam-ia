import { useState } from "react";
import { Bot, Send, Sparkles, User } from "lucide-react";
import { apiRequest } from "../api/client";

const QUICK_PROMPTS = [
  "¿Cuántas emergencias activas hay ahora?",
  "Muéstrame los protocolos de seguridad disponibles",
  "¿Qué cámaras están conectadas actualmente?",
  "Dame un resumen general del sistema",
];

export default function ChatbotPage({ onNavigate }) {
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text: "Hola, soy el Asistente IA de SAFE VISION. Puedo consultar en tiempo real el estado de cámaras, emergencias activas, protocolos de seguridad y estadísticas del sistema.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const answerQuestion = async (query) => {
    const q = query.toLowerCase();
    try {
      if (q.includes("emergencia") || q.includes("alerta") || q.includes("alarma") || q.includes("incidente")) {
        const res = await apiRequest("/api/incidents?alarm_active=true&size=10");
        const items = res?.items || [];
        if (items.length === 0) {
          return "No hay emergencias con alarma activa en este momento. Todas las zonas operan con normalidad.";
        }
        const summary = items
          .map(
            (i) =>
              `• Incidente #${i.id} — Severidad ${i.severity_level} (Cámara #${i.camera_id}, confianza ${Math.round(
                (i.confidence || 0) * 100
              )}%)`
          )
          .join("\n");
        return `Hay ${items.length} emergencia(s) activa(s):\n${summary}\n\nPuedes gestionarlas desde la sección Emergencias.`;
      }

      if (q.includes("protocolo") || q.includes("plan") || q.includes("caída") || q.includes("violencia")) {
        const [protRes, catRes] = await Promise.all([
          apiRequest("/api/protocols?size=50"),
          apiRequest("/api/categories"),
        ]);
        const protocols = protRes?.items || [];
        const cats = Object.fromEntries((Array.isArray(catRes) ? catRes : []).map((c) => [c.id, c.name]));
        if (protocols.length === 0) {
          return "Aún no hay protocolos configurados en Planes de seguridad.";
        }
        return (
          `Protocolos registrados (${protocols.length}):\n` +
          protocols
            .slice(0, 5)
            .map((p) => `• ${p.title} [${cats[p.category_id] || "General"}]`)
            .join("\n")
        );
      }

      if (q.includes("cámara") || q.includes("camara") || q.includes("video")) {
        const res = await apiRequest("/api/cameras?size=50");
        const cams = res?.items || [];
        const online = cams.filter((c) => c.connection_status === "online").length;
        return `Hay ${cams.length} cámara(s) registrada(s), de las cuales ${online} están en estado "online".\n` +
          cams
            .slice(0, 6)
            .map((c) => `• ${c.name} (${c.source_type} — ${c.connection_status})`)
            .join("\n");
      }

      const [overview, cams] = await Promise.all([
        apiRequest("/api/stats/overview"),
        apiRequest("/api/cameras?size=50"),
      ]);
      return `Resumen operativo SAFE VISION:\n• Cámaras totales: ${cams?.total ?? cams?.items?.length ?? 0}\n• Incidentes totales: ${overview?.total_incidents ?? 0}\n• Alarmas activas: ${overview?.active_alarms ?? 0}\n• Pendientes de revisión: ${overview?.pending_review ?? 0}`;
    } catch (err) {
      return `No pude consultar el backend en este momento: ${err.message}`;
    }
  };

  const handleSend = async (textToSend) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || loading) return;

    const userMsg = { id: `u-${Date.now()}`, role: "user", text: clean };
    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput("");
    setLoading(true);

    const reply = await answerQuestion(clean);
    setMessages((prev) => [
      ...prev,
      { id: `a-${Date.now()}`, role: "assistant", text: reply },
    ]);
    setLoading(false);
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-9.5rem)] max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-900">Asistente IA SAFE VISION</h1>
            <p className="text-xs text-slate-500">
              Consultas operativas conectadas en tiempo real al backend
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate?.("emergencies")}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Ver emergencias
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto p-6">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {m.role === "assistant" && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                <Bot className="h-4 w-4" />
              </div>
            )}
            <div
              className={`max-w-[78%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                m.role === "user"
                  ? "bg-blue-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-800"
              }`}
            >
              {m.text}
            </div>
            {m.role === "user" && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700">
                <User className="h-4 w-4" />
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Bot className="h-4 w-4 animate-pulse text-blue-500" />
            Consultando estado del sistema...
          </div>
        )}
      </div>

      {/* Quick prompts + Input */}
      <div className="border-t border-slate-200 p-4">
        <div className="mb-3 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleSend(q)}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Escribe una consulta sobre cámaras, alertas o protocolos..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
}
