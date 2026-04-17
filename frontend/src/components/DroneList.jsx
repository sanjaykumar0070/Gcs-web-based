import React from 'react';

export default function DroneList({ fleet, selectedId, onSelect }) {
  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Fleet</h2>
        <span>{fleet.length} Drone(s)</span>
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
            </div>

            <div className="fleet-subtext">
              ID: {drone.systemId} · Mode: {drone.mode}
            </div>

            <div className="fleet-subtext">
              Source: {drone.source || 'N/A'}
            </div>
          </button>
        ))}

        {fleet.length === 0 && (
          <div className="empty">Waiting for telemetry…</div>
        )}
      </div>
    </div>
  );
}