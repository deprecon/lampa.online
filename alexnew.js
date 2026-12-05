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
            var last_url = '';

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
                        _this.display(0);
                    } else {
                        _this.empty('Источники не найдены. Проверьте, что workers.dev включён в Cloudflare.');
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

            this.display = function (sourceIndex) {
                var _this = this;
                scroll.clear();

                var src = results[sourceIndex];
                if (!src || !Array.isArray(src.voices)) return;

                src.voices.forEach(function (voice) {
                    if (!Array.isArray(voice.episodes)) return;

                    voice.episodes.forEach(function (ep) {
                        var streamUrl = (ep.qualities && (ep.qualities['1080p'] || ep.qualities['720p'] || ep.qualities['480p'])) || ep.url || '';
                        if (!streamUrl) return;

                        var item = Lampa.Template.get('online_pre', {
                            title: ep.title || object.movie.title || 'Смотреть онлайн',
                            quality: '1080p',
                            info: (src.title || 'Kinobox') + ' • ' + (voice.name || 'Озвучка')
                        });

                        item.on('hover:enter', function () {
                            last_url = streamUrl;
                            Lampa.Player.play({
                                url: streamUrl,
                                title: ep.title || object.movie.title || 'Видео',
                                quality: ep.qualities || { '1080p': streamUrl }
                            });
                            Lampa.Player.playlist([{
                                url: streamUrl,
                                title: ep.title || object.movie.title || 'Видео',
                                quality: ep.qualities || { '1080p': streamUrl }
                            }]);
                        });

                        scroll.append(item);
                    });
                });

                this.start();
            };

            this.empty = function (msg) {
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
