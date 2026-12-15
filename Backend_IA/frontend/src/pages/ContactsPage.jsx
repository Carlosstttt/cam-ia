import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  Edit3,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";

const CONTACT_TYPES = {
  police: { label: "Policía / Seguridad", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  medical_brigade: { label: "Brigada médica", cls: "bg-red-50 text-red-700 border-red-200" },
  executive: { label: "Directivo", cls: "bg-purple-50 text-purple-700 border-purple-200" },
  guard: { label: "Guardia", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  other: { label: "Otro", cls: "bg-slate-100 text-slate-700 border-slate-200" },
};

const EMPTY_FORM = {
  name: "",
  type: "guard",
  phone: "",
  email: "",
  receives_email: true,
  is_active: true,
};

export default function ContactsPage({ globalSearch = "", onShowToast }) {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [activeSubTab, setActiveSubTab] = useState("contacts");
  const [contacts, setContacts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [contactsRes, notifRes] = await Promise.all([
        apiRequest("/api/contacts?size=100"),
        apiRequest("/api/notifications?size=50").catch(() => ({ items: [] })),
      ]);
      setContacts(contactsRes?.items || []);
      setNotifications(notifRes?.items || []);
    } catch (err) {
      onShowToast?.({
        type: "error",
        title: "Error al cargar contactos",
        message: err.message,
      });
    } finally {
      setLoading(false);
    }
  }, [onShowToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredContacts = useMemo(() => {
    const q = (search || globalSearch).trim().toLowerCase();
    return contacts.filter((c) => {
      if (typeFilter !== "all" && c.type !== typeFilter) return false;
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q)
      );
    });
  }, [contacts, search, globalSearch, typeFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (contact) => {
    setEditing(contact);
    setForm({
      name: contact.name || "",
      type: contact.type || "guard",
      phone: contact.phone || "",
      email: contact.email || "",
      receives_email: contact.receives_email ?? true,
      is_active: contact.is_active ?? true,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        receives_email: Boolean(form.receives_email),
        is_active: Boolean(form.is_active),
      };
      if (editing) {
        await apiRequest(`/api/contacts/${editing.id}`, {
          method: "PUT",
          body: payload,
        });
        onShowToast?.({
          type: "success",
          title: "Contacto actualizado",
          message: `${form.name} se actualizó correctamente.`,
        });
      } else {
        await apiRequest("/api/contacts", {
          method: "POST",
          body: payload,
        });
        onShowToast?.({
          type: "success",
          title: "Contacto agregado",
          message: `${form.name} fue añadido a la lista de emergencia.`,
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      onShowToast?.({
        type: "error",
        title: "Error al guardar contacto",
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (contact) => {
    if (!window.confirm(`¿Eliminar el contacto "${contact.name}"?`)) return;
    try {
      await apiRequest(`/api/contacts/${contact.id}`, { method: "DELETE" });
      onShowToast?.({
        type: "success",
        title: "Contacto eliminado",
        message: `${contact.name} fue eliminado.`,
      });
      await loadData();
    } catch (err) {
      onShowToast?.({
        type: "error",
        title: "No se pudo eliminar",
        message: err.message,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Contactos de emergencia
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Destinatarios de alertas automáticas y bitácora de envíos por correo.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Agregar contacto
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveSubTab("contacts")}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeSubTab === "contacts"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          Directorio ({contacts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("notifications")}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
            activeSubTab === "notifications"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          Historial de envíos ({notifications.length})
        </button>
      </div>

      {activeSubTab === "contacts" ? (
        <>
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar contacto, teléfono o correo..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Todos los tipos</option>
              {Object.entries(CONTACT_TYPES).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Cargando contactos...
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No hay contactos registrados con los filtros actuales.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredContacts.map((c) => {
                const tInfo = CONTACT_TYPES[c.type] || CONTACT_TYPES.other;
                return (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tInfo.cls}`}
                          >
                            {tInfo.label}
                          </span>
                          <h3 className="mt-2 text-base font-semibold text-slate-900">
                            {c.name}
                          </h3>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            c.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {c.is_active ? "Activo" : "Inactivo"}
                        </span>
                      </div>

                      <div className="mt-4 space-y-2 text-sm text-slate-600">
                        <div className="flex items-center gap-2">
                          <Phone className="h-4 w-4 text-slate-400" />
                          <span>{c.phone || "Sin teléfono"}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-slate-400" />
                          <span className="truncate">{c.email || "Sin correo"}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <Bell className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            {c.receives_email
                              ? "Recibe alertas por correo"
                              : "No recibe correos automáticos"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Incidente</th>
                  <th className="px-5 py-3">Destinatario</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="px-5 py-3">Fecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-slate-500">
                      No hay notificaciones registradas todavía.
                    </td>
                  </tr>
                ) : (
                  notifications.map((n) => (
                    <tr key={n.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        #{n.incident_id}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{n.recipient_email}</td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            n.status === "sent"
                              ? "bg-emerald-50 text-emerald-700"
                              : n.status === "failed"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {n.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {n.sent_at
                          ? new Date(n.sent_at).toLocaleString("es-EC")
                          : "Pendiente"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-semibold text-slate-900">
                {editing ? "Editar contacto" : "Nuevo contacto de emergencia"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nombre / Entidad
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ej. Central ECU 911 / Guardia Norte"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Tipo</label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                  {Object.entries(CONTACT_TYPES).map(([key, info]) => (
                    <option key={key} value={key}>
                      {info.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+593 99 000 0000"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Correo electrónico
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="alerta@institucion.edu"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.receives_email}
                    onChange={(e) => setForm({ ...form, receives_email: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Enviar notificaciones por correo ante incidentes
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Contacto activo
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? "Guardando..." : editing ? "Guardar cambios" : "Crear contacto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
