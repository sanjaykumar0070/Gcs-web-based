import React from 'react';

function Stat({ label, value }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value ?? '-'}</div>
    </div>
  );
}

export default function TelemetryPanel({ selectedDrone }) {
  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Telemetry</h2>
        <span>{selectedDrone ? `System ${selectedDrone.systemId}` : 'No drone selected'}</span>
      </div>

      <div className="stats-grid">
        <Stat label="Battery" value={selectedDrone ? `${selectedDrone.battery ?? '-'}%` : '-'} />
        <Stat label="Altitude" value={selectedDrone ? `${selectedDrone.altitude ?? '-'} m` : '-'} />
        <Stat label="Speed" value={selectedDrone ? `${selectedDrone.speed ?? '-'} m/s` : '-'} />
        <Stat label="Signal" value={selectedDrone ? selectedDrone.signal ?? '-' : '-'} />
        <Stat label="GPS" value={selectedDrone?.position ? `${selectedDrone.position.lat}, ${selectedDrone.position.lng}` : '-'} />
        <Stat label="Satellites" value={selectedDrone ? selectedDrone.satellites ?? '-' : '-'} />
      </div>
    </div>
  );
}
