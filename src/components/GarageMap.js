// =====================================================================
// GarageMap.js — Bản đồ app điều khiển được (cần điều khiển, phóng to, ghim, vẽ tuyến đường)
//   Nguồn bản đồ:
//     - 'osm'    : MapLibre + OpenFreeMap "Liberty" (giống Google Maps, miễn phí) + lớp VỆ TINH (Esri)
//     - 'google' : Google Maps chính thức (khi admin nhập API key) — có bản đồ + vệ tinh của Google
//   Cùng 1 trang HTML cho web (iframe) và điện thoại (WebView); gửi lệnh qua postMessage.
//
//   map.current.send({ type: 'pan', dx, dy }) · { type: 'zoom', d } · { type: 'view', lat, lng, zoom }
//   { type: 'focus', lat, lng } · { type: 'garage'|'target', lat, lng, label } · { type: 'me', lat, lng }
//   { type: 'places', list:[{lat,lng,label,icon}], fit } · { type: 'route', coords } · { type: 'clearRoute' }
//   { type: 'style', style: 'map' | 'satellite' }
//   onError(msg) : Google không tải được (sai key, chưa bật thanh toán...) -> app chuyển về 'osm'
// =====================================================================
import React, { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Platform, View } from 'react-native';

const WebView = Platform.OS === 'web' ? null : require('react-native-webview').WebView;

// Phần dùng chung: nhận lệnh + báo về app
const BRIDGE = `
function onMsg(e){try{var d=typeof e.data==='string'?JSON.parse(e.data):e.data;if(d&&d.sgmap)handle(d.cmd);}catch(_){}}
window.addEventListener('message',onMsg); document.addEventListener('message',onMsg);
function post(m){m.sgmapOut=1;var s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else if(window.parent)window.parent.postMessage(s,'*');}
function esc(s){return String(s||'').replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
`;

const CSS = `
html,body,#m{margin:0;height:100%;background:#eef0f3;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif}
.maplibregl-ctrl-attrib{font-size:9px;opacity:.8}
.mk{display:flex;flex-direction:column;align-items:center}
.lbl{background:#0E1A2E;color:#fff;border-radius:8px;padding:3px 8px;font-weight:700;font-size:11px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.25);margin-bottom:4px;max-width:180px;overflow:hidden;text-overflow:ellipsis}
.pin{display:flex;align-items:center;justify-content:center;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 3px 8px rgba(0,0,0,.35);border:2px solid #fff}
.pin span{transform:rotate(45deg);font-weight:900}
.me{width:16px;height:16px;border-radius:50%;background:#2F7BF6;border:3px solid #fff;box-shadow:0 0 0 7px rgba(47,123,246,.22),0 2px 6px rgba(0,0,0,.3)}
.place{position:relative;width:30px;height:30px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 2px 6px rgba(0,0,0,.3);border:2px solid #16305A}
.place .tip{display:none;position:absolute;bottom:36px;background:#0E1A2E;color:#fff;border-radius:8px;padding:3px 8px;font-size:11px;font-weight:700;white-space:nowrap}
.place:hover .tip{display:block}
`;

// ---------------- OpenFreeMap (MapLibre) + vệ tinh Esri ----------------
function osmHtml(c) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css"><style>${CSS}</style></head>
<body><div id="m"></div><script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script><script>${BRIDGE}
var map=new maplibregl.Map({container:'m',style:'https://tiles.openfreemap.org/styles/liberty',center:[${c.lng},${c.lat}],zoom:16,
  attributionControl:{compact:true},dragRotate:false,pitchWithRotate:false,keyboard:false,fadeDuration:0});
