// OSM 定時匯入：Overpass 抓餐廳 -> 去重 -> data/osm-pending.json（待審核）
// 用法: node scripts/osm-import.mjs [--bbox=s,w,n,e] [--limit=500] [--out=data/osm-pending.json]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

export const DEFAULT_BBOX = '22.55,120.25,22.75,120.45'; // 高雄市區
export function normalizeName(s){return String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');}
export function distanceM(a,b){const R=6371000,dLa=(b.lat-a.lat)*Math.PI/180,dLo=(b.lng-a.lng)*Math.PI/180;const x=Math.sin(dLa/2)**2+Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(x));}
const yes=v=>['yes','true','1'].includes(String(v||'').toLowerCase());
export const PLACEHOLDERS={cafe:'assets/places/ai-cafe.png',fast_food:'assets/places/ai-street-food.png',ice_cream:'assets/places/ai-street-food.png',bar:'assets/places/ai-street-food.png',pub:'assets/places/ai-street-food.png',restaurant:'assets/places/ai-noodles.png'};
export function completeness(r){
  const checks=[['地址',15,!!r.address],['營業時間',15,!!r.openingHours],['電話',10,!!r.phone],
   ['網站/社群',10,!!(r.website||r.social?.facebook||r.social?.instagram||r.social?.line)],
   ['菜系',10,!!r.cuisine?.length],['照片',15,!!(r.photos?.length&&!r.photos[0].isPlaceholder)],
   ['設施服務',10,Object.values(r.amenities||{}).some(Boolean)||!!r.payment?.length],
   ['介紹',5,!!r.description],['名稱座標',10,!!(r.name&&r.location)]];
  const score=checks.reduce((a,[,w,ok])=>a+(ok?w:0),0);
  return {score,missing:checks.filter(c=>!c[2]).map(c=>c[0])};
}
export function toRecord(el){
  const t=el.tags||{}; const lat=el.lat??el.center?.lat, lng=el.lon??el.center?.lon;
  if(!t.name||!Number.isFinite(lat)||!Number.isFinite(lng)) return null;
  const addr=[t['addr:city'],t['addr:district']||t['addr:suburb'],t['addr:street'],t['addr:housenumber']].filter(Boolean).join('')||t['addr:full']||'';
  const cat=t.amenity||t.shop||'restaurant';
  const payment=Object.keys(t).filter(k=>k.startsWith('payment:')&&yes(t[k])).map(k=>k.slice(8));
  const rec={osmId:`${el.type}/${el.id}`,name:t.name,normalizedName:normalizeName(t.name),address:addr,
    city:t['addr:city']||'',district:t['addr:district']||t['addr:suburb']||'',
    location:{lat,lng},categories:[cat].filter(Boolean),
    cuisine:(t.cuisine||'').split(';').map(x=>x.trim()).filter(Boolean),
    brand:t.brand||'',operator:t.operator||'',description:t.description||t['description:zh']||'',
    openingHours:t.opening_hours||'',phone:t.phone||t['contact:phone']||'',website:t.website||t['contact:website']||'',
    menuUrl:t['website:menu']||t.menu||'',
    social:{facebook:t['contact:facebook']||'',instagram:t['contact:instagram']||'',line:t['contact:line']||''},
    amenities:{wheelchair:t.wheelchair||'',outdoorSeating:yes(t.outdoor_seating),takeaway:yes(t.takeaway),delivery:yes(t.delivery),
      wifi:yes(t.internet_access)||t.internet_access==='wlan',airConditioning:yes(t.air_conditioning),reservations:t.reservation||''},
    payment,wikidata:t.wikidata||'',wikipedia:t.wikipedia||'',osmImage:t.image||'',
    photos:[{url:PLACEHOLDERS[cat]||PLACEHOLDERS.restaurant,source:'分類示意圖（非店家實拍）',isPlaceholder:true}],
    source:'overpass',status:'needs_review',needsReview:true,
    mapLink:`https://www.openstreetmap.org/${el.type}/${el.id}`};
  rec.completeness=completeness(rec); return rec;
}
// Wikimedia 公開授權照片：Wikidata P18 或 OSM image 指向 Commons 檔案
export async function wikimediaPhoto(rec,fetchFn=fetch){
  try{
    let file='';
    if(rec.osmImage?.includes('commons.wikimedia.org')) file=decodeURIComponent(rec.osmImage.split('/').pop());
    else if(rec.wikidata){
      const r=await fetchFn(`https://www.wikidata.org/wiki/Special:EntityData/${rec.wikidata}.json`,{headers:{'User-Agent':'jia-ben-osm-import/1.0'}});
      if(r.ok){const j=await r.json();file=j.entities?.[rec.wikidata]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value||'';}
    }
    if(!file) return null;
    const api=`https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent('File:'+file)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=800&format=json`;
    const r=await fetchFn(api,{headers:{'User-Agent':'jia-ben-osm-import/1.0'}}); if(!r.ok) return null;
    const pages=(await r.json()).query?.pages||{}; const info=Object.values(pages)[0]?.imageinfo?.[0]; if(!info) return null;
    const meta=info.extmetadata||{}; const strip=s=>String(s||'').replace(/<[^>]+>/g,'').trim();
    return {url:info.thumburl||info.url,source:'Wikimedia Commons',license:strip(meta.LicenseShortName?.value),
      attribution:strip(meta.Artist?.value),pageUrl:info.descriptionurl,isPlaceholder:false};
  }catch{return null;}
}
// 去重：osmId 相同或同名且距離<80m 視為既有；既有只產出更新欄位，不覆蓋照片/評論/評分
export function dedupe(incoming,existing){
  const fresh=[],updates=[];
  for(const r of incoming){
    const hit=existing.find(e=>e.osmId===r.osmId||(normalizeName(e.name)===r.normalizedName&&e.location&&distanceM(e.location,r.location)<80));
    if(!hit) fresh.push(r);
    else {const u={osmId:r.osmId};let changed=false;
      for(const k of ['openingHours','phone','website','address','cuisine','brand','operator','description','social','amenities','payment','wikidata','menuUrl','city','district']) if(r[k]&&(Array.isArray(r[k])?r[k].length:typeof r[k]==='object'?Object.values(r[k]).some(Boolean):true)&&JSON.stringify(r[k])!==JSON.stringify(hit[k])){u[k]=r[k];changed=true;}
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
    if(res.ok){try{const j=await res.json();if(j.elements)return j.elements.map(toRecord).filter(Boolean);}catch{}}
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
  const byId=new Map(incoming.map(r=>[r.osmId,r]));
  let places=(prev.places||[]).map(p=>{const n=byId.get(p.osmId);if(!n)return{...p,completeness:completeness(p)};
    const merged={...p,...n,photos:(p.photos?.length&&!p.photos[0].isPlaceholder)?p.photos:n.photos};
    merged.completeness=completeness(merged);return merged;});
  places=[...places,...fresh];
  let photoCount=0;
  for(const p of places){ if(p.photos?.[0]?.isPlaceholder&&(p.wikidata||p.osmImage)){
    const ph=await wikimediaPhoto(p); if(ph){p.photos=[ph];photoCount++;p.completeness=completeness(p);} } }
  places.sort((a,b)=>(b.completeness?.score||0)-(a.completeness?.score||0));
  const payload={generatedAt:new Date().toISOString(),bbox,source:'OpenStreetMap (ODbL); photos: Wikimedia Commons',places,updates};
  writeFileSync(out,JSON.stringify(payload,null,2)+'\n');
  console.log(`fetched=${incoming.length} fresh=${fresh.length} updates=${updates.length} totalPending=${payload.places.length} wikimediaPhotos=${photoCount}`);
}
