/* Editor de stickers de SeeYou.
 * Uso: StickerEditor.edit(file) -> Promise<string|null>  (data URL webp/png con transparencia; null si se cancela)
 * El resultado se sube por el sistema de stickers de siempre (POST /api/stickers).
 */
(function () {
    'use strict';
    if (window.StickerEditor) return;

    var W = 1000;                 // ancho del lienzo en "unidades de diseño"
    var OUT = 512;                // lado largo del sticker exportado
    var COLORS = ['#FFFFFF', '#0B2A4A', '#2F6FDD', '#9CC7FF', '#FFD84D', '#FF5D5D', '#3CCB7F', '#FF8AD0', '#111111'];
    var FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif';
    var SIZES = { min: 40, max: 320 };

    function T(k, es) { try { if (window.CONFIG && CONFIG.translate) return CONFIG.translate(k, es); } catch (e) { } return es; }
    function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function lum(hex) { var n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; }

    var ICON = {
        close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg>',
        redo: '<svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/></svg>'
    };

    function loadCss() {
        if (document.getElementById('se-css')) return;
        var l = document.createElement('link'); l.id = 'se-css'; l.rel = 'stylesheet'; l.href = 'css/sticker_editor.css?v=1';
        document.head.appendChild(l);
    }

    function loadImage(file) {
        return new Promise(function (resolve, reject) {
            var fr = new FileReader();
            fr.onerror = function () { reject(new Error('read')); };
            fr.onload = function () {
                var img = new Image();
                img.onerror = function () { reject(new Error('img')); };
                img.onload = function () {
                    // Se reduce a 1600 px como máximo: edición fluida y menos memoria
                    var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
                    var cv = document.createElement('canvas');
                    cv.width = Math.max(1, Math.round(img.naturalWidth * k));
                    cv.height = Math.max(1, Math.round(img.naturalHeight * k));
                    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
                    resolve(cv);
                };
                img.src = fr.result;
            };
            fr.readAsDataURL(file);
        });
    }

    function edit(file) {
        return new Promise(function (resolve) {
            loadCss();
            var done = false;
            function finish(v) { if (done) return; done = true; teardown(); resolve(v); }

            var src = null;                    // canvas con la foto
            var state = { shape: 'square', photo: { x: 0, y: 0, s: 1, r: 0 }, texts: [] };
            var past = [], future = [];
            var sel = 'photo';                 // 'photo' o id de texto
            var tab = 'crop';
            var H = W;                         // alto del lienzo (según forma)
            var scale = 1;                     // px por unidad de diseño
            var nextId = 1;

            // ───────── DOM ─────────
            var ov = el('div', 'se-ov'); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', T('se_title', 'Crear sticker'));
            var top = el('div', 'se-top');
            var bClose = el('button', 'se-ib', ICON.close); bClose.type = 'button'; bClose.setAttribute('aria-label', T('se_cancel', 'Cancelar'));
            var bUndo = el('button', 'se-ib', ICON.undo); bUndo.type = 'button'; bUndo.setAttribute('aria-label', T('se_undo', 'Deshacer'));
            var bRedo = el('button', 'se-ib', ICON.redo); bRedo.type = 'button'; bRedo.setAttribute('aria-label', T('se_redo', 'Rehacer'));
            var title = el('h2', '', T('se_title', 'Crear sticker'));
            var bSave = el('button', 'se-save', T('se_save', 'Guardar')); bSave.type = 'button';
            top.appendChild(bClose); top.appendChild(bUndo); top.appendChild(title); top.appendChild(bRedo); top.appendChild(bSave);

            var stage = el('div', 'se-stage');
            var wrap = el('div', 'se-canvas-wrap');
            var cv = el('canvas'); wrap.appendChild(cv); stage.appendChild(wrap);
            var hint = el('div', 'se-hint', T('se_hint', 'Arrastra para mover · pellizca para ampliar y girar'));
            stage.appendChild(hint);
            var loading = el('div', 'se-load', T('se_loading', 'Cargando…')); stage.appendChild(loading);

            var panel = el('div', 'se-panel');
            var tabs = el('div', 'se-tabs');
            var tCrop = el('button', 'se-tab on', T('se_tab_crop', 'Recorte')); tCrop.type = 'button';
            var tText = el('button', 'se-tab', T('se_tab_text', 'Texto')); tText.type = 'button';
            tabs.appendChild(tCrop); tabs.appendChild(tText);

            // Panel recorte
            var pCrop = el('div', 'se-pane on');
            var chips = el('div', 'se-chips');
            var SHAPES = [['free', T('se_free', 'Libre')], ['square', T('se_square', 'Cuadrado')], ['circle', T('se_circle', 'Círculo')]];
            var shapeBtns = {};
            SHAPES.forEach(function (s) { var b = el('button', 'se-chip', s[1]); b.type = 'button'; b.setAttribute('data-shape', s[0]); shapeBtns[s[0]] = b; chips.appendChild(b); });
            var rowZoom = el('div', 'se-row'); rowZoom.innerHTML = '<label>' + T('se_zoom', 'Tamaño') + '</label>';
            var zoom = el('input'); zoom.type = 'range'; zoom.min = '30'; zoom.max = '600'; zoom.step = '1'; rowZoom.appendChild(zoom);
            var rowRot = el('div', 'se-row'); rowRot.innerHTML = '<label>' + T('se_rotate', 'Girar') + '</label>';
            var rot = el('input'); rot.type = 'range'; rot.min = '-180'; rot.max = '180'; rot.step = '1'; rowRot.appendChild(rot);
            pCrop.appendChild(chips); pCrop.appendChild(rowZoom); pCrop.appendChild(rowRot);

            // Panel texto
            var pText = el('div', 'se-pane');
            var rowAdd = el('div', 'se-chips');
            var bAdd = el('button', 'se-chip blue', '+ ' + T('se_add_text', 'Añadir texto')); bAdd.type = 'button';
            var bDel = el('button', 'se-chip danger', T('se_delete', 'Eliminar')); bDel.type = 'button';
            rowAdd.appendChild(bAdd); rowAdd.appendChild(bDel);
            var tEmpty = el('p', 'se-empty', T('se_text_empty', 'Pulsa «Añadir texto» y escribe lo que quieras. Luego muévelo con el dedo.'));
            var tCtl = el('div');
            var txt = el('input', 'se-text'); txt.type = 'text'; txt.maxLength = 60; txt.placeholder = T('se_text_ph', 'Escribe aquí'); txt.setAttribute('autocomplete', 'off');
            var rowSz = el('div', 'se-row'); rowSz.innerHTML = '<label>' + T('se_size', 'Tamaño') + '</label>';
            var sz = el('input'); sz.type = 'range'; sz.min = String(SIZES.min); sz.max = String(SIZES.max); sz.step = '1'; rowSz.appendChild(sz);
            var rowRt = el('div', 'se-row'); rowRt.innerHTML = '<label>' + T('se_rotate', 'Girar') + '</label>';
            var trot = el('input'); trot.type = 'range'; trot.min = '-180'; trot.max = '180'; trot.step = '1'; rowRt.appendChild(trot);
            var sw = el('div', 'se-sw');
            COLORS.forEach(function (c) { var b = el('button'); b.type = 'button'; b.style.background = c; b.setAttribute('data-c', c); b.setAttribute('aria-label', c); sw.appendChild(b); });
            var rowOut = el('div', 'se-chips'); rowOut.style.marginTop = '8px';
            var bOut = el('button', 'se-chip', T('se_outline', 'Con contorno')); bOut.type = 'button';
            rowOut.appendChild(bOut);
            tCtl.appendChild(txt); tCtl.appendChild(rowSz); tCtl.appendChild(rowRt); tCtl.appendChild(sw); tCtl.appendChild(rowOut);
            pText.appendChild(rowAdd); pText.appendChild(tEmpty); pText.appendChild(tCtl);

            panel.appendChild(tabs); panel.appendChild(pCrop); panel.appendChild(pText);
            ov.appendChild(top); ov.appendChild(stage); ov.appendChild(panel);
            document.body.appendChild(ov);
            var prevOverflow = document.documentElement.style.overflow;
            document.documentElement.style.overflow = 'hidden';
            requestAnimationFrame(function () { ov.classList.add('show'); });

            function teardown() {
                window.removeEventListener('resize', layout);
                document.removeEventListener('keydown', onKey, true);
                if (window.visualViewport) window.visualViewport.removeEventListener('resize', layout);
                document.documentElement.style.overflow = prevOverflow;
                ov.classList.remove('show');
                setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 200);
            }

            // ───────── estado / historial ─────────
            function snap() { return JSON.stringify(state); }
            function pushHistory() {
                var s = snap();
                if (past.length && past[past.length - 1] === s) return;
                past.push(s); if (past.length > 60) past.shift();
                future = []; syncButtons();
            }
            function restore(s) {
                state = JSON.parse(s);
                if (sel !== 'photo' && !getText(sel)) sel = 'photo';
                relayout(); syncAll();
            }
            function undo() { if (!past.length) return; future.push(snap()); restore(past.pop()); syncButtons(); }
            function redo() { if (!future.length) return; past.push(snap()); restore(future.pop()); syncButtons(); }
            function getText(id) { for (var i = 0; i < state.texts.length; i++) if (state.texts[i].id === id) return state.texts[i]; return null; }

            // ───────── geometría ─────────
            function stageRatio() {
                if (state.shape !== 'free' || !src) return 1;
                return clamp(src.height / src.width, 0.6, 1.6);
            }
            function layout() {
                if (done) return;
                H = Math.round(W * stageRatio());
                var availW = Math.max(120, stage.clientWidth - 28);
                var availH = Math.max(120, stage.clientHeight - 28 - 18);
                var pw = Math.min(availW, availH * (W / H));
                var ph = pw * (H / W);
                var dpr = Math.min(2.5, window.devicePixelRatio || 1);
                cv.style.width = Math.round(pw) + 'px'; cv.style.height = Math.round(ph) + 'px';
                cv.width = Math.round(pw * dpr); cv.height = Math.round(ph * dpr);
                scale = cv.width / W;
                applyWrapShape(pw, ph);
                draw();
            }
            function applyWrapShape(pw, ph) {
                wrap.style.borderRadius = state.shape === 'circle' ? '50%' : state.shape === 'square' ? (56 * pw / W) + 'px' : '10px';
                wrap.style.overflow = 'hidden';
            }
            function relayout() { layout(); }

            function baseScale() { return src ? Math.max(W / src.width, H / src.height) : 1; }

            var measureCtx = document.createElement('canvas').getContext('2d');
            function fontFor(t) { return '800 ' + t.sz + 'px ' + FONT; }
            function textLines(t) { return String(t.t || '').split('\n'); }
            function textBox(t) {
                measureCtx.font = fontFor(t);
                var ls = textLines(t), w = 0;
                ls.forEach(function (l) { w = Math.max(w, measureCtx.measureText(l || ' ').width); });
                return { w: w, h: t.sz * 1.18 * ls.length };
            }

            function render(ctx, k, wOut, hOut, forExport) {
                ctx.save();
                ctx.clearRect(0, 0, wOut, hOut);
                ctx.scale(k, k);
                // máscara de la forma
                ctx.beginPath();
                if (state.shape === 'circle') ctx.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, Math.PI * 2);
                else if (state.shape === 'square') rr(ctx, 0, 0, W, H, 56);
                else rr(ctx, 0, 0, W, H, 0);
                ctx.clip();
                if (src) {
                    var p = state.photo;
                    ctx.save();
                    ctx.translate(W / 2 + p.x, H / 2 + p.y);
                    ctx.rotate(p.r * Math.PI / 180);
                    var bs = baseScale() * p.s;
                    ctx.scale(bs, bs);
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(src, -src.width / 2, -src.height / 2);
                    ctx.restore();
                }
                state.texts.forEach(function (t) { drawText(ctx, t); });
                ctx.restore();
                if (!forExport) drawSelection(ctx, k);
            }
            function rr(ctx, x, y, w, h, r) {
                if (!r) { ctx.rect(x, y, w, h); return; }
                ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
            }
            function drawText(ctx, t) {
                ctx.save();
                ctx.translate(W / 2 + t.x, H / 2 + t.y);
                ctx.rotate(t.r * Math.PI / 180);
                ctx.scale(t.s, t.s);
                ctx.font = fontFor(t); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.miterLimit = 2;
                var ls = textLines(t), lh = t.sz * 1.18, y0 = -(ls.length - 1) * lh / 2;
                ls.forEach(function (l, i) {
                    if (t.o) { ctx.lineWidth = Math.max(4, t.sz * 0.2); ctx.strokeStyle = lum(t.c) > 0.6 ? '#0B2A4A' : '#FFFFFF'; ctx.strokeText(l, 0, y0 + i * lh); }
                    ctx.fillStyle = t.c; ctx.fillText(l, 0, y0 + i * lh);
                });
                ctx.restore();
            }
            function drawSelection(ctx, k) {
                if (sel === 'photo') return;
                var t = getText(sel); if (!t) return;
                var b = textBox(t);
                ctx.save();
                ctx.scale(k, k);
                ctx.translate(W / 2 + t.x, H / 2 + t.y); ctx.rotate(t.r * Math.PI / 180); ctx.scale(t.s, t.s);
                ctx.setLineDash([14, 10]); ctx.lineWidth = 3 / Math.max(.4, t.s); ctx.strokeStyle = '#2F6FDD';
                ctx.strokeRect(-b.w / 2 - 16, -b.h / 2 - 8, b.w + 32, b.h + 16);
                ctx.restore();
            }
            function draw() { if (cv.width) render(cv.getContext('2d'), scale, cv.width, cv.height, false); }

            // ───────── gestos ─────────
            var ptrs = {}, g = null;
            function pt(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H, cx: e.clientX, cy: e.clientY }; }
            function hitText(p) {
                for (var i = state.texts.length - 1; i >= 0; i--) {
                    var t = state.texts[i], b = textBox(t);
                    var dx = p.x - (W / 2 + t.x), dy = p.y - (H / 2 + t.y), a = -t.r * Math.PI / 180;
                    var lx = (dx * Math.cos(a) - dy * Math.sin(a)) / t.s, ly = (dx * Math.sin(a) + dy * Math.cos(a)) / t.s;
                    if (Math.abs(lx) <= b.w / 2 + 28 && Math.abs(ly) <= b.h / 2 + 28) return t;
                }
                return null;
            }
            function targetObj() { return sel === 'photo' ? state.photo : getText(sel); }
            function startGesture() {
                var ids = Object.keys(ptrs), o = targetObj(); if (!o) return;
                if (ids.length === 1) {
                    g = { m: 'drag', sx: ptrs[ids[0]].x, sy: ptrs[ids[0]].y, ox: o.x, oy: o.y, moved: false, before: snap() };
                } else if (ids.length >= 2) {
                    var a = ptrs[ids[0]], b = ptrs[ids[1]];
                    g = { m: 'pinch', d0: Math.hypot(b.x - a.x, b.y - a.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, ox: o.x, oy: o.y, s0: o.s, r0: o.r, moved: true, before: g ? g.before : snap() };
                }
            }
            cv.addEventListener('pointerdown', function (e) {
                e.preventDefault();
                try { cv.setPointerCapture(e.pointerId); } catch (er) { }
                var p = pt(e);
                var first = Object.keys(ptrs).length === 0;
                ptrs[e.pointerId] = p;
                if (first) {
                    var h = hitText(p);
                    var ns = h ? h.id : 'photo';
                    if (ns !== sel) { sel = ns; syncAll(); }
                    if (h) setTab('text'); else if (tab === 'text' && sel === 'photo') { /* se queda en la pestaña actual */ }
                }
                startGesture(); draw();
            });
            cv.addEventListener('pointermove', function (e) {
                if (!ptrs[e.pointerId] || !g) return;
                e.preventDefault();
                ptrs[e.pointerId] = pt(e);
                var o = targetObj(); if (!o) return;
                var ids = Object.keys(ptrs);
                if (g.m === 'drag' && ids.length === 1) {
                    var p = ptrs[ids[0]];
                    var nx = g.ox + (p.x - g.sx), ny = g.oy + (p.y - g.sy);
                    if (Math.abs(p.x - g.sx) + Math.abs(p.y - g.sy) > 3) g.moved = true;
                    o.x = clamp(nx, -W * 1.2, W * 1.2); o.y = clamp(ny, -H * 1.2, H * 1.2);
                } else if (ids.length >= 2) {
                    if (g.m !== 'pinch') { startGesture(); return; }
                    var a = ptrs[ids[0]], b = ptrs[ids[1]];
                    var d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ang = Math.atan2(b.y - a.y, b.x - a.x);
                    o.s = sel === 'photo' ? clamp(g.s0 * d / g.d0, 0.3, 6) : clamp(g.s0 * d / g.d0, 0.2, 5);
                    var rr2 = g.r0 + (ang - g.a0) * 180 / Math.PI; while (rr2 > 180) rr2 -= 360; while (rr2 < -180) rr2 += 360; o.r = rr2;
                    o.x = g.ox + ((a.x + b.x) / 2 - g.mx); o.y = g.oy + ((a.y + b.y) / 2 - g.my);
                }
                draw(); syncSliders();
            });
            function endPtr(e) {
                if (!ptrs[e.pointerId]) return;
                delete ptrs[e.pointerId];
                var ids = Object.keys(ptrs);
                if (ids.length === 0) {
                    if (g && g.moved && g.before !== snap()) { past.push(g.before); if (past.length > 60) past.shift(); future = []; syncButtons(); }
                    g = null; draw();
                } else { startGesture(); }
            }
            cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
            cv.addEventListener('wheel', function (e) {
                e.preventDefault();
                var o = targetObj(); if (!o) return;
                pushHistory();
                o.s = clamp(o.s * (e.deltaY < 0 ? 1.06 : 0.94), sel === 'photo' ? 0.3 : 0.2, sel === 'photo' ? 6 : 5);
                draw(); syncSliders();
            }, { passive: false });

            // ───────── controles ─────────
            function setTab(t) {
                tab = t;
                tCrop.classList.toggle('on', t === 'crop'); tText.classList.toggle('on', t === 'text');
                pCrop.classList.toggle('on', t === 'crop'); pText.classList.toggle('on', t === 'text');
                if (t === 'crop' && sel !== 'photo') { sel = 'photo'; draw(); }
                if (t === 'text' && sel === 'photo' && state.texts.length) { sel = state.texts[state.texts.length - 1].id; draw(); }
                syncAll();
            }
            function syncButtons() { bUndo.disabled = !past.length; bRedo.disabled = !future.length; }
            function syncSliders() {
                var p = state.photo;
                zoom.value = String(Math.round(p.s * 100)); rot.value = String(Math.round(p.r));
                var t = sel !== 'photo' ? getText(sel) : null;
                if (t) { sz.value = String(Math.round(t.sz * t.s)); trot.value = String(Math.round(t.r)); }
            }
            function syncAll() {
                Object.keys(shapeBtns).forEach(function (k) { shapeBtns[k].classList.toggle('on', state.shape === k); });
                var t = sel !== 'photo' ? getText(sel) : null;
                tCtl.style.display = t ? '' : 'none';
                tEmpty.style.display = t || state.texts.length ? 'none' : '';
                bDel.disabled = !t;
                if (t) {
                    if (document.activeElement !== txt) txt.value = t.t;
                    [].forEach.call(sw.children, function (b) { b.classList.toggle('on', b.getAttribute('data-c').toLowerCase() === t.c.toLowerCase()); });
                    bOut.classList.toggle('on', !!t.o);
                }
                syncSliders(); syncButtons();
            }

            tCrop.addEventListener('click', function () { setTab('crop'); });
            tText.addEventListener('click', function () { setTab('text'); });
            chips.addEventListener('click', function (e) {
                var b = e.target.closest('[data-shape]'); if (!b) return;
                var s = b.getAttribute('data-shape'); if (s === state.shape) return;
                pushHistory(); state.shape = s; relayout(); syncAll();
            });
            function hook(input, fn) {
                input.addEventListener('input', function () { fn(+input.value); draw(); });
                input.addEventListener('pointerdown', function () { pushHistory(); });
                input.addEventListener('keydown', function () { pushHistory(); });
            }
            hook(zoom, function (v) { state.photo.s = clamp(v / 100, 0.3, 6); });
            hook(rot, function (v) { state.photo.r = v; });
            hook(sz, function (v) { var t = getText(sel); if (t) { t.sz = clamp(v, SIZES.min, SIZES.max); t.s = 1; } });
            hook(trot, function (v) { var t = getText(sel); if (t) t.r = v; });
            bAdd.addEventListener('click', function () {
                pushHistory();
                var t = { id: 't' + (nextId++), t: T('se_text_default', 'Hola'), c: '#FFFFFF', sz: 150, s: 1, r: 0, x: 0, y: 0, o: true };
                state.texts.push(t); sel = t.id; setTab('text'); draw();
                setTimeout(function () { try { txt.focus(); txt.select(); } catch (e) { } }, 50);
            });
            bDel.addEventListener('click', function () {
                var t = getText(sel); if (!t) return;
                pushHistory(); state.texts = state.texts.filter(function (x) { return x.id !== t.id; });
                sel = state.texts.length ? state.texts[state.texts.length - 1].id : 'photo'; draw(); syncAll();
            });
            txt.addEventListener('focus', function () { pushHistory(); });
            txt.addEventListener('input', function () { var t = getText(sel); if (t) { t.t = txt.value; draw(); } });
            sw.addEventListener('click', function (e) {
                var b = e.target.closest('[data-c]'); var t = getText(sel); if (!b || !t) return;
                pushHistory(); t.c = b.getAttribute('data-c'); draw(); syncAll();
            });
            bOut.addEventListener('click', function () { var t = getText(sel); if (!t) return; pushHistory(); t.o = !t.o; draw(); syncAll(); });
            bUndo.addEventListener('click', undo);
            bRedo.addEventListener('click', redo);
            bClose.addEventListener('click', function () { finish(null); });
            function onKey(e) {
                if (e.key === 'Escape') { e.stopPropagation(); finish(null); }
                else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
            }
            document.addEventListener('keydown', onKey, true);

            bSave.addEventListener('click', function () {
                if (!src) return;
                bSave.disabled = true;
                sel = 'none'; draw();
                try {
                    var k = OUT / Math.max(W, H);
                    var out = document.createElement('canvas');
                    out.width = Math.round(W * k); out.height = Math.round(H * k);
                    render(out.getContext('2d'), k, out.width, out.height, true);
                    var data = out.toDataURL('image/webp', 0.9);
                    if (data.indexOf('data:image/webp') !== 0) data = out.toDataURL('image/png');
                    finish(data);
                } catch (e) { bSave.disabled = false; finish(null); }
            });

            window.addEventListener('resize', layout);
            if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);

            loadImage(file).then(function (c) {
                src = c; if (loading.parentNode) loading.parentNode.removeChild(loading);
                layout(); syncAll();
            }).catch(function () { finish(null); });
            syncAll();
        });
    }

    window.StickerEditor = { edit: edit };
})();
