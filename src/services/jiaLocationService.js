(function (root) {
    'use strict';
    const STORAGE_KEY = 'jia_ben_precise_location';
    const MAX_TRUSTED_ACCURACY_METERS = 1000;
    const LOCATION_SCHEMA_VERSION = 2;
    const MANUAL = {
        '高雄左營': { lat: 22.687, lng: 120.294 }, '高雄鳳山': { lat: 22.625, lng: 120.357 }, '高雄苓雅': { lat: 22.626, lng: 120.312 }, '高雄小港': { lat: 22.565, lng: 120.339 },
        '屏東市': { lat: 22.671, lng: 120.488 }, '屏東九如': { lat: 22.729, lng: 120.489 }, '台南': { lat: 22.999, lng: 120.227 },
        '嘉義': { lat: 23.480, lng: 120.449 }, '台北': { lat: 25.033, lng: 121.565 }
    };
    const GPS_MAX_AGE_MS = 30 * 60 * 1000;
    const AREAS = [
        { country: '台灣', city: '高雄市', lat: 22.627, lng: 120.301 }, { country: '台灣', city: '屏東縣', lat: 22.676, lng: 120.494 },
        { country: '台灣', city: '台南市', lat: 23.000, lng: 120.227 }, { country: '台灣', city: '嘉義市', lat: 23.480, lng: 120.449 },
        { country: '台灣', city: '台中市', lat: 24.148, lng: 120.674 }, { country: '台灣', city: '台北市', lat: 25.033, lng: 121.565 },
        { country: '日本', city: '沖繩縣', lat: 26.212, lng: 127.681 }, { country: '日本', city: '福岡縣', lat: 33.590, lng: 130.402 },
        { country: '日本', city: '大阪府', lat: 34.694, lng: 135.502 }, { country: '日本', city: '東京都', lat: 35.676, lng: 139.650 },
        { country: '韓國', city: '釜山廣域市', lat: 35.180, lng: 129.076 }, { country: '韓國', city: '首爾特別市', lat: 37.567, lng: 126.978 }
    ];
    function nearestArea(value) { if (!valid(value)) return null; const rad = d => d * Math.PI / 180; let best = null; for (const area of AREAS) { const dLat = rad(area.lat - Number(value.lat)), dLng = rad(area.lng - Number(value.lng)); const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(Number(value.lat))) * Math.cos(rad(area.lat)) * Math.sin(dLng / 2) ** 2; const km = 12742 * Math.asin(Math.sqrt(h)); if (!best || km < best.distanceKm) best = { ...area, distanceKm: km }; } return best; }
    const valid = value => value && Number.isFinite(Number(value.lat)) && Number.isFinite(Number(value.lng));
    function readSaved(storage = root.localStorage) { try { const value = JSON.parse(storage?.getItem(STORAGE_KEY) || 'null'); const fresh = value?.source === 'manual' || (Number.isFinite(Number(value?.savedAt)) && Date.now() - Number(value.savedAt) <= GPS_MAX_AGE_MS); const trusted = fresh && valid(value) && value.precisionValidated === true && value.schemaVersion === LOCATION_SCHEMA_VERSION && (value.accuracy == null || Number(value.accuracy) <= MAX_TRUSTED_ACCURACY_METERS); if (!trusted) { storage?.removeItem(STORAGE_KEY); return null; } root.jiaLocationState = value; return value; } catch (_) { try { storage?.removeItem(STORAGE_KEY); } catch (_) {} return null; } }
    function save(value, source = 'gps', storage = root.localStorage, labelText = '') { if (!valid(value)) return null; const accuracy = Number.isFinite(Number(value.accuracy)) ? Number(value.accuracy) : null; if (accuracy != null && accuracy > MAX_TRUSTED_ACCURACY_METERS) return null; const result = { lat: Number(value.lat), lng: Number(value.lng), accuracy, source, label: labelText || value.label || '', precisionValidated: true, schemaVersion: LOCATION_SCHEMA_VERSION, savedAt: Date.now() }; try { storage?.setItem(STORAGE_KEY, JSON.stringify(result)); } catch (_) {} root.jiaLocationState = result; return result; }
    function request({ timeout = 10000 } = {}) {
        if (!root.navigator?.geolocation) return Promise.reject(Object.assign(new Error('定位功能不可用'), { code: 0 }));
        return new Promise((resolve, reject) => {
            let best = null, settled = false, watchId = null, rejectedAccuracy = null;
            const finish = (value, error) => { if (settled) return; settled = true; if (watchId != null) root.navigator.geolocation.clearWatch(watchId); if (value) resolve(save(value)); else { const failure = error || new Error('無法取得定位'); if (rejectedAccuracy != null) failure.rejectedAccuracy = rejectedAccuracy; reject(failure); } };
            const consider = position => { const c = position.coords || {}; const candidate = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy }; if (!valid(candidate)) return; if (Number(candidate.accuracy) > MAX_TRUSTED_ACCURACY_METERS) { rejectedAccuracy = Number(candidate.accuracy); return; } if (!best || Number(candidate.accuracy ?? Infinity) < Number(best.accuracy ?? Infinity)) best = candidate; if (Number(candidate.accuracy) <= 30) finish(best); };
            try {
                watchId = root.navigator.geolocation.watchPosition(consider, error => { if (!best) finish(null, error); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
                // Some test doubles and browsers can invoke the success callback synchronously.
                // If an accurate point already settled the promise, still release the watch.
                if (settled && watchId != null) { root.navigator.geolocation.clearWatch(watchId); watchId = null; }
            } catch (error) { finish(null, error); return; }
            root.setTimeout(() => finish(best, best ? null : new Error('定位逾時')), timeout);
        });
    }
    function setManual(label) { const value = MANUAL[label]; return value ? save(value, 'manual', root.localStorage, label) : null; }
    function openManualPicker(documentRef = root.document) {
        if (!documentRef?.body) return null;
        let modal = documentRef.getElementById('jia-manual-location-modal');
        if (!modal) {
            modal = documentRef.createElement('div'); modal.id = 'jia-manual-location-modal'; modal.className = 'fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4'; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
            modal.innerHTML = '<div class="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"><div class="flex items-center justify-between gap-3"><h2 class="text-lg font-black text-gray-800">📌 選擇目前生活圈</h2><button type="button" data-manual-close class="text-gray-500 text-xl" aria-label="關閉">×</button></div><p class="mt-1 text-sm text-gray-500">選好後會同步找餐廳、輪盤與距離排序。</p><div data-manual-options class="mt-4 grid grid-cols-2 gap-2"></div></div>';
            documentRef.body.appendChild(modal);
            modal.querySelector('[data-manual-close]').addEventListener('click', () => modal.remove());
        }
        const options = modal.querySelector('[data-manual-options]');
        options.innerHTML = Object.keys(MANUAL).map(label => `<button type="button" data-manual-location="${label}" class="rounded-2xl border border-orange-200 bg-orange-50 px-3 py-3 text-sm font-black text-orange-700 hover:bg-orange-100">${label}</button>`).join('');
        options.querySelectorAll('[data-manual-location]').forEach(button => button.addEventListener('click', () => { const value = setManual(button.dataset.manualLocation); modal.remove(); documentRef.dispatchEvent(new CustomEvent('jia:location-changed', { detail: value })); }));
        modal.classList.remove('hidden');
        return modal;
    }
    function chooseManual() { const labels = Object.keys(MANUAL); const selected = root.prompt?.(`選擇目前生活圈：\n${labels.map((item, i) => `${i + 1}. ${item}`).join('\n')}\n請輸入編號`); const index = Number(selected) - 1; const result = labels[index] ? setManual(labels[index]) : null; if (!result && selected != null) root.showCustomMsg?.('沒有找到這個生活圈，請重新選擇。'); return result; }
    function mapsUrl(place = {}) { const name = String(place.name || '').trim(); const address = String(place.address || '').trim(); const area = [place.city, place.district].filter(Boolean).join(''); const query = [name, address || area].filter(Boolean).join(' '); const fallback = valid(place.location) ? `${place.location.lat},${place.location.lng}` : (valid({ lat: place.lat, lng: place.lng }) ? `${place.lat},${place.lng}` : name || '餐廳'); return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || fallback)}`; }
    function directionsUrl(place = {}) { const coords = valid(place.location) ? place.location : (valid({ lat: place.lat, lng: place.lng }) ? { lat: place.lat, lng: place.lng } : null); const lat = coords ? Number(coords.lat) : NaN; const lng = coords ? Number(coords.lng) : NaN; const destination = (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) ? `${lat},${lng}` : [String(place.name || '').trim(), String(place.address || '').trim() || [place.city, place.district].filter(Boolean).join('')].filter(Boolean).join(' ') || '餐廳'; return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`; }
    function label(value = readSaved()) { if (!value) return '📍 尚未定位・預設顯示高雄鳳山'; return value.source === 'manual' ? `📍 手動：${value.label || '已選生活圈'}` : `📍 已定位${value.accuracy != null ? ` (±${Math.round(value.accuracy)}m)` : ''}`; }
    const api = { GPS_MAX_AGE_MS, nearestArea, STORAGE_KEY, MAX_TRUSTED_ACCURACY_METERS, LOCATION_SCHEMA_VERSION, MANUAL, readSaved, save, request, setManual, chooseManual, openManualPicker, mapsUrl, directionsUrl, label };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JiaLocation = api;
})(typeof window !== 'undefined' ? window : globalThis);
