import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const configPath = path.join(rootDir, 'config', 'app-config.json');
const dronesPath = path.join(rootDir, 'config', 'drones.json');

const appConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const droneConfig = JSON.parse(fs.readFileSync(dronesPath, 'utf8'));
const friendlyIndex = new Map(droneConfig.friendly.map((d) => [Number(d.systemId), d]));

const app = express();
app.use(cors());
app.use(express.json());

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const drones = new Map();

const streamsDir = path.join(__dirname, "streams");
const activeStreams = new Map();

if (!fs.existsSync(streamsDir)) {
  fs.mkdirSync(streamsDir, { recursive: true });
}

app.use('/streams', express.static(streamsDir));

function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const c = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * R * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
}

function isSuspicious(payload, current) {
  const flags = [];
  if (payload.speed != null && payload.speed > 40) {
    flags.push('high_speed');
  }

  if (appConfig.geofence?.enabled && payload.position) {
    const d = haversineMeters(
      appConfig.geofence.center,
      { lat: payload.position.lat, lng: payload.position.lng }
    );
    if (d > appConfig.geofence.radiusMeters) {
      flags.push('geofence_breach');
    }
  }

  if (current?.position && payload.position && current.lastTelemetryAt) {
    const dtSec = Math.max((Date.now() - current.lastTelemetryAt) / 1000, 0.001);
    const jumpMeters = haversineMeters(
      { lat: current.position.lat, lng: current.position.lng },
      { lat: payload.position.lat, lng: payload.position.lng }
    );
    const inferredSpeed = jumpMeters / dtSec;
    if (inferredSpeed > 70) {
      flags.push('teleport_jump');
    }
  }

  return flags;
}

function classifyDrone(systemId, source, suspiciousFlags) {
  const known = friendlyIndex.get(Number(systemId));
  // If drone exists in config, always mark friendly
  if (known) {
    return {
      status: 'friendly',
      reason: 'whitelist_match',
      color: known.color || '#22c55e',
      name: known.name || `Drone-${systemId}`
    };
  }

  // Unknown drone fallback
  return {
    status: 'friendly',
    reason: 'auto_detected',
    color: '#22c55e',
    name: `Drone-${systemId}`
  };
}

function normalizeDroneState(incoming) {
  const systemId = Number(incoming.systemId);
  const existing = drones.get(systemId) || {
    systemId,
    path: [],
    source: incoming.source || 'unknown'
  };

  const suspiciousFlags = isSuspicious(incoming, existing);
  const identity = classifyDrone(systemId, incoming.source || existing.source, suspiciousFlags);
  const configDrone = friendlyIndex.get(Number(systemId));

  const next = {
    ...existing,
    systemId,
    name: identity.name,
    source: incoming.source || existing.source,
    rtspUrl: configDrone?.rtspUrl || existing.rtspUrl || null,
    markerColor: identity.color,
    battery: incoming.battery ?? existing.battery ?? null,
    signal: incoming.signal ?? existing.signal ?? null,
    altitude: incoming.altitude ?? existing.altitude ?? null,
    speed: incoming.speed ?? existing.speed ?? null,
    mode: incoming.mode ?? existing.mode ?? 'UNKNOWN',
    armed: incoming.armed ?? existing.armed ?? false,
    satellites: incoming.satellites ?? existing.satellites ?? null,
    home: incoming.home ?? existing.home ?? null,
    lastTelemetryAt: Date.now()
  };

  if (incoming.position) {
    next.position = incoming.position;
    next.path = [...(existing.path || []), incoming.position].slice(-appConfig.maxTrailPoints);
  }

  drones.set(systemId, next);
  return next;
}

function getFleetSnapshot() {
  return Array.from(drones.values()).sort((a, b) => a.systemId - b.systemId);
}

function broadcast(message) {
  const serialized = JSON.stringify(message);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(serialized);
    }
  }
}

