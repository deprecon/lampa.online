(function () {
    'use strict';

    var API_ENDPOINT = 'https://lampa-online.deprecon666.workers.dev';

    function startPlugin() {
        if (window.alexnew_plugin_ready) return;
        window.alexnew_plugin_ready = true;

        var network = new Lampa.Reguest();

        function component(object) {
            var scroll = new Lampa.Scroll({ mask: true, over: true });
            var files = new Lampa.Explorer(object);
            var filter = new Lampa.Filter(object);
            var results = [];

            this.create = function () {
                var _this = this;
                this.activity.loader(true);

                filter.onBack = function () {
                    _this.start();
                };

                filter.render().find('.filter--sort span').text('Источник');

                scroll.body().addClass('torrent-list');
                files.appendFiles(scroll.render());
                files.appendHead(filter.render());
                scroll.minus(files.render().find('.explorer__files-head'));

                this.search();

                return this.render();
            };

            this.search = function () {
                var _this = this;
                var movie = object.movie || {};
                var params = [];

                if (movie.id) params.push('id=' + encodeURIComponent(movie.id));
                if (movie.imdb_id) params.push('imdb_id=' + encodeURIComponent(movie.imdb_id));
                if (movie.kinopoisk_id) params.push('kinopoisk_id=' + encodeURIComponent(movie.kinopoisk_id));
                if (movie.title) params.push('title=' + encodeURIComponent(movie.title));
                if (movie.original_title) params.push('original_title=' + encodeURIComponent(movie.original_title));

                var date = movie.release_date || movie.first_air_date || '';
                if (date) params.push('year=' + encodeURIComponent(date.slice(0, 4)));
                params.push('type=' + (movie.number_of_seasons ? 'serial' : 'movie'));

                var queryUrl = API_ENDPOINT + '/?' + params.join('&');

                network.silent(queryUrl, function (json) {
                    _this.activity.loader(false);
                    if (json && Array.isArray(json.sources) && json.sources.length) {
                        results = json.sources;
                        _this.buildFilter();
                        _this.display('Все источники');
                    } else {
                        _this.empty('Источники не найдены.');
                    }
                }, function () {
                    _this.activity.loader(false);
                    _this.empty('Ошибка подключения к воркеру: ' + API_ENDPOINT);
                });
            };

            this.buildFilter = function () {
                var _this = this;
                var sourceNames = [
                    'Все источники',
                    'ALLOHA',
                    'COLLAPS',
                    'KODIK',
                    'HDVB',
                    'REZKA',
                    'FILMIX',
                    'VIDEOHUB',
                    'KINOGO'
                ];

                var items = sourceNames.map(function (name, index) {
                    return {
                        title: name,
                        index: index,
                        selected: index === 0
                    };
                });

                filter.set('sort', items);
                filter.chosen('sort', ['Все источники']);

                filter.onSelect = function (type, a, b) {
                    if (type === 'sort' && b && b.title) {
                        filter.chosen('sort', [b.title]);
                        _this.display(b.title);
                    }
                };
            };

            function makeCard(titleText, qualityText, infoText) {
                return $(
                    '<div class="online-preselector selector" style="padding:14px 18px;margin:8px 0;border-radius:10px;background:rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:4px;">' +
                        '<div style="font-size:18px;font-weight:600;color:#fff;">' + $('<div/>').text(titleText).html() + '</div>' +
                        '<div style="font-size:14px;opacity:0.8;color:#ddd;">' + $('<div/>').text(infoText + (qualityText ? ' • ' + qualityText : '')).html() + '</div>' +
                    '</div>'
                );
            }

            function launchPlayer(playUrl, titleText, qualitiesObj) {
                if (!playUrl || !/^https?:\/\//i.test(playUrl)) {
                    Lampa.Notifier.show({
                        title: 'Ошибка воспроизведения',
                        text: 'Источник не содержит прямой ссылки на видео.',
                        time: 5000
                    });
                    return;
                }

                var qObj = {};
                if (qualitiesObj && typeof qualitiesObj === 'object') {
                    Object.keys(qualitiesObj).forEach(function (key) {
                        var value = qualitiesObj[key];
                        if (typeof value === 'string' && /(?:\.(m3u8|mp4|mpd)(?:[?#]|$)|[?&]m3u8=)/i.test(value)) qObj[key] = value;
                    });
                }
                if (!Object.keys(qObj).length) qObj = { 'Авто': playUrl };

                Lampa.Player.play({ url: playUrl, title: titleText, quality: qObj });
            }

            this.display = function (sourceName) {
                var _this = this;
                try {
                    scroll.clear();

                    var selectedSources = sourceName === 'Все источники'
                        ? results
                        : results.filter(function (src) {
                            return String(src.title || '').toUpperCase() === String(sourceName || '').toUpperCase();
                        });

                    if (!selectedSources.length) {
                        _this.empty('Для источника «' + sourceName + '» ссылки не найдены.');
                        return;
                    }

                    var renderedCount = 0;

                    selectedSources.forEach(function (src) {
                        if (!src || !Array.isArray(src.voices)) return;

                        src.voices.forEach(function (voice) {
                            if (!voice || !Array.isArray(voice.episodes)) return;

                            voice.episodes.forEach(function (ep) {
                                if (!ep) return;
                                var qualities = ep.qualities || {};
                                var streamUrl = qualities['Авто'] || qualities['1080p'] || qualities['720p'] || qualities['480p'] || ep.url || '';
                                // Встроенный плеер Lampa принимает прямые медиапотоки, а не страницы iframe.
                                if (!/(?:\\.(m3u8|mp4|mpd)(?:[?#]|$)|[?&]m3u8=)/i.test(streamUrl)) return;
                                if (!streamUrl) return;

                                var titleText = ep.title || (object.movie && (object.movie.title || object.movie.name)) || 'Смотреть онлайн';
                                var infoText = (src.title || 'Источник') + ' • ' + (voice.name || 'Озвучка');
                                var formatText = /(?:\\.m3u8(?:[?#]|$)|[?&]m3u8=)/i.test(streamUrl)
                                    ? 'HLS'
                                    : (/\\.mpd(?:[?#]|$)/i.test(streamUrl) ? 'DASH' : 'MP4');
                                var item = makeCard(titleText, formatText, infoText);

                                item.on('hover:enter', function () {
                                    launchPlayer(streamUrl, titleText, qualities);
                                });

                                scroll.append(item);
                                renderedCount++;
                            });
                        });
                    });

                    if (!renderedCount) {
                        _this.empty(sourceName === 'Все источники'
                            ? 'Нет доступных прямых видеопотоков.'
                            : 'Для источника «' + sourceName + '» прямые видеопотоки не найдены.');
                        return;
                    }

                    this.start();
                } catch (err) {
                    _this.empty('Ошибка отображения: ' + (err && err.message ? err.message : err));
                }
            };

            this.empty = function (msg) {
                scroll.clear();
                var empty = new Lampa.Empty({ descr: msg });
                files.appendFiles(empty.render());
                this.start();
            };

            this.start = function () {
                Lampa.Controller.add('content', {
                    toggle: function () {
                        Lampa.Controller.collectionSet(scroll.render(), files.render());
                        Lampa.Controller.collectionFocus(false, scroll.render());
                    },
                    up: function () {
                        if (Navigator.canmove('up')) Navigator.move('up');
                        else Lampa.Controller.toggle('head');
                    },
                    down: function () {
                        Navigator.move('down');
                    },
                    right: function () {
                        Navigator.move('right');
                    },
                    left: function () {
                        if (Navigator.canmove('left')) Navigator.move('left');
                        else Lampa.Controller.toggle('menu');
                    },
                    back: function () {
                        Lampa.Activity.backward();
                    }
                });
                Lampa.Controller.toggle('content');
            };

            this.pause = function () {};
            this.stop = function () {};
            this.render = function () {
                return files.render();
            };
            this.destroy = function () {
                network.clear();
                files.destroy();
                scroll.destroy();
            };
        }

        Lampa.Component.add('alexnew_online', component);

        function attachButton(e) {
            if (!e || !e.object || !e.object.activity) return;
            var render = e.object.activity.render();
            if (!render || !render.length) return;
            if (render.find('.alexnew-online-btn').length) return;

            var container = render.find('.full-start__buttons');
            if (!container.length) container = render.find('.full-start-new__buttons');
            if (!container.length) return;

            var movieData = (e.data && e.data.movie) || (e.object.params && e.object.params.movie) || {};

            var btn = $('<div class="full-start__button selector alexnew-online-btn" data-subtitle="AlexNew">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="24" height="24">' +
                '<polygon points="5 3 19 12 5 21 5 3"></polygon>' +
                '</svg>' +
                '<span>Онлайн (AlexNew)</span>' +
                '</div>');

            btn.on('hover:enter', function () {
                Lampa.Activity.push({
                    url: '',
                    title: 'Онлайн — ' + (movieData.title || movieData.name || ''),
                    component: 'alexnew_online',
                    movie: movieData,
                    page: 1
                });
            });

            container.append(btn);
        }

        Lampa.Listener.follow('full', function (e) {
            if (e.type === 'complite' || e.type === 'render' || e.type === 'start') {
                attachButton(e);
            }
        });
    }

    if (window.appready) startPlugin();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type === 'ready') startPlugin();
        });
    }
})();
