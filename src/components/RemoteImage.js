// =====================================================================
// RemoteImage.js — tải ảnh từ máy chủ THEO YÊU CẦU và nhớ lại trong phiên
//   Danh sách (hoàn cọc, báo bận, yêu cầu điều khiển) chỉ gửi đường dẫn "/…/image?v=…" thay vì cả ảnh base64,
//   vì danh sách được tải lại vài giây/lần -> gửi kèm ảnh làm cạn hạn mức truyền dữ liệu của database.
//   Mỗi đường dẫn (có số phiên bản) chỉ tải đúng 1 lần; ảnh đổi thì đường dẫn đổi theo.
//   Giá trị đã là "data:image/..." (ảnh vừa chọn trên máy) thì dùng thẳng.
// =====================================================================
import { useEffect, useState } from 'react';

const cache = new Map(); // đường dẫn -> chuỗi ảnh | Promise đang tải

const isPath = (p) => typeof p === 'string' && p.startsWith('/');

export function useRemoteImage(api, src) {
  const cached = isPath(src) ? cache.get(src) : src;
  const [uri, setUri] = useState(typeof cached === 'string' ? cached || null : null);
  useEffect(() => {
    if (!isPath(src)) { setUri(src || null); return undefined; }
    let live = true;
    let p = cache.get(src);
    if (typeof p === 'string') { setUri(p || null); return undefined; }
    if (!p && api) {
      p = api(src).then((r) => { const img = (r && r.image) || ''; cache.set(src, img); return img; })
        .catch((e) => { cache.delete(src); throw e; });
      cache.set(src, p);
    }
    if (p) p.then((img) => { if (live) setUri(img || null); }).catch(() => {});
    return () => { live = false; };
  }, [api, src]);
  return uri;
}