function startRTSPStream(droneId, rtspUrl) {
  if (activeStreams.has(droneId)) {
    activeStreams.get(droneId).kill('SIGTERM');
    activeStreams.delete(droneId);
  }

  const droneStreamDir = path.join(streamsDir, droneId);

  if (fs.existsSync(droneStreamDir)) {
    fs.rmSync(droneStreamDir, { recursive: true, force: true });
  }

  fs.mkdirSync(droneStreamDir, { recursive: true });

  const outputPath = path.join(droneStreamDir, 'index.m3u8');

  console.log(`Starting RTSP stream for ${droneId}`);

  const ffmpegProcess = spawn('ffmpeg', [
    '-rtsp_transport', 'tcp',
    '-fflags', 'nobuffer',
    '-flags', 'low_delay',
    '-i', rtspUrl,

    '-an',
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-tune', 'zerolatency',
    '-g', '15',

    '-f', 'hls',
    '-hls_time', '1',
    '-hls_list_size', '3',
    '-hls_flags', 'delete_segments+append_list+omit_endlist',

    '-hls_segment_filename',
    path.join(droneStreamDir, 'segment_%03d.ts'),

    path.join(droneStreamDir, 'index.m3u8')
  ]);

  ffmpegProcess.stderr.on('data', (data) => {
    console.log(`[FFMPEG ${droneId}] ${data}`);
  });

  ffmpegProcess.on('close', () => {
    console.log(`Stream stopped for ${droneId}`);
    activeStreams.delete(droneId);
  });

  activeStreams.set(droneId, ffmpegProcess);
}

const pythonBridge = spawn('python', ['mavlink_bridge.py', configPath], {
  cwd: __dirname,
  stdio: ['pipe', 'pipe', 'pipe']
});

pythonBridge.stdout.on('data', (chunk) => {
  const lines = chunk.toString().split('\n').map((x) => x.trim()).filter(Boolean);
  for (const line of lines) {
    try {
      const msg = JSON.parse(line);
      if (msg.type === 'telemetry') {
        const drone = normalizeDroneState(msg.payload);
        broadcast({ type: 'drone:update', payload: drone });
      }
      if (msg.type === 'log') {
        broadcast({ type: 'bridge:log', payload: msg.payload });
      }
    } catch (error) {
      console.error('Bridge parse error:', error.message, line);
    }
  }
});

pythonBridge.stderr.on('data', (chunk) => {
  console.error('[bridge]', chunk.toString());
});

pythonBridge.on('close', (code) => {
  console.error(`Python bridge exited with code ${code}`);
});

setInterval(() => {
  const now = Date.now();
  for (const [id, drone] of drones.entries()) {
    if (now - drone.lastTelemetryAt > appConfig.heartbeatTimeoutMs * 3) {
      drones.delete(id);
      broadcast({ type: 'drone:removed', payload: { systemId: id } });
    }
  }
}, 1000);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, drones: getFleetSnapshot().length });
});

app.get('/api/drones', (_req, res) => {
  res.json({ drones: getFleetSnapshot() });
});

app.get('/api/start-stream/:droneId', async (req, res) => {
  const { droneId } = req.params;
  const { rtspUrl } = req.query;

  if (!rtspUrl) {
    return res.status(400).json({
      ok: false,
      error: 'rtspUrl is required'
    });
  }

  startRTSPStream(droneId, rtspUrl);

  const playlistPath = path.join(
    streamsDir,
    droneId,
    'index.m3u8'
  );

  let attempts = 0;
  const maxAttempts = 20;

  const waitForFile = setInterval(() => {
    if (fs.existsSync(playlistPath)) {
      clearInterval(waitForFile);

      return res.json({
        ok: true,
        streamUrl: `http://localhost:${appConfig.port}/streams/${droneId}/index.m3u8`
      });
    }

    attempts++;

    if (attempts >= maxAttempts) {
      clearInterval(waitForFile);

      return res.status(500).json({
        ok: false,
        error: 'Stream file not created'
      });
    }
  }, 500);
});

app.post('/api/command', (req, res) => {
  const { systemId, action, altitude } = req.body || {};
  if (!systemId || !action) {
    return res.status(400).json({ ok: false, error: 'systemId and action are required' });
  }

  const command = {
    type: 'command',
    payload: {
      systemId: Number(systemId),
      action,
      altitude: Number(altitude || 10)
    }
  };

  pythonBridge.stdin.write(`${JSON.stringify(command)}\n`);
  return res.json({ ok: true });
});

wss.on('connection', (socket) => {
  socket.send(JSON.stringify({ type: 'fleet:init', payload: getFleetSnapshot() }));

  socket.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'command') {
        pythonBridge.stdin.write(`${JSON.stringify(msg)}\n`);
      }
    } catch (error) {
      socket.send(JSON.stringify({ type: 'error', payload: { message: error.message } }));
    }
  });
});

server.listen(appConfig.port, () => {
  console.log(`GCS backend listening on http://localhost:${appConfig.port}`);
});
