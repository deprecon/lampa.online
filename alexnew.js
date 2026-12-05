(function () {
    'use strict';

    const PLUGIN_ID = 'showy_android_mobile';
    const API_ENDPOINT = '';

    const manifest = {
        type: 'video',
        version: '1.4.0-mobile',
        name: 'Showy Mobile (Android)',
        description: 'Онлайн-просмотр в Lampa на смартфоне Android',
        component: PLUGIN_ID
    };

    const DEMO_CATALOG = [
        {
            id: 'demo_showy_1',
            title: 'Showy Demo (Тест)',
            voices: [
                {
                    name: 'Оригинал / Демо',
                    episodes: [
                        {
                            season: 1,
                            episode: 1,
                            title: 'Big Buck Bunny (Тестовый поток)',
                            qualities: {
                                '1080p': 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
                                '720p': 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4'
                            }
                        },
                        {
                            season: 1,
                            episode: 2,
                            title: 'Sintel (Тестовый поток)',
                            qualities: {
                                '1080p': 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
                                '720p': 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4'
                            }
                        }
                    ]
                }
            ]
        }
    ];

    function getWatchedKey(movie) {
        movie = movie || {};
        const baseId = movie.imdb_id || movie.kinopoisk_id || movie.id || 'unknown';
        return `${PLUGIN_ID}_watched_${baseId}`;
    }

    function getWatchedMap(movie) {
        return Lampa.Storage.get(getWatchedKey(movie), {}) || {};
    }

    function markWatched(movie, sourceId, voiceName, season, episode) {
        const map = getWatchedMap(movie);
        const key = `${sourceId}__${voiceName}__s${season}e${episode}`;
        map[key] = Date.now();
        Lampa.Storage.set(getWatchedKey(movie), map);
    }

    function isWatched(movie, sourceId, voiceName, season, episode) {
        const map = getWatchedMap(movie);
        const key = `${sourceId}__${voiceName}__s${season}e${episode}`;
        return Boolean(map[key]);
    }

    function requestCatalog(movie) {
        movie = movie || {};
        if (!API_ENDPOINT) {
            return Promise.resolve({ sources: DEMO_CATALOG });
        }

        return new Promise((resolve) => {
            const query = new URLSearchParams({
                id: movie.id || '',
                imdb_id: movie.imdb_id || '',
                kinopoisk_id: movie.kinopoisk_id || '',
                title: movie.title || movie.name || '',
                original_title: movie.original_title || movie.original_name || '',
                year: String(movie.release_date || movie.first_air_date || '').slice(0, 4),
                type: movie.name ? 'tv' : 'movie'
            });

            const network = new Lampa.Reguest();
            network.timeout(12000);
            network.silent(
                `${API_ENDPOINT}?${query.toString()}`,
                (data) => {
                    const sources = Array.isArray(data && data.sources) && data.sources.length
                        ? data.sources
                        : DEMO_CATALOG;
                    resolve({ sources });
                },
                () => resolve({ sources: DEMO_CATALOG })
            );
        });
    }

    function pickStream(qualities, preferred) {
        if (!qualities || typeof qualities !== 'object') return { url: '', quality: '' };
        const priority = [preferred, '1080p', '720p', '2160p', '480p'].filter(Boolean);
        for (const q of priority) {
            if (qualities[q]) return { url: qualities[q], quality: q };
        }
        const keys = Object.keys(qualities);
        if (keys.length) return { url: qualities[keys[0]], quality: keys[0] };
        return { url: '', quality: '' };
    }

    function ShowyMobileComponent(object) {
        const movie = (object && object.movie) || {};
        const scroll = new Lampa.Scroll({ mask: true, over: true, step: 240 });
        const root = $('<div class="showy-mobile" style="padding:1em;"></div>');

        let catalog = [];
        let sourceIdx = 0;
        let voiceIdx = 0;
        let selectedSeason = null;
        let selectedQuality = Lampa.Storage.get(`${PLUGIN_ID}_quality`, '1080p');
        let lastFocused = null;

        function currentSource() {
            return catalog[sourceIdx] || null;
        }

        function currentVoice() {
            const src = currentSource();
            if (!src || !Array.isArray(src.voices)) return null;
            return src.voices[voiceIdx] || src.voices[0] || null;
        }

        function seasonsList(voice) {
            if (!voice || !Array.isArray(voice.episodes)) return [];
            const set = new Set();
            voice.episodes.forEach((ep) => {
                if (typeof ep.season === 'number') set.add(ep.season);
            });
            return Array.from(set).sort((a, b) => a - b);
        }

        function qualitiesList(voice, season) {
            if (!voice || !Array.isArray(voice.episodes)) return ['1080p'];
            const set = new Set();
            voice.episodes.forEach((ep) => {
                if (season !== null && ep.season !== season) return;
                if (ep.qualities && typeof ep.qualities === 'object') {
                    Object.keys(ep.qualities).forEach((q) => set.add(q));
                }
            });
            const arr = Array.from(set);
            return arr.length ? arr : ['1080p'];
        }

        function makePill(text, active, onSelect) {
            const pill = $(`
                <div class="selector" tabindex="0" style="
                    padding:0.65em 1em;
                    margin:0 0.5em 0.5em 0;
                    border-radius:0.6em;
                    font-size:0.95em;
                    font-weight:600;
                    cursor:pointer;
                    background:${active ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.08)'};
                    border:1.5px solid ${active ? '#ffffff' : 'rgba(255,255,255,0.12)'};
                ">${text}</div>
            `);

            pill.on('hover:focus', () => {
                lastFocused = pill[0];
                scroll.update(pill, true);
            });

            pill.on('hover:enter', onSelect);
            return pill;
        }

        function render() {
            root.empty();

            if (!catalog.length) {
                root.append(`
                    <div style="padding:2em 1em;text-align:center;">
                        <div style="font-size:1.1em;margin-bottom:0.6em;">Источники не загружены</div>
                        <div style="opacity:0.7;font-size:0.9em;">Проверьте API_ENDPOINT или формат ответа сервера.</div>
                    </div>
                `);
                scroll.append(root);
                return;
            }

            const src = currentSource();
            if (voiceIdx >= (src.voices || []).length) voiceIdx = 0;
            const voice = currentVoice();

            const seasons = seasonsList(voice);
            if (seasons.length) {
                if (!seasons.includes(selectedSeason)) selectedSeason = seasons[0];
            } else {
                selectedSeason = null;
            }

            const qualities = qualitiesList(voice, selectedSeason);
            if (!qualities.includes(selectedQuality)) selectedQuality = qualities[0];

            const srcGroup = $('<div style="margin-bottom:0.6em;"></div>');
            srcGroup.append('<div style="opacity:0.7;font-size:0.85em;margin-bottom:0.3em;">Источник</div>');
            const srcRow = $('<div style="display:flex;flex-wrap:wrap;"></div>');
            catalog.forEach((s, idx) => {
                srcRow.append(makePill(s.title || `Источник ${idx + 1}`, idx === sourceIdx, () => {
                    sourceIdx = idx;
                    voiceIdx = 0;
                    selectedSeason = null;
                    render();
                    Lampa.Controller.toggle('content');
                }));
            });
            srcGroup.append(srcRow);
            root.append(srcGroup);

            const voiceGroup = $('<div style="margin-bottom:0.6em;"></div>');
            voiceGroup.append('<div style="opacity:0.7;font-size:0.85em;margin-bottom:0.3em;">Озвучка</div>');
            const voiceRow = $('<div style="display:flex;flex-wrap:wrap;"></div>');
            (src.voices || []).forEach((v, idx) => {
                voiceRow.append(makePill(v.name || `Озвучка ${idx + 1}`, idx === voiceIdx, () => {
                    voiceIdx = idx;
                    selectedSeason = null;
                    render();
                    Lampa.Controller.toggle('content');
                }));
            });
            voiceGroup.append(voiceRow);
            root.append(voiceGroup);

            const qualGroup = $('<div style="margin-bottom:0.6em;"></div>');
            qualGroup.append('<div style="opacity:0.7;font-size:0.85em;margin-bottom:0.3em;">Качество</div>');
            const qualRow = $('<div style="display:flex;flex-wrap:wrap;"></div>');
            qualities.forEach((q) => {
                qualRow.append(makePill(q, q === selectedQuality, () => {
                    selectedQuality = q;
                    Lampa.Storage.set(`${PLUGIN_ID}_quality`, q);
                    render();
                    Lampa.Controller.toggle('content');
                }));
            });
            qualGroup.append(qualRow);
            root.append(qualGroup);

            if (seasons.length > 0) {
                const secGroup = $('<div style="margin-bottom:0.8em;"></div>');
                secGroup.append('<div style="opacity:0.7;font-size:0.85em;margin-bottom:0.3em;">Сезон</div>');
                const secRow = $('<div style="display:flex;flex-wrap:wrap;"></div>');
                seasons.forEach((sec) => {
                    secRow.append(makePill(`Сезон ${sec}`, sec === selectedSeason, () => {
                        selectedSeason = sec;
                        render();
                        Lampa.Controller.toggle('content');
                    }));
                });
                secGroup.append(secRow);
                root.append(secGroup);
            }

            const episodes = (voice && Array.isArray(voice.episodes) ? voice.episodes : []).filter((ep) => {
                if (selectedSeason === null) return true;
                return ep.season === selectedSeason;
            });

            const playlist = episodes.map((ep, idx) => {
                const picked = pickStream(ep.qualities || { [selectedQuality]: ep.url }, selectedQuality);
                const epTitle = ep.title || (ep.season ? `S${ep.season}E${ep.episode || idx + 1}` : `Вариант ${idx + 1}`);
                return {
                    title: `${movie.title || movie.name || ''} — ${epTitle}`.trim(),
                    url: picked.url,
                    subtitles: ep.subtitles || []
                };
            });

            episodes.forEach((ep, idx) => {
                const picked = pickStream(ep.qualities || { [selectedQuality]: ep.url }, selectedQuality);
                const watched = isWatched(movie, src.id || src.title, voice ? voice.name : '', ep.season || 0, ep.episode || idx + 1);
                const epTitle = ep.title || (ep.season ? `Сезон ${ep.season} · Серия ${ep.episode || idx + 1}` : `Вариант ${idx + 1}`);

                const item = $(`
                    <div class="selector" tabindex="0" style="
                        padding:1em;
                        margin-bottom:0.5em;
                        border-radius:0.6em;
                        cursor:pointer;
                        background:rgba(255,255,255,0.07);
                        display:flex;
                        justify-content:space-between;
                        align-items:center;
                    ">
                        <div style="padding-right:0.8em;">
                            <div style="font-size:1.05em;font-weight:600;">
                                ${epTitle}
                                ${watched ? '<span style="margin-left:0.5em;font-size:0.78em;padding:0.15em 0.45em;border-radius:0.35em;background:rgba(76,175,80,0.3);">✓</span>' : ''}
                            </div>
                            <div style="opacity:0.7;font-size:0.85em;margin-top:0.2em;">
                                ${picked.quality || 'Авто'} · ${voice ? voice.name : ''}
                            </div>
                        </div>
                        <div style="font-size:1.1em;">${picked.url ? '▶' : '—'}</div>
                    </div>
                `);

                item.on('hover:focus', () => {
                    lastFocused = item[0];
                    scroll.update(item, true);
                });

                item.on('hover:enter', () => {
                    if (!picked.url) {
                        Lampa.Noty.show('Ссылка на видео отсутствует');
                        return;
                    }

                    markWatched(movie, src.id || src.title, voice ? voice.name : '', ep.season || 0, ep.episode || idx + 1);

                    Lampa.Player.play({
                        title: playlist[idx].title,
                        url: picked.url,
                        subtitles: playlist[idx].subtitles
                    });

                    Lampa.Player.playlist(playlist);
                    Lampa.Player.callback(() => {
                        render();
                        Lampa.Controller.toggle('content');
                    });
                });

                root.append(item);
            });

            scroll.append(root);
        }

        this.create = function () {
            if (this.activity && this.activity.loader) this.activity.loader(true);
            requestCatalog(movie)
                .then((data) => {
                    if (this.activity && this.activity.loader) this.activity.loader(false);
                    catalog = Array.isArray(data && data.sources) ? data.sources : [];
                    render();
                    if (this.activity && this.activity.toggle) this.activity.toggle();
                })
                .catch(() => {
                    if (this.activity && this.activity.loader) this.activity.loader(false);
                    catalog = DEMO_CATALOG;
                    render();
                    if (this.activity && this.activity.toggle) this.activity.toggle();
                });

            return this.render();
        };

        this.start = function () {
            Lampa.Controller.add('content', {
                toggle: () => {
                    Lampa.Controller.collectionSet(scroll.render());
                    Lampa.Controller.collectionFocus(lastFocused || false, scroll.render());
                },
                up: () => {
                    if (Navigator.canmove('up')) Navigator.move('up');
                    else Lampa.Controller.toggle('head');
                },
                down: () => {
                    if (Navigator.canmove('down')) Navigator.move('down');
                },
                left: () => {
                    if (Navigator.canmove('left')) Navigator.move('left');
                    else Lampa.Controller.toggle('menu');
                },
                right: () => {
                    if (Navigator.canmove('right')) Navigator.move('right');
                },
                back: () => {
                    Lampa.Activity.backward();
                }
            });

            Lampa.Controller.toggle('content');
        };

        this.pause = function () {};
        this.stop = function () {};

        this.render = function () {
            return scroll.render();
        };

        this.destroy = function () {
            scroll.destroy();
            root.remove();
        };
    }

    function openPluginActivity(movie) {
        Lampa.Activity.push({
            url: '',
            title: (movie && (movie.title || movie.name)) || 'Showy Mobile',
            component: PLUGIN_ID,
            movie: movie || {},
            page: 1
        });
    }

    function attachCardButton(e) {
        const activity = e && e.object && e.object.activity;
        const render = activity && typeof activity.render === 'function' ? activity.render() : null;
        if (!render || !render.find) return;
        if (render.find('.view--showy-mobile').length) return;

        const movie = (e && e.movie) || (e && e.object && e.object.card) || {};
        const btn = $(`
            <div class="full-start__button selector view--showy-mobile" style="cursor:pointer;">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z"/>
                </svg>
                <span>Showy Mobile</span>
            </div>
        `);

        btn.on('hover:enter', () => openPluginActivity(movie));

        const container = render.find('.full-start__buttons, .full-start-new__buttons, .full-start__body .buttons');
        if (container.length) {
            container.first().append(btn);
        }
    }

    function init() {
        if (Array.isArray(Lampa.Manifest.plugins)) {
            const exists = Lampa.Manifest.plugins.some((p) => p && p.component === PLUGIN_ID);
            if (!exists) Lampa.Manifest.plugins.push(manifest);
        } else {
            Lampa.Manifest.plugins = [manifest];
        }

        Lampa.Component.add(PLUGIN_ID, ShowyMobileComponent);

        Lampa.Listener.follow('full', (e) => {
            if (!e || (e.type !== 'complite' && e.type !== 'complete')) return;
            attachCardButton(e);
            setTimeout(() => attachCardButton(e), 200);
        });
    }

    if (window.appready) init();
    else Lampa.Listener.follow('app', (e) => {
        if (e && e.type === 'ready') init();
    });
})();
