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
    const tmdb = (reqUrl.searchParams.get('id') || reqUrl.searchParams.get('tmdb_id') || '').trim();
    const kp = (reqUrl.searchParams.get('kinopoisk_id') || '').trim();
    const imdb = (reqUrl.searchParams.get('imdb_id') || '').trim();
    const title = (reqUrl.searchParams.get('title') || '').trim();
    const originalTitle = (reqUrl.searchParams.get('original_title') || '').trim();
    const year = (reqUrl.searchParams.get('year') || '').trim();
    const type = (reqUrl.searchParams.get('type') || 'movie').trim();

    // Внутренний режим резолвера: вытаскивает прямой .m3u8 / .mp4 из страницы балансера при клике в Lampa
    const resolveTarget = (reqUrl.searchParams.get('resolve') || '').trim();
    if (resolveTarget) {
      return await resolveStreamFromIframe(resolveTarget, headers);
    }

    const sources = [];
    const seen = new Set();
    const debug = [];

    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

    function pushSource(balancerName, voiceName, rawUrl, epTitle, isDirect) {
      if (!rawUrl || typeof rawUrl !== 'string') return;
      let cleanUrl = rawUrl.startsWith('//') ? 'https:' + rawUrl : rawUrl.trim();
      if (!cleanUrl.startsWith('http')) return;

      const key = balancerName + '|' + voiceName + '|' + cleanUrl;
      if (seen.has(key)) return;
      seen.add(key);

      // Если ссылка не прямой .m3u8/.mp4, оборачиваем её в ?resolve=..., чтобы при нажатии в Lampa воркер вытащил HLS-поток
      const finalPlayUrl = isDirect
        ? cleanUrl
        : `${reqUrl.origin}/?resolve=${encodeURIComponent(cleanUrl)}`;

      let srcObj = sources.find((s) => s.title === balancerName);
      if (!srcObj) {
        srcObj = {
          id: 'src_' + sources.length,
          title: balancerName,
          voices: []
        };
        sources.push(srcObj);
      }

      srcObj.voices.push({
        name: voiceName || 'Оригинал / Озвучка',
        episodes: [
          {
            season: 1,
            episode: 1,
            title: epTitle || title || originalTitle || 'Смотреть онлайн',
            url: finalPlayUrl,
            direct: Boolean(isDirect),
            iframe_url: cleanUrl,
            qualities: {
              '1080p': finalPlayUrl,
              '720p': finalPlayUrl,
              '480p': finalPlayUrl
            }
          }
        ]
      });
    }

    async function fetchJsonSafe(url, extraHeaders = {}) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        const resp = await fetch(url, {
          headers: {
            'User-Agent': ua,
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
            ...extraHeaders
          },
          signal: controller.signal
        });
        clearTimeout(timer);
        if (!resp.ok) {
          debug.push({ url, status: resp.status });
          return null;
        }
        return await resp.json();
      } catch (e) {
        debug.push({ url, error: String(e && e.message ? e.message : e) });
        return null;
      }
    }

    // 1. Опрос Kinobox API по всем идентификаторам: tmdb, kinopoisk, imdb, title (как делают агрегаторы Showy/Lampa)
    const kinoboxEndpoints = [
      'https://api.kinobox.tv/api/players',
      'https://kinobox.tv/api/players'
    ];

    const queryVariants = [];
    if (tmdb) queryVariants.push({ tmdb, title: title || originalTitle });
    if (kp) queryVariants.push({ kinopoisk: kp, title: title || originalTitle });
    if (imdb) queryVariants.push({ imdb, title: title || originalTitle });
    if (title) queryVariants.push({ title, year });
    if (originalTitle && originalTitle !== title) queryVariants.push({ title: originalTitle, year });

    for (const endpoint of kinoboxEndpoints) {
      for (const q of queryVariants) {
        const apiUrl = new URL(endpoint);
        Object.entries(q).forEach(([k, v]) => {
          if (v) apiUrl.searchParams.set(k, v);
        });
        apiUrl.searchParams.set('ts', String(Date.now()));

        const data = await fetchJsonSafe(apiUrl.toString(), {
          'Referer': 'https://kinobox.tv/',
          'Origin': 'https://kinobox.tv'
        });

        const playersList = Array.isArray(data) ? data : (data && Array.isArray(data.data) ? data.data : []);
        if (playersList.length) {
          playersList.forEach((p, idx) => {
            if (!p) return;
            const bName = (p.type || p.source || p.name || ('Балансер ' + (idx + 1))).toUpperCase();
            if (Array.isArray(p.translations) && p.translations.length) {
              p.translations.forEach((tr) => {
                const u = (tr && (tr.iframeUrl || tr.url)) || p.iframeUrl;
                const vName = (tr && (tr.name || tr.title)) || 'Озвучка';
                const isM3u8 = /\.(m3u8|mp4)(\?.*)?$/i.test(u || '');
                pushSource(bName, vName, u, title || originalTitle, isM3u8);
              });
            } else if (p.iframeUrl || p.url) {
              const u = p.iframeUrl || p.url;
              const isM3u8 = /\.(m3u8|mp4)(\?.*)?$/i.test(u || '');
              pushSource(bName, p.quality || 'Дубляж / Озвучка', u, title || originalTitle, isM3u8);
            }
          });
          if (sources.length) break;
        }
      }
      if (sources.length) break;
    }

    // 2. Поиск Kinopoisk ID по названию/году, если Lampa передала только TMDB ID
    let resolvedKp = kp;
    if (!resolvedKp && (title || originalTitle)) {
      const searchQ = encodeURIComponent(title || originalTitle);
      const searchData = await fetchJsonSafe(`https://api.kinobox.tv/api/films/search?query=${searchQ}`, {
        'Referer': 'https://kinobox.tv/'
      });
      if (Array.isArray(searchData) && searchData.length) {
        const best = searchData.find((it) => !year || String(it.year) === String(year)) || searchData[0];
        if (best && (best.id || best.kinopoiskId)) {
          resolvedKp = String(best.id || best.kinopoiskId);
        }
      }
    }

    // 3. Дополнительные балансеры с проверкой доступности (Alloha / Collaps / Kodik / HDVB / Videocdn)
    const extraEmbeds = [];
    if (resolvedKp) {
      extraEmbeds.push(
        { name: 'ALLOHA / COLLAPS (KP)', voice: 'Многоголосый / Дубляж', url: `https://api.linktodo.ws/embed/kp/${encodeURIComponent(resolvedKp)}` },
        { name: 'VOIDBOOST (KP)', voice: 'Дубляж / Озвучка', url: `https://voidboost.net/embed/${encodeURIComponent(resolvedKp)}` }
      );
    }
    if (imdb) {
      extraEmbeds.push(
        { name: 'COLLAPS / ALLOHA (IMDb)', voice: 'Многоголосый / Дубляж', url: `https://api.linktodo.ws/embed/imdb/${encodeURIComponent(imdb)}` },
        { name: 'VIDSRC (EN / SUB)', voice: 'Original + Sub', url: `https://vidsrc.cc/v2/embed/${type === 'serial' ? 'tv' : 'movie'}/${encodeURIComponent(imdb)}` }
      );
    }
    if (tmdb) {
      extraEmbeds.push(
        { name: 'VIDSRC TMDB', voice: 'Original / Multi', url: `https://vidsrc.cc/v2/embed/${type === 'serial' ? 'tv' : 'movie'}/${encodeURIComponent(tmdb)}` }
      );
    }

    for (const item of extraEmbeds) {
      pushSource(item.name, item.voice, item.url, title || originalTitle, false);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        query: { tmdb, kp: resolvedKp, imdb, title, originalTitle, year, type },
        count: sources.length,
        sources,
        debug
      }),
      { status: 200, headers }
    );
  }
};

