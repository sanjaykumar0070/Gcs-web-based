export function createGcsSocket({ onMessage, onOpen, onClose }) {
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';

  let socket;
  let reconnectTimer;
  let manuallyClosed = false;

  const connect = () => {
    socket = new WebSocket(`${protocol}://localhost:4000/ws`);

    socket.addEventListener('open', () => {
      console.log('GCS WebSocket connected');
      onOpen?.();
    });

    socket.addEventListener('close', () => {
      console.log('GCS WebSocket disconnected');
      onClose?.();

      if (!manuallyClosed) {
        reconnectTimer = setTimeout(() => {
          console.log('Reconnecting WebSocket...');
          connect();
        }, 2000);
      }
    });

    socket.addEventListener('error', (error) => {
      console.error('WebSocket error:', error);
    });

    socket.addEventListener('message', (event) => {
      try {
        const data = JSON.parse(event.data);
        onMessage?.(data);
      } catch (error) {
        console.error('WebSocket parse error', error);
      }
    });
  };

  connect();

  return {
    close: () => {
      manuallyClosed = true;
      clearTimeout(reconnectTimer);
      socket?.close();
    }
  };
}

/* IMPORTANT: keep this export */
export async function sendCommand(systemId, action, altitude) {
  const res = await fetch('http://localhost:4000/api/command', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      systemId,
      action,
      altitude
    })
  });

  if (!res.ok) {
    throw new Error('Failed to send command');
  }

  return res.json();
}