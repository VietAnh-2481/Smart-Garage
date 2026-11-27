// =====================================================================
// realtime.js — WebSocket đẩy dữ liệu tức thời cho website và app.
// Kết nối: ws://<IP>:3000/ws?token=<JWT>
// Tin gửi xuống: {type:"snapshot"|"state"|"event"|"health", data:{...}}
// =====================================================================
const { WebSocketServer } = require('ws');
const { verifyToken } = require('./auth');
const bridge = require('./mqttBridge');

function attachRealtime(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const token = new URL(req.url, 'http://x').searchParams.get('token');
    try {
      ws.user = verifyToken(token);
    } catch (_) {
      ws.close(4401, 'Unauthorized'); // token sai -> đóng ngay
      return;
    }
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    // Gửi ngay trạng thái hiện tại
    ws.send(JSON.stringify({ type: 'snapshot', data: { ...bridge.health(), state: bridge.live.state } }));
  });

  // Ping 20 giây/lần để dọn kết nối chết
  const timer = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 20000);
  wss.on('close', () => clearInterval(timer));

  bridge.setBroadcaster((msg) => {
    const text = JSON.stringify(msg);
    wss.clients.forEach((ws) => {
      if (ws.readyState === 1 && ws.user) ws.send(text);
    });
  });
  return wss;
}

module.exports = { attachRealtime };
