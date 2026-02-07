
            window.streams = {
                timeRefresh: 10000,
                showHistory: true,
                stations: [
                    {
                        name: "Radio Party",
                        hash: "Online",
                        description: "La Que Manda",
                        logo: "assets/favorita_logo.png",
                        album:
                            "assets/favorita_cover.jpg",
                        cover:
                            "assets/favorita_cover.jpg",
                        api: "https://miestacion.turadioonline.com.ar/cp/get_info.php?p=8286",
                        stream_url: "https://miestacion.turadioonline.com.ar:8286/stream",
                        tv_url: "",
                        server: "",
                        program: {
                            time: " 24/7",
                            name: "Radio Party",
                            description: "La Que Manda",
                        },
                        social: {
                            whatsapp: "https://wa.me/604875068",
                            facebook: "https://www.facebook.com/share/1RFMjTjthp",
                            tiktok: "https://www.tiktok.com/@djkevin_ok?_r=1&_t=ZN-93jalibydiY",
                            instagram: "https://www.instagram.com/djkevin_inthemix?igsh=YzFhZDgwZnN3Nm5u",
                        },
                        apps: {
                            android: "",
                            ios: "",
                        },
                    },    
                ],
            };
        


(() => {
  const station = (window.streams?.stations?.[0]) || null;
  if (!station?.api) return;

  const REFRESH_MS = window.streams?.timeRefresh || 10000;

  function cleanText(s) {
    return String(s || "")
      .replace(/<br\s*\/?>/gi, " ")   // quita <br>
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseLine(line) {
    if (!line) return null;

    line = cleanText(line);

    // quita numeración al inicio: "1.) " / "12.) "
    line = line.replace(/^\s*\d+\s*[\)\.\-:]+\s*/g, "").trim();

    // separa por " - "
    const idx = line.indexOf(" - ");
    if (idx === -1) return { artist: "", title: line };

    return {
      artist: cleanText(line.slice(0, idx)),
      title: cleanText(line.slice(idx + 3))
    };
  }

  // Cache 24h
  const CACHE_KEY = "rfm_art_cache_v3";
  const TTL = 24 * 60 * 60 * 1000;
  const cache = (() => {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch { return {}; }
  })();
  function cacheGet(k) {
    const it = cache[k];
    if (!it) return null;
    if (Date.now() - it.t > TTL) return null;
    return it.u;
  }
  function cacheSet(k, url) {
    cache[k] = { u: url, t: Date.now() };
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch {}
  }

  function isNonSong(artist, title) {
    const raw = `${artist} ${title}`.toLowerCase();
    return /(drops?|promo|promoción|tip|jingle|ident|sinton|pagina web|24 horas|musica sin|interrupciones)/i.test(raw);
  }

  async function itunesArt(artist, title) {
    const q = encodeURIComponent(`${artist} ${title}`.trim());
    const url = `https://itunes.apple.com/search?term=${q}&media=music&entity=song&limit=1`;
    const r = await fetch(url, { cache: "no-store" });
    const j = await r.json();
    const art = j?.results?.[0]?.artworkUrl100 || "";
    return art ? art.replace("100x100bb", "300x300bb") : "";
  }

  async function deezerArt(artist, title) {
    // Deezer búsqueda pública
    const q = encodeURIComponent(`${artist} ${title}`.trim());
    const url = `https://api.deezer.com/search?q=${q}&limit=1&output=jsonp`;
    // Deezer no da CORS limpio: usamos JSONP
    return new Promise((resolve) => {
      const cb = "dz_cb_" + Math.random().toString(36).slice(2);
      window[cb] = (data) => {
        try {
          const cover =
            data?.data?.[0]?.album?.cover_big ||
            data?.data?.[0]?.album?.cover_medium ||
            "";
          resolve(cover);
        } catch { resolve(""); }
        delete window[cb];
        script.remove();
      };
      const script = document.createElement("script");
      script.src = `${url}&callback=${cb}`;
      script.onerror = () => {
        delete window[cb];
        script.remove();
        resolve("");
      };
      document.body.appendChild(script);
    });
  }

  async function fetchArtwork(artist, title) {
    if (!title) return "";

    // si es “no canción” no buscamos
    if (isNonSong(artist, title)) return "";

    const key = `${artist} - ${title}`.toLowerCase();
    const cached = cacheGet(key);
    if (cached) return cached;

    // 1) iTunes
    try {
      const a1 = await itunesArt(artist, title);
      if (a1) { cacheSet(key, a1); return a1; }
    } catch {}

    // 2) Deezer fallback
    try {
      const a2 = await deezerArt(artist, title);
      if (a2) { cacheSet(key, a2); return a2; }
    } catch {}

    return "";
  }

  async function renderHistory(lines, fallbackArt) {
    const el = document.getElementById("history");
    if (!el) return;
    el.innerHTML = "";

    const items = lines.map(parseLine).filter(Boolean).slice(0, 20);

    const cards = items.map((item) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "station station-history-item";

      const img = document.createElement("img");
      img.src = station.logo || station.cover || station.album || fallbackArt || "";
      img.alt = "art";
      img.loading = "lazy";

      const text = document.createElement("div");
      text.className = "history-text";

      const t = document.createElement("div");
      t.className = "history-title";
      t.textContent = item.title || "—";

      const a = document.createElement("div");
      a.className = "history-artist";
      a.textContent = item.artist || station.name || "";

      text.appendChild(t);
      text.appendChild(a);

      card.appendChild(img);
      card.appendChild(text);
      el.appendChild(card);

      return { img, item };
    });

    // Actualiza carátulas por item (con concurrencia)
    const LIMIT = 4;
    let i = 0;
    async function worker() {
      while (i < cards.length) {
        const idx = i++;
        const { img, item } = cards[idx];
        const art = await fetchArtwork(item.artist, item.title);
        if (art) img.src = art;
      }
    }
    await Promise.all(Array.from({ length: LIMIT }, worker));
  }

  async function updateHistory() {
    try {
      const r = await fetch(station.api, { cache: "no-store" });
      const data = await r.json();

      const history = Array.isArray(data.history) ? data.history : [];
      const currentArt = data.art || "";

      renderHistory(history, currentArt);
    } catch {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    // limpia cache viejo si quieres forzar nuevas carátulas
    // localStorage.removeItem("rfm_art_cache_v2");

    updateHistory();
    setInterval(updateHistory, REFRESH_MS);
  });
})();



