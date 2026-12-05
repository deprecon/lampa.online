export default {
  async fetch(request) {
    const h = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Content-Type': 'application/json; charset=utf-8'
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const u = new URL(request.url);
    const kp = u.searchParams.get('kinopoisk_id') || '';
    const imdb = u.searchParams.get('imdb_id') || '';
    const title = u.searchParams.get('title') || '';
    const sources = [];
    try {
      const api = new URL('https://kinobox.tv/api/players');
      if (kp) api.searchParams.set('kinopoisk', kp);
      if (imdb) api.searchParams.set('imdb', imdb);
      if (!kp && !imdb && title) api.searchParams.set('title', title);
      const r = await fetch(api.toString(), { headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://kinobox.tv/' } });
      if (r.ok) {
        const list = await r.json();
        if (Array.isArray(list)) {
          list.forEach((p, i) => {
            if (!p || !p.iframeUrl) return;
            const url = p.iframeUrl.startsWith('//') ? 'https:' + p.iframeUrl : p.iframeUrl;
            sources.push({
              id: 'src_' + i,
              title: p.type || ('Источник ' + (i + 1)),
              voices: [{ name: (p.translations && p.translations[0] && p.translations[0].name) || 'Озвучка', episodes: [{ season: 1, episode: 1, title: title || 'Смотреть', qualities: { '1080p': url } }] }]
            });
          });
        }
      }
    } catch (e) {}
    return new Response(JSON.stringify({ ok: true, sources }), { status: 200, headers: h });
  }
};
