export default {
  async fetch(request) {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Content-Type': 'application/json; charset=utf-8'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    const reqUrl = new URL(request.url);
    const kp = (reqUrl.searchParams.get('kinopoisk_id') || '').trim();
    const imdb = (reqUrl.searchParams.get('imdb_id') || '').trim();
    const title = (reqUrl.searchParams.get('title') || '').trim();
    const originalTitle = (reqUrl.searchParams.get('original_title') || '').trim();
    const year = (reqUrl.searchParams.get('year') || '').trim();
    const type = (reqUrl.searchParams.get('type') || 'movie').trim();

    const sources = [];
    const seenUrls = new Set();
    const debug = [];

    const browserHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7'
    };

    function addSource(sourceTitle, voiceName, streamUrl, epTitle) {
      if (!streamUrl || typeof streamUrl !== 'string') return;
      const cleanUrl = streamUrl.startsWith('//') ? 'https:' + streamUrl : streamUrl.trim();
      if (!cleanUrl.startsWith('http')) return;
      if (seenUrls.has(cleanUrl)) return;
      seenUrls.add(cleanUrl);

      sources.push({
        id: 'src_' + sources.length,
        title: sourceTitle || ('Источник ' + (sources.length + 1)),
        voices: [
          {
            name: voiceName || 'Оригинал / Озвучка',
            episodes: [
              {
                season: 1,
                episode: 1,
                title: epTitle || title || originalTitle || 'Смотреть онлайн',
                url: cleanUrl,
                qualities: {
                  '1080p': cleanUrl,
                  '720p': cleanUrl,
                  '480p': cleanUrl
                }
              }
            ]
          }
        ]
      });
    }

    async function safeFetchJson(targetUrl, extraHeaders = {}) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(targetUrl, {
          headers: { ...browserHeaders, ...extraHeaders },
          signal: controller.signal
        });
        clearTimeout(timer);
        if (!resp.ok) {
          debug.push({ url: targetUrl, status: resp.status });
          return null;
        }
        return await resp.json();
      } catch (e) {
        debug.push({ url: targetUrl, error: String(e && e.message ? e.message : e) });
        return null;
      }
    }

    // 1. Kinobox API (основной и зеркала)
    async function queryKinobox(baseUrl) {
      const queries = [];
      if (kp) queries.push({ kinopoisk: kp });
      if (imdb) queries.push({ imdb });
      if (title) queries.push({ title, year });
      if (originalTitle && originalTitle !== title) queries.push({ title: originalTitle, year });

      for (const q of queries) {
        const api = new URL(baseUrl);
        Object.entries(q).forEach(([k, v]) => {
          if (v) api.searchParams.set(k, v);
        });
        const list = await safeFetchJson(api.toString(), {
          'Referer': 'https://kinobox.tv/',
          'Origin': 'https://kinobox.tv'
        });
        if (Array.isArray(list) && list.length) {
          list.forEach((p, idx) => {
            if (!p || !p.iframeUrl) return;
            const label = (p.type || p.source || 'Kinobox') + ' #' + (idx + 1);
            if (Array.isArray(p.translations) && p.translations.length) {
              p.translations.forEach((tr) => {
                const trUrl = (tr && tr.iframeUrl) || p.iframeUrl;
                addSource(label, (tr && tr.name) || 'Озвучка', trUrl, title || originalTitle);
              });
            } else {
              addSource(label, 'Озвучка', p.iframeUrl, title || originalTitle);
            }
          });
          if (sources.length) return;
        }
      }
    }

    // 2. Поиск Kinopoisk ID по названию через публичный Kinobox search, если ID не передан
    let resolvedKp = kp;
    if (!resolvedKp && (title || originalTitle)) {
      const searchName = encodeURIComponent(title || originalTitle);
      const searchRes = await safeFetchJson(`https://kinobox.tv/api/films/search?query=${searchName}`, {
        'Referer': 'https://kinobox.tv/'
      });
      if (Array.isArray(searchRes) && searchRes.length) {
        const matched = searchRes.find((item) => !year || String(item.year) === String(year)) || searchRes[0];
        if (matched && (matched.id || matched.kinopoiskId)) {
          resolvedKp = String(matched.id || matched.kinopoiskId);
        }
      }
    }

    await queryKinobox('https://kinobox.tv/api/players');
    if (!sources.length) {
      await queryKinobox('https://api.kinobox.tv/api/players');
    }

    // 3. Резервный плеер-агрегатор по Kinopoisk / IMDb ID (Alloha / Collaps / HDVB / Kodik / Videocdn embed-прокси)
    if (resolvedKp) {
      addSource('Плеер 1 (KP Multi)', 'Многоголосый', `https://api.linktodo.ws/embed/kp/${encodeURIComponent(resolvedKp)}`, title);
      addSource('Плеер 2 (KP Backup)', 'Дубляж / Озвучка', `https://voidboost.net/embed/${encodeURIComponent(resolvedKp)}`, title);
      addSource('Плеер 3 (Kinobox Web)', 'Выбор озвучки', `https://kinobox.tv/player?kinopoisk=${encodeURIComponent(resolvedKp)}`, title);
    }

    if (imdb) {
      addSource('Плеер 4 (IMDb Multi)', 'Многоголосый', `https://api.linktodo.ws/embed/imdb/${encodeURIComponent(imdb)}`, title);
      addSource('Плеер 5 (VidSrc)', 'Original / Sub', `https://vidsrc.to/embed/${type === 'serial' ? 'tv' : 'movie'}/${encodeURIComponent(imdb)}`, title);
      addSource('Плеер 6 (VidSrc Pro)', 'Original / Multi', `https://vidsrc.cc/v2/embed/${type === 'serial' ? 'tv' : 'movie'}/${encodeURIComponent(imdb)}`, title);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        query: { kp: resolvedKp, imdb, title, originalTitle, year, type },
        count: sources.length,
        sources,
        debug
      }),
      { status: 200, headers }
    );
  }
};