map.touchZoomRotate.disableRotation();
map.on('click',function(e){post({type:'click',lat:e.lngLat.lat,lng:e.lngLat.lng});});
var origin=null,garage=null,me=null,target=null,places=[],loaded=false,pending=[];
function el(h){var d=document.createElement('div');d.innerHTML=h;return d.firstChild;}
function pinHtml(bg,fg,txt,size,label){return '<div class="mk">'+(label?'<div class="lbl">'+label+'</div>':'')+'<div class="pin" style="width:'+size+'px;height:'+size+'px;background:'+bg+'"><span style="color:'+fg+';font-size:'+Math.round(size*.45)+'px">'+txt+'</span></div></div>';}
function put(old,lng,lat,h,anchor){if(old)old.remove();return new maplibregl.Marker({element:el(h),anchor:anchor||'bottom'}).setLngLat([lng,lat]).addTo(map);}
function routeData(cs){return {type:'Feature',geometry:{type:'LineString',coordinates:(cs||[]).map(function(p){return [p[1],p[0]];})}};}
function handle(c){
  if(!c||!c.type)return;
  if(!loaded&&(c.type==='route'||c.type==='clearRoute'||c.type==='style')){pending.push(c);return;}
  switch(c.type){
    case 'pan': map.panBy([c.dx,c.dy],{duration:0}); break;
    case 'zoom': map.zoomTo(map.getZoom()+c.d,{duration:250}); break;
    case 'view': map.jumpTo({center:[c.lng,c.lat],zoom:c.zoom||map.getZoom()}); break;
    case 'focus': map.flyTo({center:[c.lng,c.lat],zoom:Math.max(map.getZoom(),17),duration:700}); break;
    case 'garage': garage=put(garage,c.lng,c.lat,pinHtml('#0E1A2E','#D9BC7E','P',36,esc(c.label))); break;
    case 'me': me=put(me,c.lng,c.lat,'<div class="me"></div>','center'); break;
    case 'target': target=put(target,c.lng,c.lat,pinHtml('#C7363F','#fff','•',30,esc(c.label))); break;
    case 'clearTarget': if(target){target.remove();target=null;} break;
    case 'origin': origin=put(origin,c.lng,c.lat,pinHtml('#16305A','#fff','A',30,esc(c.label))); break;
    case 'clearOrigin': if(origin){origin.remove();origin=null;} break;
    case 'places':
      places.forEach(function(m){m.remove();}); places=[];
      (c.list||[]).forEach(function(p){places.push(put(null,p.lng,p.lat,'<div class="place">'+(p.icon||'•')+'<div class="tip">'+esc(p.label)+'</div></div>','center'));});
      if(c.fit&&c.list&&c.list.length){var b=new maplibregl.LngLatBounds();c.list.forEach(function(p){b.extend([p.lng,p.lat]);});if(garage)b.extend(garage.getLngLat());map.fitBounds(b,{padding:40,maxZoom:17,duration:600});}
      break;
    case 'route':
      map.getSource('route').setData(routeData(c.coords));
      var rb=new maplibregl.LngLatBounds();(c.coords||[]).forEach(function(p){rb.extend([p[1],p[0]]);});
      if(c.coords&&c.coords.length)map.fitBounds(rb,{padding:44,duration:700}); break;
    case 'clearRoute': map.getSource('route').setData(routeData([])); break;
    case 'style': map.setLayoutProperty('sat','visibility',c.style==='satellite'?'visible':'none'); break;
  }
}
window.handle=handle;
map.on('load',function(){
  // Lớp ảnh VỆ TINH nằm dưới chữ (tên đường vẫn hiện) -> kiểu "vệ tinh + nhãn"
  var firstSymbol=(map.getStyle().layers.find(function(l){return l.type==='symbol';})||{}).id;
  map.addSource('sat',{type:'raster',tileSize:256,maxzoom:19,attribution:'Ảnh vệ tinh © Esri, Maxar, Earthstar Geographics',
    tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}']});
  map.addLayer({id:'sat',type:'raster',source:'sat',layout:{visibility:'none'}},firstSymbol);
  map.addSource('route',{type:'geojson',data:routeData([])});
  map.addLayer({id:'route-casing',type:'line',source:'route',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#ffffff','line-width':10}});
  map.addLayer({id:'route-line',type:'line',source:'route',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#1A73E8','line-width':6}});
  loaded=true; pending.forEach(handle); pending=[];
});
post({type:'ready'});
</script></body></html>`;
}

// ---------------- Google Maps (cần API key) ----------------
function googleHtml(c, key) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>${CSS}</style></head>
<body><div id="m"></div><script>${BRIDGE}
var G=null,origin=null,garage=null,me=null,target=null,places=[],route=null,casing=null,queue=[];
window.gm_authFailure=function(){post({type:'error',msg:'Google Maps từ chối API key (kiểm tra key, giới hạn tên miền và đã bật thanh toán)'});};
function svgPin(bg,fg,txt){var s='<svg xmlns="http://www.w3.org/2000/svg" width="36" height="46" viewBox="0 0 36 46"><path d="M18 45C18 45 3 28 3 17a15 15 0 0 1 30 0c0 11-15 28-15 28z" fill="'+bg+'" stroke="#fff" stroke-width="3"/><text x="18" y="23" font-family="Arial" font-size="16" font-weight="900" fill="'+fg+'" text-anchor="middle">'+txt+'</text></svg>';
  return {url:'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(s),scaledSize:new google.maps.Size(36,46),anchor:new google.maps.Point(18,45)};}
function mk(old,lat,lng,icon,title){if(old)old.setMap(null);return new google.maps.Marker({position:{lat:lat,lng:lng},map:G,icon:icon,title:title||''});}
function handle(c){
  if(!c||!c.type)return;
  if(!G){queue.push(c);return;}
  switch(c.type){
    case 'pan': G.panBy(c.dx,c.dy); break;
    case 'zoom': G.setZoom(G.getZoom()+c.d); break;
    case 'view': G.setCenter({lat:c.lat,lng:c.lng}); if(c.zoom)G.setZoom(c.zoom); break;
    case 'focus': G.panTo({lat:c.lat,lng:c.lng}); if(G.getZoom()<17)G.setZoom(17); break;
    case 'garage': garage=mk(garage,c.lat,c.lng,svgPin('#0E1A2E','#D9BC7E','P'),c.label); break;
    case 'target': target=mk(target,c.lat,c.lng,svgPin('#C7363F','#ffffff','•'),c.label); break;
    case 'clearTarget': if(target){target.setMap(null);target=null;} break;
    case 'origin': origin=mk(origin,c.lat,c.lng,svgPin('#16305A','#ffffff','A'),c.label); break;
    case 'clearOrigin': if(origin){origin.setMap(null);origin=null;} break;
    case 'me': me=mk(me,c.lat,c.lng,{path:google.maps.SymbolPath.CIRCLE,scale:7,fillColor:'#2F7BF6',fillOpacity:1,strokeColor:'#ffffff',strokeWeight:3},'Vị trí của tôi'); break;
    case 'places':
      places.forEach(function(m){m.setMap(null);}); places=[];
      (c.list||[]).forEach(function(p){places.push(mk(null,p.lat,p.lng,{path:google.maps.SymbolPath.CIRCLE,scale:8,fillColor:'#ffffff',fillOpacity:1,strokeColor:'#16305A',strokeWeight:3},p.label));});
      if(c.fit&&c.list&&c.list.length){var b=new google.maps.LatLngBounds();c.list.forEach(function(p){b.extend({lat:p.lat,lng:p.lng});});if(garage)b.extend(garage.getPosition());G.fitBounds(b,40);}
      break;
    case 'route':
      if(route)route.setMap(null); if(casing)casing.setMap(null);
      var path=(c.coords||[]).map(function(p){return {lat:p[0],lng:p[1]};});
      casing=new google.maps.Polyline({path:path,map:G,strokeColor:'#ffffff',strokeWeight:10,strokeOpacity:1});
      route=new google.maps.Polyline({path:path,map:G,strokeColor:'#1A73E8',strokeWeight:6,strokeOpacity:1});
      var rb=new google.maps.LatLngBounds();path.forEach(function(p){rb.extend(p);}); if(path.length)G.fitBounds(rb,44); break;
    case 'clearRoute': if(route)route.setMap(null); if(casing)casing.setMap(null); route=casing=null; break;
    case 'style': G.setMapTypeId(c.style==='satellite'?'hybrid':'roadmap'); break;
  }
}
window.handle=handle;
window.initG=function(){
  G=new google.maps.Map(document.getElementById('m'),{center:{lat:${c.lat},lng:${c.lng}},zoom:16,disableDefaultUI:true,
    gestureHandling:'greedy',keyboardShortcuts:false,clickableIcons:false,mapTypeId:'roadmap'});
  G.addListener('click',function(e){post({type:'click',lat:e.latLng.lat(),lng:e.latLng.lng()});});
  var q=queue;queue=[];q.forEach(handle);
};
var s=document.createElement('script');
s.src='https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&callback=initG&language=vi&region=VN&loading=async';
s.onerror=function(){post({type:'error',msg:'Không tải được Google Maps'});};
document.head.appendChild(s);
post({type:'ready'});
</script></body></html>`;
}

// onTap(lat, lng): người dùng chạm vào bản đồ (dùng để chọn điểm đi / điểm đến)
const GarageMap = forwardRef(function GarageMap({ center, style, provider = 'osm', googleKey, onError, onTap }, ref) {
  const frame = useRef(null);
  const ready = useRef(false);
  const queue = useRef([]);
  const errRef = useRef(onError);
  errRef.current = onError;
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const html = useRef(provider === 'google' && googleKey ? googleHtml(center, googleKey) : osmHtml(center)).current;
  // Web: nạp trang bản đồ qua blob URL (cùng origin với app). Không dùng srcdoc vì srcdoc có origin "null"
  // -> MapLibre không tạo được web worker để dựng bản đồ, Google cũng không nhận đúng tên miền của key.
  const blobUrl = useRef(Platform.OS === 'web' ? URL.createObjectURL(new Blob([html], { type: 'text/html' })) : null).current;
  useEffect(() => () => { if (blobUrl) URL.revokeObjectURL(blobUrl); }, [blobUrl]);

  const deliver = (cmd) => {
    if (Platform.OS === 'web') frame.current?.contentWindow?.postMessage(JSON.stringify({ sgmap: 1, cmd }), '*');
    else frame.current?.injectJavaScript(`window.handle && window.handle(${JSON.stringify(cmd)}); true;`);
  };
  const onReady = () => {
    ready.current = true;
    const q = queue.current; queue.current = [];
    q.forEach(deliver);
  };
  const onMsgData = (d) => {
    if (d.type === 'ready') onReady();
    else if (d.type === 'error') errRef.current?.(d.msg);
    else if (d.type === 'click') tapRef.current?.(d.lat, d.lng);
  };
  useImperativeHandle(ref, () => ({
    send(cmd) { if (ready.current) deliver(cmd); else queue.current.push(cmd); },
  }), []);

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onMsg = (e) => {
      if (e.source !== frame.current?.contentWindow) return;
      try { const d = JSON.parse(e.data); if (d.sgmapOut) onMsgData(d); } catch { /* bỏ qua */ }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#e9ecef' }, style]}>
      {Platform.OS === 'web'
        ? createElement('iframe', { ref: frame, src: blobUrl, title: 'Bản đồ', tabIndex: -1, style: { width: '100%', height: '100%', border: 0, display: 'block' } })
        : (
          <WebView
            ref={frame}
            source={{ html, baseUrl: 'https://smart-garage-app.vercel.app' }}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            style={{ flex: 1, backgroundColor: '#e9ecef' }}
            onMessage={(e) => { try { onMsgData(JSON.parse(e.nativeEvent.data)); } catch { /* bỏ qua */ } }}
          />
        )}
    </View>
  );
});

export default GarageMap;
