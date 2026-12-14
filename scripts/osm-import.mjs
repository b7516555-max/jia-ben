// OSM 定時匯入：Overpass 抓餐廳 -> 去重 -> data/osm-pending.json（待審核）
// 用法: node scripts/osm-import.mjs [--bbox=s,w,n,e] [--limit=500] [--out=data/osm-pending.json]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

export const DEFAULT_BBOX = '22.55,120.25,22.75,120.45'; // 高雄市區
export function normalizeName(s){return String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');}
export function distanceM(a,b){const R=6371000,dLa=(b.lat-a.lat)*Math.PI/180,dLo=(b.lng-a.lng)*Math.PI/180;const x=Math.sin(dLa/2)**2+Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(x));}
export function toRecord(el){
  const t=el.tags||{}; const lat=el.lat??el.center?.lat, lng=el.lon??el.center?.lon;
  if(!t.name||!Number.isFinite(lat)||!Number.isFinite(lng)) return null;
  const addr=[t['addr:city'],t['addr:district'],t['addr:street'],t['addr:housenumber']].filter(Boolean).join('')||t['addr:full']||'';
  return {osmId:`${el.type}/${el.id}`,name:t.name,normalizedName:normalizeName(t.name),address:addr,
    location:{lat,lng},categories:[t.amenity||t.shop||'restaurant'].filter(Boolean),
    openingHours:t.opening_hours||'',phone:t.phone||t['contact:phone']||'',website:t.website||t['contact:website']||'',
    source:'overpass',status:'needs_review',needsReview:true,
    mapLink:`https://www.openstreetmap.org/${el.type}/${el.id}`};
}
// 去重：osmId 相同或同名且距離<80m 視為既有；既有只產出更新欄位，不覆蓋照片/評論/評分
export function dedupe(incoming,existing){
  const fresh=[],updates=[];
  for(const r of incoming){
    const hit=existing.find(e=>e.osmId===r.osmId||(normalizeName(e.name)===r.normalizedName&&e.location&&distanceM(e.location,r.location)<80));
    if(!hit) fresh.push(r);
    else {const u={osmId:r.osmId};let changed=false;
      for(const k of ['openingHours','phone','website','address']) if(r[k]&&r[k]!==hit[k]){u[k]=r[k];changed=true;}
      if(changed) updates.push(u);}
  }
  return {fresh,updates};
}
export async function fetchOverpass(bbox,limit=500){
  const q=`[out:json][timeout:60];(node["amenity"~"restaurant|cafe|fast_food|food_court|bar|pub|ice_cream"](${bbox});way["amenity"~"restaurant|cafe|fast_food|food_court|bar|pub|ice_cream"](${bbox}););out center ${limit};`;
  const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
  for(let attempt=1;attempt<=3;attempt++){
    const res=await fetch(endpoints[(attempt-1)%endpoints.length],{method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded','User-Agent':'jia-ben-osm-import/1.0 (github.com/b7516555-max/jia-ben)'},
      body:'data='+encodeURIComponent(q)});
    if(res.ok){const j=await res.json();return (j.elements||[]).map(toRecord).filter(Boolean);}
    if(attempt===3) throw new Error(`Overpass ${res.status}`);
    await new Promise(r=>setTimeout(r,attempt*5000));
  }
}
if(import.meta.url===`file://${process.argv[1]}`){
  const arg=(k,d)=>{const a=process.argv.find(x=>x.startsWith(`--${k}=`));return a?a.split('=')[1]:d;};
  const bbox=arg('bbox',process.env.OSM_BBOX||DEFAULT_BBOX),limit=+arg('limit',500),out=arg('out','data/osm-pending.json');
  const prev=existsSync(out)?JSON.parse(readFileSync(out,'utf8')):{places:[],updates:[]};
  const incoming=await fetchOverpass(bbox,limit);
  const {fresh,updates}=dedupe(incoming,prev.places||[]);
  const payload={generatedAt:new Date().toISOString(),bbox,source:'OpenStreetMap (ODbL)',places:[...(prev.places||[]),...fresh],updates};
  writeFileSync(out,JSON.stringify(payload,null,2)+'\n');
  console.log(`fetched=${incoming.length} fresh=${fresh.length} updates=${updates.length} totalPending=${payload.places.length}`);
}
