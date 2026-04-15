export function createGcsSocket({ onMessage, onOpen, onClose }) {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(`${protocol}://${window.location.host}/ws`);

  socket.addEventListener('open', () => onOpen?.());
  socket.addEventListener('close', () => onClose?.());
  socket.addEventListener('message', (event) => {
    try {
      const data = JSON.parse(event.data);
      onMessage?.(data);
    } catch (error) {
      console.error('WebSocket parse error', error);
    }
  });

  return socket;
}

export async function sendCommand(systemId, action, altitude) {
  const res = await fetch('/api/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ systemId, action, altitude })
  });
  if (!res.ok) {
    throw new Error('Failed to send command');
  }
  return res.json();
}
