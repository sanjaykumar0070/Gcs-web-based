import React from 'react';

export default function LogPanel({ logs, connected }) {
  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Bridge Logs</h2>
        <span className={`status-dot ${connected ? 'online' : 'offline'}`}>
          {connected ? 'Connected' : 'Disconnected'}
        </span>
      </div>
      <div className="log-list">
        {logs.map((log, idx) => (
          <div className="log-item" key={`${idx}-${log.message}`}>
            <strong>[{log.level}]</strong> {log.message}
          </div>
        ))}
        {logs.length === 0 && <div className="empty">No logs yet</div>}
      </div>
    </div>
  );
}