async function resolveStreamFromIframe(iframeUrl, corsHeaders) {
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
  try {
    const resp = await fetch(iframeUrl, {
      headers: {
        'User-Agent': ua,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Referer': new URL(iframeUrl).origin + '/'
      }
    });
    const html = await resp.text();

    // Ищем прямые ссылки на HLS (.m3u8) или MP4 внутри кода страницы плеера
    const m3u8Match = html.match(/https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/i);
    if (m3u8Match && m3u8Match[0]) {
      const stream = m3u8Match[0].replace(/\\//g, '/');
      return new Response(JSON.stringify({ ok: true, stream, type: 'hls', iframe: iframeUrl }), { status: 200, headers: corsHeaders });
    }

    const mp4Match = html.match(/https?:\/\/[^"'\s<>]+\.mp4[^"'\s<>]*/i);
    if (mp4Match && mp4Match[0]) {
      const stream = mp4Match[0].replace(/\\//g, '/');
      return new Response(JSON.stringify({ ok: true, stream, type: 'mp4', iframe: iframeUrl }), { status: 200, headers: corsHeaders });
    }

    return new Response(JSON.stringify({ ok: false, stream: '', iframe: iframeUrl, reason: 'no_direct_stream_in_html' }), { status: 200, headers: corsHeaders });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, stream: '', iframe: iframeUrl, error: String(e && e.message ? e.message : e) }), { status: 200, headers: corsHeaders });
  }
}
