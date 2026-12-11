/* Guardar una imagen que genera la app (por ejemplo un Tic descargado).
   - Web: enlace con atributo download (funciona en los navegadores).
   - App Android/iOS: el WebView ignora las descargas con blob:, asi que se guarda en la galeria
     con el plugin de Capacitor (Media). Si el plugin no esta en la build o falla, se abre el menu
     de compartir del sistema, y si tampoco se puede se avisa con un error real.
   API: SeeYouSave.image(blob, 'nombre.jpg') -> Promise<{ ok, how }>   how: 'gallery' | 'share' | 'download' */
(function () {
    var ALBUM = 'SeeYou';
    function cap() { return window.Capacitor || null; }
    function isNative() { try { var C = cap(); return !!(C && C.isNativePlatform && C.isNativePlatform()); } catch (e) { return false; } }
    function plugin(name) { try { var C = cap(); return (C && C.Plugins && C.Plugins[name]) || null; } catch (e) { return null; } }
    function baseName(f) { return String(f || 'seeyou').replace(/\.[a-z0-9]+$/i, '').replace(/[^\w.-]+/g, '_'); }
    function toDataUrl(blob) {
        return new Promise(function (resolve, reject) {
            var r = new FileReader();
            r.onload = function () { resolve(String(r.result || '')); };
            r.onerror = function () { reject(new Error('read')); };
            r.readAsDataURL(blob);
        });
    }
    function viaLink(blob, filename) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click();
        setTimeout(function () { try { document.body.removeChild(a); } catch (e) { } URL.revokeObjectURL(url); }, 2000);
        return { ok: true, how: 'download' };
    }
    function viaGallery(blob, filename) {
        var M = plugin('Media');
        if (!M || !M.savePhoto) return Promise.reject(new Error('no-media-plugin'));
        var platform = (cap().getPlatform && cap().getPlatform()) || '';
        return toDataUrl(blob).then(function (dataUrl) {
            if (platform === 'android') {
                // En Android hace falta un album: se usa la carpeta SeeYou de la app (visible en la galeria).
                return M.getAlbumsPath().then(function (r) {
                    var albumId = String((r && r.path) || '').replace(/\/+$/, '') + '/' + ALBUM;
                    return M.createAlbum({ name: ALBUM }).catch(function () { /* ya existe */ }).then(function () {
                        return M.savePhoto({ path: dataUrl, albumIdentifier: albumId, fileName: baseName(filename) + '_' + Date.now() });
                    });
                });
            }
            return M.savePhoto({ path: dataUrl });
        }).then(function () { return { ok: true, how: 'gallery' }; });
    }
    function viaShare(blob, filename) {
        try {
            var file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                return navigator.share({ files: [file] }).then(function () { return { ok: true, how: 'share' }; }, function (e) {
                    // El usuario cerro el menu de compartir: no es un error, pero tampoco se ha guardado.
                    if (e && e.name === 'AbortError') return { ok: false, how: 'share', cancelled: true };
                    throw e;
                });
            }
        } catch (e) { }
        return Promise.reject(new Error('no-share'));
    }
    function image(blob, filename) {
        if (!blob) return Promise.resolve({ ok: false, how: 'none', error: 'empty' });
        if (!isNative()) {
            try { return Promise.resolve(viaLink(blob, filename)); } catch (e) { return Promise.resolve({ ok: false, how: 'none', error: String(e && e.message || e) }); }
        }
        return viaGallery(blob, filename).catch(function (e1) {
            return viaShare(blob, filename).catch(function (e2) {
                return { ok: false, how: 'none', error: String((e1 && e1.message) || e1 || (e2 && e2.message) || 'error') };
            });
        });
    }
    window.SeeYouSave = { image: image, isNative: isNative };
})();
