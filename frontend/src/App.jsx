import React, { useMemo, useState } from 'react';
import MapPanel from './components/MapPanel';
import ControlPanel from './components/ControlPanel';
import TelemetryPanel from './components/TelemetryPanel';
import DroneList from './components/DroneList';
import LogPanel from './components/LogPanel';
import VideoPanel from './components/VideoPanel';
import { useFleet } from './hooks/useFleet';

export default function App() {
  const { connected, fleet, logs } = useFleet();

  const [selectedId, setSelectedId] = useState(null);
  const [streamUrl, setStreamUrl] = useState('');
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [showFeed, setShowFeed] = useState(false);

  const selectedDrone = useMemo(
    () => fleet.find((d) => d.systemId === selectedId) || fleet[0] || null,
    [fleet, selectedId]
  );

  const startCameraFeed = async () => {
    if (!selectedDrone) {
      alert('Please select a drone first');
      return;
    }

    const rtspUrl = selectedDrone?.rtspUrl;
      
    if (!rtspUrl) {
      alert('RTSP URL not found for selected drone');
      return;
    }

    setLoadingFeed(true);

    try {
      const response = await fetch(
        `http://localhost:4000/api/start-stream/${selectedDrone.systemId}?rtspUrl=${encodeURIComponent(rtspUrl)}`
      );

      const data = await response.json();

      if (data.ok) {
        setStreamUrl(`${data.streamUrl}?t=${Date.now()}`);
        setShowFeed(true);
      } else {
        alert('Failed to start camera feed');
      }
    } catch (error) {
      console.error('Camera feed error:', error);
      alert('Unable to start stream');
    } finally {
      setLoadingFeed(false);
    }
  };

  const stopCameraFeed = () => {
    setShowFeed(false);
    setStreamUrl('');
  };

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
          <MapPanel
            fleet={fleet}
            selectedId={selectedDrone?.systemId}
            onSelect={setSelectedId}
          />
        </section>

        <aside className="layout-side">
          <DroneList
            fleet={fleet}
            selectedId={selectedDrone?.systemId}
            onSelect={setSelectedId}
          />

          <TelemetryPanel selectedDrone={selectedDrone} />

          {/* Camera Feed Controls */}
          <div className="panel">
            <div className="panel-header">
              <h2>Live Feed</h2>
            </div>

            <div style={{ display: 'flex', gap: '10px', marginBottom: '12px' }}>
              <button
                onClick={startCameraFeed}
                disabled={!selectedDrone || loadingFeed}
              >
                {loadingFeed ? 'Starting...' : 'Start Feed'}
              </button>

              <button
                onClick={stopCameraFeed}
                disabled={!showFeed}
              >
                Stop Feed
              </button>
            </div>

            {showFeed && streamUrl && (
              <VideoPanel streamUrl={streamUrl} />
            )}
          </div>

          <ControlPanel selectedDrone={selectedDrone} />
          <LogPanel logs={logs} connected={connected} />
        </aside>
      </main>
    </div>
  );
}