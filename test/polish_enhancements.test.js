const assert=require('assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const api=require(path.join(root,'src/services/polishEnhancements.js'));
assert.strictEqual(api.normalizeCategory('cafe'),'咖啡廳');
assert.strictEqual(api.normalizeCategory(''),'其他餐廳');
assert.strictEqual(api.normalizeOpeningHoursText('Mo-Su 9:00～20:00'),'週一-週日 09:00-20:00');
const dups=api.findDuplicateCandidates([
 {name:'老店 滷肉飯',lat:22.62,lng:120.31,phone:'07-123-4567'},
 {name:'老店滷肉飯',lat:22.6201,lng:120.3101,phone:''},
 {name:'別家',lat:22.7,lng:120.4,phone:'07-1234567'}]);
assert.strictEqual(dups.length,2,'duplicate by name+distance and phone');
assert(api.missingFieldLabels({name:'x'}).includes('地址'));
assert(api.buildFavoritesShareText([{name:'老店',city:'高雄市',rating:4.8}]).includes('1. 老店（高雄市） ★4.8'));
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert(html.includes('polishEnhancements.js'),'polish script loaded');
assert(html.includes('JiaPolish?.init'),'polish init wired');
assert(!html.includes('user-scalable=no'),'viewport allows zoom');
const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
assert(sw.includes('polishEnhancements.js'),'sw caches polish service');
console.log('polish_enhancements: ok');
