import { useCallback, useEffect, useRef, useState } from 'react';
import { Attendee, PresenceDevice } from '../types';

export type SyncStatus = 'disconnected' | 'connecting' | 'live' | 'reconnecting';

export interface SyncEventMessage {
  type: 'attendee:updated' | 'attendee:added' | 'attendee:deleted' | 'roster:synced';
  roomId: string;
  senderId?: string;
  senderLabel?: string;
  eventId?: string;
  summary?: string;
  attendeeName?: string;
  attendee?: Attendee;
  rowIndex?: number;
  updatedAt?: string;
}

interface UseRealtimeSyncOptions {
  roomId: string | null;
  deviceLabel: string;
  onRemoteEvent: (msg: SyncEventMessage) => void;
}

function getClientId(): string {
  const key = 'gatebook:client-id';
  try {
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = `k-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `k-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function useRealtimeSync({ roomId, deviceLabel, onRemoteEvent }: UseRealtimeSyncOptions) {
  const [status, setStatus] = useState<SyncStatus>('disconnected');
  const [devices, setDevices] = useState<PresenceDevice[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const clientIdRef = useRef<string>(getClientId());
  const seenEventsRef = useRef<Set<string>>(new Set());
  const onRemoteEventRef = useRef(onRemoteEvent);
  const retryAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const manualCloseRef = useRef(false);

  onRemoteEventRef.current = onRemoteEvent;

  useEffect(() => {
    if (!roomId) {
      setStatus('disconnected');
      setDevices([]);
      return;
    }

    manualCloseRef.current = false;

    const connect = () => {
      if (manualCloseRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;

      setStatus(retryAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        retryAttemptRef.current = 0;
        setStatus('live');
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId,
            clientId: clientIdRef.current,
            deviceLabel,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'presence:update' && Array.isArray(msg.devices)) {
          setDevices(msg.devices as PresenceDevice[]);
          return;
        }

        if (
          msg.type === 'attendee:updated' ||
          msg.type === 'attendee:added' ||
          msg.type === 'attendee:deleted' ||
          msg.type === 'roster:synced'
        ) {
          if (msg.senderId === clientIdRef.current) return;
          const eventId = typeof msg.eventId === 'string' ? msg.eventId : '';
          if (eventId && seenEventsRef.current.has(eventId)) return;
          if (eventId) {
            seenEventsRef.current.add(eventId);
            if (seenEventsRef.current.size > 200) {
              const first = seenEventsRef.current.values().next().value;
              if (first) seenEventsRef.current.delete(first);
            }
          }
          onRemoteEventRef.current(msg as unknown as SyncEventMessage);
        }
      };

      ws.onclose = () => {
        if (manualCloseRef.current) {
          setStatus('disconnected');
          return;
        }
        setStatus('reconnecting');
        const delay = Math.min(1000 * Math.pow(1.6, retryAttemptRef.current), 15000);
        retryAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      manualCloseRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'leave' }));
        }
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [roomId, deviceLabel]);

  const broadcast = useCallback(
    (payload: Omit<SyncEventMessage, 'roomId' | 'senderId' | 'eventId'>) => {
      if (!roomId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      const eventId = `${clientIdRef.current}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      seenEventsRef.current.add(eventId);
      wsRef.current.send(
        JSON.stringify({
          ...payload,
          roomId,
          senderId: clientIdRef.current,
          eventId,
        })
      );
    },
    [roomId]
  );

  return {
    status,
    devices,
    deviceCount: Math.max(devices.length, roomId && status === 'live' ? 1 : 0),
    broadcast,
  };
}
