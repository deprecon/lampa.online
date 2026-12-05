(function () {
    'use strict';

    const PLUGIN_ID = 'showy_android_mobile_min';

    const manifest = {
        type: 'video',
        version: '1.0.0-test',
        name: 'Showy Mobile (Test)',
        description: 'Минимальный тест регистрации плагина в Lampa',
        component: PLUGIN_ID
    };

    function TestComponent() {
        const html = $('<div style="padding:2em;font-size:1.2em;">Showy Mobile: плагин успешно загружен!</div>');

        this.create = function () {
            return html;
        };

        this.start = function () {
            Lampa.Controller.add('content', {
                toggle: () => {},
                back: () => Lampa.Activity.backward()
            });
            Lampa.Controller.toggle('content');
        };

        this.pause = function () {};
        this.stop = function () {};
        this.render = function () {
            return html;
        };
        this.destroy = function () {
            html.remove();
        };
    }

    function init() {
        if (Array.isArray(Lampa.Manifest.plugins)) {
            const exists = Lampa.Manifest.plugins.some((p) => p && p.component === PLUGIN_ID);
            if (!exists) Lampa.Manifest.plugins.push(manifest);
        } else {
            Lampa.Manifest.plugins = [manifest];
        }

        Lampa.Component.add(PLUGIN_ID, TestComponent);

        Lampa.Listener.follow('full', (e) => {
            if (!e || (e.type !== 'complite' && e.type !== 'complete')) return;

            const activity = e.object && e.object.activity;
            const render = activity && typeof activity.render === 'function' ? activity.render() : null;
            if (!render || !render.find || render.find('.view--showy-mobile-min').length) return;

            const btn = $(`
                <div class="full-start__button selector view--showy-mobile-min" style="cursor:pointer;">
                    <span>Showy Test</span>
                </div>
            `);

            btn.on('hover:enter', () => {
                Lampa.Activity.push({
                    url: '',
                    title: 'Showy Mobile Test',
                    component: PLUGIN_ID,
                    page: 1
                });
            });

            const container = render.find('.full-start__buttons');
            if (container.length) container.append(btn);
        });
    }

    if (window.appready) init();
    else Lampa.Listener.follow('app', (e) => {
        if (e && e.type === 'ready') init();
    });
})();
