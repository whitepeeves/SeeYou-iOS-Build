// Cuenta de creador en el perfil: pedir la cuenta y, si está aprobada, ver el informe.
(function () {
    'use strict';
    var box = null;

    function API() {
        try { return (typeof CONFIG !== 'undefined' && CONFIG.API_BASE_URL) || ''; } catch (e) { return ''; }
    }

    function headers(json) {
        var h = {};
        if (json) h['Content-Type'] = 'application/json';
        try {
            var t = localStorage.getItem('seeYou_auth_token');
            if (t) h['Authorization'] = 'Bearer ' + t;
            h['X-Device-Fingerprint'] = localStorage.getItem('seeYou_device_fingerprint') || (navigator.userAgent + '||' + navigator.platform);
        } catch (e) { }
        return h;
    }

    function tr(key, fb) {
        try { return (typeof CONFIG !== 'undefined' && CONFIG.translate) ? CONFIG.translate(key, fb) : fb; } catch (e) { return fb; }
    }

    function el(tag, text, cls) {
        var n = document.createElement(tag);
        if (text != null) n.textContent = text;
        if (cls) n.className = cls;
        return n;
    }

    function button(label, onClick) {
        var b = el('button', label, 'creator-btn');
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    }

    function draw(status, reason) {
        box.textContent = '';
        var title = el('div', tr('cr_title', 'Cuenta de creador'), 'creator-title');
        box.appendChild(title);

        if (status === 'approved') {
            box.appendChild(el('p', tr('cr_approved', 'Tu cuenta de creador está aprobada.'), 'creator-text'));
            loadReport();
            return;
        }
        if (status === 'pending') {
            box.appendChild(el('p', tr('cr_pending', 'Solicitud enviada. Administración la revisará.'), 'creator-text'));
            return;
        }
        var text = status === 'rejected'
            ? tr('cr_rejected', 'Tu solicitud anterior no fue aprobada. Puedes volver a pedirla.')
            : tr('cr_intro', 'Si creas contenido y traes gente a SeeYou, puedes pedir una cuenta de creador para ver tu alcance en detalle.');
        box.appendChild(el('p', text, 'creator-text'));
        if (status === 'rejected' && reason) box.appendChild(el('p', tr('cr_reason', 'Motivo') + ': ' + String(reason).slice(0, 300), 'creator-text'));
        box.appendChild(button(tr('cr_request_btn', 'Solicitar cuenta de creador'), openRequestDialog));
    }

    function openRequestDialog() {
        if (document.getElementById('creator-dialog')) return;
        var st = document.getElementById('creator-dialog-style');
        if (!st) {
            st = el('style');
            st.id = 'creator-dialog-style';
            st.textContent =
                '.cd-back{position:fixed;inset:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.5)}' +
                '.cd-card{width:100%;max-width:420px;max-height:90vh;overflow:auto;border-radius:20px;padding:20px;background:var(--c-surface,#fff);color:var(--c-text,#1D1B20);box-shadow:0 12px 40px rgba(0,0,0,.3)}' +
                '.cd-card h3{margin:0 0 6px;font-size:19px}.cd-card p{margin:0 0 12px;font-size:14px;opacity:.75}' +
                '.cd-card textarea{width:100%;box-sizing:border-box;min-height:120px;resize:vertical;border:1px solid var(--c-border,#E5E7EB);border-radius:14px;padding:12px;font:inherit;font-size:15px;background:var(--c-field,#F3F4F8);color:inherit}' +
                '.cd-count{text-align:right;font-size:12px;opacity:.6;margin:4px 0 8px}.cd-err{color:#b3261e;font-size:13px;min-height:18px;margin-bottom:8px}' +
                '.cd-row{display:flex;gap:10px;justify-content:flex-end}.cd-row button{border:0;border-radius:14px;padding:12px 18px;font:inherit;font-weight:700;cursor:pointer}' +
                '.cd-cancel{background:var(--c-field,#F3F4F8);color:inherit}.cd-send{background:var(--c-navy,#1B3A5C);color:#fff}.cd-send[disabled]{opacity:.6}';
            document.head.appendChild(st);
        }
        var back = el('div', null, 'cd-back');
        back.id = 'creator-dialog';
        var card = el('div', null, 'cd-card');
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'true');
        card.appendChild(el('h3', tr('cr_dialog_title', '¿Por qué quieres ser creador?')));
        card.appendChild(el('p', tr('cr_dialog_hint', 'Cuéntanos qué contenido haces y cómo traerías gente a SeeYou. Administración lo leerá antes de decidir.')));
        var ta = el('textarea');
        ta.maxLength = 500;
        ta.placeholder = tr('cr_dialog_ph', 'Escribe aquí tu motivo…');
        card.appendChild(ta);
        var count = el('div', '0/500', 'cd-count');
        card.appendChild(count);
        var err = el('div', '', 'cd-err');
        card.appendChild(err);
        var row = el('div', null, 'cd-row');
        var cancel = el('button', tr('cr_dialog_cancel', 'Cancelar'), 'cd-cancel');
        cancel.type = 'button';
        var send = el('button', tr('cr_dialog_send', 'Enviar solicitud'), 'cd-send');
        send.type = 'button';
        row.appendChild(cancel);
        row.appendChild(send);
        card.appendChild(row);
        back.appendChild(card);
        document.body.appendChild(back);
        setTimeout(function () { try { ta.focus(); } catch (e) { } }, 50);
        function close() { if (back.parentNode) back.parentNode.removeChild(back); }
        ta.addEventListener('input', function () { count.textContent = ta.value.length + '/500'; err.textContent = ''; });
        cancel.addEventListener('click', close);
        back.addEventListener('click', function (ev) { if (ev.target === back) close(); });
        send.addEventListener('click', function () {
            var why = ta.value.trim();
            if (why.length < 10) { err.textContent = tr('cr_dialog_short', 'Cuéntanos un poco más (mínimo 10 caracteres).'); return; }
            send.disabled = true;
            fetch(API() + '/api/creator/request', { method: 'POST', headers: headers(true), cache: 'no-store', body: JSON.stringify({ reason: why }) })
                .then(function (r) { return r.json().then(function (d) { if (!r.ok || !d || !d.status) throw new Error((d && d.error) || ('HTTP ' + r.status)); return d; }); })
                .then(function (d) { close(); draw(d.status); })
                .catch(function () { send.disabled = false; err.textContent = tr('cr_request_err', 'No se pudo enviar la solicitud. Inténtalo más tarde.'); });
        });
    }

    function loadReport() {
        fetch(API() + '/api/creator/me/report', { headers: headers(false), cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
                if (!d || d.error) return;
                var grid = el('div', null, 'creator-grid');
                [
                    [tr('cr_stat_invited', 'Invitados'), d.invitados],
                    [tr('cr_stat_active', 'Con actividad'), d.invitados_con_actividad],
                    [tr('cr_stat_days', 'Días activos (media)'), d.dias_activos_medios],
                    [tr('cr_stat_coins', 'Monedas por invitados'), d.monedas_ganadas_por_invitados]
                ].forEach(function (kv) {
                    var c = el('div', null, 'creator-stat');
                    c.appendChild(el('strong', String(kv[1] == null ? 0 : kv[1])));
                    c.appendChild(el('span', kv[0]));
                    grid.appendChild(c);
                });
                box.appendChild(grid);
                if (d.link) {
                    var link = el('p', tr('cr_link', 'Tu enlace') + ': ' + d.link, 'creator-text creator-link');
                    box.appendChild(link);
                }
                var list = el('ul', null, 'creator-list');
                (d.lista || []).slice(0, 50).forEach(function (i) {
                    list.appendChild(el('li', (i.name || i.username || tr('pf_user', 'Usuario')) + ' · ' + tr('cr_days_active', '{{n}} días activos').replace('{{n}}', String(i.activeDays || 0))));
                });
                if (list.childNodes.length) box.appendChild(list);
            })
            .catch(function () { /* el panel se queda con el texto de estado */ });
    }

    function init() {
        box = document.getElementById('creator-box');
        if (!box) return;
        fetch(API() + '/api/creator/status', { headers: headers(false), cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : { status: 'none' }; })
            .then(function (d) { draw(d.status || 'none', d.reason); })
            .catch(function () { draw('none'); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
