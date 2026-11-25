/*
 * SeeYou · Videos con recompensa de Google AdMob (solo apps Android/iOS).
 *   SeeYouAdMob.available()                    -> true si estamos en la app nativa y el plugin esta instalado
 *   SeeYouAdMob.mountRewarded(el, userId)      -> pinta en `el` la tarjeta "Ver un video y gana monedas" (si el admin lo ha activado)
 *
 * Flujo: el servidor da un testigo firmado (start) -> se carga el video con verificacion de servidor (SSV) ->
 * al terminar, Google avisa a nuestro servidor y este paga las monedas. La app solo espera y refresca el saldo.
 * Orden de permisos: (iOS) App Tracking Transparency (se pide al abrir la app) -> consentimiento UMP en Europa -> SDK de anuncios.
 */
(function () {
    'use strict';
    if (window.SeeYouAdMob) return;

    var API = function () { try { return (typeof CONFIG !== 'undefined' && CONFIG.API_BASE_URL) || ''; } catch (e) { return ''; } };
    function T(key, fallback) {
        try { if (typeof CONFIG !== 'undefined' && typeof CONFIG.translate === 'function') return CONFIG.translate(key, fallback) || fallback; } catch (e) { }
        return fallback;
    }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function isNative() {
        try { return typeof window.Capacitor !== 'undefined' && (window.Capacitor.isNativePlatform ? window.Capacitor.isNativePlatform() : true); } catch (e) { return false; }
    }
    function platform() { try { return window.Capacitor.getPlatform() === 'ios' ? 'ios' : 'android'; } catch (e) { return 'android'; } }
    function plugin() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.AdMob) || null; } catch (e) { return null; } }
    function available() { return isNative() && !!plugin(); }
    function authHeaders() {
        var h = { 'Content-Type': 'application/json' };
        try {
            var t = localStorage.getItem('seeYou_auth_token');
            if (t) h['Authorization'] = 'Bearer ' + t;
            h['X-Device-Fingerprint'] = localStorage.getItem('seeYou_device_fingerprint') || (navigator.userAgent + '||' + navigator.platform);
        } catch (e) { }
        return h;
    }
    function call(method, path, body) {
        return fetch(API() + path, { method: method, headers: authHeaders(), body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j.__status = r.status; return j; }); });
    }

    /* ---------- SDK + permisos (una sola vez) ---------- */
    var ready = null, lastConsent = '';
    function init() {
        if (ready) return ready;
        ready = (async function () {
            var A = plugin();
            if (!A) return false;
            if (platform() === 'ios') {
                try {
                    var s = await A.trackingAuthorizationStatus();
                    if (s && s.status === 'notDetermined') await A.requestTrackingAuthorization();
                } catch (e) { /* si falla, se sigue: Google pedira el consentimiento igualmente */ }
            }
            await A.initialize({});
            var info = await A.requestConsentInfo();
            if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') info = await A.showConsentForm();
            lastConsent = info ? (info.status + '/form=' + info.isConsentFormAvailable + '/can=' + info.canRequestAds) : 'sin info';
            return Boolean(info && info.canRequestAds);
        })().catch(function (e) { console.warn('[SeeYou] AdMob no se pudo iniciar:', e && e.message); ready = null; return false; });
        return ready;
    }

    /* ---------- Permiso de seguimiento (iOS) al abrir la app ----------
     * Apple exige que la ventana de App Tracking Transparency salga ANTES de recoger datos y sea visible al
     * abrir la app (la revision la busca ahi), no solo al pedir un video. Se pide una vez por sesion, con la
     * app ya en primer plano. Si el usuario ya contesto, iOS no vuelve a mostrarla. */
    function askTrackingOnLaunch() {
        if (!isNative() || platform() !== 'ios') return;
        try { if (sessionStorage.getItem('seeyou_att_asked') === '1') return; } catch (e) { }
        var tries = 0;
        (function attempt() {
            var A = plugin();
            if (!A) { if (++tries < 10) setTimeout(attempt, 500); return; }
            if (document.visibilityState !== 'visible') { if (++tries < 20) setTimeout(attempt, 700); return; }
            try { sessionStorage.setItem('seeyou_att_asked', '1'); } catch (e) { }
            A.trackingAuthorizationStatus().then(function (s) {
                if (s && s.status === 'notDetermined') return A.requestTrackingAuthorization();
            }).catch(function () { });
        })();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(askTrackingOnLaunch, 1500); });
    else setTimeout(askTrackingOnLaunch, 1500);

    /* ---------- ver el video ---------- */
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    async function watch(cfg, userId) {
        var ok = await init();
        // En modo pruebas se sigue aunque Google no haya dado el consentimiento (los anuncios de ejemplo no lo necesitan).
        if (!ok && !cfg.testing) { report('error', 'init/consentimiento ' + lastConsent); return { error: T('rw_consent_needed', 'Para ver anuncios necesitamos tu consentimiento de publicidad.') }; }
        var st = await call('POST', '/api/ads/rewarded/start');
        if (!st.token) return { error: st.__status === 429 ? T('rw_limit_today', 'Has llegado al límite de videos de hoy.') : T('rw_not_available', 'Ahora mismo no hay vídeos disponibles.') };
        var A = plugin(), rewarded = false, handles = [];
        try {
            handles.push(await A.addListener('onRewardedVideoAdReward', function () { rewarded = true; }));
            await A.prepareRewardVideoAd({ adId: cfg.adUnitId, isTesting: !!cfg.testing, ssv: { userId: String(userId), customData: st.token } });
            await A.showRewardVideoAd();
            rewarded = true;
            report('shown');
        } catch (e) {
            if (!rewarded) { report('error', e && (e.message || e.code || String(e))); return { error: T('rw_not_available', 'Ahora mismo no hay vídeos disponibles.') }; }
        } finally {
            handles.forEach(function (h) { try { h.remove(); } catch (e) { } });
        }
        if (!rewarded) return { error: T('rw_not_completed', 'Tienes que ver el vídeo completo para ganar la moneda.') };
        if (cfg.ssvRequired === false) await call('POST', '/api/ads/rewarded/claim', { token: st.token });
        return { rewarded: true };
    }

    function refreshBalance(userId) {
        // El pago llega cuando Google avisa al servidor: se mira el saldo unas cuantas veces.
        [1500, 4000, 9000].forEach(function (ms) {
            setTimeout(function () { try { if (window.SeeYouCoins && SeeYouCoins.checkGain) SeeYouCoins.checkGain(userId); } catch (e) { } }, ms);
        });
    }

    /* ---------- tarjeta en la hoja de monedas ---------- */
    function report(event, message) {
        try { call('POST', '/api/ads/rewarded/report', { platform: platform(), event: event, message: message || '' }).catch(function () { }); } catch (e) { }
    }
    function mountRewarded(el, userId) {
        if (!el || !userId) return;
        // App nativa SIN el plugin de anuncios = es una version vieja: se avisa al servidor para que el panel lo muestre.
        if (isNative() && !plugin()) { report('no_plugin'); return; }
        if (!available()) return;
        call('GET', '/api/ads/rewarded/config?platform=' + platform()).then(function (cfg) {
            if (!cfg || !cfg.enabled || !el.isConnected) return;
            paint(el, cfg, userId, '');
        }).catch(function () { });
    }
    /* ---------- tarjeta de cofres (hoja de monedas) ----------
     * 6 cofres al dia (la escalera la manda el servidor: cfg.ladder). Cada video abre el siguiente cofre y las
     * monedas vuelan al contador. El pago real llega por SSV; esto es solo la parte visual + refresco de saldo. */
    var TIERS = [
        { b: '#8A5128', l: '#B87439', h: '#D79A5B', k: '#F4C04A', kk: '#FFE9A0', s: '#4A2A10' },
        { b: '#5F7392', l: '#8EA3C4', h: '#BFD0EA', k: '#E9F1FC', kk: '#FFFFFF', s: '#2F3E57' },
        { b: '#C98410', l: '#F2B731', h: '#FFE08A', k: '#FFF3BE', kk: '#FFFFFF', s: '#7A4C00' },
        { b: '#5B2FA8', l: '#8657E6', h: '#B592FF', k: '#FFD966', kk: '#FFF3BE', s: '#2F1668' }];
    var UID = 0;
    function tierFor(i, n) { return TIERS[Math.min(TIERS.length - 1, Math.floor(i * TIERS.length / Math.max(1, n)))]; }
    function chest(c, w) {
        var u = 'rwc' + (UID++);
        var planks = [30, 42, 66, 78, 90, 102, 126, 138].map(function (x) { return '<path d="M' + x + ' 72 V120" stroke="' + c.s + '" stroke-opacity=".35" stroke-width="1.4"/>'; }).join('');
        var rivets = [[46, 78], [46, 114], [112, 78], [112, 114]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.2" fill="' + c.kk + '" stroke="' + c.s + '" stroke-width=".8"/>'; }).join('');
        var pile = [[34, 66, 7], [48, 63, 7.5], [63, 66, 7], [78, 62, 8], [94, 65, 7.5], [108, 62, 7], [122, 66, 6.5], [56, 69, 6], [100, 69, 6]].map(function (p) {
            return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + p[2] + '" fill="url(#' + u + 'c)" stroke="#B26A00" stroke-width="1.1"/><circle cx="' + (p[0] - 1.5) + '" cy="' + (p[1] - 1.8) + '" r="' + (p[2] * 0.38) + '" fill="#FFF6C8" opacity=".85"/>';
        }).join('');
        return '<svg viewBox="0 0 160 134" width="' + w + '" height="' + (w * 134 / 160) + '" aria-hidden="true"><defs>' +
            '<linearGradient id="' + u + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c.l + '"/><stop offset="1" stop-color="' + c.b + '"/></linearGradient>' +
            '<linearGradient id="' + u + 'l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c.h + '"/><stop offset=".45" stop-color="' + c.l + '"/><stop offset="1" stop-color="' + c.b + '"/></linearGradient>' +
            '<linearGradient id="' + u + 'n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B02A55"/><stop offset="1" stop-color="#5A0F2C"/></linearGradient>' +
            '<linearGradient id="' + u + 'i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1B0A02"/><stop offset="1" stop-color="#5A3200"/></linearGradient>' +
            '<linearGradient id="' + u + 'k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c.kk + '"/><stop offset="1" stop-color="' + c.k + '"/></linearGradient>' +
            '<radialGradient id="' + u + 'c" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#FFF1B8"/><stop offset=".5" stop-color="#FFC83D"/><stop offset="1" stop-color="#E58E00"/></radialGradient>' +
            '<radialGradient id="' + u + 'g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF3B0" stop-opacity=".95"/><stop offset="1" stop-color="#FFC83D" stop-opacity="0"/></radialGradient>' +
            '<clipPath id="' + u + 'd"><path d="M18 72 V54 Q18 30 80 28 Q142 30 142 54 V72 Z"/></clipPath></defs>' +
            '<ellipse cx="80" cy="127" rx="66" ry="7" fill="rgba(0,0,0,.38)"/>' +
            '<g class="lidO"><path d="M26 60 L134 60 L128 14 Q80 -2 32 14 Z" fill="' + c.l + '" stroke="' + c.s + '" stroke-width="3" stroke-linejoin="round"/>' +
            '<path d="M33 56 L127 56 L122 20 Q80 7 38 20 Z" fill="url(#' + u + 'n)" stroke="' + c.k + '" stroke-width="2"/>' +
            '<path d="M50 22 L52 55 M80 17 L80 55 M110 22 L108 55" stroke="#000" stroke-opacity=".18" stroke-width="2"/>' +
            '<path d="M42 26 Q80 12 118 26" stroke="rgba(255,255,255,.25)" stroke-width="3" fill="none" stroke-linecap="round"/></g>' +
            '<g class="inner"><path d="M24 58 H136 L142 74 H18 Z" fill="url(#' + u + 'i)"/><ellipse cx="80" cy="60" rx="62" ry="16" fill="url(#' + u + 'g)"/><g class="pile">' + pile + '</g></g>' +
            '<rect x="16" y="72" width="128" height="52" rx="6" fill="url(#' + u + 'b)" stroke="' + c.s + '" stroke-width="3"/>' + planks +
            '<rect x="16" y="110" width="128" height="14" rx="5" fill="' + c.s + '" opacity=".35"/>' +
            '<rect x="38" y="72" width="14" height="52" fill="url(#' + u + 'k)" stroke="' + c.s + '" stroke-width="2"/>' +
            '<rect x="108" y="72" width="14" height="52" fill="url(#' + u + 'k)" stroke="' + c.s + '" stroke-width="2"/>' + rivets +
            '<path d="M20 76 H140" stroke="rgba(255,255,255,.28)" stroke-width="2.2" stroke-linecap="round"/>' +
            '<g class="lidC"><path d="M18 72 V54 Q18 30 80 28 Q142 30 142 54 V72 Z" fill="url(#' + u + 'l)" stroke="' + c.s + '" stroke-width="3" stroke-linejoin="round"/>' +
            '<g clip-path="url(#' + u + 'd)"><rect x="38" y="20" width="14" height="56" fill="url(#' + u + 'k)" stroke="' + c.s + '" stroke-width="2"/>' +
            '<rect x="108" y="20" width="14" height="56" fill="url(#' + u + 'k)" stroke="' + c.s + '" stroke-width="2"/>' +
            '<path d="M26 46 Q40 36 70 33" stroke="rgba(255,255,255,.45)" stroke-width="4" fill="none" stroke-linecap="round"/>' +
            '<path d="M30 62 H130" stroke="' + c.s + '" stroke-opacity=".25" stroke-width="1.5"/></g>' +
            '<circle cx="45" cy="42" r="2" fill="' + c.kk + '" stroke="' + c.s + '" stroke-width=".8"/><circle cx="115" cy="42" r="2" fill="' + c.kk + '" stroke="' + c.s + '" stroke-width=".8"/>' +
            '<rect x="68" y="58" width="24" height="22" rx="4" fill="url(#' + u + 'k)" stroke="' + c.s + '" stroke-width="2.5"/>' +
            '<circle cx="80" cy="67" r="3.4" fill="' + c.s + '"/><rect x="78.6" y="67" width="2.8" height="7" rx="1.2" fill="' + c.s + '"/></g></svg>';
    }
    function chestCss() {
        if (document.getElementById('rwc-style')) return;
        var st = document.createElement('style'); st.id = 'rwc-style';
        st.textContent = [
            '.rwc{width:100%;border-radius:26px;padding:18px 16px 16px;position:relative;overflow:hidden;color:#fff;text-align:left;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;box-sizing:border-box;',
            'background:radial-gradient(120% 90% at 85% -10%,#3B7BF0 0%,rgba(59,123,240,0) 55%),linear-gradient(160deg,#16325A 0%,#0F2142 100%);box-shadow:0 18px 30px -18px rgba(15,33,66,.9)}',
            '.rwc *{box-sizing:border-box}',
            '.rwc .sp{position:absolute;color:#FFE08A;opacity:.85;animation:rwcTw 2.4s infinite ease-in-out;pointer-events:none}',
            '.rwc .sp1{right:26px;top:16px;font-size:14px}.rwc .sp2{right:60px;top:42px;font-size:9px;animation-delay:.8s}.rwc .sp3{left:160px;top:12px;font-size:8px;animation-delay:1.4s}',
            '@keyframes rwcTw{0%,100%{opacity:.25;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}',
            '.rwc .eyebrow{font-size:11px;font-weight:800;letter-spacing:.12em;color:#9DB9EE;text-transform:uppercase}',
            '.rwc .hero{display:flex;align-items:flex-end;justify-content:space-between;margin-top:4px;gap:8px}',
            '.rwc .big{font-size:40px;font-weight:900;line-height:1;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}',
            '.rwc .big small{font-size:14px;font-weight:700;color:#C3D4F5}',
            '.rwc .num{display:inline-block}.rwc .num.pop{animation:rwcPop .55s ease-out}',
            '@keyframes rwcPop{0%{transform:scale(1);color:#fff}40%{transform:scale(1.5);color:#FFE08A;text-shadow:0 0 18px rgba(255,200,61,.9)}100%{transform:scale(1);color:#fff}}',
            '.rwc .cnt{font-weight:800;font-size:12.5px;color:#FFE08A;background:rgba(255,224,138,.14);border:1px solid rgba(255,224,138,.35);padding:5px 11px;border-radius:999px;margin-bottom:4px;white-space:nowrap}',
            '.rwc .sub{margin:8px 0 0;font-size:13px;line-height:1.4;color:#C3D4F5;min-height:36px}.rwc .sub b{color:#fff}',
            '.rwc .stage{position:relative;height:150px;margin-top:8px}',
            '.rwc .row{position:absolute;left:0;right:0;bottom:6px;display:flex;justify-content:space-between;align-items:flex-end;transition:opacity .35s,filter .35s}',
            '.rwc .row.dimmed{opacity:.25;filter:blur(1px)}',
            '.rwc .slot{width:48px;display:flex;flex-direction:column;align-items:center;position:relative}',
            '.rwc .slot svg{display:block;overflow:visible}',
            '.rwc .tag{margin-top:6px;font-size:11px;font-weight:900;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.12);color:rgba(255,255,255,.55)}',
            '.rwc .slot.next .tag{background:#FFD166;color:#5A3300}.rwc .slot.done .tag{background:rgba(46,194,126,.2);color:#7EF0B5}',
            '.rwc .slot.locked svg{filter:grayscale(.9) brightness(.7);opacity:.7}',
            '.rwc .slot.next svg{filter:drop-shadow(0 0 10px rgba(255,200,61,.95));animation:rwcShake 1.1s infinite}',
            '@keyframes rwcShake{0%,70%,100%{transform:rotate(0)}74%{transform:rotate(-7deg)}80%{transform:rotate(7deg)}86%{transform:rotate(-5deg)}92%{transform:rotate(4deg)}}',
            '.rwc .chk{position:absolute;right:-2px;top:-10px;width:17px;height:17px;border-radius:50%;background:#2EC27E;color:#fff;font-size:11px;display:grid;place-items:center;border:2px solid #16325A;opacity:0;transform:scale(0);transition:.3s}',
            '.rwc .slot.done .chk{opacity:1;transform:scale(1)}',
            '.rwc .slot.popn{animation:rwcSlot .5s ease-out}@keyframes rwcSlot{0%{transform:scale(.6)}60%{transform:scale(1.25)}100%{transform:scale(1)}}',
            '.rwc .lidC{transform-origin:80px 58px;transition:transform .34s cubic-bezier(.5,0,.9,.6),opacity .06s .26s}',
            '.rwc .open .lidC{transform:scaleY(.1) translateY(-6px);opacity:0}',
            '.rwc .lidO{transform-origin:80px 60px;transform:scaleY(.04);opacity:0;transition:transform .55s cubic-bezier(.25,1.8,.45,1) .24s,opacity .05s .24s}',
            '.rwc .open .lidO{transform:scaleY(1);opacity:1}',
            '.rwc .inner{opacity:0;transition:opacity .25s .2s}.rwc .open .inner{opacity:1}',
            '.rwc .pile{transform-origin:80px 70px;transform:translateY(4px) scale(.92);transition:transform .6s cubic-bezier(.3,1.7,.5,1) .3s}.rwc .open .pile{transform:translateY(-3px) scale(1.04)}',
            '.rwc .hchest{position:absolute;left:50%;top:50%;width:156px;margin-left:-78px;margin-top:-84px;opacity:0;pointer-events:none;transform:scale(.3)}',
            '.rwc .hchest svg{display:block;overflow:visible;filter:drop-shadow(0 12px 14px rgba(0,0,0,.45))}',
            '.rwc .hglow{position:absolute;left:50%;top:50%;width:230px;height:230px;margin:-130px 0 0 -115px;border-radius:50%;background:radial-gradient(circle,rgba(255,224,138,.85) 0%,rgba(255,200,61,.35) 35%,rgba(255,200,61,0) 70%);opacity:0;pointer-events:none}',
            '.rwc .rays{position:absolute;left:50%;top:50%;width:260px;height:260px;margin:-140px 0 0 -130px;opacity:0;pointer-events:none;background:repeating-conic-gradient(from 0deg,rgba(255,224,138,.5) 0 8deg,rgba(255,224,138,0) 8deg 24deg);-webkit-mask:radial-gradient(circle,#000 0%,transparent 68%);mask:radial-gradient(circle,#000 0%,transparent 68%)}',
            '.rwc .coins{position:absolute;inset:0;pointer-events:none}',
            '.rwc .fc{position:absolute;left:0;top:0;width:20px;height:20px;opacity:0;will-change:transform}',
            '.rwc .fc i{display:block;width:100%;height:100%;border-radius:50%;position:relative;background:radial-gradient(circle at 30% 25%,#FFF1B8,#FFC83D 50%,#E58E00);border:2px solid #FFE9A8;box-shadow:0 0 10px rgba(255,200,61,.9);animation:rwcSpin .42s linear infinite}',
            '.rwc .fc i::after{content:"";position:absolute;inset:3px;border-radius:50%;border:1.5px solid rgba(160,90,0,.45)}',
            '@keyframes rwcSpin{0%{transform:scaleX(1)}50%{transform:scaleX(.12)}100%{transform:scaleX(1)}}',
            '.rwc .plus{position:absolute;left:50%;top:50%;margin:-30px 0 0 -40px;width:80px;text-align:center;font-size:34px;font-weight:900;color:#FFE08A;text-shadow:0 0 16px rgba(255,200,61,.9),0 3px 0 #8a5300;opacity:0;pointer-events:none}',
            '@keyframes rwcPlus{0%{opacity:0;transform:translateY(14px) scale(.5)}25%{opacity:1;transform:translateY(-34px) scale(1.25)}70%{opacity:1;transform:translateY(-52px) scale(1)}100%{opacity:0;transform:translateY(-70px) scale(1)}}',
            '.rwc .btn{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;border:0;border-radius:18px;padding:16px 18px;font:900 17px system-ui,sans-serif;color:#5A3300;margin-top:10px;cursor:pointer;',
            'background:linear-gradient(180deg,#FFE08A 0%,#FFC83D 55%,#F5A21A 100%);box-shadow:0 0 0 3px rgba(255,224,138,.25),0 14px 24px -10px rgba(255,160,30,.85),inset 0 2px 0 rgba(255,255,255,.55);transition:transform .12s}',
            '.rwc .btn:active{transform:scale(.97)}',
            '.rwc .btn .pl{width:0;height:0;border-left:11px solid #5A3300;border-top:7px solid transparent;border-bottom:7px solid transparent}',
            '.rwc .btn .pill{background:#5A3300;color:#FFE08A;padding:4px 10px;border-radius:999px;font-size:14px}',
            '.rwc .btn:disabled{cursor:default}.rwc .btn.busy{filter:saturate(.7) brightness(.95)}',
            '.rwc .btn.off{background:rgba(255,255,255,.14);color:rgba(255,255,255,.6);box-shadow:none}.rwc .btn.off .pl,.rwc .btn.off .pill{display:none}',
            '.rwc .foot{margin-top:11px;font-size:11.5px;color:#9DB9EE;text-align:center;min-height:15px}.rwc .foot.err{color:#FFB4A8}',
            '@media (prefers-reduced-motion:reduce){.rwc .sp,.rwc .slot.next svg,.rwc .fc i{animation:none}}'
        ].join('');
        document.head.appendChild(st);
    }
    var CHEST_W = [34, 36, 40, 42, 46, 52];
    function ladderOf(cfg) {
        var l = Array.isArray(cfg.ladder) && cfg.ladder.length ? cfg.ladder.map(Number) : null;
        if (l) return l;
        var n = Math.max(1, Number(cfg.dailyCap) || (Number(cfg.remaining) || 0) || 1), c = Number(cfg.coins) || 1, a = [];
        for (var i = 0; i < n; i++) a.push(c);
        return a;
    }
    function paint(el, cfg, userId, note) {
        chestCss();
        var ladder = ladderOf(cfg), n = ladder.length, total = ladder.reduce(function (a, b) { return a + b; }, 0);
        var used = Math.max(0, Math.min(n, cfg.used != null ? Number(cfg.used) : n - Math.max(0, Number(cfg.remaining) || 0)));
        var earned = ladder.slice(0, used).reduce(function (a, b) { return a + b; }, 0);
        var busy = false;
        var reduce = false; try { reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
        var slots = ladder.map(function (v, i) {
            return '<div class="slot" data-i="' + i + '"><div class="svgw">' + chest(tierFor(i, n), (CHEST_W[Math.min(5, Math.round(i * 5 / Math.max(1, n - 1)))] || 40) + 8) + '</div><span class="tag">+' + v + '</span><span class="chk">✓</span></div>';
        }).join('');
        el.innerHTML = '<div class="rwc"><span class="sp sp1">✦</span><span class="sp sp2">✦</span><span class="sp sp3">✦</span>' +
            '<div class="eyebrow">' + esc(T('rwc_eyebrow', 'Vídeos de hoy')) + '</div>' +
            '<div class="hero"><div class="big"><span class="num">0</span><small class="numlbl"></small></div><span class="cnt"></span></div>' +
            '<p class="sub" aria-live="polite"></p>' +
            '<div class="stage"><div class="row">' + slots + '</div><div class="hglow"></div><div class="rays"></div><div class="hchest"></div><div class="coins"></div><div class="plus"></div></div>' +
            '<button type="button" class="btn" data-rw="go"><i class="pl"></i><span class="btxt"></span><span class="pill"></span></button>' +
            '<div class="foot" aria-live="polite"></div></div>';
        var root = el.querySelector('.rwc');
        function $(s) { return root.querySelector(s); }
        var numEl = $('.num'), btn = $('.btn'), foot = $('.foot');
        function pop() { numEl.classList.remove('pop'); void numEl.offsetWidth; numEl.classList.add('pop'); }
        function apply(msg, isErr) {
            var left = n - used, nextV = left ? ladder[used] : 0;
            numEl.textContent = used ? earned : total;
            $('.numlbl').textContent = used ? T('rwc_won', 'monedas ganadas hoy') : T('rwc_to_win', 'monedas para ganar');
            $('.cnt').textContent = used + ' / ' + n;
            var sub;
            if (!left) sub = T('rwc_sub_done', '¡Misión cumplida! Mañana, otra vez desde +{{n}}.').replace('{{n}}', ladder[0]);
            else if (!used) sub = T('rwc_sub_start', 'Cada cofre da más que el anterior. ¡Llega al de +{{n}}!').replace('{{n}}', ladder[n - 1]);
            else sub = T('rwc_sub_mid', '¡Vas genial! Abre el siguiente cofre: +{{n}}.').replace('{{n}}', nextV);
            $('.sub').innerHTML = esc(sub).replace(/\+(\d+)/, '<b>+$1</b>');
            [].forEach.call(root.querySelectorAll('.slot'), function (s, i) {
                s.className = 'slot ' + (i < used ? 'done' : i === used ? 'next' : 'locked');
                s.querySelector('.svgw').className = 'svgw' + (i < used ? ' open' : '');
            });
            btn.classList.toggle('off', !left);
            btn.disabled = !left || busy;
            btn.classList.toggle('busy', busy);
            $('.btxt').textContent = !left ? T('rwc_back', 'Vuelve a las 00:00') : T('rwc_watch', 'Ver vídeo');
            $('.pill').textContent = '+' + nextV;
            foot.className = 'foot' + (isErr ? ' err' : '');
            foot.textContent = msg != null ? msg : T('rwc_reset', 'Se reinicia cada día a las 00:00');
        }
        apply(note || null);
        if (used >= n) return;

        function celebrate(idx, value) {
            return new Promise(function (resolve) {
                var hero = $('.hchest'), stage = $('.stage'), row = $('.row'), coinsEl = $('.coins'), plus = $('.plus');
                var before = earned - value;
                if (reduce || !hero.animate) { resolve(); return; }
                foot.textContent = ''; hero.classList.remove('open');
                [hero, $('.hglow'), $('.rays'), plus].forEach(function (x) { try { x.getAnimations().forEach(function (a) { a.cancel(); }); } catch (e) { } });
                plus.style.animation = '';
                hero.innerHTML = chest(tierFor(idx, n), 156);
                $('.btxt').textContent = T('rwc_ready', '¡Cofre listo!'); $('.pill').style.display = 'none';
                row.classList.add('dimmed');
                hero.animate([{ opacity: 0, transform: 'scale(.3) rotate(-8deg)' }, { opacity: 1, transform: 'scale(1.12) rotate(4deg)', offset: .6 }, { opacity: 1, transform: 'scale(1) rotate(0)' }], { duration: 520, fill: 'forwards', easing: 'ease-out' });
                $('.hglow').animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: .7, transform: 'scale(1)' }], { duration: 600, fill: 'forwards' });
                setTimeout(function () { hero.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-8deg)' }, { transform: 'rotate(8deg)' }, { transform: 'rotate(-6deg)' }, { transform: 'rotate(5deg)' }, { transform: 'rotate(0)' }], { duration: 480, easing: 'ease-in-out' }); }, 650);
                setTimeout(function () {
                    hero.classList.add('open');
                    $('.rays').animate([{ opacity: 0, transform: 'scale(.4) rotate(0)' }, { opacity: .9, transform: 'scale(1) rotate(20deg)', offset: .3 }, { opacity: 0, transform: 'scale(1.3) rotate(60deg)' }], { duration: 1500, fill: 'forwards' });
                    $('.hglow').animate([{ opacity: .7, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.4)', offset: .3 }, { opacity: 0, transform: 'scale(1.1)' }], { duration: 1500, fill: 'forwards' });
                    var sr = stage.getBoundingClientRect(), hr = hero.getBoundingClientRect(), nr = numEl.getBoundingClientRect();
                    var sc = hr.width / 160, rimY = hr.top - sr.top + 60 * sc;
                    coinsEl.innerHTML = '';
                    coinsEl.style.clipPath = 'polygon(-200px -600px,' + (sr.width + 200) + 'px -600px,' + (sr.width + 200) + 'px ' + rimY + 'px,-200px ' + rimY + 'px)';
                    var tx = nr.left + nr.width / 2 - sr.left - 10, ty = nr.top + nr.height / 2 - sr.top - 10;
                    var N = Math.min(14, 6 + value * 2), arrived = 0;
                    plus.textContent = '+' + value;
                    for (var i = 0; i < N; i++) (function (i) {
                        var c = document.createElement('div'); c.className = 'fc'; c.innerHTML = '<i></i>'; coinsEl.appendChild(c);
                        var sx = hr.left - sr.left + (34 + (i / (N - 1)) * 92) * sc - 10, sy = rimY + 16;
                        var dx = (Math.random() * 2 - 1) * 75, apex = sy - (105 + Math.random() * 60);
                        var dur = 1900 + Math.random() * 250, delay = 300 + i * 75;
                        var a = c.animate([
                            { transform: 'translate(' + sx + 'px,' + sy + 'px) scale(.6)', opacity: 1, offset: 0, easing: 'cubic-bezier(.15,.8,.3,1)' },
                            { transform: 'translate(' + (sx + dx * .55) + 'px,' + apex + 'px) scale(1.15)', opacity: 1, offset: .26, easing: 'cubic-bezier(.5,0,.85,.55)' },
                            { transform: 'translate(' + (sx + dx) + 'px,' + (apex + 60) + 'px) scale(1)', opacity: 1, offset: .46, easing: 'cubic-bezier(.45,0,.55,1)' },
                            { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(.55)', opacity: 1, offset: .94 },
                            { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(.2)', opacity: 0, offset: 1 }
                        ], { duration: dur, delay: delay, fill: 'both' });
                        a.onfinish = function () {
                            arrived++;
                            if (arrived === Math.ceil(N / 2)) { numEl.textContent = before + Math.ceil(value / 2); pop(); }
                            if (arrived === N) { numEl.textContent = earned; pop(); setTimeout(finish, 350); }
                        };
                    })(i);
                    plus.style.animation = 'rwcPlus 1.3s .35s ease-out forwards';
                }, 1200);
                function finish() {
                    var slot = root.querySelector('.slot[data-i="' + idx + '"]');
                    var sb = slot.getBoundingClientRect(), h = hero.getBoundingClientRect();
                    hero.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'translate(' + ((sb.left + sb.width / 2) - (h.left + h.width / 2)) + 'px,' + ((sb.top + sb.height / 2) - (h.top + h.height / 2)) + 'px) scale(.38)', opacity: 0 }], { duration: 520, fill: 'forwards', easing: 'ease-in' });
                    row.classList.remove('dimmed');
                    setTimeout(function () { plus.style.animation = ''; coinsEl.innerHTML = ''; $('.pill').style.display = ''; resolve(); }, 520);
                }
            });
        }

        btn.addEventListener('click', function () {
            if (busy || used >= n) return;
            busy = true; apply(T('rw_loading', 'Preparando el vídeo…'));
            watch(cfg, userId).then(function (r) {
                if (!r.rewarded) { busy = false; apply(r.error || '', true); return; }
                var idx = used, value = ladder[idx];
                used++; earned += value; cfg.used = used; cfg.remaining = n - used; cfg.earnedToday = earned;
                refreshBalance(userId);
                celebrate(idx, value).then(function () {
                    busy = false;
                    apply(used >= n ? null : T('rw_thanks', '¡Gracias! Tus monedas llegarán en unos segundos.'));
                    var s = root.querySelector('.slot[data-i="' + idx + '"]'); if (s) { s.classList.add('popn'); }
                    var nx = root.querySelector('.slot.next'); if (nx) nx.classList.add('popn');
                });
            }).catch(function () { busy = false; apply(T('rw_not_available', 'Ahora mismo no hay vídeos disponibles.'), true); });
        });
    }

    /* ---------- oferta "te faltan monedas: mira un video" ----------
     * mountOffer(el, userId, { need, onEarned })  -> pinta una tarjeta compacta en `el` si hay videos disponibles.
     * Cuando llega el pago, llama a onEarned(saldo) si el saldo ya llega a `need`. */
    function getBalance(userId) {
        return call('GET', '/api/shop/config').then(function (c) { return Number(c && c.balance) || 0; }).catch(function () { return 0; });
    }
    function waitForCoins(userId, need, onEarned, tries) {
        tries = tries || 0;
        getBalance(userId).then(function (bal) {
            if (bal >= need) { try { if (window.SeeYouCoins && SeeYouCoins.checkGain) SeeYouCoins.checkGain(userId); } catch (e) { } onEarned && onEarned(bal); return; }
            if (tries >= 8) { refreshBalance(userId); onEarned && onEarned(bal); return; }
            setTimeout(function () { waitForCoins(userId, need, onEarned, tries + 1); }, 2000);
        });
    }
    function offerStyle() {
        if (document.getElementById('rw-offer-style')) return;
        var st = document.createElement('style'); st.id = 'rw-offer-style';
        st.textContent = '.rw-offer{margin:12px 0 4px;padding:12px 14px;border-radius:16px;border:1.5px dashed rgba(47,111,221,.45);background:rgba(47,111,221,.07);display:flex;align-items:center;gap:12px;text-align:left}' +
            '.rw-offer .rw-t{flex:1;min-width:0;font:600 13.5px/1.35 system-ui,sans-serif;color:inherit}.rw-offer .rw-t small{display:block;font-weight:500;opacity:.7;margin-top:2px}' +
            '.rw-offer button{appearance:none;border:0;border-radius:999px;padding:10px 16px;font:800 14px system-ui,sans-serif;color:#fff;background:linear-gradient(135deg,#1B3A5C,#2F6FDD);cursor:pointer;white-space:nowrap}' +
            '.rw-offer button:disabled{opacity:.55}';
        document.head.appendChild(st);
    }
    function mountOffer(el, userId, opts) {
        opts = opts || {};
        if (!el || !userId || !available()) return;
        call('GET', '/api/ads/rewarded/config?platform=' + platform()).then(function (cfg) {
            if (!cfg || !cfg.enabled || !(Number(cfg.remaining) > 0) || !el.isConnected) return;
            offerStyle();
            var coins = Number(cfg.coins) || 1;
            var box = document.createElement('div'); box.className = 'rw-offer';
            box.innerHTML = '<div class="rw-t">' + esc(T('rw_offer_text', 'Te faltan monedas. Mira un vídeo y gana +{{n}}').replace('{{n}}', coins)) +
                '<small class="rw-note"></small></div><button type="button">' + esc(T('rw_button', 'Ver un vídeo')) + '</button>';
            el.appendChild(box);
            var btn = box.querySelector('button'), note = box.querySelector('.rw-note');
            btn.addEventListener('click', function () {
                btn.disabled = true; note.textContent = T('rw_loading', 'Preparando el vídeo…');
                watch(cfg, userId).then(function (r) {
                    if (!r.rewarded) { btn.disabled = false; note.textContent = r.error || ''; return; }
                    note.textContent = T('rw_thanks', '¡Gracias! Tus monedas llegarán en unos segundos.');
                    waitForCoins(userId, Number(opts.need) || 0, function (bal) {
                        if (opts.onEarned && bal >= (Number(opts.need) || 0)) opts.onEarned(bal);
                        else { btn.disabled = false; note.textContent = T('rw_more_needed', 'Aún te faltan monedas. Puedes ver otro vídeo.'); }
                    });
                }).catch(function () { btn.disabled = false; note.textContent = T('rw_not_available', 'Ahora mismo no hay vídeos disponibles.'); });
            });
        }).catch(function () { });
    }
    /* Hoja flotante con la oferta (para sitios sin hueco propio, como desbloquear un banner). */
    function offerSheet(userId, opts) {
        opts = opts || {};
        if (!available()) return false;
        offerStyle();
        var ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center';
        var card = document.createElement('div');
        card.style.cssText = 'width:100%;max-width:480px;background:#fff;color:#111827;border-radius:22px 22px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px));font-family:system-ui,sans-serif';
        card.innerHTML = '<b style="font-size:16px">' + esc(opts.title || T('rw_offer_title', 'Te faltan monedas')) + '</b>' +
            '<div style="font-size:13.5px;opacity:.75;margin-top:4px">' + esc(opts.text || '') + '</div><div class="rw-slot"></div>' +
            '<button type="button" data-x style="margin-top:10px;width:100%;border:0;background:none;font:700 14px system-ui;color:#6B7280;padding:10px">' + esc(T('shop_restore_no', 'Ahora no')) + '</button>';
        ov.appendChild(card); document.body.appendChild(ov);
        function close() { ov.remove(); }
        ov.addEventListener('click', function (e) { if (e.target === ov || e.target.hasAttribute('data-x')) close(); });
        mountOffer(card.querySelector('.rw-slot'), userId, { need: opts.need, onEarned: function (bal) { close(); opts.onEarned && opts.onEarned(bal); } });
        return true;
    }

    window.SeeYouAdMob = { available: available, mountRewarded: mountRewarded, mountOffer: mountOffer, offerSheet: offerSheet, init: init };
})();
