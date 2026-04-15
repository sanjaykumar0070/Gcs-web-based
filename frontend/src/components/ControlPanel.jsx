import React, { useState } from 'react';
import { sendCommand } from '../services/ws';

const MODES = [
  { label: 'GUIDED', action: 'MODE:4' },
  { label: 'LOITER', action: 'MODE:5' },
  { label: 'RTL', action: 'MODE:6' },
  { label: 'LAND MODE', action: 'MODE:9' },
  { label: 'STABILIZE', action: 'MODE:0' },
  { label: 'ALT HOLD', action: 'MODE:2' },
];

export default function ControlPanel({ selectedDrone }) {
  const [altitude, setAltitude] = useState(10);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const isEnemy = selectedDrone?.identityStatus === 'enemy';
  const disabled = !selectedDrone || busy || isEnemy;

  const doAction = async (action) => {
    if (!selectedDrone) return;
    setBusy(true);
    setMessage('');
    try {
      await sendCommand(selectedDrone.systemId, action, altitude);
      setMessage(`${action} sent to drone ${selectedDrone.systemId}`);
    } catch (error) {
      setMessage(error.message || 'Command failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Drone Control</h2>
        <span>
          {selectedDrone
            ? `Selected: ${selectedDrone.name || `Drone ${selectedDrone.systemId}`}`
            : 'Select a drone'}
        </span>
      </div>

      {selectedDrone && (
        <div className="notice" style={{ marginBottom: '12px' }}>
          <strong>ID:</strong> {selectedDrone.systemId}{' '}
          <strong style={{ marginLeft: '12px' }}>Mode:</strong> {selectedDrone.mode || 'UNKNOWN'}{' '}
          <strong style={{ marginLeft: '12px' }}>Armed:</strong> {selectedDrone.armed ? 'Yes' : 'No'}
          {selectedDrone.identityStatus && (
            <>
              <strong style={{ marginLeft: '12px' }}>Type:</strong> {selectedDrone.identityStatus}
            </>
          )}
        </div>
      )}

      <div style={{ marginBottom: '14px' }}>
        <h3 style={{ marginBottom: '8px' }}>Flight Modes</h3>
        <div className="control-grid">
          {MODES.map((mode) => (
            <button
              key={mode.action}
              disabled={disabled}
              onClick={() => doAction(mode.action)}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: '14px' }}>
        <h3 style={{ marginBottom: '8px' }}>Basic Commands</h3>
        <div className="control-grid">
          <button disabled={disabled} onClick={() => doAction('ARM')}>ARM</button>
          <button disabled={disabled} onClick={() => doAction('DISARM')}>DISARM</button>
          <button disabled={disabled} onClick={() => doAction('LAND')}>LAND</button>
          <button disabled={disabled} onClick={() => doAction('RTH')}>RETURN HOME</button>
        </div>
      </div>

      <div className="takeoff-row">
        <label>
          Takeoff Altitude (m)
          <input
            type="number"
            min="1"
            max="120"
            value={altitude}
            onChange={(e) => setAltitude(Number(e.target.value))}
          />
        </label>
        <button disabled={disabled} onClick={() => doAction('TAKEOFF')}>
          TAKEOFF
        </button>
      </div>

      {isEnemy && (
        <div className="notice" style={{ color: 'red' }}>
          Controls disabled for enemy drone.
        </div>
      )}

      {message && <div className="notice">{message}</div>}
    </div>
  );
}