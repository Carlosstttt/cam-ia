import { useEffect, useRef, useState } from "react";
import { getStoredToken, getWebSocketUrl } from "../api/client";

export function useAlertsWebSocket(enabled, onMessage) {
  const [wsConnected, setWsConnected] = useState(false);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;

  useEffect(() => {
    if (!enabled || !getStoredToken()) {
      setWsConnected(false);
      return;
    }

    let ws = null;
    let reconnectTimer = null;
    let pingTimer = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      try {
        ws = new WebSocket(getWebSocketUrl("/ws/alerts"));
        ws.onopen = () => {
          setWsConnected(true);
          pingTimer = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send("ping");
            }
          }, 25000);
        };
        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(evt.data);
            if (payload.event !== "pong" && onMessageRef.current) {
              onMessageRef.current(payload);
            }
          } catch {
            // ignore non-json
          }
        };
        ws.onclose = () => {
          setWsConnected(false);
          if (pingTimer) clearInterval(pingTimer);
          if (!unmounted) {
            reconnectTimer = setTimeout(connect, 4000);
          }
        };
        ws.onerror = () => {
          setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();

    return () => {
      unmounted = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [enabled]);

  return wsConnected;
}
