/*
 * SeeYou · tienda de monedas (interfaz).
 *   SeeYouShop.mountShop(el)            -> paquetes de monedas + que se puede hacer con ellas (hoja de monedas)
 *   SeeYouShop.checkStreakBanner()      -> si la racha del perfil se ha roto, ofrece restaurarla con monedas
 *   SeeYouShop.chatStreakHint(friendId) -> igual, para la racha de un chat con un amigo
 * Destacar un Tic se hace desde el menu del propio Tic (tics_ui.js).
 */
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
            '<div class="cn-row"><div class="cn-ic">🚀</div><div><b>' + esc(T('shop_use_boost', 'Destacar un Tic')) + '</b><span>' + esc(T('shop_use_boost_desc', '{{c}} monedas: durante {{h}} h sale {{x}} veces más en los feeds. Desde el menú ⋯ de tu Tic.').replace('{{c}}', cfg.boost.coins).replace('{{h}}', cfg.boost.hours).replace('{{x}}', cfg.boost.multiplier)) + '</span></div></div>' +
            '<div class="cn-row"><div class="cn-ic">🔥</div><div><b>' + esc(T('shop_use_streak', 'Restaurar una racha')) + '</b><span>' + esc(T('shop_use_streak_desc2', 'Si pierdes la racha (hasta {{d}} días seguidos), la recuperas con un protector. Los consigues gratis cada mes o con monedas en la pestaña Rachas.').replace('{{d}}', cfg.restore.maxMissed)) + '</span></div></div></div>';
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
                '<div class="cn-row"><div class="cn-ic">🚀</div><div><b>' + esc(T('shop_use_boost', 'Destacar un Tic')) + '</b><span>' + esc(T('shop_use_boost_desc', '{{c}} monedas: durante {{h}} h sale {{x}} veces más en los feeds. Desde el menú ⋯ de tu Tic.').replace('{{c}}', cfg.boost.coins).replace('{{h}}', cfg.boost.hours).replace('{{x}}', cfg.boost.multiplier)) + '</span></div></div>' +
                '<div class="cn-row"><div class="cn-ic">🔥</div><div><b>' + esc(T('shop_use_streak', 'Restaurar una racha')) + '</b><span>' + esc(T('shop_use_streak_desc2', 'Si pierdes la racha (hasta {{d}} días seguidos), la recuperas con un protector. Los consigues gratis cada mes o con monedas en la pestaña Rachas.').replace('{{d}}', cfg.restore.maxMissed)) + '</span></div></div></div>';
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
    function restoreCard(info, label, onGo, dismissKey) {
        ensureStyle();
        var old = document.querySelector('.shop-banner'); if (old) old.remove();
        var b = document.createElement('div'); b.className = 'shop-banner';
        var goTxt = info.free ? T('shop_restore_btn', 'Restaurar') : T('st_buy_restore', 'Comprar y restaurar · {{c}}').replace('{{c}}', info.buyPrice || info.cost || '');
        b.innerHTML = '<button class="sb-x" type="button" aria-label="Cerrar">×</button><b>🔥 ' + esc(label) + '</b><div>' + esc(info.free ? T('shop_restore_protector', 'Usa un protector (te quedan {{n}}).').replace('{{n}}', info.protectors || 1) : T('shop_restore_buy', 'No te quedan protectores. Puedes comprar uno y usarlo ahora.')) + '</div>' +
            '<div class="sb-row"><button class="go" type="button">' + esc(goTxt) + '</button><button class="no" type="button">' + esc(T('shop_restore_no', 'Ahora no')) + '</button></div>';
        function close(remember) { if (remember) { try { sessionStorage.setItem(dismissKey, '1'); } catch (e) { } } b.remove(); }
        b.querySelector('.sb-x').onclick = function () { close(true); };
        b.querySelector('.no').onclick = function () { close(true); };
        b.querySelector('.go').onclick = function () {
            var g = b.querySelector('.go'); g.disabled = true; g.textContent = '…';
            onGo().then(function (r) {
                if (r.ok) { close(true); toast(T('shop_restore_done', '¡Racha restaurada!')); setTimeout(function () { try { window.location.reload(); } catch (e) { } }, 900); }
                else {
                    g.disabled = false; g.textContent = goTxt; toast(r.data.message || T('shop_restore_fail', 'No se pudo restaurar'));
                    if (r.status === 402 && window.SeeYouAdMob && SeeYouAdMob.mountOffer && !b.querySelector('.rw-offer')) {
                        var uid = ''; try { uid = localStorage.getItem('current_user_id') || localStorage.getItem('current_user') || ''; } catch (e) { }
                        var slot = document.createElement('div'); b.insertBefore(slot, b.querySelector('.sb-row'));
                        SeeYouAdMob.mountOffer(slot, uid, { need: Number(info.buyPrice || info.cost) || 0, onEarned: function () { slot.remove(); g.click(); } });
                    }
                }
            });
        };
        document.body.appendChild(b);
    }
    function checkStreakBanner() {
        call('GET', '/api/streak/restore-info').then(function (r) {
            var i = r.data;
            if (!r.ok || !i.lost || !i.canRestore) return;
            var key = 'seeyou-restore-dismiss:' + i.days + ':' + i.missed;
            try { if (sessionStorage.getItem(key)) return; } catch (e) { }
            restoreCard(i, T('shop_restore_title', 'Has perdido tu racha de {{d}} días').replace('{{d}}', i.days), function () { return call('POST', '/api/streak/restore', { buy: !i.free }); }, key);
        });
    }
    function chatStreakHint(friendId) {
        if (!friendId) return;
        call('GET', '/api/streak/restore-info?friendId=' + encodeURIComponent(friendId)).then(function (r) {
            var i = r.data;
            if (!r.ok || !i.lost || !i.canRestore) return;
            var key = 'seeyou-restore-dismiss:chat:' + friendId + ':' + i.days + ':' + i.missed;
            try { if (sessionStorage.getItem(key)) return; } catch (e) { }
            restoreCard(i, T('shop_restore_chat_title', 'Habéis perdido vuestra racha de {{d}} días').replace('{{d}}', i.days), function () { return call('POST', '/api/streak/restore', { friendId: friendId, buy: !i.free }); }, key);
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
            '.sk-ov{position:fixed;inset:0;z-index:2147483200;background:rgba(9,16,28,.55);display:flex;align-items:flex-end;justify-content:center}.sk-sheet{width:100%;max-width:520px;background:var(--app-surface,#fff);color:var(--app-text,#1D1B20);border-radius:26px 26px 0 0;padding:16px 20px calc(24px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:16px;font-family:inherit}' +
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
            el.innerHTML = card('chat', d.chat, '💬', '#DBEAFE', T('st_chat_title', 'Protectores de chat'), false) + card('tic', d.tic, '🔥', '#FFEDD5', T('st_tic_title', 'Protectores de racha de Tics'), true);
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
                function close() { try { ov.remove(); } catch (e2) { } }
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
