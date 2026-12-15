import React, { useEffect, useState } from "react";
import { Sparkles, Upload, Film, Cpu, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { apiRequest } from "../api/client";

export default function AIDetectionPage({ onShowToast }) {
  const [status, setStatus] = useState(null);
  const [models, setModels] = useState([]);
  const [metrics, setMetrics] = useState(null);

  const [imageFile, setImageFile] = useState(null);
  const [analyzingImg, setAnalyzingImg] = useState(false);
  const [imgResult, setImgResult] = useState(null);

  const [videoFile, setVideoFile] = useState(null);
  const [videoPath, setVideoPath] = useState("tests/test_video.mp4");
  const [sampleRate, setSampleRate] = useState(5);
  const [analyzingVid, setAnalyzingVid] = useState(false);
  const [vidResult, setVidResult] = useState(null);

  useEffect(() => {
    Promise.all([
      apiRequest("/api/ai/status"),
      apiRequest("/api/ai/models"),
      apiRequest("/api/ai/metrics"),
    ])
      .then(([st, mods, met]) => {
        setStatus(st);
        setModels(mods || []);
        setMetrics(met);
      })
      .catch((err) => onShowToast(err.message, "error"));
  }, []);

  const handleAnalyzeImage = async (e) => {
    e.preventDefault();
    if (!imageFile) {
      onShowToast("Selecciona una imagen primero.", "error");
      return;
    }
    setAnalyzingImg(true);
    try {
      const formData = new FormData();
      formData.append("file", imageFile);
      const res = await apiRequest("/api/ai/analyze-image?include_annotated=true", {
        method: "POST",
        body: formData,
        isFormData: true,
      });
      setImgResult(res);
      onShowToast(`Imagen analizada (${res.num_personas} personas detectadas).`, "success");
    } catch (err) {
      onShowToast(err.message || "Error analizando imagen.", "error");
    } finally {
      setAnalyzingImg(false);
    }
  };

  const handleAnalyzeVideo = async (e) => {
    e.preventDefault();
    setAnalyzingVid(true);
    try {
      const formData = new FormData();
      if (videoFile) {
        formData.append("file", videoFile);
      } else if (videoPath.trim()) {
        formData.append("video_path", videoPath.trim());
      }
      formData.append("sample_rate", String(sampleRate));

      const res = await apiRequest("/api/ai/analyze-video", {
        method: "POST",
        body: formData,
        isFormData: true,
      });
      setVidResult(res);
      onShowToast(res.resumen || "Video procesado.", "success");
    } catch (err) {
      onShowToast(err.message || "Error analizando video.", "error");
    } finally {
      setAnalyzingVid(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold text-slate-900 tracking-tight">Detección IA</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Prueba modelos de visión por computadora (YOLOv8, MediaPipe Pose y detectores temporales).
        </p>
      </div>

      {/* Estado de Motores */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500 font-medium">Dispositivo / Motores</div>
            <div className="text-sm font-bold text-slate-900">
              {status ? `${status.device.toUpperCase()} · YOLO ${status.yolo_disponible ? "OK" : "OFF"} · MediaPipe ${status.mediapipe_disponible ? "OK" : "OFF"}` : "Cargando..."}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-medium">Cámaras con IA en vivo</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">
            {status?.camaras_con_analisis_activo?.length ?? 0} activas
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-xs text-slate-500 font-medium">Precisión operativa (revisados)</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">
            {metrics?.operational_precision !== null && metrics?.operational_precision !== undefined
              ? `${(metrics.operational_precision * 100).toFixed(1)}%`
              : "Sin incidentes evaluados aún"}
          </div>
        </div>
      </div>

      {/* Analizadores Imagen y Video */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Imagen */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Analizar Imagen</h2>
          </div>
          <form onSubmit={handleAnalyzeImage} className="space-y-3">
            <label className="block border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-xl p-4 text-center cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-slate-400 mx-auto mb-1" />
              <span className="text-xs text-slate-600 font-medium">
                {imageFile ? imageFile.name : "Haz clic para seleccionar imagen (.jpg, .png)"}
              </span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.bmp,.webp"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
            <button
              type="submit"
              disabled={analyzingImg}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {analyzingImg && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{analyzingImg ? "Analizando fotograma..." : "Ejecutar inferencia en imagen"}</span>
            </button>
          </form>

          {imgResult && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold">
                  Personas: {imgResult.num_personas}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold">
                  Latencia: {imgResult.latencia_ms} ms
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold">
                  Señales: {imgResult.senales_riesgo?.length || 0}
                </span>
              </div>

              {imgResult.imagen_anotada_b64 && (
                <img
                  src={`data:image/jpeg;base64,${imgResult.imagen_anotada_b64}`}
                  alt="Resultado anotado"
                  className="w-full rounded-xl border border-slate-200 max-h-72 object-contain bg-slate-950"
                />
              )}

              {imgResult.senales_riesgo?.length > 0 && (
                <div className="space-y-1.5">
                  {imgResult.senales_riesgo.map((s, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-amber-900">
                          {s.tipo} ({(s.confianza * 100).toFixed(0)}%) {s.es_heuristico ? "· Heurístico" : ""}
                        </div>
                        <div className="text-amber-800">{s.detalles}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Video MP4 */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Analizar Video MP4</h2>
          </div>
          <form onSubmit={handleAnalyzeVideo} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subir archivo MP4 (opcional)</label>
              <input
                type="file"
                accept=".mp4,.avi,.mov,.mkv"
                onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 file:font-semibold hover:file:bg-slate-200"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">O ruta en servidor</label>
                <input
                  type="text"
                  value={videoPath}
                  onChange={(e) => setVideoPath(e.target.value)}
                  disabled={Boolean(videoFile)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Muestreo (1/N)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={sampleRate}
                  onChange={(e) => setSampleRate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={analyzingVid}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-xl flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {analyzingVid && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{analyzingVid ? "Procesando video..." : "Analizar secuencia de video"}</span>
            </button>
          </form>

          {vidResult && (
            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-900">{vidResult.resumen}</div>
                <div className="text-slate-500 mt-1">
                  Archivo: {vidResult.archivo} · Máx. personas: {vidResult.max_personas_detectadas}
                </div>
              </div>
              {vidResult.incidentes_identificados?.length > 0 && (
                <div className="max-h-44 overflow-y-auto space-y-1.5">
                  {vidResult.incidentes_identificados.map((ev, idx) => (
                    <div key={idx} className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                      <span className="font-bold">[{ev.segundo}s] {ev.tipo}</span> · {ev.detalles}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Catálogo de Modelos */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900 mb-4">Catálogo de Detectores e Interfaces</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {models.map((m, idx) => (
            <div key={idx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-bold text-slate-900">{m.nombre}</span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                    m.estado === "OPERATIVO"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {m.estado}
                </span>
              </div>
              <div className="text-[11px] font-medium text-blue-700 mb-1">{m.tarea}</div>
              <p className="text-xs text-slate-600">{m.descripcion}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
