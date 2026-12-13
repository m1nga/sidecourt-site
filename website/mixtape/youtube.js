"use strict";

// Load the official player only for play or an explicit playlist request.
window.MixYouTube = (() => {
  let sdk;
  function ready() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (sdk) return sdk;
    sdk = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(fail, 12000);
      function fail() {
        clearTimeout(timeout);
        script.remove();
        sdk = null;
        reject(new Error("Could not reach YouTube. Check your connection or paste individual links."));
      }
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve(window.YT);
      };
      script.onerror = fail;
      script.src = "https://www.youtube.com/iframe_api";
      document.head.append(script);
    });
    return sdk;
  }

  // The iframe remains visible. No account tokens, scraping or playback during import.
  function connect(api, host, events, videoId) {
    const node = document.createElement("div");
    host.replaceChildren(node);
    const playerVars = { playsinline: 1, autoplay: 0, rel: 0 };
    if (/^https?:$/.test(location.protocol)) playerVars.origin = location.origin;
    return new api.Player(node, {
      host: "https://www.youtube-nocookie.com", width: "100%", height: "100%",
      videoId, playerVars, events,
    });
  }

  function playlist(list, host, signal) {
    return new Promise((resolve, reject) => {
      const message = "YouTube couldn’t open this playlist. Try a public playlist or paste individual song links.";
      let player, poll, settled = false;
      const timeout = setTimeout(() => finish(new Error(message)), 20000);
      const cancel = () => finish(new DOMException("Import cancelled", "AbortError"));
      function finish(error, tracks) {
        if (settled) return;
        settled = true;
        clearInterval(poll);
        clearTimeout(timeout);
        signal.removeEventListener("abort", cancel);
        player?.destroy();
        host.replaceChildren();
        if (error) reject(error);
        else resolve(tracks);
      }
      if (signal.aborted) return cancel();
      signal.addEventListener("abort", cancel, { once: true });
      ready().then((api) => {
        if (settled) return;
        player = connect(api, host, {
          onReady({ target }) {
            if (settled) return;
            target.cuePlaylist({ listType: "playlist", list, index: 0 });
            // Lists can arrive after the ready event. Accept only a populated queue.
            poll = setInterval(() => {
              const ids = target.getPlaylist();
              if (Array.isArray(ids) && ids.length) finish(null, ids.slice());
            }, 200);
          },
          onError() { finish(new Error(message)); },
        });
      }).catch((error) => finish(error));
    });
  }

  function start(host, tracks, index, onState, onError) {
    let player, closed = false;
    function notify(state, position) {
      if (closed) return;
      clearTimeout(timeout);
      onState(state, position);
    }
    function destroy() {
      closed = true;
      clearTimeout(timeout);
      player?.destroy();
      host.replaceChildren();
    }
    function fail(message) {
      if (closed) return;
      destroy();
      onError(message);
    }
    const timeout = setTimeout(() => fail("YouTube didn’t respond. Try again or open the track on YouTube."), 20000);
    ready().then((api) => {
      if (closed) return;
      player = connect(api, host, {
        onReady({ target }) {
          if (closed) return;
          // Pass the complete ordered list once, including deliberate repeats.
          target.loadPlaylist(tracks.slice(), index, 0);
        },
        onStateChange({ data, target }) {
          if (closed) return;
          const current = target.getPlaylistIndex();
          if (Number.isInteger(current) && current >= 0 && current < tracks.length) notify(data, current);
          else if (tracks.length === 1 && data >= 0) notify(data, 0);
        },
        onAutoplayBlocked() { notify(-1, index); },
        onError() { fail("This recording can’t play here. Choose another or open it on YouTube."); },
      }, tracks[index]);
    }).catch((error) => fail(error.message));
    return {
      destroy,
      pause() { player?.pauseVideo?.(); },
      resume() { player?.playVideo?.(); },
      go(position) { player?.playVideoAt?.(position); },
    };
  }

  async function metadata(id, signal) {
    const url = new URL("https://www.youtube.com/oembed");
    url.searchParams.set("format", "json");
    url.searchParams.set("url", "https://www.youtube.com/watch?v=" + id);
    const response = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!response.ok) return null;
    const data = await response.json();
    if (typeof data.title !== "string" || !data.title.trim()) return null;
    return { title: data.title.trim(), artist: String(data.author_name || "YouTube") };
  }
  return { playlist, start, metadata };
})();
