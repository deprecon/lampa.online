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

                filter.render().find('.filter--sort span').text('Балансер');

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
                        _this.display(0);
                    } else {
                        _this.empty('Балансеры не вернули источников для этого фильма.');
                    }
                }, function () {
                    _this.activity.loader(false);
                    _this.empty('Ошибка подключения к воркеру: ' + API_ENDPOINT);
                });
            };

            this.buildFilter = function () {
                var _this = this;
                var items = results.map(function (src, index) {
                    return {
                        title: src.title || ('Источник ' + (index + 1)),
                        index: index,
                        selected: index === 0
                    };
                });

                filter.set('sort', items);
                filter.chosen('sort', [items[0].title]);

                filter.onSelect = function (type, a, b) {
                    if (type === 'sort') {
                        filter.chosen('sort', [b.title]);
                        _this.display(b.index);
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

            function launchDirectPlayer(streamUrl, titleText) {
                Lampa.Player.play({
                    url: streamUrl,
                    title: titleText,
                    quality: { '1080p': streamUrl }
                });
                if (typeof Lampa.Player.playlist === 'function') {
                    Lampa.Player.playlist([{
                        url: streamUrl,
                        title: titleText,
                        quality: { '1080p': streamUrl }
                    }]);
                }
            }

            this.display = function (sourceIndex) {
                var _this = this;
                try {
                    scroll.clear();

                    var src = results[sourceIndex];
                    if (!src || !Array.isArray(src.voices)) {
                        _this.empty('Нет доступных озвучек.');
                        return;
                    }

                    var renderedCount = 0;

                    src.voices.forEach(function (voice) {
                        if (!voice || !Array.isArray(voice.episodes)) return;

                        voice.episodes.forEach(function (ep) {
                            if (!ep) return;
                            var streamUrl = (ep.qualities && (ep.qualities['1080p'] || ep.qualities['720p'] || ep.qualities['480p'])) || ep.url || '';
                            if (!streamUrl) return;

                            var titleText = ep.title || (object.movie && (object.movie.title || object.movie.name)) || 'Смотреть онлайн';
                            var infoText = (src.title || 'Балансер') + ' • ' + (voice.name || 'Озвучка');

                            var item = makeCard(titleText, ep.direct ? 'HLS / Прямой поток' : 'Авто-поиск потока', infoText);

                            item.on('hover:enter', function () {
                                if (ep.direct) {
                                    launchDirectPlayer(streamUrl, titleText);
                                    return;
                                }

                                // Запрашиваем у воркера прямой .m3u8/.mp4 перед запуском внешнего плеера (Nova/VLC/Mi Video)
                                _this.activity.loader(true);
                                network.silent(streamUrl, function (res) {
                                    _this.activity.loader(false);
                                    if (res && res.ok && res.stream) {
                                        launchDirectPlayer(res.stream, titleText);
                                    } else {
                                        var fallbackWeb = (res && res.iframe) || ep.iframe_url || '';
                                        if (Lampa.Noty && typeof Lampa.Noty.show === 'function') {
                                            Lampa.Noty.show('Балансер защищён от прямого извлечения HLS. Открываю web-плеер...');
                                        }
                                        if (fallbackWeb) {
                                            if (Lampa.Platform && typeof Lampa.Platform.openUrl === 'function') {
                                                Lampa.Platform.openUrl(fallbackWeb);
                                            } else {
                                                window.open(fallbackWeb, '_blank');
                                            }
                                        }
                                    }
                                }, function () {
                                    _this.activity.loader(false);
                                    if (Lampa.Noty && typeof Lampa.Noty.show === 'function') {
                                        Lampa.Noty.show('Не удалось извлечь видеопоток для этого балансера.');
                                    }
                                });
                            });

                            scroll.append(item);
                            renderedCount++;
                        });
                    });

                    if (!renderedCount) {
                        _this.empty('Ссылки для этого балансера не найдены.');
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
