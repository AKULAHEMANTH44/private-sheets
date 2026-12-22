import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Resolve Python backend engine path (zero external deps, zero API keys)
function resolvePythonEnginePath(): string {
  const fromRoot = path.resolve(process.cwd(), 'backend', 'app.py');
  if (fs.existsSync(fromRoot)) return fromRoot;
  return path.resolve(__dirname, '..', 'backend', 'app.py');
}

function runPythonAssist(payload: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve) => {
    const scriptPath = resolvePythonEnginePath();
    const child = spawn('python3', [scriptPath, '--assist-json'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      resolve({ status: 504, body: { error: 'Python backend timed out while generating response.' } });
    }, 5000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({
        status: 500,
        body: { error: 'Python 3 runtime was not found on this host.' },
      });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(stdout) as Record<string, unknown>;
        if (code === 0) {
          resolve({ status: 200, body: parsed });
        } else if (code === 2) {
          resolve({ status: 400, body: parsed });
        } else {
          resolve({ status: 500, body: parsed });
        }
      } catch {
        console.error('Python assist error:', stderr || stdout);
        resolve({ status: 500, body: { error: 'Unable to parse Python backend response.' } });
      }
    });

    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

interface ClientMeta {
  ws: WebSocket;
  clientId: string;
  deviceLabel: string;
  roomId: string | null;
  isAlive: boolean;
}

const rooms = new Map<string, Set<ClientMeta>>();

function broadcastToRoom(roomId: string, payload: unknown, exclude?: WebSocket) {
  const clients = rooms.get(roomId);
  if (!clients) return;
  const raw = JSON.stringify(payload);
  for (const client of clients) {
    if (client.ws !== exclude && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function broadcastPresence(roomId: string) {
  const clients = rooms.get(roomId);
  if (!clients) return;
  const devices = Array.from(clients).map((c) => ({
    clientId: c.clientId,
    label: c.deviceLabel,
  }));
  broadcastToRoom(roomId, {
    type: 'presence:update',
    roomId,
    count: devices.length,
    devices,
    serverTime: new Date().toISOString(),
  });
}

function leaveRoom(client: ClientMeta) {
  if (!client.roomId) return;
  const oldRoom = client.roomId;
  const set = rooms.get(oldRoom);
  if (set) {
    set.delete(client);
    if (set.size === 0) {
      rooms.delete(oldRoom);
    } else {
      broadcastPresence(oldRoom);
    }
  }
  client.roomId = null;
}

function sanitizeRoomId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(cleaned)) return null;
  return cleaned;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ai/status', (_req, res) => {
    res.json({
      available: true,
      mode: 'python-local',
      requiresApiKey: false,
    });
  });

  app.post('/api/ai/assist', async (req, res) => {
    const result = await runPythonAssist({
      mode: req.body?.mode,
      question: req.body?.question,
      context: req.body?.context,
    });
    res.status(result.status).json(result.body);
  });

  const server = http.createServer(app);

  // Real-time multi-device WebSocket synchronization (isolated strictly to /ws)
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = req.url ? new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname : '';
    if (pathname !== '/ws') {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    const client: ClientMeta = {
      ws,
      clientId: '',
      deviceLabel: 'Kiosk',
      roomId: null,
      isAlive: true,
    };

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'join') {
        const roomId = sanitizeRoomId(msg.roomId);
        if (!roomId) return;
        leaveRoom(client);
        client.clientId = sanitizeText(msg.clientId, 64) || `kiosk-${Math.random().toString(36).slice(2, 8)}`;
        client.deviceLabel = sanitizeText(msg.deviceLabel, 40) || 'Kiosk';
        client.roomId = roomId;

        if (!rooms.has(roomId)) {
          rooms.set(roomId, new Set());
        }
        rooms.get(roomId)!.add(client);

        ws.send(
          JSON.stringify({
            type: 'joined',
            roomId,
            clientId: client.clientId,
            count: rooms.get(roomId)!.size,
          })
        );
        broadcastPresence(roomId);
        return;
      }

      if (type === 'leave') {
        leaveRoom(client);
        return;
      }

      if (!client.roomId) return;

      if (type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }

      if (
        type === 'attendee:updated' ||
        type === 'attendee:added' ||
        type === 'attendee:deleted' ||
        type === 'roster:synced'
      ) {
        broadcastToRoom(
          client.roomId,
          {
            type,
            roomId: client.roomId,
            senderId: client.clientId,
            senderLabel: client.deviceLabel,
            eventId: sanitizeText(msg.eventId, 64),
            summary: sanitizeText(msg.summary, 140),
            attendeeName: sanitizeText(msg.attendeeName, 80),
            attendee: msg.attendee,
            rowIndex: typeof msg.rowIndex === 'number' ? msg.rowIndex : undefined,
            updatedAt: new Date().toISOString(),
          },
          ws
        );
      }
    });

    ws.on('close', () => {
      leaveRoom(client);
    });

    ws.on('error', () => {
      leaveRoom(client);
    });
  });

  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((socket) => {
      let found: ClientMeta | undefined;
      for (const set of rooms.values()) {
        for (const c of set) {
          if (c.ws === socket) {
            found = c;
            break;
          }
        }
        if (found) break;
      }
      if (found) {
        if (!found.isAlive) {
          leaveRoom(found);
          socket.terminate();
          return;
        }
        found.isAlive = false;
      }
      socket.ping();
    });
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname);
    const publicDir = fs.existsSync(path.join(distPath, 'index.html'))
      ? distPath
      : path.resolve(process.cwd(), 'dist');

    app.use(express.static(publicDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Private Sheets server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
