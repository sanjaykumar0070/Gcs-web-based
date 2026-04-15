import React from 'react';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, CircleMarker } from 'react-leaflet';
import L from 'leaflet';

function coloredIcon(color = '#22c55e') {
  return L.divIcon({
    className: 'drone-div-icon',
    html: `<div style="background:${color};width:16px;height:16px;border-radius:999px;border:2px solid white;box-shadow:0 0 0 2px rgba(0,0,0,0.2)"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8]
  });
}

export default function MapPanel({ fleet, selectedId, onSelect }) {
  const first = fleet.find((d) => d.position) || { position: { lat: 17.4849, lng: 78.4138 } };

  return (
    <div className="panel map-panel">
      <div className="panel-header">
        <h2>Live Map</h2>
        <span>{fleet.length} drone(s)</span>
      </div>
      <MapContainer center={[first.position.lat, first.position.lng]} zoom={13} className="map-root">
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {fleet.map((drone) => {
          if (!drone.position) return null;
          const selected = selectedId === drone.systemId;
          return (
            <React.Fragment key={drone.systemId}>
              <Marker
                position={[drone.position.lat, drone.position.lng]}
                icon={coloredIcon(drone.markerColor)}
                eventHandlers={{ click: () => onSelect(drone.systemId) }}
              >
                <Tooltip>
                  <div>
                    <strong>{drone.name}</strong>
                    <div>ID: {drone.systemId}</div>
                    <div>Status: {drone.identityStatus}</div>
                    <div>Alt: {drone.altitude ?? '-'} m</div>
                  </div>
                </Tooltip>
              </Marker>

              {drone.home && (
                <CircleMarker
                  center={[drone.home.lat, drone.home.lng]}
                  radius={6}
                  pathOptions={{ color: '#f59e0b' }}
                />
              )}

              {Array.isArray(drone.path) && drone.path.length > 1 && (
                <Polyline
                  positions={drone.path.map((p) => [p.lat, p.lng])}
                  pathOptions={{ color: selected ? '#111827' : drone.markerColor, weight: selected ? 4 : 2 }}
                />
              )}
            </React.Fragment>
          );
        })}
      </MapContainer>
    </div>
  );
}
