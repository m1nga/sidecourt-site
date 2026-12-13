"use strict";

// Load the official player only for play or an explicit playlist request.
window.MixYouTube = (() => {
  let sdk;
  function reason(code) {
    const explain = {
      2: "YouTube couldn’t recognize this video ID.",
      5: "This browser couldn’t play the recording.",
      100: "This video is private, removed or unavailable.",
      101: "The owner disabled playback on other sites.",
      150: "The owner disabled playback on other sites.",
      153: "YouTube couldn’t verify the page origin. Open Mixtape in a browser and try again.",
    };
    const text = explain[code] || "YouTube couldn’t play this recording here.";
    return Number.isInteger(code) ? text + " (YouTube " + code + ")" : text;
  }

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
  function connect(api, host, events, { videoId, list }) {
    const node = document.createElement("div");
    host.replaceChildren(node);
    const playerVars = { playsinline: 1, autoplay: 0, rel: 0 };
    if (/^https?:$/.test(location.protocol)) playerVars.origin = location.origin;
    if (list) Object.assign(playerVars, { listType: "playlist", list });
    // The SDK rejects an explicitly undefined videoId on playlist-only embeds.
    return new api.Player(node, {
      host: "https://www.youtube-nocookie.com", width: "100%", height: "100%",
      ...(videoId ? { videoId } : {}), playerVars, events,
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
      function readQueue(target) {
        if (settled) return;
        const ids = target?.getPlaylist?.();
        if (Array.isArray(ids) && ids.length) finish(null, ids.slice());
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
            if (!settled) poll = setInterval(() => readQueue(target), 200);
          },
          onError({ data, target } = {}) {
            // A non-embeddable recording can still belong to a readable playlist.
            if (data === 101 || data === 150) readQueue(target || player);
            if (!settled) finish(new Error(message + (Number.isInteger(data) ? " (YouTube " + data + ")" : "")));
          },
        }, { list });
      }).catch((error) => finish(error));
    });
  }

  function start(host, tracks, index, onState, onError) {
    let player, closed = false, stall;
    function notify(state, position) {
      if (closed) return;
      clearTimeout(timeout);
      clearTimeout(stall);
      if (state === 3) stall = setTimeout(() => fail("Buffering timed out. Try again or open this track below."), 18000);
      onState(state, position);
    }
    function destroy() {
      closed = true;
      clearTimeout(timeout);
      clearTimeout(stall);
      player?.destroy();
      host.replaceChildren();
    }
    function fail(message) {
      if (closed) return;
      destroy();
      onError(message);
    }
    const timeout = setTimeout(() => fail("YouTube didn’t respond. Try again or open this track below."), 15000);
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
        onError(event) { fail(reason(event?.data)); },
      }, { videoId: tracks[index] });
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