(() => {
  // ====== CONFIG ======
  const SEL_ARTIST = ".song-artist";
  const SEL_TITLE  = ".song-name";
  const SEL_MAIN_COVER = ".player-artwork img";
  const SEL_BG_COVER   = ".player-cover-image.song-cover, .song-cover, .player-cover-image";

  // Tus placeholders (ajusta si usas otros)
  const PLACEHOLDERS = [
    "assets/cover.png",
    "assets/cover-plus.png",
    "assets/default_logo.png"
  ];

  // Cache para no pedir lo mismo 20 veces
  const cache = new Map(); // key -> url

  function norm(s){
    return (s || "")
      .replace(/\s+/g, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .trim();
  }

  function isPlaceholder(src){
    if(!src) return true;
    return PLACEHOLDERS.some(p => src.includes(p));
  }

  function itunesUrl(artist, title){
    const term = encodeURIComponent(`${artist} ${title}`.trim());
    return `https://itunes.apple.com/search?term=${term}&media=music&limit=1`;
  }

  async function fetchCover(artist, title){
    const a = norm(artist);
    const t = norm(title);

    if(!a && !t) return "";

    const key = `${a}||${t}`.toLowerCase();
    if(cache.has(key)) return cache.get(key);

    try{
      const res = await fetch(itunesUrl(a, t), { mode: "cors" });
      const data = await res.json();
      const item = data && data.results && data.results[0];
      let art = item && (item.artworkUrl600 || item.artworkUrl100 || item.artworkUrl60) || "";
      if(art && art.includes("100x100")) art = art.replace("100x100", "600x600");
      if(art && art.includes("60x60")) art = art.replace("60x60", "600x600");

      cache.set(key, art || "");
      return art || "";
    }catch(e){
      cache.set(key, "");
      return "";
    }
  }

  function setCovers(url){
    if(!url) return;

    // cover cuadrado central
    const main = document.querySelector(SEL_MAIN_COVER);
    if(main && (isPlaceholder(main.src) || main.src === "")) main.src = url;

    // fondo blur
    document.querySelectorAll(SEL_BG_COVER).forEach(img => {
      if(isPlaceholder(img.src) || img.src === "") img.src = url;
    });
  }

  async function updateNowPlayingCover(){
    const artistEl = document.querySelector(SEL_ARTIST);
    const titleEl  = document.querySelector(SEL_TITLE);
    const artist = norm(artistEl ? artistEl.textContent : "");
    const title  = norm(titleEl ? titleEl.textContent : "");

    // evita disparar si todavía está en "Artist/Song"
    if(!artist || !title || /^(artist|artista)$/i.test(artist) || /^(song|cancion|canción)$/i.test(title)) return;

    // Busca carátula con la MISMA lógica que usaremos para el historial
    const cover = await fetchCover(artist, title);
    if(cover) setCovers(cover);
  }

  async function updateHistoryCovers(){
    const items = document.querySelectorAll("#history .station-history-item");
    if(!items.length) return;

    // Recorre items y asigna carátula por canción
    for(const item of items){
      const titleNode = item.querySelector(".station-name, .song-name, .history-title, .title");
      const artistNode = item.querySelector(".station-description, .song-artist, .history-artist, .artist");

      const title = norm(titleNode ? titleNode.textContent : "");
      const artist = norm(artistNode ? artistNode.textContent : "");

      // Si en tu historial viene todo en un solo texto tipo "Artista - Canción"
      // intenta partirlo:
      let a = artist, t = title;
      if(!a && t.includes(" - ")){
        const parts = t.split(" - ");
        a = norm(parts[0]);
        t = norm(parts.slice(1).join(" - "));
      }

      const img = item.querySelector("img");
      if(!img) continue;

      // Si ya tiene una carátula real, no tocar
      if(img.src && !isPlaceholder(img.src) && !img.src.includes("assets/")) continue;

      const cover = await fetchCover(a, t);
      if(cover) img.src = cover;
    }
  }

  // ====== SINCRONIZACIÓN INMEDIATA ======
  // 1) Cuando cambie el texto de artista/canción -> actualizar cover principal YA
  const metaObs = new MutationObserver(() => {
    // sin setTimeout: lo lanzamos inmediato (async)
    updateNowPlayingCover();
  });

  function bindMetaObserver(){
    const a = document.querySelector(SEL_ARTIST);
    const t = document.querySelector(SEL_TITLE);
    if(a) metaObs.observe(a, { childList: true, subtree: true, characterData: true });
    if(t) metaObs.observe(t, { childList: true, subtree: true, characterData: true });
  }

  // 2) Cuando el historial se renderice/actualice -> cargar carátulas por item
  const historyEl = document.getElementById("history");
  const histObs = new MutationObserver(() => {
    updateHistoryCovers();
  });

  function bindHistoryObserver(){
    if(historyEl) histObs.observe(historyEl, { childList: true, subtree: true });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindMetaObserver();
    bindHistoryObserver();

    // primer render
    updateNowPlayingCover();
    updateHistoryCovers();
  });
})();
