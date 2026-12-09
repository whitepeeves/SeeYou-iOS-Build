/* Geolocalizacion nativa en la app (Android/iOS): sustituye navigator.geolocation
   por el plugin de Capacitor, asi el permiso lo pide SeeYou y no "localhost".
   Si el plugin no esta en la build, no hace nada y se sigue usando el del navegador. */
(function () {
    try {
        var C = window.Capacitor;
        if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
        var G = C.Plugins && C.Plugins.Geolocation;
        if (!G || !G.getCurrentPosition) return;
        function conv(p) {
            var c = p.coords || {};
            return { timestamp: p.timestamp, coords: { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy,
                altitude: c.altitude, altitudeAccuracy: c.altitudeAccuracy, heading: c.heading, speed: c.speed } };
        }
        function opts(o) { return { enableHighAccuracy: !!(o && o.enableHighAccuracy), timeout: (o && o.timeout) || 10000, maximumAge: (o && o.maximumAge) || 0 }; }
        function err(e, cb) { if (cb) cb({ code: (e && /denied|permission/i.test(e.message || '')) ? 1 : 2, message: (e && e.message) || 'error', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }); }
        var watches = {}, n = 0;
        var geo = {
            getCurrentPosition: function (ok, ko, o) {
                G.getCurrentPosition(opts(o)).then(function (p) { ok && ok(conv(p)); }, function (e) { err(e, ko); });
            },
            watchPosition: function (ok, ko, o) {
                var id = ++n;
                G.watchPosition(opts(o), function (p, e) { if (p) ok && ok(conv(p)); else if (e) err(e, ko); })
                    .then(function (cbId) { if (watches[id] === 'stop') G.clearWatch({ id: cbId }); else watches[id] = cbId; });
                watches[id] = null;
                return id;
            },
            clearWatch: function (id) {
                var w = watches[id]; delete watches[id];
                if (w == null) { watches[id] = 'stop'; return; }
                try { G.clearWatch({ id: w }); } catch (e) { }
            }
        };
        Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
    } catch (e) { }
})();
