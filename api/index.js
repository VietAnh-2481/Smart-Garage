// =====================================================================
// api/index.js — Điểm vào serverless trên Vercel.
// Mọi request /api/... được vercel.json chuyển vào đây, rồi Express
// (backend/src/app.js) xử lý theo đường dẫn gốc /api/v1/...
// =====================================================================
module.exports = require('../backend/src/app');
