import { WebSocket, WebSocketServer } from 'ws';

// Development smoke fixture only. Every connection has its own short scenario.
const server = new WebSocketServer({ host: '127.0.0.1', port: 8766 });
const scenarios = new Set();
let stopping = false;

server.on('listening', () => console.log('QA telemetry ready: ws://127.0.0.1:8766 (synthetic data; automatic exit after 60 s)'));
server.on('error', error => {
  console.error(`QA telemetry server failed: ${error.message}`);
  shutdown(1);
});

server.on('connection', socket => {
  let seq = 0;
  const send = () => {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ v: 1, seq: seq++, batteryPct: 64, tiltDeg: 2.5, charging: false }));
  };
  send();
  const interval = setInterval(() => {
    send();
    if (seq >= 7) clearInterval(interval);
  }, 1000);
  const malformed = setTimeout(() => {
    if (socket.readyState === WebSocket.OPEN) socket.send('{malformed JSON');
  }, 2200);
  const close = setTimeout(() => socket.close(1000, 'QA scenario complete'), 7000);
  const cleanup = () => {
    clearInterval(interval);
    clearTimeout(malformed);
    clearTimeout(close);
    scenarios.delete(cleanup);
  };
  scenarios.add(cleanup);
  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  clearTimeout(expiry);
  for (const cleanup of scenarios) cleanup();
  for (const socket of server.clients) socket.terminate();
  server.close(() => { process.exitCode = code; });
}

const expiry = setTimeout(() => shutdown(), 60_000);
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
