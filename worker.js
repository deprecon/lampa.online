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

    const m3u8ProxyTarget = (reqUrl.searchParams.get('m3u8') || '').trim();
    if (m3u8ProxyTarget) return await proxyCleanM3u8(m3u8ProxyTarget, reqUrl.origin);

    const assetProxyTarget = (reqUrl.searchParams.get('asset') || '').trim();
    if (assetProxyTarget) return await proxyAsset(assetProxyTarget, request);

    const sources = [];
    const seenKeys = new Set();
    const debug = [];

    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';

    const balancerLabels = {
      alloha: 'ALLOHA',
      collaps: 'COLLAPS',
      kodik: 'KODIK',
      hdvb: 'HDVB',
      rezka: 'REZKA',
      filmix: 'FILMIX',
      videohub: 'VIDEOHUB',
      kinogo: 'KINOGO'
    };

    function formatBalancerName(rawType) {
      const low = String(rawType || '').toLowerCase().trim();
      for (const key of Object.keys(balancerLabels)) {
        if (low.includes(key)) return balancerLabels[key];
      }
      return (rawType || 'SOURCE').toUpperCase();
    }

    function addStream(balancerName, voiceName, rawUrl, epTitle) {
      if (!rawUrl || typeof rawUrl !== 'string') return;
      let cleanUrl = rawUrl.startsWith('//') ? 'https:' + rawUrl : rawUrl.trim();
      if (!/^https?:\/\//i.test(cleanUrl)) return;
      // Embed pages are not playable media. Never expose them as video URLs.
      if (!/\.(?:m3u8|mp4|mpd)(?:[?#]|$)/i.test(cleanUrl)) return;

      const isManifest = /\.m3u8(?:[?#]|$)/i.test(cleanUrl);
      const playUrl = isManifest
        ? `${reqUrl.origin}/?m3u8=${encodeURIComponent(cleanUrl)}`
        : cleanUrl;

      const dedupeKey = balancerName + '|' + voiceName + '|' + playUrl;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);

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
        name: voiceName || 'Озвучка',
        episodes: [
          {
            season: 1,
            episode: 1,
            title: epTitle || title || originalTitle || 'Смотреть онлайн',
            url: playUrl,
            qualities: {
              'Авто': playUrl
            }
          }
        ]
      });
    }

    async function fetchJson(targetUrl, extraHeaders = {}) {
      try {
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 7000);
        const resp = await fetch(targetUrl, {
          headers: {
            'User-Agent': ua,
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
            ...extraHeaders
          },
          signal: ctrl.signal
        });
        clearTimeout(tm);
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

    async function fetchText(targetUrl, extraHeaders = {}) {
      try {
        const ctrl = new AbortController();
        const tm = setTimeout(() => ctrl.abort(), 7000);
        const resp = await fetch(targetUrl, {
          headers: {
            'User-Agent': ua,
            'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8',
            'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
            ...extraHeaders
          },
          signal: ctrl.signal
        });
        clearTimeout(tm);
        if (!resp.ok) return '';
        return await resp.text();
      } catch (e) {
        return '';
      }
    }

    function extractMediaUrlsFromText(text, baseUrl) {
      if (!text) return [];
      const found = [];
      const normalized = String(text)
        .replace(/\\\//g, '/')
        .replace(/\\u0026/gi, '&')
        .replace(/&amp;/gi, '&')
        .replace(/\\u003a/gi, ':');

      const regex = /https?:\/\/[^"'\s<>\)\]\}]+?\.(?:m3u8|mp4|mpd)(?:\?[^"'\s<>\)\]\}]*)?/gi;
      const matches = normalized.match(regex) || [];
      matches.forEach((match) => {
        const cleaned = match.replace(/[;,]+$/, '');
        if (!/vast|preroll|midroll|adserver|doubleclick|googlesyndication|yandex\.ru\/ads/i.test(cleaned)) found.push(cleaned);
      });

      const configRegex = /(?:file|src|source|url|hls|playlist)\s*["']?\s*[:=]\s*["']([^"'<>\s]+)["']/gi;
      let match;
      while ((match = configRegex.exec(normalized)) !== null) {
        let candidate = match[1].replace(/\\\//g, '/').replace(/&amp;/gi, '&');
        if (!/\.(?:m3u8|mp4|mpd)(?:[?#]|$)/i.test(candidate)) continue;
        try {
          if (baseUrl) candidate = new URL(candidate, baseUrl).toString();
          if (/^https?:\/\//i.test(candidate)) found.push(candidate);
        } catch (_) {}
      }
      return Array.from(new Set(found));
    }

    // 1. Поиск ID фильма (Kinopoisk / TMDB) по названию, если ID не пришёл
    let resolvedKp = kp;
    const searchQuery = title || originalTitle;
    if (!resolvedKp && searchQuery) {
      const searchData = await fetchJson(
        `https://api.kinobox.tv/api/films/search?query=${encodeURIComponent(searchQuery)}`,
        { 'Referer': 'https://kinobox.tv/' }
      );
      if (Array.isArray(searchData) && searchData.length) {
        const match = searchData.find((item) => !year || String(item.year) === String(year)) || searchData[0];
        if (match && (match.id || match.kinopoiskId)) {
          resolvedKp = String(match.id || match.kinopoiskId);
        }
      }
    }

    // 2. Опрос Kinobox API (Alloha, Collaps, Kodik, HDVB, Rezka, Filmix, VideoHUB, Kinogo и др.)
    const endpoints = ['https://api.kinobox.tv/api/players', 'https://kinobox.tv/api/players'];
    const queries = [];
    if (resolvedKp) queries.push({ kinopoisk: resolvedKp });
    if (imdb) queries.push({ imdb });
    if (tmdb) queries.push({ tmdb });
    if (searchQuery) queries.push({ title: searchQuery, year });

    for (const ep of endpoints) {
      for (const q of queries) {
        const u = new URL(ep);
        Object.entries(q).forEach(([k, v]) => {
          if (v) u.searchParams.set(k, v);
        });
        u.searchParams.set('ts', String(Date.now()));

        const data = await fetchJson(u.toString(), {
          'Referer': 'https://kinobox.tv/',
          'Origin': 'https://kinobox.tv'
        });

        const list = Array.isArray(data) ? data : (data && Array.isArray(data.data) ? data.data : []);
        if (!list.length) continue;

        for (const player of list) {
          if (!player) continue;
          const bName = formatBalancerName(player.type || player.source || player.name);

          if (Array.isArray(player.translations) && player.translations.length) {
            for (const tr of player.translations) {
              const vName = (tr && (tr.name || tr.title)) || 'Озвучка';
              const rawLink = (tr && (tr.iframeUrl || tr.url)) || player.iframeUrl || '';
              if (!rawLink) continue;
              const fullLink = rawLink.startsWith('//') ? 'https:' + rawLink : rawLink;

              // Пробуем вытащить прямой .m3u8/.mp4 со страницы плеера, если доступно без токена
              const html = await fetchText(fullLink, { 'Referer': 'https://kinobox.tv/' });
              const streams = extractMediaUrlsFromText(html, fullLink);
              if (streams.length) {
                streams.forEach((st) => addStream(bName, vName, st, searchQuery));
              }
            }
          } else if (player.iframeUrl || player.url) {
            const rawLink = player.iframeUrl || player.url;
            const fullLink = rawLink.startsWith('//') ? 'https:' + rawLink : rawLink;
            const html = await fetchText(fullLink, { 'Referer': 'https://kinobox.tv/' });
            const streams = extractMediaUrlsFromText(html, fullLink);
            if (streams.length) {
              streams.forEach((st) => addStream(bName, player.quality || 'Озвучка', st, searchQuery));
            }
          }
        }
      }
      if (sources.length) break;
    }

    // 3. Публичные / безтокенные эндпоинты для запрошенных источников (Alloha, Collaps, Kodik, HDVB, Rezka, Filmix, VideoHUB, Kinogo)
    const publicChecks = [];

    if (resolvedKp || imdb) {
      const idParam = resolvedKp ? `kp=${encodeURIComponent(resolvedKp)}` : `imdb=${encodeURIComponent(imdb)}`;
      publicChecks.push({ balancer: 'ALLOHA', url: `https://api.linktodo.ws/embed/${resolvedKp ? 'kp/' + encodeURIComponent(resolvedKp) : 'imdb/' + encodeURIComponent(imdb)}` });
      publicChecks.push({ balancer: 'COLLAPS', url: `https://api.synapsi.top/embed/${resolvedKp ? 'kp/' + encodeURIComponent(resolvedKp) : 'imdb/' + encodeURIComponent(imdb)}` });
      publicChecks.push({ balancer: 'KODIK', url: `https://kodik.biz/serial/${encodeURIComponent(resolvedKp || imdb)}/720p` });
      publicChecks.push({ balancer: 'HDVB', url: `https://apivb.com/player/${resolvedKp || imdb}` });
      publicChecks.push({ balancer: 'VIDEOHUB', url: `https://videohub.ru/embed/${resolvedKp || imdb}` });
      publicChecks.push({ balancer: 'KINOGO', url: `https://kinogo.biz/index.php?do=search&subaction=search&story=${encodeURIComponent(searchQuery || idParam)}` });
    }

    if (searchQuery) {
      publicChecks.push({
        balancer: 'REZKA',
        url: `https://hdrezka.ag/search/?do=search&subaction=search&q=${encodeURIComponent(searchQuery)}`
      });
      publicChecks.push({
        balancer: 'FILMIX',
        url: `https://filmix.my/search/${encodeURIComponent(searchQuery)}`
      });
    }

    for (const chk of publicChecks) {
      const body = await fetchText(chk.url);
      if (!body) continue;
      const streams = extractMediaUrlsFromText(body, chk.url);
      if (streams.length) {
        streams.forEach((st) => addStream(chk.balancer, 'Без токена', st, searchQuery));
      }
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

async function proxyAsset(assetUrl, request) {
  try {
    const parsed = new URL(assetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Unsupported protocol');
    const headers = {};
    const range = request.headers.get('Range');
    if (range) headers.Range = range;
    const response = await fetch(parsed.toString(), { headers });
    const outHeaders = new Headers({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      'Content-Type': response.headers.get('Content-Type') || 'application/octet-stream'
    });
    ['Content-Length', 'Content-Range', 'Accept-Ranges'].forEach((key) => {
      const value = response.headers.get(key);
      if (value) outHeaders.set(key, value);
    });
    return new Response(response.body, { status: response.status, headers: outHeaders });
  } catch (error) {
    return new Response('Asset proxy error', {
      status: 502,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

// Проксирует .m3u8 и вырезает рекламные блоки (#EXT-X-DISCONTINUITY и рекламные сегменты)
async function proxyCleanM3u8(manifestUrl, workerOrigin) {
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36';
  try {
    const resp = await fetch(manifestUrl, {
      headers: {
        'User-Agent': ua,
        'Referer': new URL(manifestUrl).origin + '/'
      }
    });

    if (!resp.ok) {
      return new Response('#EXTM3U
', {
        status: resp.status,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8'
        }
      });
    }

    const raw = await resp.text();
    const lines = raw.split(/\r?\n/);
    const cleanLines = [];
    let skipAdBlock = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      if (trimmed.startsWith('#EXT-X-DISCONTINUITY')) {
        // Проверяем, относится ли следующий сегмент к рекламе
        const lookahead = lines.slice(i + 1, i + 6).join(' ');
        if (/ad|preroll|midroll|vast|doubleclick|advert/i.test(lookahead)) {
          skipAdBlock = !skipAdBlock;
          continue;
        }
        skipAdBlock = false;
        cleanLines.push(line);
        continue;
      }

      if (skipAdBlock) continue;

      if (trimmed.startsWith('#') && /URI="([^"]+)"/.test(line)) {
        cleanLines.push(line.replace(/URI="([^"]+)"/g, function (_, uri) {
          try {
            const absolute = new URL(uri, manifestUrl).toString();
            return 'URI="' + new URL('/?asset=' + encodeURIComponent(absolute), workerOrigin).toString() + '"';
          } catch (_) { return 'URI="' + uri + '"'; }
        }));
        continue;
      }

      if (!trimmed.startsWith('#') && trimmed.length > 0) {
        if (/ad|preroll|midroll|vast|doubleclick|advert|syndication/i.test(trimmed)) continue;
        try {
          const absolute = new URL(trimmed, manifestUrl).toString();
          if (/\.m3u8(?:[?#]|$)/i.test(absolute)) {
            cleanLines.push(workerOrigin + '/?m3u8=' + encodeURIComponent(absolute));
          } else {
            cleanLines.push(workerOrigin + '/?asset=' + encodeURIComponent(absolute));
          }
          continue;
        } catch (_) {}
      }

      cleanLines.push(line);
    }

    return new Response(cleanLines.join('\n'), {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8'
      }
    });
  } catch (e) {
    return new Response('#EXTM3U
', {
      status: 500,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8'
      }
    });
  }
}
