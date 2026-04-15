import React, { useMemo, useState } from 'react';
import MapPanel from './components/MapPanel';
import ControlPanel from './components/ControlPanel';
import TelemetryPanel from './components/TelemetryPanel';
import DroneList from './components/DroneList';
import LogPanel from './components/LogPanel';
import { useFleet } from './hooks/useFleet';

export default function App() {
  const { connected, fleet, logs } = useFleet();
  const [selectedId, setSelectedId] = useState(null);

  const selectedDrone = useMemo(
    () => fleet.find((d) => d.systemId === selectedId) || fleet[0] || null,
    [fleet, selectedId]
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>HawkEye Control</h1>
          <p>MAVLink monitoring and control</p>
        </div>
        <div className={`connection-chip ${connected ? 'online' : 'offline'}`}>
          {connected ? 'Live' : 'Offline'}
        </div>
      </header>

      <main className="layout-grid">
        <section className="layout-main">
          <MapPanel fleet={fleet} selectedId={selectedDrone?.systemId} onSelect={setSelectedId} />
        </section>

        <aside className="layout-side">
          <DroneList fleet={fleet} selectedId={selectedDrone?.systemId} onSelect={setSelectedId} />
          <TelemetryPanel selectedDrone={selectedDrone} />
          <ControlPanel selectedDrone={selectedDrone} />
          <LogPanel logs={logs} connected={connected} />
        </aside>
      </main>
    </div>
  );
}
