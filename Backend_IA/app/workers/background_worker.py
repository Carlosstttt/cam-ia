"""
Trabajador asíncrono en segundo plano para tareas pesadas o bloqueantes:
- Despacho de correos SMTP
- Generación de clips de video MP4 de evidencia
- Políticas de retención y limpieza de archivos
Evita bloquear las peticiones HTTP y los hilos de captura OpenCV.
"""
from concurrent.futures import ThreadPoolExecutor, Future
from typing import Callable, Any


class BackgroundWorker:
    def __init__(self, max_workers: int = 4):
        self._max_workers = max_workers
        self._executor: ThreadPoolExecutor | None = None

    def start(self):
        if self._executor is None:
            self._executor = ThreadPoolExecutor(
                max_workers=self._max_workers,
                thread_name_prefix="VigiaWorker",
            )

    def submit(self, fn: Callable[..., Any], *args, **kwargs) -> Future:
        if self._executor is None:
            self.start()
        return self._executor.submit(fn, *args, **kwargs)

    def shutdown(self, wait: bool = False):
        if self._executor is not None:
            self._executor.shutdown(wait=wait)
            self._executor = None


background_worker = BackgroundWorker()
