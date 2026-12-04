/*
 * SeeYou · tienda de monedas (interfaz).
 *   SeeYouShop.mountShop(el)            -> paquetes de monedas + que se puede hacer con ellas (hoja de monedas)
 *   SeeYouShop.checkStreakBanner()      -> si la racha del perfil se ha roto, ofrece restaurarla con monedas
 *   SeeYouShop.chatStreakHint(friendId) -> igual, para la racha de un chat con un amigo
 * Destacar un Tic se hace desde el menu del propio Tic (tics_ui.js).
 */
window.SeeYouIcons = window.SeeYouIcons || (function () { var P = {"sparkle": "<path d=\"M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z\"/><path d=\"M19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7z\"/>", "trophy": "<path d=\"M8 21h8M12 17v4\"/><path d=\"M7 4h10v5a5 5 0 0 1-10 0z\"/><path d=\"M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4\"/>", "gift": "<rect x=\"3\" y=\"8\" width=\"18\" height=\"4\" rx=\"1\"/><path d=\"M12 8v13M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8\"/><path d=\"M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5\"/>", "palette": "<path d=\"M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z\"/><circle cx=\"7.5\" cy=\"11\" r=\"1\"/><circle cx=\"10.5\" cy=\"7\" r=\"1\"/><circle cx=\"15\" cy=\"7.5\" r=\"1\"/>", "calendar": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"3\"/><path d=\"M8 3v4M16 3v4M3 10h18\"/>", "heart": "<path d=\"M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z\"/>", "rocket": "<path d=\"M5 15c-1.5 1.3-2 5-2 5s3.7-.5 5-2\"/><path d=\"M14 4c3-1 6-1 7-1 0 1 0 4-1 7l-6 6-6-6z\"/><path d=\"M9 12l-3-.5L8 8l3-.5M12 15l.5 3 3.5-2 .5-3\"/><circle cx=\"15.5\" cy=\"8.5\" r=\"1.3\"/>", "flame": "<path d=\"M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z\"/>", "shield": "<path d=\"M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z\"/><path d=\"M9 12l2 2 4-4\"/>", "chat": "<path d=\"M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.3A8 8 0 1 1 21 12z\"/>"}; var o = {}; Object.keys(P).forEach(function (k) { o[k] = function (sz) { sz = sz || 20; return '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block">' + P[k] + '</svg>'; }; }); return o; })();
(function () {
    'use strict';
    if (window.SeeYouShop) return;

    var API = function () { try { return (typeof CONFIG !== 'undefined' && CONFIG.API_BASE_URL) || ''; } catch (e) { return ''; } };
    function T(key, fallback) {
        try { if (typeof CONFIG !== 'undefined' && typeof CONFIG.translate === 'function') return CONFIG.translate(key, fallback) || fallback; } catch (e) { }
        return fallback;
    }
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function isNative() { try { return typeof window.Capacitor !== 'undefined' && (window.Capacitor.isNativePlatform ? window.Capacitor.isNativePlatform() : true); } catch (e) { return false; } }
    function call(method, path, body) {
        return fetch(API() + path, { method: method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d || {} }; }); })
            .catch(function () { return { ok: false, status: 0, data: { message: T('generic_connection_error', 'Error de conexión') } }; });
    }
    function toast(msg) {
        var t = document.createElement('div');
        t.textContent = msg;
        t.style.cssText = 'position:fixed;left:50%;bottom:calc(96px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:88vw;background:#111827;color:#fff;padding:11px 18px;border-radius:999px;font:600 14px/1.3 system-ui,sans-serif;z-index:2147483600;box-shadow:0 8px 24px rgba(0,0,0,.3)';
        document.body.appendChild(t);
        setTimeout(function () { try { t.remove(); } catch (e) { } }, 3600);
    }
    function ensureStyle() {
        if (document.getElementById('shop-style')) return;
        var st = document.createElement('style'); st.id = 'shop-style';
        st.textContent = '.shop-pk{display:flex;align-items:center;gap:12px;padding:12px 4px;border-top:1px solid rgba(128,128,128,.2)}.shop-pk:first-of-type{border-top:0}' +
            '.shop-pk b{font-size:16px}.shop-pk span{display:block;font-size:12.5px;opacity:.7;margin-top:2px}.shop-pk button{margin-left:auto;border:0;border-radius:999px;padding:10px 18px;background:#1B3A5C;color:#fff;font:700 14px system-ui,sans-serif;cursor:pointer}' +
            '.shop-pk button[disabled]{opacity:.5}.shop-banner{position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:9000;background:#FFF7ED;color:#7C2D12;border:1px solid #FDBA74;border-radius:18px;padding:14px 16px;box-shadow:0 10px 30px rgba(0,0,0,.22);font:600 14px/1.4 system-ui,sans-serif}' +
            '.shop-banner b{font-size:15px}.shop-banner .sb-row{display:flex;gap:10px;margin-top:10px}.shop-banner button{border:0;border-radius:999px;padding:10px 16px;font:700 14px system-ui,sans-serif;cursor:pointer}' +
            '.shop-banner .go{background:#E8651A;color:#fff}.shop-banner .no{background:transparent;color:#9A3412}.shop-banner .sb-x{position:absolute;right:10px;top:6px;background:none;border:0;font-size:20px;color:#9A3412;cursor:pointer}';
        document.head.appendChild(st);
    }

    /* ---------- compras dentro de la app (Google Play / App Store, via RevenueCat) ---------- */
    var rc = { ready: null };
    function rcPlugin() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Purchases) || null; } catch (e) { return null; } }
    function rcPlatform() { try { return window.Capacitor.getPlatform() === 'ios' ? 'ios' : 'android'; } catch (e) { return 'android'; } }
    function rcInit(cfg) {
        if (rc.ready) return rc.ready;
        var P = rcPlugin(), key = cfg.rc && cfg.rc[rcPlatform()];
        if (!P || !key) return Promise.resolve(false);
        rc.ready = Promise.resolve().then(function () { return P.configure({ apiKey: key, appUserID: String(cfg.userId) }); }).then(function () { return true; }).catch(function () { rc.ready = null; return false; });
        return rc.ready;
    }
    // Precio de la tienda solo si esta en la moneda del servidor (EUR): evita mostrar un precio de relleno
    // (p. ej. "$4.99") distinto del que luego cobra Apple. Si no coincide no se muestra importe: el cobro real lo enseña la hoja de pago de la tienda.
    function storePrice(pr, cfg) {
        try {
            var cur = String(pr.currencyCode || '').toUpperCase(), want = String((cfg && cfg.currency) || '').toUpperCase();
            if (cur && want && cur === want) return pr.priceString || '';
        } catch (e) { }
        return '';
    }
    function mountNativeShop(el, cfg) {
        var P = rcPlugin();
        if (!P || !cfg.rc || !cfg.rc[rcPlatform()]) { el.innerHTML = '<div class="cn-card"><h4>' + esc(T('shop_title', 'Consigue más monedas')) + '</h4><p>' + esc(T('shop_native_soon', 'La compra de monedas dentro de la app llegará pronto.')) + '</p></div>' + usesHTML(cfg); return; }
        el.innerHTML = '<div class="cn-card"><h4>' + esc(T('shop_title', 'Consigue más monedas')) + '</h4><p>' + esc(T('shop_loading', 'Cargando…')) + '</p></div>' + usesHTML(cfg);
        rcInit(cfg).then(function (ok) {
            if (!ok) throw new Error('init');
            return P.getProducts({ productIdentifiers: cfg.packages.map(function (p) { return p.id; }), type: 'NON_SUBSCRIPTION' });
        }).then(function (r) {
            var products = {}; ((r && r.products) || []).forEach(function (p) { products[String(p.identifier).split(':')[0]] = p; });
            var rows = cfg.packages.filter(function (p) { return products[p.id]; }).map(function (p) {
                return '<div class="shop-pk"><div><b>' + esc(p.coins) + ' ' + esc(T('shop_coins', 'monedas')) + '</b><span>' + esc(storePrice(products[p.id], cfg)) + '</span></div><button type="button" data-pk="' + esc(p.id) + '">' + esc(T('shop_buy', 'Comprar')) + '</button></div>';
            }).join('');
            var card = el.querySelector('.cn-card');
            card.innerHTML = '<h4>' + esc(T('shop_title', 'Consigue más monedas')) + '</h4>' + (rows || '<p>' + esc(T('shop_native_soon', 'La compra de monedas dentro de la app llegará pronto.')) + '</p>') +
                (rows ? '<p style="font-size:11.5px;line-height:1.45;opacity:.75;margin:10px 0 0">' + esc(T('shop_legal', 'Las monedas son un pago único, no una suscripción.')) + ' <a href="terminos.html" style="text-decoration:underline">' + esc(T('pm_terms', 'Términos de uso')) + '</a> · <a href="privacidad.html" style="text-decoration:underline">' + esc(T('pm_privacy', 'Política de privacidad')) + '</a> · <a href="#" data-restore="1" style="text-decoration:underline">' + esc(T('pm_restore', 'Restaurar compras')) + '</a></p>' : '');
            card.addEventListener('click', function (e) {
                var rs = e.target.closest('[data-restore]');
                if (rs) { e.preventDefault(); Promise.resolve(P.restorePurchases()).then(function () { toast(T('pm_restore_ok', 'Compras restauradas.')); }).catch(function () { toast(T('pm_restore_fail', 'No se pudieron restaurar las compras.')); }); return; }
                var b = e.target.closest('[data-pk]');
                if (!b || b.disabled || !products[b.dataset.pk]) return;
                b.disabled = true;
                Promise.resolve(P.purchaseStoreProduct({ product: products[b.dataset.pk] })).then(function () {
                    toast(T('shop_paid', '¡Pago recibido! Tus monedas llegan en unos segundos.'));
                    [2500, 6000, 12000].forEach(function (ms) { setTimeout(function () { try { if (window.SeeYouCoins && SeeYouCoins.checkGain) SeeYouCoins.checkGain(cfg.userId); } catch (e) { } }, ms); });
                }).catch(function (err) {
                    if (!(err && (err.userCancelled || /cancel/i.test(String(err.message || ''))))) toast(T('shop_pay_failed', 'No se pudo completar la compra'));
                }).then(function () { b.disabled = false; });
            });
        }).catch(function () {
            var card = el.querySelector('.cn-card');
            if (card) card.innerHTML = '<h4>' + esc(T('shop_title', 'Consigue más monedas')) + '</h4><p>' + esc(T('shop_native_soon', 'La compra de monedas dentro de la app llegará pronto.')) + '</p>';
        });
    }
    function usesHTML(cfg) {
        return '<div class="cn-card"><h4>' + esc(T('shop_uses_title', 'Qué puedes hacer con ellas')) + '</h4>' +
            '<div class="cn-row"><div class="cn-ic">' + SeeYouIcons.rocket(20) + '</div><div><b>' + esc(T('shop_use_boost', 'Destacar un Tic')) + '</b><span>' + esc(T('shop_use_boost_desc', '{{c}} monedas: durante {{h}} h sale {{x}} veces más en los feeds. Desde el menú ⋯ de tu Tic.').replace('{{c}}', cfg.boost.coins).replace('{{h}}', cfg.boost.hours).replace('{{x}}', cfg.boost.multiplier)) + '</span></div></div>' +
            '<div class="cn-row"><div class="cn-ic">' + SeeYouIcons.flame(20) + '</div><div><b>' + esc(T('shop_use_streak', 'Restaurar una racha')) + '</b><span>' + esc(T('shop_use_streak_desc2', 'Si pierdes la racha (hasta {{d}} días seguidos), la recuperas con un protector. Los consigues gratis cada mes o con monedas en la pestaña Rachas.').replace('{{d}}', cfg.restore.maxMissed)) + '</span></div></div></div>';
    }

    /* ---------- comprar monedas ---------- */
    function price(c) { return (c / 100).toFixed(2).replace('.', ',') + ' €'; }
    function mountShop(el) {
        if (!el) return;
        ensureStyle();
        call('GET', '/api/shop/config').then(function (r) {
            if (!r.ok || !el.isConnected) return;
            if (r.data && r.data.disabled) { el.innerHTML = ''; return; }   // monetizacion apagada: no hay compra de monedas
            var cfg = r.data, native = isNative();
            if (native) return mountNativeShop(el, cfg);
            var html = '<div class="cn-card"><h4>' + esc(T('shop_title', 'Consigue más monedas')) + '</h4>';
            if (native) html += '<p>' + esc(T('shop_native_soon', 'La compra de monedas dentro de la app llegará pronto.')) + '</p>';
            else if (!cfg.canBuy) html += '<p>' + esc(T('shop_off', 'Los pagos aún no están activados.')) + '</p>';
            else html += (cfg.packages || []).map(function (p) {
                return '<div class="shop-pk"><div><b>' + esc(p.coins) + ' ' + esc(T('shop_coins', 'monedas')) + '</b><span>' + esc(price(p.amountCents)) + '</span></div><button type="button" data-pk="' + esc(p.id) + '">' + esc(T('shop_buy', 'Comprar')) + '</button></div>';
            }).join('');
            html += '</div><div class="cn-card"><h4>' + esc(T('shop_uses_title', 'Qué puedes hacer con ellas')) + '</h4>' +
                '<div class="cn-row"><div class="cn-ic">' + SeeYouIcons.rocket(20) + '</div><div><b>' + esc(T('shop_use_boost', 'Destacar un Tic')) + '</b><span>' + esc(T('shop_use_boost_desc', '{{c}} monedas: durante {{h}} h sale {{x}} veces más en los feeds. Desde el menú ⋯ de tu Tic.').replace('{{c}}', cfg.boost.coins).replace('{{h}}', cfg.boost.hours).replace('{{x}}', cfg.boost.multiplier)) + '</span></div></div>' +
                '<div class="cn-row"><div class="cn-ic">' + SeeYouIcons.flame(20) + '</div><div><b>' + esc(T('shop_use_streak', 'Restaurar una racha')) + '</b><span>' + esc(T('shop_use_streak_desc2', 'Si pierdes la racha (hasta {{d}} días seguidos), la recuperas con un protector. Los consigues gratis cada mes o con monedas en la pestaña Rachas.').replace('{{d}}', cfg.restore.maxMissed)) + '</span></div></div></div>';
            el.innerHTML = html;
            el.addEventListener('click', function (e) {
                var b = e.target.closest('[data-pk]');
                if (!b || b.disabled) return;
                b.disabled = true;
                call('POST', '/api/shop/checkout', { packageId: b.dataset.pk }).then(function (res) {
                    if (res.ok && res.data.url) { window.location.href = res.data.url; return; }
                    b.disabled = false; toast(res.data.message || T('shop_pay_failed', 'No se pudo iniciar el pago'));
                });
            });
        });
    }

    /* ---------- restaurar racha ---------- */
    var CHECK = '<svg viewBox="0 0 24 24" width="58" height="58" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="rs-tick" pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    function restoreCard(info, label, onGo, dismissKey) {
        ensureStyle(); restoreCss();
        var old = document.querySelector('.rs-ov'); if (old) old.remove();
        var have = info.free ? (info.protectors || 1) : 0;
        var goTxt = info.free ? T('st_use_protector', 'Usar protector') : T('st_get_protector', 'Conseguir protector');
        var ov = document.createElement('div'); ov.className = 'rs-ov';
        ov.innerHTML = '<div class="rs-sheet" role="dialog" aria-modal="true"><div class="rs-flame dead"><div class="rs-fire"></div></div>' +
            '<div class="rs-title">' + esc(label) + '</div>' +
            '<div class="rs-chip ' + (have ? 'own' : 'none') + '"><span class="rs-sh">' + SeeYouIcons.shield(26) + '</span><span class="rs-n"><b class="o">' + have + '</b></span></div>' +
            '<button class="rs-go" type="button">' + esc(goTxt) + '</button>' +
            '<button class="rs-no" type="button">' + esc(T('shop_restore_no', 'Ahora no')) + '</button></div>';
        function close(remember) {
            if (remember) { try { sessionStorage.setItem(dismissKey, '1'); } catch (e) { } }
            if (ov._c) return; ov._c = true; ov.classList.add('is-closing');
            setTimeout(function () { try { ov.remove(); } catch (e) { } }, 280);
        }
        ov.querySelector('.rs-no').onclick = function () { close(true); };
        ov.querySelector('.rs-go').onclick = function () {
            if (!have) { close(false); setTimeout(function () { try { showLifesavers(); } catch (e) { } }, 220); return; }   // sin protectores: se consiguen en la pestaña Rachas
            var g = ov.querySelector('.rs-go'); g.disabled = true; g.textContent = '…';
            onGo().then(function (r) {
                if (r.ok) {
                    try { sessionStorage.setItem(dismissKey, '1'); } catch (e) { }
                    var fl = ov.querySelector('.rs-flame'), n = ov.querySelector('.rs-n');
                    ov.querySelector('.rs-sh').classList.add('used');
                    n.innerHTML = '<b class="o out">' + have + '</b><b class="o in">' + (have - 1) + '</b>';   // el numero baja con un giro
                    g.classList.add('gone'); ov.querySelector('.rs-no').classList.add('gone');
                    setTimeout(function () {
                        fl.classList.remove('dead'); fl.classList.add('ok');   // el fuego apagado se enciende
                        try { if (ov._anim) { ov._anim.setSpeed(1.6); setTimeout(function () { try { ov._anim.setSpeed(1); } catch (e) { } }, 900); } } catch (e) { }
                        var t = ov.querySelector('.rs-title'); t.classList.add('swap'); t.textContent = T('shop_restore_done', '¡Racha restaurada!');
                    }, 520);
                    setTimeout(function () { close(false); try { window.location.reload(); } catch (e) { } }, 1900);
                } else { g.disabled = false; g.textContent = goTxt; toast(r.data.message || T('shop_restore_fail', 'No se pudo restaurar')); }
            });
        };
        document.body.appendChild(ov);
        mountFire(ov.querySelector('.rs-fire'), function (anim) { ov._anim = anim; try { if (ov.querySelector('.rs-flame.dead')) anim.setSpeed(0.3); } catch (e) { } });
    }
    /* El mismo fueguito animado (Lottie) que la racha del perfil; si no carga, el emoji. */
    function mountFire(el, onAnim) {
        if (!el) return;
        function fallback() { if (el.isConnected && !el.querySelector('svg')) el.innerHTML = '<span class="rs-emo">🔥</span>'; }
        function go() {
            try { var an = window.lottie.loadAnimation({ container: el, renderer: 'svg', loop: true, autoplay: true, path: 'assets/fire.json' }); if (onAnim) onAnim(an); } catch (e) { fallback(); }
        }
        setTimeout(fallback, 3000);
        if (window.lottie) { go(); return; }
        var sc = document.createElement('script');
        sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/bodymovin/5.10.2/lottie.min.js';
        sc.onload = go; sc.onerror = fallback;
        document.head.appendChild(sc);
    }
    function restoreCss() {
        if (document.getElementById('shop-restore-style')) return;
        var st = document.createElement('style'); st.id = 'shop-restore-style';
        st.textContent = '.rs-ov{position:fixed;inset:0;z-index:2147483100;background:rgba(9,16,28,.62);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);display:flex;align-items:flex-end;justify-content:center;animation:rsFade .25s ease both}' +
            '.rs-sheet{width:100%;max-width:440px;box-sizing:border-box;background:var(--app-surface,#fff);color:var(--app-text,#1D1B20);border-radius:28px 28px 0 0;padding:28px 22px calc(26px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;align-items:center;gap:16px;text-align:center;animation:rsUp .5s cubic-bezier(.2,.9,.25,1.02) both;font-family:system-ui,-apple-system,sans-serif;overflow:hidden}' +
            '.rs-flame{position:relative;width:132px;height:132px;display:flex;align-items:center;justify-content:center;margin:-6px 0 -10px;animation:rsPop .65s cubic-bezier(.2,1.4,.4,1) .12s both}' +
            '.rs-flame:before{content:"";position:absolute;left:50%;top:56%;width:150px;height:150px;margin:-75px 0 0 -75px;border-radius:50%;background:radial-gradient(circle,rgba(251,146,60,.34),rgba(251,146,60,0) 68%);animation:rsGlowF 2.2s ease-in-out infinite}' +
            '.rs-fire{position:relative;width:132px;height:132px;opacity:1;filter:grayscale(0) brightness(1) drop-shadow(0 6px 10px rgba(255,121,24,.4));transition:filter 1.1s ease,opacity 1.1s ease}.rs-flame.dead .rs-fire{opacity:.85;filter:grayscale(1) brightness(.92) drop-shadow(0 6px 10px rgba(255,121,24,0))}.rs-flame.dead:before{opacity:0!important;animation:none}.rs-flame:before{transition:opacity 1s ease}.rs-fire svg{display:block}.rs-emo{font-size:80px;line-height:132px;display:block;text-align:center;animation:rsFlick 1.4s ease-in-out infinite}' +
            '.rs-flame:after{content:"";position:absolute;left:50%;top:56%;width:96px;height:96px;margin:-48px 0 0 -48px;border-radius:50%;border:3px solid rgba(249,115,22,.55);opacity:0;pointer-events:none}' +
            '.rs-flame.ok{animation:rsBounce .7s cubic-bezier(.2,1.4,.4,1) both}.rs-flame.ok:after{animation:rsBurst .9s ease-out both}' +
            '.rs-title{font-size:23px;font-weight:900;line-height:1.2;letter-spacing:-.01em;max-width:300px;animation:rsRise .5s ease .3s both}.rs-title.swap{animation:rsRise .45s ease both}' +
            '.rs-chip{display:inline-flex;align-items:center;gap:10px;border-radius:999px;padding:8px 22px;font-size:26px;font-weight:900;animation:rsPop .55s cubic-bezier(.2,1.4,.4,1) .42s both}.rs-chip.own{background:#FFF3D6;color:#7A4E00}.rs-chip.none{background:#EEF1F6;color:#8A93A5}.rs-chip.none .rs-sh{filter:grayscale(1);opacity:.7}' +
            '.rs-chip.own .rs-sh{color:#B45309}.rs-chip.none .rs-sh{color:#8A93A5}.sk-ic{color:#9A3412}.sk-ic svg{display:block}' +
            '.rs-sh{display:inline-block;animation:rsWiggle 3.2s ease-in-out 1.6s infinite}.rs-sh.used{animation:rsUsed .5s ease both}' +
            '.rs-n{position:relative;display:inline-block;height:1.15em;line-height:1.15em;min-width:.7em;overflow:hidden;text-align:center}.rs-n b{display:block;font-weight:900}.rs-n b.out{animation:rsOut .45s ease .1s both}.rs-n b.in{position:absolute;left:0;right:0;top:0;animation:rsIn .45s ease .1s both}' +
            '.rs-go{position:relative;overflow:hidden;appearance:none;border:0;width:100%;border-radius:999px;padding:17px 20px;font:900 17px system-ui,sans-serif;color:#fff;background:linear-gradient(180deg,#FB923C,#E8651A);box-shadow:0 12px 26px -10px rgba(232,101,26,.8);cursor:pointer;margin-top:4px;transition:transform .12s,opacity .3s,max-height .35s,padding .35s,margin .35s;animation:rsRise .5s ease .52s both}' +
            '.rs-go:after{content:"";position:absolute;top:0;bottom:0;width:60px;left:-80px;background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);transform:skewX(-18deg);animation:rsShine 3.6s ease-in-out 1.6s infinite}.rs-go:active{transform:scale(.97)}.rs-go[disabled]{opacity:.7}' +
            '.rs-no{appearance:none;background:none;border:0;color:#8A93A5;font:600 13.5px system-ui,sans-serif;padding:6px 14px;cursor:pointer;animation:rsRise .5s ease .62s both;transition:opacity .3s}' +
            '.rs-go.gone,.rs-no.gone{animation:none!important;opacity:0;pointer-events:none;max-height:0;padding-top:0;padding-bottom:0;margin:-8px 0}' +
            '.rs-ov.is-closing{animation:rsFadeOut .26s ease both;pointer-events:none}.rs-ov.is-closing .rs-sheet{animation:rsDown .28s cubic-bezier(.4,0,.8,.6) both}' +
            '@keyframes rsFade{from{opacity:0}to{opacity:1}}@keyframes rsFadeOut{from{opacity:1}to{opacity:0}}@keyframes rsUp{from{transform:translateY(100%)}to{transform:none}}@keyframes rsDown{from{transform:none}to{transform:translateY(105%)}}' +
            '@keyframes rsPop{0%{transform:scale(.4);opacity:0}100%{transform:scale(1);opacity:1}}@keyframes rsRise{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}@keyframes rsFlick{0%,100%{transform:scale(1) rotate(-3deg)}50%{transform:scale(1.1) rotate(3deg)}}' +
            '@keyframes rsRing{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.55);opacity:0}}@keyframes rsBurst{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.9);opacity:0}}@keyframes rsBounce{0%{transform:scale(.8)}60%{transform:scale(1.12)}100%{transform:scale(1)}}@keyframes rsDraw{to{stroke-dashoffset:0}}@keyframes rsGlowF{0%,100%{opacity:.7;transform:scale(1)}50%{opacity:1;transform:scale(1.12)}}@keyframes rsBlaze{0%{filter:drop-shadow(0 6px 10px rgba(255,121,24,.4)) brightness(1)}40%{filter:drop-shadow(0 0 26px rgba(255,160,40,.95)) brightness(1.25)}100%{filter:drop-shadow(0 6px 10px rgba(255,121,24,.4)) brightness(1)}}' +
            '@keyframes rsWiggle{0%,86%,100%{transform:rotate(0)}90%{transform:rotate(-14deg)}94%{transform:rotate(12deg)}97%{transform:rotate(-6deg)}}@keyframes rsUsed{0%{transform:scale(1)}40%{transform:scale(1.35) rotate(-10deg)}100%{transform:scale(1)}}' +
            '@keyframes rsOut{to{transform:translateY(-100%);opacity:0}}@keyframes rsIn{from{transform:translateY(100%);opacity:0}to{transform:none;opacity:1}}@keyframes rsShine{0%,60%{left:-80px}100%{left:120%}}' +
            '@media(prefers-reduced-motion:reduce){.rs-ov,.rs-sheet,.rs-flame,.rs-flame:before,.rs-flame:after,.rs-fire,.rs-emo,.rs-title,.rs-chip,.rs-sh,.rs-go,.rs-go:after,.rs-no,.rs-n b,.rs-tick,.rs-ov.is-closing,.rs-ov.is-closing .rs-sheet{animation:none!important}.rs-tick{stroke-dashoffset:0}}';
        document.head.appendChild(st);
    }
    function checkStreakBanner() {
        call('GET', '/api/streak/restore-info').then(function (r) {
            var i = r.data;
            if (!r.ok || !i.lost || !i.canRestore) return;
            var key = 'seeyou-restore-dismiss:' + i.days + ':' + i.missed;
            try { if (sessionStorage.getItem(key)) return; } catch (e) { }
            restoreCard(i, T('shop_restore_title', 'Has perdido tu racha de {{d}} días').replace('{{d}}', i.days), function () { return call('POST', '/api/streak/restore', { buy: false }); }, key);
        });
    }
    function chatStreakHint(friendId) {
        if (!friendId) return;
        call('GET', '/api/streak/restore-info?friendId=' + encodeURIComponent(friendId)).then(function (r) {
            var i = r.data;
            if (!r.ok || !i.lost || !i.canRestore) return;
            var key = 'seeyou-restore-dismiss:chat:' + friendId + ':' + i.days + ':' + i.missed;
            try { if (sessionStorage.getItem(key)) return; } catch (e) { }
            restoreCard(i, T('shop_restore_chat_title', 'Habéis perdido vuestra racha de {{d}} días').replace('{{d}}', i.days), function () { return call('POST', '/api/streak/restore', { friendId: friendId, buy: false }); }, key);
        });
    }

    /* ---------- protectores de racha (pestaña "Rachas" de las monedas) ---------- */
    function coinDot(n) { return '<svg width="' + n + '" height="' + n + '" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#F5B82E"/><circle cx="32" cy="32" r="22" fill="#FFE07A"/></svg>'; }
    function streakCss() {
        if (document.getElementById('shop-streak-style')) return;
        var st = document.createElement('style'); st.id = 'shop-streak-style';
        st.textContent = '.sk-card{border:1px solid var(--cn-border,#E3E7EF);border-radius:18px;padding:16px;margin:0 0 12px;display:flex;flex-direction:column;gap:14px}' +
            '.sk-h{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:800}.sk-ic{width:38px;height:38px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-size:20px;flex:none}' +
            '.sk-nums{display:flex;gap:10px}.sk-n{flex:1;border-radius:14px;padding:12px}.sk-n b{display:block;font-size:28px;font-weight:900;line-height:1}.sk-n b small{font-size:15px;font-weight:700}.sk-n span{display:block;font-size:13px;font-weight:700;margin-top:4px}' +
            '.sk-n.free{background:#FFF3D6;color:#7A4E00}.sk-n.own{background:var(--cn-soft,#F4F6FB);color:var(--cn-text,#1B3A5C)}' +
            '.sk-buy{appearance:none;border:0;border-radius:999px;padding:14px 18px;font:800 15px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;background:#1B3A5C;color:#fff;width:100%}.sk-buy[disabled]{opacity:.55}' +
            '.sk-buy.alt{background:transparent;color:#1B3A5C;border:1.5px solid #1B3A5C}' +
            '.sk-ov{position:fixed;inset:0;z-index:2147483200;background:rgba(9,16,28,.55);display:flex;align-items:flex-end;justify-content:center;animation:skFade .22s ease both}.sk-ov .sk-sheet{animation:skUp .4s cubic-bezier(.2,.9,.25,1.02) both}.sk-ov.is-closing{animation:skFadeOut .24s ease both;pointer-events:none}.sk-ov.is-closing .sk-sheet{animation:skDown .26s cubic-bezier(.4,0,.8,.6) both}@keyframes skFade{from{opacity:0}to{opacity:1}}@keyframes skFadeOut{from{opacity:1}to{opacity:0}}@keyframes skUp{from{transform:translateY(100%)}to{transform:none}}@keyframes skDown{from{transform:none}to{transform:translateY(105%)}}@media(prefers-reduced-motion:reduce){.sk-ov,.sk-ov .sk-sheet,.sk-ov.is-closing,.sk-ov.is-closing .sk-sheet{animation:none}}.sk-sheet{width:100%;max-width:520px;background:var(--app-surface,#fff);color:var(--app-text,#1D1B20);border-radius:26px 26px 0 0;padding:16px 20px calc(24px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:16px;font-family:inherit}' +
            '.sk-lad{border:1px solid rgba(128,128,128,.25);border-radius:16px;overflow:hidden}.sk-lad div{display:flex;padding:13px 14px;font-size:15px;color:#5B6577}.sk-lad div+div{border-top:1px solid rgba(128,128,128,.25)}.sk-lad div:first-child{background:#EAF1FF;color:#1B3A5C;font-weight:800}.sk-lad span{margin-left:auto;font-weight:800}' +
            '.sk-bal{display:flex;justify-content:space-between;background:rgba(128,128,128,.12);border-radius:14px;padding:13px 14px;font-size:15px}.sk-cancel{background:none;border:0;color:#2F6FDD;font:700 14.5px system-ui,sans-serif;padding:4px;cursor:pointer}';
        document.head.appendChild(st);
    }
    function ladder(kind, bought) { var base = kind === 'chat' ? 10 : 20, step = kind === 'chat' ? 2 : 4; return [0, 1, 2].map(function (i) { return base + step * (bought + i); }); }
    function mountStreaks(el, userId, onBalance) {
        if (!el) return;
        streakCss();
        el.innerHTML = '<div class="cn-empty">' + esc(T('tic_loading', 'Cargando…')) + '</div>';
        function draw(d) {
            function card(kind, w, icon, bg, title, alt) {
                return '<div class="sk-card"><div class="sk-h"><div class="sk-ic" style="background:' + bg + '">' + icon + '</div>' + esc(title) + '</div>' +
                    '<div class="sk-nums"><div class="sk-n free"><b>' + w.free + '<small> / ' + w.freeTotal + '</small></b><span>' + esc(T('st_free', 'Gratis este mes')) + '</span></div>' +
                    '<div class="sk-n own"><b>' + w.stock + '</b><span>' + esc(T('st_bought', 'Comprados')) + '</span></div></div>' +
                    '<button type="button" class="sk-buy' + (alt ? ' alt' : '') + '" data-kind="' + kind + '">' + esc(T('st_buy', 'Comprar · {{c}}').replace('{{c}}', w.price)) + coinDot(18) + '</button></div>';
            }
            el.innerHTML = card('chat', d.chat, SeeYouIcons.chat(22), '#DBEAFE', T('st_chat_title', 'Protectores de chat'), false) + card('tic', d.tic, SeeYouIcons.flame(22), '#FFEDD5', T('st_tic_title', 'Protectores de racha de Tics'), true);
        }
        function load() { return call('GET', '/api/streak/protectors').then(function (r) { if (!el.isConnected) return; if (!r.ok) { el.innerHTML = '<div class="cn-empty">' + esc(r.data.message || T('generic_connection_error', 'Error de conexión')) + '</div>'; return; } draw(r.data); }); }
        el.onclick = function (e) {
            var b = e.target.closest('.sk-buy'); if (!b || b.disabled) return;
            confirmBuy(b.dataset.kind);
        };
        function confirmBuy(kind) {
            Promise.all([call('GET', '/api/streak/protectors'), call('GET', '/api/coins/' + encodeURIComponent(userId) + '?limit=1')]).then(function (rs) {
                if (!rs[0].ok) { toast(rs[0].data.message || T('generic_connection_error', 'Error de conexión')); return; }
                var w = rs[0].data[kind], bal = Number(rs[1].data && rs[1].data.balance) || 0, lad = ladder(kind, w.boughtMonth);
                var ov = document.createElement('div'); ov.className = 'sk-ov';
                ov.innerHTML = '<div class="sk-sheet"><div style="font-size:19px;font-weight:800">' + esc(kind === 'chat' ? T('st_chat_title', 'Protectores de chat') : T('st_tic_title', 'Protectores de racha de Tics')) + '</div>' +
                    '<div class="sk-lad"><div>' + esc(T('st_next', 'Siguiente')) + '<span>' + lad[0] + '</span></div><div>' + esc(T('st_then', 'Después')) + '<span>' + lad[1] + '</span></div><div>' + esc(T('st_then', 'Después')) + '<span>' + lad[2] + '</span></div></div>' +
                    '<div class="sk-bal"><span>' + esc(T('st_my_coins', 'Tus monedas')) + '</span><b>' + bal + ' <span style="color:#5B6577;font-weight:700">→ ' + (bal - w.price) + '</span></b></div>' +
                    '<button type="button" class="sk-buy" data-go="1"' + (bal < w.price ? ' disabled' : '') + '>' + esc(T('st_buy_for', 'Comprar por {{c}}').replace('{{c}}', w.price)) + coinDot(18) + '</button>' +
                    '<button type="button" class="sk-cancel" data-no="1">' + esc(T('cr_dialog_cancel', 'Cancelar')) + '</button></div>';
                function close() { if (ov._c) return; ov._c = true; ov.classList.add('is-closing'); setTimeout(function () { try { ov.remove(); } catch (e2) { } }, 280); }
                ov.addEventListener('click', function (e3) { if (e3.target === ov || e3.target.closest('[data-no]')) close(); });
                ov.querySelector('[data-go]').onclick = function () {
                    var g = this; g.disabled = true;
                    call('POST', '/api/streak/protectors/buy', { kind: kind }).then(function (r) {
                        if (r.ok) { close(); toast(T('st_bought_ok', 'Protector comprado')); draw(r.data); if (onBalance && r.data.balance != null) onBalance(r.data.balance); }
                        else { g.disabled = false; toast(r.data.message || T('generic_connection_error', 'Error de conexión')); }
                    });
                };
                document.body.appendChild(ov);
            });
        }
        load();
    }
    // Al tocar la racha (perfil o chat) se abre la pestaña Rachas de las monedas.
    function showLifesavers() {
        var uid = ''; try { uid = localStorage.getItem('current_user_id') || ''; } catch (e) { }
        try { if (window.SeeYouCoins && SeeYouCoins.openSheet && uid) SeeYouCoins.openSheet(uid, 'streaks'); } catch (e) { }
    }

    // Vuelta desde el pago (Stripe)
    try {
        var q = new URLSearchParams(location.search).get('coins');
        if (q === 'ok') { try { var u = new URL(location.href); u.searchParams.delete('coins'); history.replaceState(null, '', u.pathname + (u.search || '') + u.hash); } catch (e) { } }   // se quita ?coins=ok de la URL: el aviso sale solo esta vez
        if (q === 'ok') { document.addEventListener('DOMContentLoaded', function () { toast(T('shop_paid', '¡Pago recibido! Tus monedas llegan en unos segundos.')); }); }
    } catch (e) { }

    window.SeeYouShop = { mountShop: mountShop, checkStreakBanner: checkStreakBanner, chatStreakHint: chatStreakHint, showLifesavers: showLifesavers, mountStreaks: mountStreaks };
})();
