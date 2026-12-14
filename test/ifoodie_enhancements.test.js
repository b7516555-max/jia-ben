const assert=require('assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const card=fs.readFileSync(path.join(root,'src/components/restaurantCard.js'),'utf8');
// 1 收藏
assert(html.includes('id="list-mode-favorites"'),'favorites view toggle');
assert(html.includes('window.setJiaListMode'),'setJiaListMode');
assert(html.includes('jiaFavoritePlaces'),'favoritePlaces');
assert(card.includes("aria-label=\"${vm.wantToEat ? '取消收藏' : '收藏'}"),'card heart aria-label');
assert(card.includes('aria-pressed="${vm.wantToEat}"'),'card heart aria-pressed');
// 2 熱門排行
assert(html.includes('window.renderJiaHotList'),'hot list renderer');
assert(html.includes('TOP '),'hot TOP badge');
assert(html.includes('7*864e5'),'weekly window');
// 3 營業中+分類晶片
assert(html.includes('id="explore-category-chips"'),'category chips');
assert(html.includes('window.toggleExploreOpenNow'),'open-now toggle');
assert(html.includes('window.applyExploreFilters'),'apply filters');
assert(html.includes('JiaOpeningHours'),'opening hours service used');
console.log('ifoodie_enhancements: ok');
