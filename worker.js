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
    const title = (reqUrl.searchParams.get('title') || reqUrl.searchParams.get('original_title') || 'Видео').trim();
    const customStream = (reqUrl.searchParams.get('stream') || '').trim();

    // Набор легальных публичных тестовых HLS (.m3u8) и MP4 потоков для проверки работы внешнего плеера в Lampa
    const demoStreams = [
      {
        title: 'HLS Test Stream (1080p)',
        voice: 'Big Buck Bunny (Mux)',
        url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
        qualities: {
          '1080p': 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
        }
      },
      {
        title: 'HLS Apple BipBop (4x3)',
        voice: 'Apple Open Stream',
        url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
        qualities: {
          '1080p': 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8'
        }
      },
      {
        title: 'MP4 Direct Stream (720p)',
        voice: 'Google Sample Media',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
        qualities: {
          '720p': 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4'
        }
      }
    ];

    const sources = [];

    if (customStream && /^https?:\/\//i.test(customStream)) {
      sources.push({
        id: 'custom_src',
        title: 'Свой поток (URL)',
        voices: [
          {
            name: 'Прямой поток',
            episodes: [
              {
                season: 1,
                episode: 1,
                title: title,
                url: customStream,
                qualities: { '1080p': customStream }
              }
            ]
          }
        ]
      });
    }

    demoStreams.forEach((item, idx) => {
      sources.push({
        id: 'demo_' + idx,
        title: item.title,
        voices: [
          {
            name: item.voice,
            episodes: [
              {
                season: 1,
                episode: 1,
                title: title,
                url: item.url,
                qualities: item.qualities
              }
            ]
          }
        ]
      });
    });

    return new Response(
      JSON.stringify({
        ok: true,
        count: sources.length,
        sources
      }),
      { status: 200, headers }
    );
  }
};
