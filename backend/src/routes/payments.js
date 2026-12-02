// /api/v1/payments/sepay — Webhook "có tiền vào tài khoản" từ SePay (sepay.vn)
//
// SePay theo dõi tài khoản ngân hàng của chủ bãi; mỗi giao dịch tiền VÀO sẽ gọi URL này với
//   Header: Authorization: Apikey <SEPAY_API_KEY>
//   Body  : { id, gateway, transactionDate, accountNumber, content, transferType: "in", transferAmount, referenceCode, ... }
// Backend tìm mã lượt gửi xe (SGxxxxxx) trong nội dung -> ghi nhận tiền -> xe đang chờ ở cổng thì mở cổng.
// Không thể giả mạo: chỉ SePay biết API key; mỗi giao dịch chỉ ghi nhận 1 lần (theo id).
const express = require('express');
const crypto = require('crypto');
const config = require('../config');
const { query } = require('../db');
const P = require('../parking');

const router = express.Router();

function keyOk(header) {
  if (!config.sepayApiKey || typeof header !== 'string') return false;
  const a = Buffer.from(header.replace(/^Apikey\s+/i, '').trim());
  const b = Buffer.from(config.sepayApiKey);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post('/sepay', async (req, res) => {
  if (!keyOk(req.get('Authorization'))) return res.status(401).json({ success: false, error: 'Sai API key' });
  const t = req.body || {};
  if (t.transferType !== 'in') return res.json({ success: true, ignored: 'not incoming' });
  const amount = Math.round(Number(t.transferAmount));
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ success: false, error: 'transferAmount không hợp lệ' });

  // Ngân hàng có thể đổi chữ hoa/thường, chèn ký tự -> chuẩn hoá trước khi tìm mã
  const text = `${t.content || ''} ${t.description || ''} ${t.code || ''}`.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = text.match(P.CODE_RE);
  const ref = 'sepay-' + (t.id ?? t.referenceCode ?? `${t.transactionDate}-${amount}`);
  // Khoản tiền không gắn được với lượt nào vẫn lưu vào lịch sử nhận tiền (session/reservation để trống)
  const saveUnmatched = () => query(
    `INSERT INTO payments (amount, method, ref, content, created_by) VALUES ($1, 'sepay', $2, $3, 'SePay') ON CONFLICT (ref) DO NOTHING`,
    [amount, ref, String(t.content || '').slice(0, 200)]);
  if (!m) {
    await saveUnmatched();
    await P.notice(null, 'warn', `Nhận ${P.fmtVnd(amount)} không rõ lượt gửi`, `Nội dung: "${String(t.content || '').slice(0, 120)}". Kiểm tra và xác nhận tay nếu cần.`);
    return res.json({ success: true, matched: false });
  }
  const [s] = await query(`SELECT * FROM parking_sessions WHERE code = $1`, [m[0]]);
  if (!s) {
    // Không phải lượt gửi xe -> có thể là TIỀN CỌC giữ chỗ
    const [r] = await query(`SELECT * FROM reservations WHERE deposit_code = $1`, [m[0]]);
    if (r) {
      const out = await P.applyDeposit(r, amount, 'sepay', ref, 'SePay', String(t.content || '').slice(0, 200));
      return res.json({ success: true, matched: true, deposit: true, ...out });
    }
  }
  if (!s || s.status === 'closed') {
    await saveUnmatched();
    await P.notice(null, 'warn', `Nhận ${P.fmtVnd(amount)} cho mã ${m[0]}`, 'Mã này không còn lượt gửi xe cần thanh toán. Kiểm tra để hoàn tiền nếu cần.');
    return res.json({ success: true, matched: false });
  }
  const r = await P.applyPayment(s, amount, 'sepay', ref, 'SePay', String(t.content || '').slice(0, 200));
  res.json({ success: true, matched: true, ...r });
});

module.exports = router;
