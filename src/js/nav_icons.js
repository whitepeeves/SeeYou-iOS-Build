/* SeeYou - iconos de la navegacion (barra inferior y barra lateral).
 * UNICA fuente de los iconos: las mismas formas en todas las paginas, en la web y en la app.
 * Son SVG en linea (no dependen de la fuente Material Icons, que puede tardar en cargar o no cargar).
 * Uso: <span class="nav-ico" data-ico="home"></span>  ->  se rellena con el icono "home".
 * Las formas de home, group, map, person, share y logout son las de Material Icons Outlined.
 */
(function () {
    'use strict';
    var FILL = function (d) { return '<svg viewBox="0 0 512 512" fill="currentColor" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>'; };
    var ICONS = {
        home: FILL('M256 121 363 217V384H320V256H192V384H149V217L256 121ZM256 64 43 256H107V427H235V299H277V427H405V256H469L256 64Z'),
        group: FILL('M192 293C142 293 43 318 43 368V405H341V368C341 318 242 293 192 293ZM93 363C111 350 154 336 192 336C230 336 273 350 291 363H93ZM192 256C233 256 267 223 267 181C267 140 233 107 192 107C151 107 117 140 117 181C117 223 151 256 192 256ZM192 149C210 149 224 164 224 181C224 199 210 213 192 213C174 213 160 199 160 181C160 164 174 149 192 149ZM342 295C367 313 384 336 384 368V405H469V368C469 325 395 300 342 295ZM320 256C361 256 395 223 395 181C395 140 361 107 320 107C308 107 298 109 288 114C301 133 309 156 309 181C309 206 301 230 288 249C298 253 308 256 320 256Z'),
        map: FILL('M437 64 434 65 320 109 192 64 72 105C67 106 64 110 64 115V437C64 443 69 448 75 448L78 447L192 403L320 448L440 407C445 406 448 402 448 397V75C448 69 443 64 437 64ZM213 117 299 147V395L213 365V117ZM107 138 171 116V366L107 391V138ZM405 374 341 396V146L405 122V374Z'),
        person: FILL('M256 126C281 126 301 146 301 171C301 195 281 215 256 215C231 215 211 195 211 171C211 146 231 126 256 126ZM256 318C319 318 386 349 386 363V386H126V363C126 349 193 318 256 318ZM256 85C209 85 171 124 171 171C171 218 209 256 256 256C303 256 341 218 341 171C341 124 303 85 256 85ZM256 277C199 277 85 306 85 363V427H427V363C427 306 313 277 256 277Z'),
        share: FILL('M384 343C368 343 353 349 342 359L190 271C191 266 192 261 192 256C192 251 191 246 190 241L340 153C352 164 367 171 384 171C419 171 448 142 448 107C448 71 419 43 384 43C349 43 320 71 320 107C320 112 321 117 322 122L172 209C160 199 145 192 128 192C93 192 64 221 64 256C64 291 93 320 128 320C145 320 160 313 172 303L323 391C322 396 322 401 322 405C322 440 350 468 384 468C418 468 446 440 446 405C446 371 418 343 384 343ZM384 85C396 85 405 95 405 107C405 118 396 128 384 128C372 128 363 118 363 107C363 95 372 85 384 85ZM128 277C116 277 107 268 107 256C107 244 116 235 128 235C140 235 149 244 149 256C149 268 140 277 128 277ZM384 427C372 427 363 417 363 406C363 394 372 384 384 384C396 384 405 394 405 406C405 417 396 427 384 427Z'),
        logout: FILL('M363 171 333 201 366 235H192V277H366L333 311L363 341L448 256L363 171ZM107 107H256V64H107C83 64 64 83 64 107V405C64 429 83 448 107 448H256V405H107V107Z'),
        chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21.4 3.2 2.9 10.4a.6.6 0 0 0 0 1.1l6.9 2.6 2.6 6.9a.6.6 0 0 0 1.1 0L21.4 3.2z"/><path d="m9.8 14.1 5.3-5.3"/></svg>'
    };

    function render(root) {
        var nodes = (root || document).querySelectorAll('.nav-ico[data-ico]');
        for (var i = 0; i < nodes.length; i++) {
            var el = nodes[i];
            if (el.firstChild) continue;                    // ya pintado
            var svg = ICONS[el.getAttribute('data-ico')];
            if (svg) el.innerHTML = svg;
        }
    }

    window.SeeYouNavIcons = { render: render, icons: ICONS };
    render();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { render(); });
})();
