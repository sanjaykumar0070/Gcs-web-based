import { useEffect, useMemo, useState } from 'react';
import { createGcsSocket } from '../services/ws';

export function useFleet() {
  const [connected, setConnected] = useState(false);
  const [logs, setLogs] = useState([]);
  const [fleetMap, setFleetMap] = useState({});

  useEffect(() => {
    const socket = createGcsSocket({
      onOpen: () => setConnected(true),
      onClose: () => setConnected(false),
      onMessage: (msg) => {
        if (msg.type === 'fleet:init') {
          const map = {};
          for (const drone of msg.payload) {
            map[drone.systemId] = drone;
          }
          setFleetMap(map);
        }
        if (msg.type === 'drone:update') {
          setFleetMap((prev) => ({ ...prev, [msg.payload.systemId]: msg.payload }));
        }
        if (msg.type === 'drone:removed') {
          setFleetMap((prev) => {
            const next = { ...prev };
            delete next[msg.payload.systemId];
            return next;
          });
        }
        if (msg.type === 'bridge:log') {
          setLogs((prev) => [msg.payload, ...prev].slice(0, 50));
        }
      }
    });

    return () => socket.close();
  }, []);

  const fleet = useMemo(
    () => Object.values(fleetMap).sort((a, b) => a.systemId - b.systemId),
    [fleetMap]
  );

  return { connected, fleet, logs };
}
