(function(root){'use strict';
const CATEGORY_MAP={restaurant:'餐廳',cafe:'咖啡廳',fast_food:'速食',food_court:'美食街',bar:'酒吧',pub:'餐酒館',ice_cream:'冰品甜點',bakery:'烘焙',coffee:'咖啡廳',dessert:'甜點','咖啡':'咖啡廳','甜點':'甜點','小吃':'小吃','火鍋':'火鍋','鍋物':'火鍋','麵食':'麵食','飯食':'飯食','異國料理':'異國料理'};
function normalizeCategory(v){const t=String(v||'').trim();return CATEGORY_MAP[t]||CATEGORY_MAP[t.toLowerCase()]||t||'其他餐廳';}
function normalizeOpeningHoursText(v){if(!v)return '';let t=String(v).normalize('NFKC').replace(/[~～]/g,'-').replace(/\s+/g,' ').trim();
 t=t.replace(/\b(\d{1,2}):(\d{2})\b/g,(m,h,mi)=>String(+h).padStart(2,'0')+':'+mi);
 t=t.replace(/\bMo\b/g,'週一').replace(/\bTu\b/g,'週二').replace(/\bWe\b/g,'週三').replace(/\bTh\b/g,'週四').replace(/\bFr\b/g,'週五').replace(/\bSa\b/g,'週六').replace(/\bSu\b/g,'週日');
 return t;}
const normName=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\-_·・]/g,'');
const digits=s=>String(s||'').replace(/\D/g,'');
function coords(p){const lat=Number(p?.lat??p?.location?.lat),lng=Number(p?.lng??p?.lon??p?.location?.lng);return Number.isFinite(lat)&&Number.isFinite(lng)?{lat,lng}:null;}
function distM(a,b){const R=6371000,dLa=(b.lat-a.lat)*Math.PI/180,dLo=(b.lng-a.lng)*Math.PI/180;const x=Math.sin(dLa/2)**2+Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(x));}
function findDuplicateCandidates(places){const list=places||[],out=[];
 for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){const a=list[i],b=list[j];const sameName=normName(a.name)&&normName(a.name)===normName(b.name);
  const ca=coords(a),cb=coords(b);const near=ca&&cb&&distM(ca,cb)<100;
  const samePhone=digits(a.phone).length>=7&&digits(a.phone)===digits(b.phone);
  if((sameName&&near)||samePhone)out.push({a:a.name,b:b.name,reason:samePhone?'同電話':'同名且距離<100m'});}
 return out;}
const FIELD_LABELS={address:'地址',phone:'電話',category:'分類',openingHours:'營業時間',website:'網站',menu:'菜單',officialSocial:'官方社群',averageSpend:'平均消費',rating:'評分',recommendedDishes:'推薦菜',realPhoto:'真實照片'};
function missingFieldLabels(place){const scorer=root.JiaCompletenessScorer;if(scorer?.computeCompleteness)return scorer.computeCompleteness(place).missingFields.map(f=>FIELD_LABELS[f]||f);
 const miss=[];if(!place?.address)miss.push('地址');if(!place?.phone)miss.push('電話');if(!(place?.openingHours||place?.hours))miss.push('營業時間');if(!place?.photos?.length)miss.push('真實照片');return miss;}
function buildFavoritesShareText(places){const list=(places||[]).filter(p=>p?.name);if(!list.length)return '我的呷奔收藏清單目前是空的，一起來找好店！https://b7516555-max.github.io/jia-ben/';
 return '♥ 我的呷奔口袋名單\n'+list.map((p,i)=>`${i+1}. ${p.name}${p.city?'（'+p.city+'）':''}${p.rating?' ★'+p.rating:''}`).join('\n')+'\n一起吃飯吧：https://b7516555-max.github.io/jia-ben/';}
function enhanceImages(doc){doc.querySelectorAll('img:not([data-jia-polished])').forEach(img=>{img.dataset.jiaPolished='1';
 if(!img.hasAttribute('loading'))img.loading='lazy';img.decoding='async';
 img.addEventListener('error',()=>{if(!img.src.includes('place-placeholder'))img.src='./assets/place-placeholder.svg';},{once:true});});}
function init(){const doc=root.document;if(!doc||root.__JIA_POLISH_READY)return;root.__JIA_POLISH_READY=true;
 const style=doc.createElement('style');style.textContent='button,a[role="button"]{min-height:40px}.pill-chip{min-height:32px}#jia-offline-banner{position:fixed;left:12px;right:12px;bottom:84px;z-index:9999;background:#7f1d1d;color:#fff;border-radius:14px;padding:12px 16px;font-weight:800;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.25)}@media(prefers-reduced-motion:reduce){*{animation-duration:.01ms!important;transition-duration:.01ms!important}}';
 doc.head.appendChild(style);
 const banner=doc.createElement('div');banner.id='jia-offline-banner';banner.setAttribute('role','alert');banner.textContent='目前離線，顯示的是快取內容；恢復連線後會自動更新。';banner.hidden=root.navigator?.onLine!==false;doc.body.appendChild(banner);
 root.addEventListener?.('offline',()=>{banner.hidden=false;});root.addEventListener?.('online',()=>{banner.hidden=true;root.showCustomMsg?.('已恢復連線');});
 enhanceImages(doc);
 if(root.MutationObserver)new MutationObserver(()=>enhanceImages(doc)).observe(doc.body,{childList:true,subtree:true});
 const toggle=doc.getElementById('list-mode-favorites');
 if(toggle&&!doc.getElementById('share-favorites-btn')){const btn=doc.createElement('button');btn.id='share-favorites-btn';btn.type='button';
  btn.className='mt-2 w-full py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-black border border-rose-100';
  btn.textContent='分享我的收藏清單';toggle.closest('div')?.parentElement?.appendChild(btn);
  btn.addEventListener('click',async()=>{const states=root.userPlaceStates||{};const places=(root.restaurantData||[]).filter(p=>states[p.jiaPlaceId||p.name]?.wantToEat);
   const text=buildFavoritesShareText(places);
   try{if(root.navigator?.share)await root.navigator.share({title:'我的呷奔口袋名單',text});else{await root.navigator.clipboard.writeText(text);root.showCustomMsg?.('收藏清單已複製，可貼給朋友');}}
   catch(_){/* user cancelled */}});}}
const api={normalizeCategory,normalizeOpeningHoursText,findDuplicateCandidates,missingFieldLabels,buildFavoritesShareText,enhanceImages,init,FIELD_LABELS};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.JiaPolish=api;
})(typeof window!=='undefined'?window:globalThis);
