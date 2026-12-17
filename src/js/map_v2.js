/* SeeYou - Mapa v2 (globo 3D premium, conexiones por día, agrupación, ubicación y modos Globo / Plano / Satélite).
 * Trabaja sobre el visor Cesium que crea home.html (variable global `map`) y usa los datos reales de los Tics
 * (window.feedPhotos / ticPhotos) respetando los filtros de privacidad y de amigos que ya existían. */
(function () {
    'use strict';
    if (window.SeeYouMap) return;

    var BLUE = '#2F6FDD', NAVY = '#1B3A5C';
    var HIDDEN_ALPHA = 0.001;
    var MAX_MARKERS = 150;

    var V = null;                 // visor Cesium
    var ready = false;
    var layers = {};              // nat (NaturalEarth), phys (relieve), street, sat
    var capsDS, markerDS = null, connDS = null, meDS = null;
    var view = 'globe';
    var connectionsOn = true;
    var clusterOn = false;        // apagada por defecto: se activa con el botón
    var PREFS_KEY = 'seeyou_map_prefs_v1';
    var day = null;               // 'YYYY-MM-DD' o null (todos los días)
    var selectedId = null;
    var entIndex = {};            // id del Tic -> entidad
    var photoIndex = {};          // id del Tic -> datos
    var imgCache = {};            // url -> Promise<Image|null>
    var canvasCache = {};
    var canvasCacheKeys = [];
    var renderGen = 0;
    var dayList = [];             // [{key, count, date}] de más antiguo a más reciente
    var meState = { lat: null, lng: null, acc: 0, watch: null };
    var uiBound = false;
    var occTimer = 0, shadeTimer = 0;
    var toastTimer = 0;
    var centered = false;

    function $(id) { return document.getElementById(id); }
    function T(key, es) { try { if (window.CONFIG && CONFIG.translate) return CONFIG.translate(key, es); } catch (e) { } return es; }
    function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
    function lang() { return document.documentElement.lang || (navigator.language || 'es'); }
    function threadColor() { try { return localStorage.getItem('thread_color') || '#00A3FF'; } catch (e) { return '#00A3FF'; } }
    function isMine(p) { try { return !!window.isOwnUserId(p.userId); } catch (e) { return false; } }
    function userKey(p) { return isMine(p) ? 'me' : String(p.userId); }
    function toast(msg, ms) {
        var el = $('mv-toast'); if (!el) return;
        el.textContent = msg; el.classList.add('show');
        clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 3200);
    }

    // ───────── datos ─────────
    function loc(p) {
        var l = p && p.location; if (!l) return null;
        var lat = Number(l.lat !== undefined ? l.lat : l.latitude), lng = Number(l.lng !== undefined ? l.lng : (l.lon !== undefined ? l.lon : l.longitude));
        if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 89.5 || Math.abs(lng) > 180) return null;
        return { lat: lat, lng: lng };
    }
    function when(p) { var d = new Date(p.date || p.photoDate || p.createdAt || 0); return isNaN(d.getTime()) ? null : d; }
    function dayKey(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    // ───────── preferencias guardadas en el dispositivo (por cuenta) ─────────
    // Solo se guardan ajustes (agrupar, filtros por id de persona, vista). Nunca Tics ni datos de otros.
    function prefsKey() { try { return PREFS_KEY + ':' + (localStorage.getItem('current_user_id') || localStorage.getItem('current_user') || 'anon'); } catch (e) { return PREFS_KEY + ':anon'; } }
    function savePrefs() {
        try {
            localStorage.setItem(prefsKey(), JSON.stringify({
                cluster: !!clusterOn, onlyMe: !!mapOnlyMe,
                hidden: Array.from(mapHiddenUsers).slice(0, 200), view: view
            }));
        } catch (e) { }
    }
    var prefsLoaded = false;
    function loadPrefs() {
        if (prefsLoaded) return; prefsLoaded = true;
        try {
            var raw = localStorage.getItem(prefsKey()); if (!raw) return;
            var o = JSON.parse(raw); if (!o || typeof o !== 'object') return;
            clusterOn = o.cluster === true;
            mapOnlyMe = o.onlyMe === true;
            mapHiddenUsers.clear();
            (Array.isArray(o.hidden) ? o.hidden : []).forEach(function (k) { if (typeof k === 'string' && k.length < 80) mapHiddenUsers.add(k); });
            if (o.view === 'flat' || o.view === 'sat') pendingView = o.view;
        } catch (e) { }
    }
    // Quita de los filtros a quien ya no aparece entre los Tics permitidos (dejó de seguirte, amistad eliminada…)
    function pruneFilters(allowedKeys) {
        var changed = false;
        Array.from(mapHiddenUsers).forEach(function (k) { if (k !== 'me' && !allowedKeys.has(k)) { mapHiddenUsers.delete(k); changed = true; } });
        if (changed) savePrefs();
    }
    function syncFilterUI() {
        var btn = $('mv-btn-friends'); if (btn) btn.classList.toggle('on', !!(mapOnlyMe || mapHiddenUsers.size > 0));
        var cb = $('mv-btn-cluster'); if (cb) { cb.classList.toggle('on', clusterOn); cb.setAttribute('aria-pressed', String(clusterOn)); }
    }
    function setCluster(on) {
        clusterOn = !!on;
        if (markerDS) markerDS.clustering.enabled = clusterOn && !(day && connectionsOn);
        savePrefs(); syncFilterUI(); renderDateUI();
        toast(clusterOn ? T('mv_cluster_on', 'Tics cercanos agrupados') : T('mv_cluster_off', 'Agrupación desactivada'));
    }

    // Tics del feed + Tics con ubicacion de TODOS tus amigos (pedidos aparte): antes el mapa solo conocia lo que ya estaba en la primera pagina del feed.
    var friendExtra = [], friendExtraAt = 0, friendExtraLoading = false;
    function mapSource() {
        var base = window.feedPhotos || window.ticPhotos || [];
        if (!friendExtra.length) return base;
        var seen = {}; base.forEach(function (p) { if (p && p.id != null) seen[String(p.id)] = 1; });
        return base.concat(friendExtra.filter(function (p) { return !seen[String(p.id)]; }));
    }
    function mapFriendPhoto(up) {
        if (!up || up.hidden || up.isHidden) return null;
        var base = String((window.CONFIG && CONFIG.API_BASE_URL) || window.location.origin).replace(/\/$/, '');
        var img = up.data || up.imageUrl || up.imgUrl || '';
        if (typeof img !== 'string') img = '';
        if (img && img.indexOf('http') !== 0 && img.indexOf('data:') !== 0) img = base + '/' + img.replace(/^\/?/, '');
        var md = up.metadata || {};
        var l = null;
        try { l = (window.normalizePublicationLocation && window.normalizePublicationLocation(up.location)) || (window.normalizePublicationLocation && window.normalizePublicationLocation({ lat: md.latitude, lng: md.longitude })) || null; } catch (e) { }
        if (!l) return null;
        var uid = up.userId || up.user_id || '';
        return {
            id: up.id, imgUrl: img, originalImageUrl: up.originalImageUrl || up.original_image_url || up.data || up.imageUrl || up.imgUrl || '',
            videoUrl: up.videoUrl || '', author: up.author || up.username || up.name || up.usuario || uid,
            authorAvatar: up.foto || up.avatar || up.userAvatar || up.authorAvatar || '', verified: !!(up.verificado || up.verified),
            caption: up.caption || '', metadata: md, location: l,
            date: (up.createdAt || up.date) ? new Date(up.createdAt || up.date) : null,
            photoDate: up.customDate || md.dateTimeOriginal || null, themeDate: up.themeDate || null,
            userId: uid, source: 'friend', type: String(up.type || 'tic').toLowerCase(),
            likes: Array.isArray(up.likes) ? up.likes : [], comments: Array.isArray(up.comments) ? up.comments : [],
            visibility: up.visibility || 'public', viewers: Array.isArray(up.viewers) ? up.viewers : []
        };
    }
    var friendList = [];
    function loadFriendList() {
        var uid = ''; try { uid = localStorage.getItem('current_user_id') || ''; } catch (e) { }
        if (!uid || typeof fetch !== 'function') return;
        var base = String((window.CONFIG && CONFIG.API_BASE_URL) || window.location.origin).replace(/\/$/, '');
        fetch(base + '/api/friends/' + encodeURIComponent(uid), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : []; }).then(function (a) {
            if (!Array.isArray(a)) return;
            friendList = a.filter(function (f) { return f && f.id != null; }).map(function (f) { return { id: String(f.id), name: f.name || f.username || '', avatar: f.avatar || f.foto || '' }; });
            try { renderFriends(); } catch (e) { }
        }).catch(function () { });
    }
    function loadFriendTics(force) {
        if (friendExtraLoading) return;
        if (!force && friendExtraAt && Date.now() - friendExtraAt < 5 * 60 * 1000) return;
        var uid = ''; try { uid = localStorage.getItem('current_user_id') || ''; } catch (e) { }
        if (!uid || typeof fetch !== 'function') return;
        friendExtraLoading = true;
        var base = String((window.CONFIG && CONFIG.API_BASE_URL) || window.location.origin).replace(/\/$/, '');
        var acc = [], pages = 0;
        (function next(cursor) {
            var url = base + '/api/publicaciones/following/' + encodeURIComponent(uid) + '?scope=friends&limit=50' + (cursor ? '&before=' + encodeURIComponent(cursor) : '');
            fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).then(function (d) {
                (Array.isArray(d && d.publications) ? d.publications : []).forEach(function (u) { var m = mapFriendPhoto(u); if (m) acc.push(m); });
                pages++;
                if (d && d.next && pages < 6) return next(d.next);
                finish(true);
            }).catch(function () { finish(acc.length > 0); });
        })(null);
        function finish(ok) {
            friendExtraLoading = false;
            if (!ok) return;   // si fallo del todo, se reintenta la proxima vez que se abra el mapa
            friendExtra = acc; friendExtraAt = Date.now();
            try { if (ready) render(); } catch (e) { }
        }
    }

    function filteredPhotos() {
        var src = mapSource();
        var out = src.filter(function (p) { return p && !p.hidden && !p.isHidden && loc(p) && (p.imgUrl || p.originalImageUrl); });
        try {
            if (mapOnlyMe) out = out.filter(isMine);
            else if (mapHiddenUsers.size) out = out.filter(function (p) { return !mapHiddenUsers.has(userKey(p)); });
        } catch (e) { }
        out.sort(function (a, b) { return (when(a) || 0) - (when(b) || 0); });
        return out;
    }

    // ───────── imágenes y marcadores ─────────
    function loadImg(url) {
        if (!url) return Promise.resolve(null);
        if (!imgCache[url]) {
            imgCache[url] = new Promise(function (res) {
                var im = new Image(); im.crossOrigin = 'anonymous';
                im.onload = function () { res(im); }; im.onerror = function () { res(null); };
                im.src = url;
            });
        }
        return imgCache[url];
    }
    function loadFirst(p) {
        var urls = [p.imgUrl, p.originalImageUrl].filter(function (u, i, a) { return u && a.indexOf(u) === i; });
        return urls.reduce(function (pr, u) { return pr.then(function (im) { return im || loadImg(u); }); }, Promise.resolve(null));
    }
    function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    function markerCanvas(p, img, o) {
        var key = [p.id, img ? 1 : 0, o.mine ? o.color : 'w', o.sel ? 1 : 0, o.num || 0].join('|');
        if (canvasCache[key]) return canvasCache[key];
        var S = 2, c = document.createElement('canvas'); c.width = c.height = 120 * S;
        var ctx = c.getContext('2d'); ctx.scale(S, S); ctx.imageSmoothingQuality = 'high';
        ctx.save(); ctx.shadowColor = 'rgba(8,28,54,.40)'; ctx.shadowBlur = 11; ctx.shadowOffsetY = 4;
        rr(ctx, 12, 8, 96, 96, 24); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.beginPath(); ctx.moveTo(47, 100); ctx.lineTo(60, 115); ctx.lineTo(73, 100); ctx.closePath(); ctx.fill(); ctx.restore();
        var pad = 4;
        if (o.mine || o.sel) {
            var col = o.sel ? BLUE : o.color;
            rr(ctx, 12, 8, 96, 96, 24); ctx.fillStyle = col; ctx.fill();
            ctx.beginPath(); ctx.moveTo(47, 100); ctx.lineTo(60, 115); ctx.lineTo(73, 100); ctx.closePath(); ctx.fill();
            pad = o.sel ? 8 : 6;
        }
        ctx.save(); rr(ctx, 12 + pad, 8 + pad, 96 - pad * 2, 96 - pad * 2, 24 - pad * 0.7); ctx.clip();
        if (img) {
            var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sz = Math.min(iw, ih) || 1;
            ctx.drawImage(img, (iw - sz) / 2, (ih - sz) / 2, sz, sz, 12 + pad, 8 + pad, 96 - pad * 2, 96 - pad * 2);
        } else { ctx.fillStyle = NAVY; ctx.fillRect(0, 0, 120, 120); }
        ctx.restore();
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(8,28,54,.14)'; rr(ctx, 12 + pad, 8 + pad, 96 - pad * 2, 96 - pad * 2, 24 - pad * 0.7); ctx.stroke();
        if (o.num) {
            ctx.beginPath(); ctx.arc(100, 18, 13, 0, Math.PI * 2); ctx.fillStyle = BLUE; ctx.fill();
            ctx.lineWidth = 3.5; ctx.strokeStyle = '#fff'; ctx.stroke();
            ctx.fillStyle = '#fff'; ctx.font = '700 15px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(String(o.num), 100, 19);
        }
        canvasCache[key] = c; canvasCacheKeys.push(key);
        if (canvasCacheKeys.length > 400) delete canvasCache[canvasCacheKeys.shift()];
        return c;
    }
    var clusterImgs = {};
    function clusterImage(n) {
        var label = n > 99 ? '99+' : String(n);
        if (clusterImgs[label]) return clusterImgs[label];
        // Tamaño según cuántos Tics agrupa; aro exterior translúcido, borde blanco fino y relleno azul marino con degradado
        var rad = n < 10 ? 19 : n < 30 ? 21.5 : 24, S = 2, W = 84, m = W / 2, c = document.createElement('canvas'); c.width = c.height = W * S;
        var ctx = c.getContext('2d'); ctx.scale(S, S);
        var halo = ctx.createRadialGradient(m, m, rad, m, m, rad + 14); halo.addColorStop(0, 'rgba(47,111,221,.30)'); halo.addColorStop(1, 'rgba(47,111,221,0)');
        ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(m, m, rad + 14, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.shadowColor = 'rgba(8,28,54,.42)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 3;
        ctx.beginPath(); ctx.arc(m, m, rad + 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
        var g = ctx.createLinearGradient(0, m - rad, 0, m + rad); g.addColorStop(0, '#2C5F98'); g.addColorStop(1, '#0F2A4D');
        ctx.beginPath(); ctx.arc(m, m, rad, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.arc(m, m, rad - 2.2, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '800 ' + (label.length > 2 ? 15 : rad > 21 ? 20 : 18) + 'px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, m, m + 1);
        return (clusterImgs[label] = c);
    }

    // ───────── configuración del visor ─────────
    function setup(viewer) {
        if (ready || !viewer || typeof Cesium === 'undefined') return;
        V = viewer; ready = true;
        loadPrefs();
        var scene = V.scene, globe = scene.globe;

        // Aspecto: fondo claro y limpio (nada de espacio negro ni partículas), atmósfera suave
        try { scene.skyBox.show = false; } catch (e) { }
        try { scene.sun.show = false; scene.moon.show = false; } catch (e) { }
        scene.backgroundColor = Cesium.Color.fromCssColorString('#EAF3FB');
        globe.baseColor = Cesium.Color.fromCssColorString('#CFE3F2');
        // CAUSA DEL ASPECTO PÁLIDO: la atmósfera de suelo de Cesium, sin iluminación, vela todo el globo con una neblina clara.
        // Se desactiva y el volumen se logra con iluminación real (luz suave ligada a la cámara), no con un filtro encima.
        globe.showGroundAtmosphere = false;
        globe.enableLighting = true;
        try { globe.vertexShadowDarkness = 0.42; globe.lambertDiffuseMultiplier = 1.15; globe.lightingFadeOutDistance = 1e9; globe.lightingFadeInDistance = 1e9; } catch (e) { }
        try { scene.light = new Cesium.DirectionalLight({ direction: new Cesium.Cartesian3(1, 0, 0) }); scene.preRender.addEventListener(updateLight); } catch (e) { }
        try { scene.skyAtmosphere.show = true; scene.skyAtmosphere.brightnessShift = -0.15; scene.skyAtmosphere.saturationShift = 0.1; scene.skyAtmosphere.hueShift = 0; } catch (e) { }
        try { scene.fog.enabled = false; } catch (e) { }

        // Rendimiento en Android: densidad de píxeles del lienzo limitada a ~2x (en un móvil de 2.6x el lienzo pasaba de 5 Mpx)
        try {
            var dpr = window.devicePixelRatio || 1;
            V.useBrowserRecommendedResolution = false;
            V.resolutionScale = Math.min(2, dpr * 1.5) / dpr;
        } catch (e) { }

        // Capas: relieve natural para el globo, calles para el plano, satélite
        var coll = V.imageryLayers;
        layers.phys = coll.addImageryProvider(new Cesium.UrlTemplateImageryProvider({
            url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}',
            minimumLevel: 0, maximumLevel: 8, hasAlphaChannel: false, credit: 'Esri'
        }));
        try { layers.phys.saturation = 1.22; layers.phys.contrast = 1.1; layers.phys.brightness = 1.0; layers.phys.gamma = 1.0; } catch (e) { }
        coll.raiseToTop(layers.phys);
        layers.street = (typeof streetLayer !== 'undefined' && streetLayer) || null;
        layers.sat = (typeof highResLayer !== 'undefined' && highResLayer) || null;
        if (layers.street) { coll.raiseToTop(layers.street); try { layers.street.saturation = 1.3; layers.street.contrast = 1.06; layers.street.brightness = 0.97; } catch (e) { } }
        try { if (layers.sat) { layers.sat.saturation = 1.05; layers.sat.contrast = 1.04; } } catch (e) { }

        // Casquetes polares: el mapa físico no cubre los polos; se rellenan con tono hielo
        capsDS = new Cesium.CustomDataSource('polos');
        [[85.0, 90], [-90, -85.0]].forEach(function (r) {
            capsDS.entities.add({ rectangle: { coordinates: Cesium.Rectangle.fromDegrees(-180, r[0], 180, r[1]), height: 0, material: Cesium.Color.fromCssColorString('#6BAADD') } });
        });
        V.dataSources.add(capsDS);
        markerDS = new Cesium.CustomDataSource('tics');
        connDS = new Cesium.CustomDataSource('conexiones');
        meDS = new Cesium.CustomDataSource('yo');
        V.dataSources.add(connDS); V.dataSources.add(markerDS); V.dataSources.add(meDS);
        var cl = markerDS.clustering;
        cl.enabled = clusterOn; cl.pixelRange = 54; cl.minimumClusterSize = 2;
        cl.clusterBillboards = true; cl.clusterLabels = false; cl.clusterPoints = false;
        cl.clusterEvent.addEventListener(function (items, cluster) {
            cluster.label.show = false; cluster.point.show = false;
            cluster.billboard.show = true; cluster.billboard.id = items;
            cluster.billboard.image = clusterImage(items.length);
            cluster.billboard.width = 76; cluster.billboard.height = 76;
            cluster.billboard.verticalOrigin = Cesium.VerticalOrigin.CENTER;
            cluster.billboard.disableDepthTestDistance = Number.POSITIVE_INFINITY;
        });

        // Gestos: sin inclinación cuando se ve el mundo entero (el globo se queda centrado)
        scene.screenSpaceCameraController.enableTilt = false;
        V.camera.changed.addEventListener(onCameraMove);
        V.camera.moveEnd.addEventListener(onCameraMove);
        scene.morphComplete.addEventListener(function () { applyFit(); applyBase(); onCameraMove(); });
        window.addEventListener('resize', function () { scheduleShade(); });

        var handler = new Cesium.ScreenSpaceEventHandler(scene.canvas);
        handler.setInputAction(function (click) {
            var picked = scene.pick(click.position);
            if (Cesium.defined(picked) && picked.id) {
                var id = picked.id;
                if (Array.isArray(id)) { zoomToEntities(id); return; }
                if (id.properties && id.properties.photoData) {
                    var pd = id.properties.photoData.getValue();
                    // 2º toque sobre el Tic ya seleccionado: se abre en el feed (visor) en esa publicación.
                    if (pd && selectedId && String(pd.id) === String(selectedId)) { openInFeed(pd); return; }
                    selectPhoto(pd); return;
                }
            }
            if (selectedId) closeCard();
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

        try { V.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(-3.7038, 30, homeHeight()) }); } catch (e) { }
        bindUI();
        applyBase();
        onCameraMove();
    }

    // Altura de cámara a la que el globo entero cabe grande en pantalla (se adapta al ancho/alto del móvil)
    function homeHeight() {
        try {
            var cv = V.scene.canvas, W = cv.clientWidth || 390, H = cv.clientHeight || 800;
            var rpx = Math.min(0.47 * W, 0.40 * H), fovy = V.camera.frustum.fovy || 1.0472;
            var theta = Math.atan(rpx * Math.tan(fovy / 2) / (H / 2));
            return 6371000 / Math.sin(theta) - 6371000;
        } catch (e) { return 1.4e7; }
    }
    function centerFirst(photos) {
        if (centered || !photos.length) return;
        centered = true;
        var mine = photos.filter(isMine), base = (mine.length ? mine : photos), l = loc(base[base.length - 1]);
        try { V.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(l.lng, l.lat, homeHeight()) }); } catch (e) { }
    }

    // ───────── capas base según el modo y la altura ─────────
    function camHeight() { try { return V.camera.positionCartographic.height; } catch (e) { return 1.8e7; } }
    function setLayer(l, a) { if (!l) return; l.show = a > HIDDEN_ALPHA; l.alpha = a; }
    // Luz ambiental suave: viene de arriba a la izquierda de la cámara; el borde de la esfera se oscurece gradualmente
    var LIGHT_ANGLE = 0.46, tmpL = null;
    function updateLight() {
        try {
            if (!tmpL) tmpL = new Cesium.Cartesian3();
            var c = V.camera, t = Math.tan(LIGHT_ANGLE), d = c.directionWC, r = c.rightWC, u = c.upWC;
            tmpL.x = d.x - t * 0.8 * r.x + t * 0.6 * u.x; tmpL.y = d.y - t * 0.8 * r.y + t * 0.6 * u.y; tmpL.z = d.z - t * 0.8 * r.z + t * 0.6 * u.z;
            Cesium.Cartesian3.normalize(tmpL, tmpL);
            Cesium.Cartesian3.clone(tmpL, V.scene.light.direction);
        } catch (e) { }
    }
    function applyBase() {
        if (!V) return;
        var h = camHeight();
        if (view === 'sat') { setLayer(layers.phys, 0); setLayer(layers.street, 0); setLayer(layers.sat, 1); }
        else if (view === 'flat') { setLayer(layers.phys, 0); setLayer(layers.sat, 0); setLayer(layers.street, 1); }
        else {
            // Globo: relieve natural desde lejos, y el mapa de calles aparece suavemente al acercarse
            var f = Math.min(1, Math.max(0, (1100000 - h) / 700000));
            // la imagen real de satélite se mezcla muy suave sobre el mapa físico: da variación de tono y profundidad al agua
            setLayer(layers.phys, 1); setLayer(layers.sat, 0.3 * (1 - f)); setLayer(layers.street, f);
        }
        try { window.isSatelliteMode = (view === 'sat'); } catch (e) { }
        try { V.scene.globe.enableLighting = (V.scene.mode === Cesium.SceneMode.SCENE3D); } catch (e) { }
        if (capsDS) capsDS.show = (view !== 'flat' && h > 1500000);
    }

    function onCameraMove() {
        if (!V) return;
        var h = camHeight(), ctrl = V.scene.screenSpaceCameraController;
        if (view !== 'flat') ctrl.enableTilt = (view === 'sat' || h < 15000 ? true : h < 2500000);
        if (view === 'globe') applyBase();
        scheduleShade();
        if (!occTimer) occTimer = requestAnimationFrame(function () { occTimer = 0; updateOcclusion(); });
    }

    // Sombreado suave del globo (luz arriba a la izquierda + oscurecimiento del borde)
    function scheduleShade() { if (!shadeTimer) shadeTimer = requestAnimationFrame(function () { shadeTimer = 0; updateShade(); }); }
    function updateShade() {
        var el = $('mv-shade'); if (!el || !V) return;
        if (view === 'flat' || V.scene.mode !== Cesium.SceneMode.SCENE3D) { el.style.display = 'none'; return; }
        var h = camHeight(), R = 6371000;
        var cv = V.scene.canvas, H = cv.clientHeight, W = cv.clientWidth;
        var fovy = V.camera.frustum.fovy || 1;
        var theta = Math.asin(R / (R + h));
        var r = (H / 2) * Math.tan(theta) / Math.tan(fovy / 2);
        if (!isFinite(r) || r > Math.max(W, H) * 1.2 || h < 2000000) { el.style.display = 'none'; return; }
        el.style.display = 'block';
        el.style.width = el.style.height = (r * 2) + 'px';
        el.style.left = (W / 2) + 'px'; el.style.top = (H / 2) + 'px';
    }

    // Marcadores y nodos de la cara oculta del globo no se dibujan
    function updateOcclusion() {
        if (!V || !markerDS) return;
        var scene = V.scene;
        if (scene.mode !== Cesium.SceneMode.SCENE3D) { setAllShow(true); return; }
        var occ = new Cesium.EllipsoidalOccluder(scene.globe.ellipsoid, V.camera.positionWC);
        var apply = function (ds) {
            var arr = ds.entities.values;
            for (var i = 0; i < arr.length; i++) {
                var e = arr[i]; if (!e._mvPos) continue;
                var vis = occ.isPointVisible(e._mvPos);
                if (e.billboard) e.billboard.show = vis && e._mvWant !== false;
                if (e.point) e.point.show = vis;
            }
        };
        apply(markerDS); apply(connDS);
    }
    function setAllShow(v) {
        [markerDS, connDS].forEach(function (ds) { ds.entities.values.forEach(function (e) { if (e._mvPos) { if (e.billboard) e.billboard.show = v && e._mvWant !== false; if (e.point) e.point.show = v; } }); });
    }

    // ───────── render de los Tics ─────────
    function render() {
        if (!ready || !V) return;
        var gen = ++renderGen;
        var photos = filteredPhotos();
        buildDays(photos);
        centerFirst(photos);
        var shown = (typeof hidePhotosOnMap !== 'undefined' && hidePhotosOnMap) ? [] : photos.slice(-MAX_MARKERS);
        var want = {}; shown.forEach(function (p) { want[p.id] = p; });
        // quitar los que ya no están
        Object.keys(entIndex).forEach(function (id) { if (!want[id]) { try { markerDS.entities.remove(entIndex[id]); } catch (e) { } delete entIndex[id]; delete photoIndex[id]; } });
        // si el Tic seleccionado desapareció (filtro), se cierra la tarjeta
        if (selectedId && !want[selectedId]) closeCard(true);
        shown.forEach(function (p) {
            photoIndex[p.id] = p;
            if (entIndex[p.id]) { return; }
            var l = loc(p), pos = Cesium.Cartesian3.fromDegrees(l.lng, l.lat);
            var ent = markerDS.entities.add({
                id: 'tic_' + p.id,
                position: pos,
                billboard: {
                    image: markerCanvas(p, null, { mine: isMine(p), color: threadColor() }),
                    width: 46, height: 46, verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
                    disableDepthTestDistance: Number.POSITIVE_INFINITY,
                    scaleByDistance: new Cesium.NearFarScalar(2e5, 1.05, 1.6e7, 0.72)
                },
                properties: { photoData: p }
            });
            ent._mvPos = pos; entIndex[p.id] = ent;
            loadFirst(p).then(function (im) {
                if (gen !== renderGen && !entIndex[p.id]) return;
                var e = entIndex[p.id]; if (!e) return;
                e._mvImg = im; paintOne(p.id);
            });
        });
        // refrescar aspecto de los ya existentes (color del hilo, selección, día)
        Object.keys(entIndex).forEach(paintOne);
        applyDayStyles();
        drawConnections(false);
        renderDateUI();
        renderFriends();
        updateOcclusion();
        markerDS.clustering.enabled = clusterOn && !(day && connectionsOn);
        try { updateMapFriendsSummary(); } catch (e) { }
    }
    function seqNumbers() {
        // numeración de cada Tic dentro de la secuencia de su autor en el día elegido
        var nums = {};
        if (!day || !connectionsOn) return nums;
        var groups = {};
        filteredPhotos().forEach(function (p) { var d = when(p); if (d && dayKey(d) === day) (groups[userKey(p)] = groups[userKey(p)] || []).push(p); });
        Object.keys(groups).forEach(function (k) { if (groups[k].length > 1) groups[k].forEach(function (p, i) { nums[p.id] = i + 1; }); });
        return nums;
    }
    function paintOne(id) {
        var e = entIndex[id], p = photoIndex[id]; if (!e || !p) return;
        var nums = paintOne._nums || {};
        var sel = (id === selectedId);
        e.billboard.image = markerCanvas(p, e._mvImg || null, { mine: isMine(p), color: threadColor(), sel: sel, num: nums[id] });
        e.billboard.scale = sel ? 1.22 : 1;
    }
    function applyDayStyles() {
        paintOne._nums = seqNumbers();
        Object.keys(entIndex).forEach(function (id) {
            var e = entIndex[id], p = photoIndex[id]; paintOne(id);
            var d = when(p), inDay = !day || (d && dayKey(d) === day);
            e.billboard.color = inDay || id === selectedId ? Cesium.Color.WHITE : Cesium.Color.WHITE.withAlpha(0.3);
            e._mvWant = true;
        });
    }

    // ───────── conexiones por día (curvas finas sobre la superficie) ─────────
    function arcPoints(a, b) {
        var g = new Cesium.EllipsoidGeodesic(Cesium.Cartographic.fromDegrees(a.lng, a.lat), Cesium.Cartographic.fromDegrees(b.lng, b.lat));
        var dist = g.surfaceDistance;
        if (!isFinite(dist) || dist < 5) return null;
        var n = Math.max(14, Math.min(64, Math.round(dist / 60000)));
        var peak = Math.min(dist * 0.14, 1100000);
        var arr = [];
        var la1 = Cesium.Math.toRadians(a.lat), la2 = Cesium.Math.toRadians(b.lat), dLon = Cesium.Math.toRadians(b.lng - a.lng);
        if (dLon > Math.PI) dLon -= 2 * Math.PI; else if (dLon < -Math.PI) dLon += 2 * Math.PI;
        var ddx = dLon * Math.cos((la1 + la2) / 2), ddy = la2 - la1, dl = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        var nx = -ddy / dl, ny = ddx / dl, off = Math.min(dist * 0.13, 900000) / 6371000;
        for (var i = 0; i <= n; i++) {
            var t = i / n, c = g.interpolateUsingFraction(t);
            var sn = Math.sin(Math.PI * t), hgt = sn * peak;
            // curvatura lateral suave (hacia la izquierda del recorrido) para que el arco se lea curvo también desde arriba
            var lat = c.latitude + ny * sn * off, lon = c.longitude + nx * sn * off / Math.max(0.2, Math.cos(c.latitude));
            arr.push(lon, lat, hgt);
        }
        return Cesium.Cartesian3.fromRadiansArrayHeights(arr);
    }
    var connTimer = 0;
    function drawConnections(animate) {
        if (!connDS) return;
        clearTimeout(connTimer);
        connDS.entities.removeAll();
        if (!day || !connectionsOn) return;
        var groups = {};
        filteredPhotos().forEach(function (p) { var d = when(p); if (d && dayKey(d) === day) (groups[userKey(p)] = groups[userKey(p)] || []).push(p); });
        var t0 = performance.now(), segs = [], k = 0;
        Object.keys(groups).forEach(function (u) {
            var list = groups[u]; if (list.length < 2) return;
            var col = Cesium.Color.fromCssColorString(u === 'me' ? threadColor() : BLUE);
            for (var i = 0; i < list.length - 1; i++) {
                var pts = arcPoints(loc(list[i]), loc(list[i + 1])); if (!pts) continue;
                segs.push({ pts: pts, col: col, delay: (k++) * 260 });
            }
            list.forEach(function (p) {
                var l = loc(p), pos = Cesium.Cartesian3.fromDegrees(l.lng, l.lat);
                var ent = connDS.entities.add({ position: pos, point: { pixelSize: 8, color: Cesium.Color.WHITE, outlineColor: col, outlineWidth: 2.5, disableDepthTestDistance: Number.POSITIVE_INFINITY } });
                ent._mvPos = pos;
            });
        });
        var DUR = 900;
        segs.forEach(function (s) {
            var prog = function () { return animate ? Math.min(1, Math.max(0, (performance.now() - t0 - s.delay) / DUR)) : 1; };
            var ease = function (x) { return 1 - Math.pow(1 - x, 3); };
            var cutPositions = new Cesium.CallbackProperty(function () {
                var f = ease(prog()), n = Math.max(2, Math.ceil(s.pts.length * f));
                return s.pts.slice(0, n);
            }, false);
            var halo = connDS.entities.add({ polyline: { positions: cutPositions, width: 7, material: s.col.withAlpha(0.16), arcType: Cesium.ArcType.NONE } });
            var line = connDS.entities.add({ polyline: { positions: cutPositions, width: 1.9, material: s.col.withAlpha(0.88), arcType: Cesium.ArcType.NONE } });
            s._ents = [halo, line];
        });
        if (animate && segs.length) {
            connTimer = setTimeout(function () {
                segs.forEach(function (s) { s._ents.forEach(function (e) { e.polyline.positions = s.pts; }); });
            }, segs[segs.length - 1].delay + DUR + 80);
        }
        updateOcclusion();
    }

    // ───────── selector de fechas ─────────
    function buildDays(photos) {
        var m = {};
        photos.forEach(function (p) { var d = when(p); if (!d) return; var k = dayKey(d); if (!m[k]) m[k] = { key: k, count: 0, date: new Date(d.getFullYear(), d.getMonth(), d.getDate()) }; m[k].count++; });
        dayList = Object.keys(m).sort().map(function (k) { return m[k]; });
        if (day && !m[day]) day = null;
    }
    function fmtDay(d, long) {
        try { return d.toLocaleDateString(lang(), long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' }).replace(',', ''); } catch (e) { return d.toDateString(); }
    }
    function renderDateUI() {
        var box = $('mv-date'); if (!box) return;
        if (!dayList.length) { box.classList.add('empty'); }
        else box.classList.remove('empty');
        var total = dayList.reduce(function (a, d) { return a + d.count; }, 0);
        var cur = day ? dayList.filter(function (d) { return d.key === day; })[0] : null;
        var lab = $('mv-date-label');
        if (lab) lab.innerHTML = '<b>' + esc(cur ? fmtDay(cur.date, true) : T('mv_all_days', 'Todos los días')) + '</b><span>· ' + (cur ? cur.count : total) + ' Tics</span>';
        var strip = $('mv-days');
        if (strip) {
            var html = '<button type="button" class="mv-day all' + (!day ? ' on' : '') + '" data-day="">' + esc(T('mv_all', 'Todos')) + '</button>';
            dayList.slice().reverse().slice(0, 90).forEach(function (d) {
                var wd = ''; try { wd = d.date.toLocaleDateString(lang(), { weekday: 'short' }).replace('.', ''); } catch (e) { }
                var mo = ''; try { mo = d.date.toLocaleDateString(lang(), { month: 'short' }).replace('.', ''); } catch (e) { }
                html += '<button type="button" class="mv-day' + (d.key === day ? ' on' : '') + '" data-day="' + d.key + '"><small>' + esc(wd) + '</small><b>' + d.date.getDate() + '</b><small>' + esc(mo) + '</small><i>' + d.count + '</i></button>';
            });
            strip.innerHTML = html;
            var on = strip.querySelector('.mv-day.on'); if (on && on.scrollIntoView) { try { strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.clientWidth / 2; } catch (e) { } }
        }
        var info = $('mv-date-info');
        if (info) {
            if (day) {
                var n = seqCount(); info.textContent = n ? (n + ' ' + (n === 1 ? T('mv_connection_one', 'conexión') : T('mv_connections', 'conexiones')) + ' · ' + T('mv_that_day', 'ese día')) : T('mv_no_conn', 'Sin secuencias que conectar ese día');
            } else info.textContent = T('mv_pick_day', 'Elige un día para ver cómo se conectan sus Tics');
        }
        var prev = $('mv-day-prev'), next = $('mv-day-next');
        if (prev) prev.disabled = !dayList.length; if (next) next.disabled = !dayList.length;
        var cb = $('mv-btn-conn'); if (cb) { cb.classList.toggle('on', connectionsOn); cb.setAttribute('aria-pressed', String(connectionsOn)); }
        var sw = $('mv-sw-conn'); if (sw) sw.classList.toggle('on', connectionsOn);
        var sc = $('mv-sw-cluster'); if (sc) sc.classList.toggle('on', clusterOn);
        var sp = $('mv-sw-photos'); if (sp) sp.classList.toggle('on', !(typeof hidePhotosOnMap !== 'undefined' && hidePhotosOnMap));
    }
    function seqCount() {
        var groups = {}, n = 0;
        filteredPhotos().forEach(function (p) { var d = when(p); if (d && dayKey(d) === day) (groups[userKey(p)] = groups[userKey(p)] || []).push(p); });
        Object.keys(groups).forEach(function (k) { if (groups[k].length > 1) n += groups[k].length - 1; });
        return n;
    }
    function selectDay(key, noFly) {
        day = key || null;
        closeCard();
        applyDayStyles();
        markerDS.clustering.enabled = clusterOn && !(day && connectionsOn);
        drawConnections(true);
        renderDateUI();
        if (day && !noFly) fitDay();
        else if (!day && !noFly) flyHome();
    }
    function stepDay(dir) {
        if (!dayList.length) return;
        var idx = day ? dayList.map(function (d) { return d.key; }).indexOf(day) : (dir > 0 ? -1 : dayList.length);
        idx += dir; if (idx < 0) idx = 0; if (idx >= dayList.length) idx = dayList.length - 1;
        selectDay(dayList[idx].key);
    }
    function dayPhotos() { return filteredPhotos().filter(function (p) { var d = when(p); return d && dayKey(d) === day; }); }
    function fitDay() {
        var ps = dayPhotos(); if (!ps.length) return;
        fitPhotos(ps);
    }
    function fitPhotos(ps) {
        var lats = ps.map(function (p) { return loc(p).lat; }), lngs = ps.map(function (p) { return loc(p).lng; });
        var minLat = Math.min.apply(0, lats), maxLat = Math.max.apply(0, lats), minLng = Math.min.apply(0, lngs), maxLng = Math.max.apply(0, lngs);
        var padLat = Math.max(0.4, (maxLat - minLat) * 0.45), padLng = Math.max(0.5, (maxLng - minLng) * 0.45);
        var rect = Cesium.Rectangle.fromDegrees(Math.max(-179.5, minLng - padLng), Math.max(-84, minLat - padLat), Math.min(179.5, maxLng + padLng), Math.min(84, maxLat + padLat));
        try { V.camera.flyTo({ destination: rect, duration: 1.4, easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT }); } catch (e) { }
    }
    function flyHome() {
        var ps = filteredPhotos(); if (!ps.length) return;
        var mine = ps.filter(isMine), base = mine.length ? mine : ps;
        var l = loc(base[base.length - 1]);
        try { V.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(l.lng, l.lat, Math.max(camHeight(), 6000000)), duration: 1.2 }); } catch (e) { }
    }

    // Abre la publicacion REAL (mismo id) en el visor del feed. Solo lo llama el mapa: el resto de la app no cambia.
    var feedWatch = null;
    function openInFeed(p) {
        if (!p) return;
        try {
            if (window.SocialTicViewer && window.SocialTicViewer.open) {
                // Solo el mapa activa esto: mientras el visor del feed esta abierto, la interfaz del mapa se oculta
                // (clase en body, no se desmonta nada) y se restaura sola al cerrar el visor; el mapa conserva zoom y posicion.
                document.body.classList.add('mv-in-feed');
                if (!feedWatch) {
                    feedWatch = new MutationObserver(function () {
                        if (!document.body.classList.contains('tv-open')) {
                            document.body.classList.remove('mv-in-feed'); feedWatch.disconnect(); feedWatch = null;
                        }
                    });
                    setTimeout(function () { if (feedWatch) feedWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] }); }, 400);
                }
                window.SocialTicViewer.open(p.id, [p], {}); return;
            }
        } catch (e) { }
        try { openMapTic(p); } catch (er) { }
    }

    // ───────── tarjeta del Tic seleccionado ─────────
    function selectPhoto(p) {
        if (!p) return;
        var prev = selectedId; selectedId = p.id;
        if (prev && entIndex[prev]) paintOne(prev);
        applyDayStyles();
        showCard(p);
        var l = loc(p);
        if (l) {
            var h = camHeight(), target = h > 3500000 ? 2600000 : h;
            // Mismo zoom de siempre, pero el centro de la camara se desplaza para que el Tic quede en la zona libre
            // entre los controles superiores y la tarjeta (no en el centro de la pantalla).
            var off = ticScreenOffset();
            var dest = Cesium.Cartesian3.fromDegrees(l.lng, l.lat, target);
            try {
                if (off.frac > 0) {
                    var heading = V.camera.heading || 0;
                    var scn = V.scene, half;
                    if (scn.mode === Cesium.SceneMode.SCENE2D) half = (V.camera.frustum.top || 0) * (target / Math.max(1, h));
                    else half = target * Math.tan((V.camera.frustum.fovy || 1.0) / 2);
                    var d = 2 * half * off.frac;                 // metros en el suelo que hay que bajar la camara
                    var dn = -Math.cos(heading) * d, de = -Math.sin(heading) * d;
                    var latR = Cesium.Math.toRadians(l.lat);
                    var nlat = l.lat + Cesium.Math.toDegrees(dn / 6378137);
                    var nlng = l.lng + Cesium.Math.toDegrees(de / (6378137 * Math.max(0.05, Math.cos(latR))));
                    nlat = Math.max(-85, Math.min(85, nlat));
                    dest = Cesium.Cartesian3.fromDegrees(nlng, nlat, target);
                }
            } catch (e) { console.warn("[mv] offset", e && e.message); }
            try { V.camera.flyTo({ destination: dest, duration: 0.9, easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT }); } catch (e) { console.warn("[mv] flyTo", e && e.message); }
        }
    }
    // Fraccion de la altura del mapa que hay que subir el Tic respecto al centro, segun el espacio libre real
    // (controles superiores y tarjeta de previsualizacion). Se adapta a cualquier tamano de movil.
    function ticScreenOffset() {
        try {
            var sec = $('mapa-section'), card = $('mv-card');
            var H = sec ? sec.clientHeight : window.innerHeight;
            if (!H || !card) return { frac: 0 };
            var cs = getComputedStyle(card);
            var cardH = card.offsetHeight || 0, bottom = parseFloat(cs.bottom) || 0;
            var cardTop = H - bottom - cardH;
            var topLimit = 70 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0);
            var targetY = (topLimit + cardTop) / 2;
            var frac = (H / 2 - targetY) / H;
            return { frac: Math.max(0, Math.min(0.35, frac)) };
        } catch (e) { return { frac: 0 }; }
    }
    function avatarSrc(v) {
        v = String(v || ''); if (!v || v === 'null') return '';
        if (/^(https?:|data:)/i.test(v)) return v;
        try { return CONFIG.API_BASE_URL + '/' + v.replace(/^\/?/, ''); } catch (e) { return v; }
    }
    function showCard(p) {
        var el = $('mv-card'); if (!el) return;
        var d = when(p), l = loc(p), md = p.metadata || {};
        var place = (p.location && p.location.name) || md.locationName || '';
        var where = place || (l ? l.lat.toFixed(3) + ', ' + l.lng.toFixed(3) : T('mv_place_unknown', 'Ubicación del Tic'));
        var author = isMine(p) ? T('mv_me', 'Yo') : (p.author || p.userName || T('mv_user', 'Usuario'));
        var av = avatarSrc(p.authorAvatar || p.userAvatar || (isMine(p) ? localStorage.getItem('current_user_foto') : ''));
        var when_s = d ? d.toLocaleDateString(lang(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', '') + ' · ' + d.toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit' }) : '';
        var seq = '';
        if (day) { var nums = seqNumbers(); if (nums[p.id]) seq = '<span class="mv-card-tag">Tic ' + nums[p.id] + '</span>'; }
        el.innerHTML =
            '<div class="mv-card-photo" data-open="1" style="background-image:url(' + "'" + esc(p.imgUrl || p.originalImageUrl) + "'" + ')">' + seq +
            '<button type="button" class="mv-card-x" data-close="1" aria-label="' + esc(T('tic_close', 'Cerrar')) + '"><span class="material-icons-outlined">close</span></button></div>' +
            '<div class="mv-card-body"><div class="mv-card-author"><span class="mv-av">' + (av ? '<img src="' + esc(av) + '" alt="" onerror="this.remove()">' : esc((author || '?').charAt(0).toUpperCase())) + '</span>' +
            '<div><b>' + esc(author) + '</b><small>' + esc(when_s) + '</small></div></div>' +
            '<div class="mv-card-where"><span class="material-icons-outlined">place</span><span>' + esc(where) + '</span></div>' +
            '<button type="button" class="mv-card-go" data-open="1">' + esc(T('mv_open_tic', 'Ver publicación')) + '</button></div>';
        el.hidden = false; requestAnimationFrame(function () { el.classList.add('show'); });
        document.body.classList.add('mv-card-open');
    }
    function closeCard(silent) {
        var prev = selectedId; selectedId = null;
        var el = $('mv-card');
        if (el) { el.classList.remove('show'); setTimeout(function () { if (!selectedId) el.hidden = true; }, 220); }
        document.body.classList.remove('mv-card-open');
        if (prev && entIndex[prev] && !silent) { paintOne(prev); applyDayStyles(); }
    }
    function zoomToEntities(items) {
        var pos = items.map(function (e) { return e._mvPos; }).filter(Boolean);
        if (!pos.length) return;
        var bs = Cesium.BoundingSphere.fromPoints(pos);
        var range = Math.max(bs.radius * 3.2, 1500);
        try { V.camera.flyToBoundingSphere(bs, { duration: 1.1, offset: new Cesium.HeadingPitchRange(0, view === 'flat' ? -Math.PI / 2 : -Math.PI / 2, range) }); } catch (e) { }
    }

    // ───────── amigos (usa el mismo estado de filtros que ya existía) ─────────
    function renderFriends() {
        var box = $('mv-friends'); if (!box) return;
        var users = new Map();
        mapSource().forEach(function (p) {
            if (!p || p.hidden || p.isHidden || !loc(p)) return;
            var k = userKey(p);
            if (!users.has(k)) users.set(k, { key: k, name: k === 'me' ? T('mv_me', 'Yo') : (p.author || T('mv_user', 'Usuario')), avatar: p.authorAvatar || (k === 'me' ? localStorage.getItem('current_user_foto') : ''), n: 0 });
            users.get(k).n++;
        });
        var list = Array.from(users.values()).sort(function (a, b) { return a.key === 'me' ? -1 : b.key === 'me' ? 1 : b.n - a.n; });
        if (list.length) pruneFilters(new Set(list.map(function (u) { return u.key; })));
        var noneOn = !mapOnlyMe && list.length > 0 && list.every(function (u) { return mapHiddenUsers.has(u.key); });
        var onlyFriends = !mapOnlyMe && mapHiddenUsers.size === 1 && mapHiddenUsers.has('me');
        var allOn = !mapOnlyMe && mapHiddenUsers.size === 0;
        var html = '<div class="mm-quick">' +
            '<button type="button" class="mm-chip' + (allOn ? ' on' : '') + '" data-mf="all">' + esc(T('mv_all', 'Todos')) + '</button>' +
            '<button type="button" class="mm-chip' + (mapOnlyMe ? ' on' : '') + '" data-mf="me">' + esc(T('mv_my_tics', 'Mis Tics')) + '</button>' +
            '<button type="button" class="mm-chip' + (onlyFriends ? ' on' : '') + '" data-mf="friends">' + esc(T('mv_friends', 'Amigos')) + '</button>' +
            '<button type="button" class="mm-chip' + (noneOn ? ' on' : '') + '" data-mf="none">' + esc(T('mv_none', 'Ninguno')) + '</button></div>';
        if (!list.length) html += '<div class="mm-empty">' + esc(T('hm_m_no_tics_loc', 'Aún no hay tics con ubicación para filtrar.')) + '</div>';
        else html += '<div class="mm-list">' + list.map(function (u) {
            var on = !mapOnlyMe ? !mapHiddenUsers.has(u.key) : u.key === 'me';
            var src = avatarSrc(u.avatar);
            return '<button type="button" class="mm-user' + (on ? ' on' : '') + '" data-mu="' + esc(u.key) + '"><span class="av">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">' : esc((u.name || '?').trim().charAt(0).toUpperCase())) + '</span>' +
                '<span class="nm">' + esc(u.name) + '<small>' + u.n + ' Tics</small></span><span class="ck"><span class="material-icons-outlined" style="font-size:16px">check</span></span></button>';
        }).join('') + '</div>';
        if (list.length && friendList.length) {
            var present = {}; list.forEach(function (u) { present[u.key] = 1; });
            var missing = friendList.filter(function (f) { return !present[f.id] && !(window.isOwnUserId && window.isOwnUserId(f.id)); });
            if (missing.length) {
                html += '<div class="mm-note" style="font:600 12px Inter,system-ui,sans-serif;color:#5C6F88;padding:10px 4px 4px">' + esc(missing.length + ' ' + T('mv_no_loc_friends', 'amigos sin Tics con ubicación')) + '</div><div class="mm-list">' + missing.map(function (f) {
                    var src = avatarSrc(f.avatar);
                    return '<div class="mm-user" style="opacity:.5;pointer-events:none"><span class="av">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">' : esc((f.name || '?').charAt(0).toUpperCase())) + '</span>' +
                        '<span class="nm">' + esc(f.name || T('mv_user', 'Usuario')) + '<small>' + esc(T('mv_no_loc', 'Sin Tics con ubicación')) + '</small></span></div>';
                }).join('') + '</div>';
            }
        }
        box.innerHTML = html;
    }
    function onFriendsClick(e) {
        var chip = e.target.closest('[data-mf]'), row = e.target.closest('[data-mu]');
        if (!chip && !row) return;
        if (chip) {
            var m = chip.getAttribute('data-mf');
            mapHiddenUsers.clear(); mapOnlyMe = (m === 'me');
            if (m === 'friends') mapHiddenUsers.add('me');
            if (m === 'none') document.querySelectorAll('#mv-friends [data-mu]').forEach(function (b) { mapHiddenUsers.add(b.getAttribute('data-mu')); });
        } else {
            var k = row.getAttribute('data-mu');
            if (mapOnlyMe) {
                mapOnlyMe = false; mapHiddenUsers.clear();
                document.querySelectorAll('#mv-friends [data-mu]').forEach(function (b) { var kk = b.getAttribute('data-mu'); if (kk !== 'me' && kk !== k) mapHiddenUsers.add(kk); });
            } else if (mapHiddenUsers.has(k)) mapHiddenUsers.delete(k); else mapHiddenUsers.add(k);
        }
        savePrefs(); syncFilterUI();
        render();
        renderFriends();
    }

    // ───────── modos de visualización ─────────
    // Centro y altura que se conservan al cambiar entre Globo / Plano / Satélite
    var pendingFit = null;
    function saveCenter() {
        try {
            var scene = V.scene, cam = V.camera, cv = scene.canvas, c = null;
            if (scene.mode === Cesium.SceneMode.SCENE3D) {
                c = cam.pickEllipsoid(new Cesium.Cartesian2(cv.clientWidth / 2, cv.clientHeight / 2), scene.globe.ellipsoid);
                var g = c ? Cesium.Cartographic.fromCartesian(c) : cam.positionCartographic;
                return { lat: Cesium.Math.toDegrees(g.latitude), lng: Cesium.Math.toDegrees(g.longitude), h: cam.positionCartographic.height };
            }
            var pc = cam.positionCartographic;
            return { lat: Cesium.Math.toDegrees(pc.latitude), lng: Cesium.Math.toDegrees(pc.longitude), h: pc.height };
        } catch (e) { return null; }
    }
    function applyFit() {
        var f = pendingFit; pendingFit = null; if (!f || !V) return;
        try {
            var cv = V.scene.canvas, W = cv.clientWidth || 390, H = cv.clientHeight || 800;
            if (V.scene.mode === Cesium.SceneMode.SCENE2D) {
                var span = Math.max(6, Math.min(170, f.h / 6371000 * 70)), vs = span * H / W;
                V.camera.setView({ destination: Cesium.Rectangle.fromDegrees(f.lng - span / 2, Math.max(-85, f.lat - vs / 2), f.lng + span / 2, Math.min(85, f.lat + vs / 2)) });
            } else {
                V.camera.setView({ destination: Cesium.Cartesian3.fromDegrees(f.lng, f.lat, Math.max(500000, Math.min(f.h, homeHeight()))) });
            }
        } catch (e) { }
    }
    function setView(mode) {
        if (!V || mode === view) { markView(); return; }
        view = mode;
        var scene = V.scene;
        if ((mode === 'flat') !== (scene.mode === Cesium.SceneMode.SCENE2D)) pendingFit = saveCenter();
        if (mode === 'flat') { if (scene.mode !== Cesium.SceneMode.SCENE2D) scene.morphTo2D(0.9); }
        else { if (scene.mode !== Cesium.SceneMode.SCENE3D) scene.morphTo3D(0.9); }
        applyBase(); markView(); onCameraMove();
        try { localStorage.setItem('seeyou_map_view', mode); } catch (e) { }
        savePrefs();
        setTimeout(function () { updateOcclusion(); scheduleShade(); }, 1000);
    }
    function markView() {
        document.querySelectorAll('[data-view]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-view') === view); b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === view)); });
        var mv = $('mapa-section'); if (mv) mv.setAttribute('data-mapview', view);
    }

    // ───────── mi ubicación ─────────
    function meImage() {
        // Punto azul con halo y anillo amplio: se distingue de los Tics y asoma aunque haya un grupo encima
        var S = 2, Z = 96, c = document.createElement('canvas'); c.width = c.height = Z * S;
        var ctx = c.getContext('2d'); ctx.scale(S, S); var m = Z / 2;
        var g = ctx.createRadialGradient(m, m, 6, m, m, m - 2); g.addColorStop(0, 'rgba(47,111,221,.34)'); g.addColorStop(1, 'rgba(47,111,221,.04)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m, m, m - 2, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(47,111,221,.55)'; ctx.beginPath(); ctx.arc(m, m, m - 3, 0, Math.PI * 2); ctx.stroke();
        ctx.save(); ctx.shadowColor = 'rgba(11,42,74,.4)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 1.5;
        ctx.beginPath(); ctx.arc(m, m, 10, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore();
        ctx.beginPath(); ctx.arc(m, m, 7, 0, Math.PI * 2); ctx.fillStyle = BLUE; ctx.fill();
        return c;
    }
    function setMe(lat, lng, acc) {
        meState.lat = lat; meState.lng = lng; meState.acc = acc || 0;
        meDS.entities.removeAll();
        var pos = Cesium.Cartesian3.fromDegrees(lng, lat);
        var r = Math.max(25, Math.min(acc || 30, 5000));
        meDS.entities.add({ position: pos, ellipse: { semiMajorAxis: r, semiMinorAxis: r, material: Cesium.Color.fromCssColorString(BLUE).withAlpha(0.14), outline: true, outlineColor: Cesium.Color.fromCssColorString(BLUE).withAlpha(0.35), height: 0 } });
        var b = meDS.entities.add({ position: pos, billboard: { image: meImage(), width: 96, height: 96, verticalOrigin: Cesium.VerticalOrigin.CENTER, disableDepthTestDistance: Number.POSITIVE_INFINITY, eyeOffset: new Cesium.Cartesian3(0, 0, -400) } });
        b._mvPos = pos; b._mvWant = true;
    }
    function geoError(err) {
        var btn = $('mv-locate'); if (btn) btn.classList.remove('loading');
        var code = err && err.code;
        if (code === 1) toast(T('mv_geo_denied', 'No tengo permiso para ver tu ubicación. Actívalo en los ajustes del móvil (Ajustes > Aplicaciones > SeeYou > Permisos > Ubicación) y vuelve a pulsar el botón.'), 6500);
        else if (code === 2) toast(T('mv_geo_unavail', 'No se pudo determinar tu ubicación ahora mismo. Comprueba que el GPS está activado e inténtalo de nuevo.'), 5000);
        else if (code === 3) toast(T('mv_geo_timeout', 'Tu ubicación tarda demasiado en llegar. Prueba al aire libre o activa el GPS.'), 5000);
        else toast(T('mv_geo_fail', 'No se pudo obtener tu ubicación.'), 4000);
    }
    function locate() {
        if (!V) return;
        if (!navigator.geolocation) { toast(T('mv_geo_none', 'Este dispositivo no permite obtener la ubicación.'), 4000); return; }
        var btn = $('mv-locate'); if (btn) btn.classList.add('loading');
        navigator.geolocation.getCurrentPosition(function (pos) {
            if (btn) { btn.classList.remove('loading'); btn.classList.add('on'); }
            var c = pos.coords; setMe(c.latitude, c.longitude, c.accuracy);
            var h = view === 'flat' ? 900000 : 1400000;
            try { V.camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(c.longitude, c.latitude, Math.min(camHeight(), h) < 60000 ? camHeight() : h), duration: 1.8, easingFunction: Cesium.EasingFunction.CUBIC_IN_OUT }); } catch (e) { }
            toast(T('mv_located', 'Ubicación actualizada') + (c.accuracy ? ' · ±' + Math.round(c.accuracy) + ' m' : ''), 2600);
            startWatch();
        }, geoError, { enableHighAccuracy: true, timeout: 14000, maximumAge: 30000 });
    }
    function startWatch() {
        if (meState.watch != null || !navigator.geolocation) return;
        meState.watch = navigator.geolocation.watchPosition(function (pos) {
            var c = pos.coords; setMe(c.latitude, c.longitude, c.accuracy);
        }, function () { }, { enableHighAccuracy: false, maximumAge: 20000, timeout: 30000 });
    }
    function stopWatch() {
        if (meState.watch != null) { try { navigator.geolocation.clearWatch(meState.watch); } catch (e) { } meState.watch = null; }
        var btn = $('mv-locate'); if (btn) btn.classList.remove('on');
    }

    // ───────── zoom ─────────
    function zoom(dir) {
        if (!V) return;
        var h = camHeight(), steps = 8, total = h * (dir > 0 ? 0.45 : -0.9), done = 0;
        var tick = function () {
            if (done >= steps) return; done++;
            try { V.camera.moveForward(total / steps); } catch (e) { return; }
            requestAnimationFrame(tick);
        };
        tick();
    }

    // ───────── interfaz ─────────
    function openSheet(focusFriends) {
        var s = $('mv-sheet'); if (!s) return;
        renderFriends(); renderDateUI();
        var pn = s.querySelector('.mv-sheet-panel'); if (pn) { pn.style.transition = ''; pn.style.transform = ''; } s.style.background = '';
        s.hidden = false; requestAnimationFrame(function () { s.classList.add('show'); });
        if (focusFriends) { var f = $('mv-friends'); if (f && f.scrollIntoView) setTimeout(function () { try { f.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { } }, 120); }
    }
    function closeSheet() { var s = $('mv-sheet'); if (!s) return; s.classList.remove('show'); setTimeout(function () { if (!s.classList.contains('show')) s.hidden = true; }, 220); }
    function toggleDateStrip(force) {
        var b = $('mv-date'); if (!b) return;
        var open = force === undefined ? !b.classList.contains('open') : force;
        b.classList.toggle('open', open);
        if (open) renderDateUI();
    }
    function measureNav() {
        var sec = $('mapa-section'); if (!sec) return;
        var nav = document.querySelector('.bottom-nav-bar'), h = 0;
        if (nav && getComputedStyle(nav).display !== 'none') h = nav.offsetHeight;
        sec.style.setProperty('--mv-nav-h', h + 'px');
    }
    // Cerrar "Capas y filtros" deslizando hacia abajo: la hoja acompana al dedo; si el gesto es largo o rapido se cierra,
    // si no vuelve a su sitio. El scroll interno sigue funcionando (solo arrastra si el contenido esta arriba del todo).
    function bindSheetDrag() {
        var s = $('mv-sheet'); if (!s) return;
        var panel = s.querySelector('.mv-sheet-panel'); if (!panel) return;
        var y0 = 0, dy = 0, t0 = 0, drag = false, tracking = false, fromHandle = false;
        panel.addEventListener('touchstart', function (e) {
            if (e.touches.length !== 1) return;
            y0 = e.touches[0].clientY; dy = 0; t0 = Date.now(); drag = false; tracking = true;
            fromHandle = !!e.target.closest('.mv-sheet-handle, .mv-sheet-head');
        }, { passive: true });
        panel.addEventListener('touchmove', function (e) {
            if (!tracking) return;
            var d = e.touches[0].clientY - y0;
            if (!drag) {
                if (d > 8 && (fromHandle || panel.scrollTop <= 0)) { drag = true; panel.style.transition = 'none'; }
                else return;
            }
            dy = Math.max(0, d);
            panel.style.transform = 'translateY(' + dy + 'px)';
            var k = Math.max(0, 1 - dy / 420);
            s.style.background = 'rgba(11,42,74,' + (0.32 * k).toFixed(3) + ')';
            if (e.cancelable) e.preventDefault();
        }, { passive: false });
        function end() {
            if (!tracking) return; tracking = false;
            if (!drag) return; drag = false;
            var v = dy / Math.max(1, Date.now() - t0);
            panel.style.transition = 'transform .24s cubic-bezier(.2,.9,.3,1)';
            if (dy > 110 || v > 0.6) {
                panel.style.transform = 'translateY(105%)';
                s.style.transition = 'background .24s'; s.style.background = 'rgba(11,42,74,0)';
                setTimeout(function () { closeSheet(); }, 200);
                setTimeout(function () { panel.style.transition = ''; panel.style.transform = ''; s.style.background = ''; s.style.transition = ''; }, 520);
            } else {
                panel.style.transform = 'translateY(0)'; s.style.background = '';
                setTimeout(function () { panel.style.transition = ''; panel.style.transform = ''; }, 260);
            }
        }
        panel.addEventListener('touchend', end, { passive: true });
        panel.addEventListener('touchcancel', end, { passive: true });
    }
    function bindUI() {
        if (uiBound) return; uiBound = true;
        var sec = $('mapa-section'); if (!sec) return;
        bindSheetDrag();
        loadPrefs(); syncFilterUI();
        sec.addEventListener('click', function (e) {
            var t = e.target;
            var vb = t.closest('[data-view]'); if (vb) { setView(vb.getAttribute('data-view')); return; }
            if (t.closest('#mv-locate')) { locate(); return; }
            if (t.closest('#mv-btn-sheet')) { openSheet(false); return; }
            if (t.closest('#mv-btn-friends')) { openSheet(true); return; }
            if (t.closest('#mv-btn-conn')) { toggleConnections(); return; }
            if (t.closest('#mv-zin')) { zoom(1); return; }
            if (t.closest('#mv-zout')) { zoom(-1); return; }
            if (t.closest('#mv-day-prev')) { stepDay(-1); return; }
            if (t.closest('#mv-day-next')) { stepDay(1); return; }
            if (t.closest('#mv-date-label')) { toggleDateStrip(); return; }
            var dayBtn = t.closest('.mv-day'); if (dayBtn) { selectDay(dayBtn.getAttribute('data-day') || null); return; }
            if (t.closest('[data-sheet-close]')) { closeSheet(); return; }
            if (t.closest('#mv-sw-conn-row')) { toggleConnections(); return; }
            if (t.closest('#mv-sw-cluster-row') || t.closest('#mv-btn-cluster')) { setCluster(!clusterOn); return; }
            if (t.closest('#mv-sw-photos-row')) { try { togglePhotosVisibility(); } catch (er) { } renderDateUI(); return; }
            if (t.closest('#mv-color-row')) { var pop = $('color-picker-popover'); if (pop) pop.classList.toggle('open'); return; }
            var card = t.closest('#mv-card');
            if (card) {
                if (t.closest('[data-close]')) { closeCard(); return; }
                if (t.closest('[data-open]') && selectedId && photoIndex[selectedId]) { openInFeed(photoIndex[selectedId]); }
                return;
            }
            if (t.closest('#map-tour-button')) { closeSheet(); }
        });
        var fr = $('mv-friends'); if (fr) fr.addEventListener('click', onFriendsClick);
        window.addEventListener('resize', measureNav);
        try { var saved = localStorage.getItem('seeyou_map_view'); if (saved === 'flat' || saved === 'sat') { /* se restaura al abrir el mapa */ pendingView = saved; } } catch (e) { }
        markView();
    }
    var pendingView = null;
    function toggleConnections() { connectionsOn = !connectionsOn; markerDS.clustering.enabled = clusterOn && !(day && connectionsOn); applyDayStyles(); drawConnections(true); renderDateUI(); }

    function onSection(section) {
        if (section === 'actividades-map') {
            measureNav(); setTimeout(measureNav, 300);
            if (pendingView && ready) { var pv = pendingView; pendingView = null; setView(pv); }
            try { if (V && V.entities) V.entities.show = true; } catch (e) { }
            loadFriendTics(false); loadFriendList();
        } else {
            stopWatch(); closeSheet(); closeCard(true);
            // Al irse a Inicio/otra pestaña: se cierra el Tic abierto desde el mapa, se restaura la interfaz y los Tics dejan de dibujarse.
            try { if (document.body.classList.contains('mv-tic-open') && window.TicsArchive && TicsArchive.closeTop) TicsArchive.closeTop(); } catch (e) { }
            document.body.classList.remove('mv-tic-open', 'mv-in-feed');
            try { if (feedWatch) { feedWatch.disconnect(); feedWatch = null; } } catch (e) { }
            try { if (V && V.entities) V.entities.show = false; } catch (e) { }
        }
    }

    window.SeeYouMap = {
        setup: setup, render: render, setView: setView, locate: locate, selectDay: selectDay, onSection: onSection, applyBase: applyBase,
        _state: function () { return { view: view, day: day, selectedId: selectedId, connectionsOn: connectionsOn, markers: Object.keys(entIndex).length, days: dayList.map(function (d) { return d.key; }) }; },
        _select: function (id) { if (photoIndex[id]) selectPhoto(photoIndex[id]); },
        _setMe: function (lat, lng, acc) { setMe(lat, lng, acc); },
        _probe: function (id) {
            try {
                var c = V.camera.positionCartographic, l = photoIndex[id] ? loc(photoIndex[id]) : null, px = null;
                if (l) { var w = V.scene.cartesianToCanvasCoordinates(Cesium.Cartesian3.fromDegrees(l.lng, l.lat, 0)); if (w) px = { x: Math.round(w.x), y: Math.round(w.y) }; }
                return { lng: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), h: Math.round(c.height), px: px, flying: !!(V.camera._currentFlight) };
            } catch (e) { return { err: String(e) }; }
        }
    };
})();
