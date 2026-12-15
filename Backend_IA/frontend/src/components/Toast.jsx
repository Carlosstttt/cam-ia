import React from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

export default function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="fixed top-20 right-6 z-50 space-y-2 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => {
        const styles =
          t.type === "error"
            ? "bg-rose-50 border-rose-200 text-rose-800"
            : t.type === "alert"
            ? "bg-amber-50 border-amber-300 text-amber-900"
            : t.type === "success"
            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
            : "bg-white border-slate-200 text-slate-800";

        const Icon =
          t.type === "error" || t.type === "alert"
            ? AlertTriangle
            : t.type === "success"
            ? CheckCircle2
            : Info;

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-xl border shadow-lg text-xs ${styles}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{t.message}</div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="opacity-60 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
