// =====================================================================
// realtimeService.js — Nhận dữ liệu tức thời từ backend qua WebSocket.
//   ws://<IP>:3000/ws?token=<JWT>
// Tự kết nối lại khi mất mạng: chờ 2s, 4s, 8s... tối đa 15s.
// =====================================================================

export class RealtimeService {
  constructor() {
    this.ws = null;
    this.url = '';
    this.retry = 0;
    this.timer = null;
    this.closedByUser = true;
    this.onMessage = () => {};
    this.onStatus = () => {};      // (connected:boolean, detail:string)
    this.onUnauthorized = () => {};
  }

  connect(baseUrl, token) {
    this.disconnect();
    this.url = baseUrl.replace(/^http/i, 'ws') + '/ws?token=' + encodeURIComponent(token);
    this.closedByUser = false;
    this.retry = 0;
    this.open();
  }

  open() {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.onStatus(true, '');
    };
    ws.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(e.data));
      } catch (_) {
        // bỏ qua tin không phải JSON
      }
    };
    // Một số nền tảng chỉ phát "error" mà không phát "close" khi bị từ chối kết nối,
    // nên xử lý ở cả hai sự kiện, mỗi kết nối chỉ xử lý một lần.
    let handled = false;
    const onLost = (code) => {
      if (handled || ws !== this.ws || this.closedByUser) return;
      handled = true;
      if (code === 4401) {
        this.onStatus(false, 'Phiên đăng nhập hết hạn');
        this.onUnauthorized();
        return;
      }
      const delay = Math.min(2000 * 2 ** this.retry, 15000);
      this.retry += 1;
      this.onStatus(false, `Mất kết nối backend · thử lại sau ${Math.round(delay / 1000)} giây (lần ${this.retry})`);
      this.timer = setTimeout(() => this.open(), delay);
    };
    ws.onclose = (e) => onLost(e.code);
    ws.onerror = () => onLost(0);
  }

  reconnectNow() {
    if (this.closedByUser || !this.url) return;
    if (this.ws && this.ws.readyState === 1) return;
    clearTimeout(this.timer);
    this.open();
  }

  disconnect() {
    this.closedByUser = true;
    clearTimeout(this.timer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch (_) {
        // bỏ qua
      }
    }
    this.ws = null;
  }
}
