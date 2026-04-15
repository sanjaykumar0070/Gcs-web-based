import React from 'react';

export default function DroneList({ fleet, selectedId, onSelect }) {
  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Fleet</h2>
        <span>Friendly / Enemy</span>
      </div>

      <div className="fleet-list">
        {fleet.map((drone) => (
          <button
            key={drone.systemId}
            className={`fleet-item ${selectedId === drone.systemId ? 'selected' : ''}`}
            onClick={() => onSelect(drone.systemId)}
          >
            <div className="fleet-item-title-row">
              <strong>{drone.name}</strong>
              <span
                className={`pill ${drone.identityStatus === 'friendly' ? 'friendly' : 'enemy'}`}
              >
                {drone.identityStatus}
              </span>
            </div>
            <div className="fleet-subtext">ID: {drone.systemId} · Mode: {drone.mode}</div>
            <div className="fleet-subtext">Reason: {drone.identityReason}</div>
          </button>
        ))}
        {fleet.length === 0 && <div className="empty">Waiting for telemetry…</div>}
      </div>
    </div>
  );
}
