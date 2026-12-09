/* SeeYou - "Mis intereses" (Configuracion > Personalizacion)
 * Lista de temas que SeeYou cree que te interesan. Puedes quitar los que no, añadir los tuyos y borrarlo todo.
 * Los datos viven en el servidor (/api/users/:id/interests); aqui solo se pinta y se editan.
 */
(function () {
    'use strict';
    var API = function () { return (window.CONFIG && CONFIG.API_BASE_URL) || ''; };
    var T = function (key, def, vars) {
        var s = def;
        try { if (window.CONFIG && CONFIG.translate) s = CONFIG.translate(key, def); } catch (e) { s = def; }
        if (!s) s = def;
        if (vars) Object.keys(vars).forEach(function (k) { s = s.replace(new RegExp('\\{\\{' + k + '\\}\\}', 'g'), vars[k]); });
        return s;
    };
    var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
    var fold = function (v) { return String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim(); };
    var uid = function () { return localStorage.getItem('current_user_id') || localStorage.getItem('current_user') || ''; };
    var state = { topics: [], catalog: null, loaded: false, undo: null, undoTimer: null, confirmClear: false };

    function safeLS(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

    var CSS = '' +
        '.int-note{display:flex;gap:10px;background:#EEF4FF;color:#33507a;border-radius:14px;padding:12px 14px;font-size:12.5px;line-height:1.45;margin-bottom:18px}' +
        '.int-note .material-icons-outlined{font-size:20px;flex:none}' +
        '.int-chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}' +
        '.int-chip{display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid #E3E6EE;border-radius:999px;padding:8px 6px 8px 14px;font-size:14px;font-weight:600;color:#1d1b20;box-shadow:0 1px 4px rgba(0,0,0,.05)}' +
        '.int-chip i{width:7px;height:7px;border-radius:50%;background:#3B82F6;flex:none}' +
        '.int-chip button{border:0;background:#F1F3F8;color:#5b6270;width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}' +
        '.int-chip button .material-icons-outlined{font-size:16px}' +
        '.int-empty{text-align:center;padding:26px 14px 14px;color:#5b6270}' +
        '.int-empty .material-icons-outlined{font-size:40px;color:#9aa3b2;display:block;margin:0 auto 8px}' +
        '.int-empty b{display:block;color:#1d1b20;font-size:16px;margin-bottom:6px}' +
        '.int-empty p{margin:0 auto;max-width:300px;font-size:13.5px;line-height:1.45}' +
        '.int-add{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;border:1.5px dashed #9db6dd;background:transparent;color:#1B3A5C;border-radius:14px;padding:13px;font:inherit;font-weight:700;font-size:14.5px;cursor:pointer;margin-bottom:14px}' +
        '.int-legend{font-size:12px;color:#79747E;display:flex;align-items:center;gap:6px;margin:0 2px 18px}' +
        '.int-legend i{width:7px;height:7px;border-radius:50%;background:#3B82F6}' +
        '.int-clear{width:100%;border:0;background:none;color:#b3261e;font:inherit;font-weight:700;font-size:14px;padding:12px;cursor:pointer;border-radius:12px}' +
        '.int-clear.on{background:#fdeceb}' +
        '.int-link{display:flex;align-items:center;gap:6px;justify-content:center;border:0;background:none;color:#1B3A5C;font:inherit;font-weight:600;font-size:13.5px;padding:10px;cursor:pointer;width:100%}' +
        '.int-sheet-bg{position:absolute;inset:0;background:rgba(0,0,0,.4);z-index:5;display:none}' +
        '.int-sheet-bg.on{display:block}' +
        '.int-sheet{position:absolute;left:0;right:0;bottom:0;max-height:82%;background:#fff;border-radius:22px 22px 0 0;z-index:6;padding:14px 16px calc(18px + env(safe-area-inset-bottom,0px));display:none;flex-direction:column;box-shadow:0 -8px 30px rgba(0,0,0,.18)}' +
        '.int-sheet.on{display:flex}' +
        '.int-sheet h4{margin:4px 0 10px;font-size:17px;color:#1d1b20}' +
        '.int-search{display:flex;align-items:center;gap:8px;background:#F1F3F8;border-radius:12px;padding:0 12px;margin-bottom:10px}' +
        '.int-search input{flex:1;border:0;background:none;font:inherit;font-size:15px;padding:12px 0;outline:none;color:#1d1b20;min-width:0}' +
        '.int-opts{overflow-y:auto;display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start;padding-bottom:6px}' +
        '.int-opt{border:1px solid #D5DDEC;background:#fff;color:#1B3A5C;border-radius:999px;padding:9px 14px;font:inherit;font-size:14px;font-weight:600;cursor:pointer}' +
        '.int-opt:active{background:#EEF4FF}' +
        '.int-grp{flex-basis:100%;font-size:11.5px;font-weight:700;letter-spacing:.06em;color:#8A8F98;text-transform:uppercase;margin:8px 2px 0}' +
        '.int-snack{position:absolute;left:14px;right:14px;bottom:calc(18px + env(safe-area-inset-bottom,0px));background:#1d1b20;color:#fff;border-radius:14px;padding:12px 14px;display:none;align-items:center;gap:10px;z-index:7;font-size:14px}' +
        '.int-snack.on{display:flex}' +
        '.int-snack span{flex:1}.int-snack button{border:0;background:none;color:#8ab4ff;font:inherit;font-weight:700;cursor:pointer}' +
        '.int-how li{margin:0 0 12px;font-size:14px;line-height:1.5;color:#33383f}' +
        '.int-how ul{padding-left:20px;margin:0 0 6px}' +
        '.int-how h5{margin:18px 0 8px;font-size:12px;letter-spacing:.07em;color:#8A8F98;text-transform:uppercase}' +
        '.cfg-meta{font-size:13px;color:#79747E;margin-right:2px}' +
        'body[data-theme="dark"] .int-chip,body[data-theme="blue"] .int-chip{background:#1c2436;border-color:#2a3346;color:#eef1f6}' +
        'body[data-theme="dark"] .int-chip button,body[data-theme="blue"] .int-chip button{background:rgba(255,255,255,.1);color:#c7cedb}' +
        'body[data-theme="dark"] .int-note,body[data-theme="blue"] .int-note{background:#1c2a44;color:#b8cdf0}' +
        'body[data-theme="dark"] .int-empty b,body[data-theme="blue"] .int-empty b{color:#eef1f6}' +
        'body[data-theme="dark"] .int-add,body[data-theme="blue"] .int-add{color:#b8cdf0;border-color:#41557a}' +
        'body[data-theme="dark"] .int-sheet,body[data-theme="blue"] .int-sheet{background:#161d2c}' +
        'body[data-theme="dark"] .int-sheet h4,body[data-theme="blue"] .int-sheet h4{color:#eef1f6}' +
        'body[data-theme="dark"] .int-search,body[data-theme="blue"] .int-search{background:#222b3f}' +
        'body[data-theme="dark"] .int-search input,body[data-theme="blue"] .int-search input{color:#eef1f6}' +
        'body[data-theme="dark"] .int-opt,body[data-theme="blue"] .int-opt{background:#1c2436;border-color:#2a3346;color:#cfe0ff}' +
        'body[data-theme="dark"] .int-how li,body[data-theme="blue"] .int-how li{color:#d3d8e2}' +
        'body[data-theme="dark"] .int-link,body[data-theme="blue"] .int-link{color:#b8cdf0}';

    function injectStyle() {
        if (document.getElementById('int-style')) return;
        var st = document.createElement('style'); st.id = 'int-style'; st.textContent = CSS; document.head.appendChild(st);
    }

    function ensurePanels() {
        injectStyle();
        if (document.getElementById('interests-panel')) return;
        var wrap = document.createElement('div');
        wrap.innerHTML =
            '<div id="interests-panel" class="profile-drawer ep-panel" style="display:none;position:fixed;z-index:1200">' +
              '<div class="ep-head"><button type="button" class="ps-back" id="int-back" aria-label="' + esc(T('cfg_back', 'Volver')) + '"><span class="material-icons-outlined">arrow_back</span></button>' +
              '<h3>' + esc(T('int_title', 'Mis intereses')) + '</h3></div>' +
              '<div class="ep-scroll" id="int-scroll" style="position:relative">' +
                '<div class="int-note"><span class="material-icons-outlined">lock</span><span>' + esc(T('int_note', 'Son los temas que SeeYou cree que te interesan. Solo los ves tú y los usamos para personalizar tu experiencia.')) + '</span></div>' +
                '<div id="int-body"></div>' +
              '</div>' +
              '<div class="int-sheet-bg" id="int-sheet-bg"></div>' +
              '<div class="int-sheet" id="int-sheet" role="dialog" aria-modal="true">' +
                '<h4>' + esc(T('int_add_title', 'Añadir un tema')) + '</h4>' +
                '<div class="int-search"><span class="material-icons-outlined" style="color:#9aa3b2">search</span><input id="int-q" type="text" autocomplete="off" placeholder="' + esc(T('int_search_ph', 'Busca un tema: esquí, trenes, música…')) + '"></div>' +
                '<div class="int-opts" id="int-opts"></div>' +
              '</div>' +
              '<div class="int-snack" id="int-snack"><span id="int-snack-t"></span><button type="button" id="int-undo">' + esc(T('int_undo', 'Deshacer')) + '</button></div>' +
            '</div>' +
            '<div id="interests-how-panel" class="profile-drawer ep-panel" style="display:none;position:fixed;z-index:1210">' +
              '<div class="ep-head"><button type="button" class="ps-back" id="int-how-back" aria-label="' + esc(T('cfg_back', 'Volver')) + '"><span class="material-icons-outlined">arrow_back</span></button>' +
              '<h3>' + esc(T('int_how_title', '¿Cómo aprende SeeYou?')) + '</h3></div>' +
              '<div class="ep-scroll int-how">' +
                '<h5>' + esc(T('int_how_uses', 'De qué aprende')) + '</h5><ul>' +
                  '<li>' + esc(T('int_how_1', 'De lo que escribes en tus Tics, aunque no uses hashtags. Entiende frases normales.')) + '</li>' +
                  '<li>' + esc(T('int_how_2', 'De los Tics con los que interactúas: me gusta, comentarios y los que guardas o miras con calma.')) + '</li>' +
                  '<li>' + esc(T('int_how_3', 'De los temas que añades tú.')) + '</li></ul>' +
                '<h5>' + esc(T('int_how_rules', 'Qué garantiza')) + '</h5><ul>' +
                  '<li>' + esc(T('int_how_4', 'No inventa nada: un tema solo aparece cuando hay varias señales. Un Tic o un me gusta suelto no cambian tu lista.')) + '</li>' +
                  '<li>' + esc(T('int_how_5', 'Los temas se olvidan poco a poco si dejas de interactuar con ellos.')) + '</li>' +
                  '<li>' + esc(T('int_how_6', 'Si quitas un tema, SeeYou no lo vuelve a añadir por su cuenta.')) + '</li>' +
                  '<li>' + esc(T('int_how_7', 'Solo hay temas generales (viajes, deportes, música…). SeeYou no crea perfiles de salud, religión, política ni otros datos sensibles.')) + '</li>' +
                  '<li>' + esc(T('int_how_8', 'Tus intereses solo personalizan lo que ves. No cambian las normas: el contenido prohibido sigue sin mostrarse.')) + '</li></ul>' +
              '</div>' +
            '</div>';
        while (wrap.firstChild) document.body.appendChild(wrap.firstChild);

        document.getElementById('int-back').onclick = closePanel;
        document.getElementById('int-how-back').onclick = function () { document.getElementById('interests-how-panel').style.display = 'none'; };
        document.getElementById('int-sheet-bg').onclick = closeSheet;
        document.getElementById('int-q').oninput = renderOptions;
        document.getElementById('int-undo').onclick = undoRemove;
        document.getElementById('int-body').addEventListener('click', onBodyClick);
        document.getElementById('int-opts').addEventListener('click', function (ev) {
            var b = ev.target.closest('[data-add]'); if (b) addTopic(b.dataset.add);
        });
    }

    function api(method, path, body) {
        return fetch(API() + '/api/users/' + encodeURIComponent(uid()) + '/interests' + (path || ''), {
            method: method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
        }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.message || ('HTTP ' + r.status)); e.status = r.status; throw e; } return j; }); });
    }

    function toast(m) { try { if (typeof showToast === 'function') return showToast(m); } catch (e) { /* sin aviso */ } }

    function setCount() {
        var n = state.topics.length;
        safeLS('seeyou_interests_n', String(n));
        var el = document.getElementById('cfg-interests-count');
        if (el) el.textContent = n === 1 ? T('int_count_1', '1 tema') : (n ? T('int_count', '{{n}} temas', { n: n }) : '');
    }

    function render() {
        var body = document.getElementById('int-body'); if (!body) return;
        var t = state.topics, html = '';
        if (!state.loaded) { body.innerHTML = '<div class="loader-small" style="margin:24px auto;"></div>'; return; }
        if (!t.length) {
            html += '<div class="int-empty"><span class="material-icons-outlined">interests</span><b>' + esc(T('int_empty_t', 'Todavía no hay temas')) + '</b>' +
                '<p>' + esc(T('int_empty_x', 'SeeYou no inventa intereses. Irán apareciendo cuando publiques, guardes o interactúes con Tics de un mismo tema. Mientras tanto puedes añadir los tuyos.')) + '</p></div>';
        } else {
            html += '<div class="int-chips">' + t.map(function (x) {
                return '<span class="int-chip">' + (x.source === 'manual' ? '<i title="' + esc(T('int_manual', 'Añadido por ti')) + '"></i>' : '') + esc(x.label) +
                    '<button type="button" data-rm="' + esc(x.id) + '" aria-label="' + esc(T('int_remove', 'Quitar {{t}}', { t: x.label })) + '"><span class="material-icons-outlined">close</span></button></span>';
            }).join('') + '</div>';
            if (t.some(function (x) { return x.source === 'manual'; })) html += '<p class="int-legend"><i></i>' + esc(T('int_manual', 'Añadido por ti')) + '</p>';
        }
        html += '<button type="button" class="int-add" id="int-open-add"><span class="material-icons-outlined">add</span>' + esc(T('int_add_title', 'Añadir un tema')) + '</button>';
        html += '<button type="button" class="int-link" id="int-open-how"><span class="material-icons-outlined" style="font-size:18px">psychology</span>' + esc(T('int_how_title', '¿Cómo aprende SeeYou?')) + '</button>';
        if (t.length) html += '<button type="button" class="int-clear' + (state.confirmClear ? ' on' : '') + '" id="int-clear">' +
            esc(state.confirmClear ? T('int_clear_confirm', 'Toca otra vez para borrar todo (no se puede deshacer)') : T('int_clear', 'Borrar todos mis intereses')) + '</button>';
        body.innerHTML = html;
        setCount();
    }

    function onBodyClick(ev) {
        var rm = ev.target.closest('[data-rm]');
        if (rm) return removeTopic(rm.dataset.rm);
        if (ev.target.closest('#int-open-add')) return openSheet();
        if (ev.target.closest('#int-open-how')) { document.getElementById('interests-how-panel').style.display = 'block'; return; }
        if (ev.target.closest('#int-clear')) return clearAll();
    }

    function load() {
        state.loaded = false; render();
        return api('GET', '?catalog=1').then(function (j) {
            state.topics = j.topics || []; if (j.catalog) state.catalog = j.catalog; state.loaded = true; render();
        }).catch(function () {
            state.loaded = true; state.topics = []; render();
            var b = document.getElementById('int-body');
            if (b) b.insertAdjacentHTML('afterbegin', '<p style="text-align:center;color:#b3261e;padding:10px 0;margin:0">' + esc(T('int_load_err', 'No se pudieron cargar tus intereses.')) + '</p>');
        });
    }

    function removeTopic(id) {
        var item = state.topics.filter(function (x) { return x.id === id; })[0];
        if (!item) return;
        state.topics = state.topics.filter(function (x) { return x.id !== id; }); state.confirmClear = false; render();
        api('DELETE', '/' + encodeURIComponent(id)).then(function (j) {
            if (j.topics) { state.topics = j.topics; render(); }
            showUndo(item, j.prev);
        }).catch(function () { state.topics.push(item); render(); toast(T('int_err', 'No se pudo guardar el cambio')); });
    }

    function showUndo(item, prev) {
        var sn = document.getElementById('int-snack'); if (!sn) return;
        state.undo = { id: item.id, source: item.source, prev: prev };
        document.getElementById('int-snack-t').textContent = T('int_removed', '«{{t}}» quitado', { t: item.label });
        sn.classList.add('on');
        clearTimeout(state.undoTimer); state.undoTimer = setTimeout(hideUndo, 6000);
    }
    function hideUndo() { var sn = document.getElementById('int-snack'); if (sn) sn.classList.remove('on'); state.undo = null; }
    function undoRemove() {
        var u = state.undo; if (!u) return; hideUndo();
        // Un tema que habias añadido tu se vuelve a añadir; uno detectado recupera la puntuacion que tenia
        var req = u.source === 'manual' ? api('POST', '', { topic: u.id }) : api('POST', '', { topic: u.id, restore: true, score: u.prev });
        req.then(function (j) { if (j.topics) { state.topics = j.topics; render(); } }).catch(function () { toast(T('int_err', 'No se pudo guardar el cambio')); });
    }

    function openSheet() {
        var q = document.getElementById('int-q'); q.value = '';
        renderOptions();
        document.getElementById('int-sheet-bg').classList.add('on');
        document.getElementById('int-sheet').classList.add('on');
        setTimeout(function () { try { q.focus(); } catch (e) { /* ok */ } }, 120);
    }
    function closeSheet() {
        document.getElementById('int-sheet-bg').classList.remove('on');
        document.getElementById('int-sheet').classList.remove('on');
    }
    function renderOptions() {
        var box = document.getElementById('int-opts'); if (!box) return;
        var q = fold(document.getElementById('int-q').value);
        var have = {}; state.topics.forEach(function (x) { have[x.id] = 1; });
        var cat = (state.catalog || []).filter(function (c) { return !have[c.id]; });
        if (q.length >= 2) cat = cat.filter(function (c) { return fold(c.label).indexOf(q) !== -1 || fold(c.group).indexOf(q) !== -1; });
        if (!cat.length) { box.innerHTML = '<p class="sx-empty" style="width:100%">' + esc(q ? T('int_none', 'No tenemos ese tema todavía.') : T('int_all', 'Ya tienes todos los temas disponibles.')) + '</p>'; return; }
        var html = '';
        if (q.length >= 2) {
            cat.forEach(function (c) { html += '<button type="button" class="int-opt" data-add="' + esc(c.id) + '">' + esc(c.label) + '</button>'; });
        } else {
            var order = [], by = {};
            cat.forEach(function (c) { if (!by[c.group]) { by[c.group] = []; order.push(c.group); } by[c.group].push(c); });
            order.forEach(function (g) {
                html += '<div class="int-grp">' + esc(g) + '</div>';
                by[g].forEach(function (c) { html += '<button type="button" class="int-opt" data-add="' + esc(c.id) + '">' + esc(c.label) + '</button>'; });
            });
        }
        box.innerHTML = html;
    }
    function addTopic(id) {
        closeSheet(); state.confirmClear = false;
        api('POST', '', { topic: id }).then(function (j) { if (j.topics) { state.topics = j.topics; render(); } })
            .catch(function (e) { toast(e.status === 422 ? T('int_none', 'No tenemos ese tema todavía.') : T('int_err', 'No se pudo guardar el cambio')); });
    }

    function clearAll() {
        if (!state.confirmClear) { state.confirmClear = true; render(); clearTimeout(state.clearTimer); state.clearTimer = setTimeout(function () { state.confirmClear = false; render(); }, 5000); return; }
        state.confirmClear = false;
        api('DELETE', '').then(function () { state.topics = []; render(); toast(T('int_cleared', 'Intereses borrados')); })
            .catch(function () { render(); toast(T('int_err', 'No se pudo guardar el cambio')); });
    }

    function closePanel() {
        var p = document.getElementById('interests-panel'); if (p) p.style.display = 'none';
        var h = document.getElementById('interests-how-panel'); if (h) h.style.display = 'none';
        closeSheet(); hideUndo();
        try { if (typeof backToSettings === 'function') backToSettings(); } catch (e) { /* ok */ }
    }

    window.showInterests = function () {
        ensurePanels();
        var p = document.getElementById('interests-panel');
        p.style.display = 'block';
        state.confirmClear = false;
        load();
    };
    window.SeeYouInterests = { close: closePanel };

    // El numero de temas junto a la fila de Configuracion: se recuerda la ultima vez (sin pedir nada al servidor)
    function initCount() {
        var n = parseInt(safeLS('seeyou_interests_n') || '0', 10) || 0;
        var el = document.getElementById('cfg-interests-count');
        if (el && n) el.textContent = n === 1 ? T('int_count_1', '1 tema') : T('int_count', '{{n}} temas', { n: n });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCount); else initCount();
})();
