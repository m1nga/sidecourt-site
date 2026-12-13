"use strict";

(function () {
  const MAX = 100;
  const videoId = /^[A-Za-z0-9_-]{11}$/;
  const playlistId = /^[A-Za-z0-9_-]{10,128}$/;
  const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "music.youtube.com", "m.youtube.com"]);

  function validTrack(id) {
    return typeof id === "string" && videoId.test(id);
  }

  function merge(currentIds, addedIds) {
    if (!Array.isArray(currentIds) || !Array.isArray(addedIds)) {
      throw new Error("Choose tracks to add to your mix.");
    }
    const count = currentIds.length + addedIds.length;
    if (!count || count > MAX) throw new Error("A mix needs between 1 and " + MAX + " tracks.");
    const tracks = [...currentIds, ...addedIds];
    const invalid = tracks.findIndex((id) => !validTrack(id));
    if (invalid !== -1) throw new Error("Check track " + (invalid + 1) + ". Use an 11-character YouTube video ID.");
    return tracks;
  }

  function mixTitle(title) {
    const trimmed = typeof title === "string" ? title.trim() : "";
    return trimmed.slice(0, 120).replace(/[\uD800-\uDBFF]$/, "") || "Untitled mix";
  }

  function fromHash(hash) {
    if (typeof hash !== "string" || !hash.startsWith("#")) throw new Error("Check the shared mix link.");
    const params = new URLSearchParams(hash.slice(1));
    const tracks = (params.get("tracks") || "").split(",");
    if (params.getAll("tracks").length !== 1 || tracks.length > MAX || !tracks.every(validTrack)) {
      throw new Error("A shared mix needs 1–" + MAX + " valid video IDs.");
    }
    return { title: mixTitle(params.get("title")), tracks };
  }

  function fragment({ title, tracks }) {
    return "#title=" + encodeURIComponent(mixTitle(title)) + "&tracks=" + merge([], tracks).join(",");
  }

  function readLink(token) {
    if (validTrack(token)) return { tracks: [token] };
    if (token.startsWith("#")) return { tracks: fromHash(token).tracks };

    // Check the literal host first. URL alone normalizes malformed slashes and credentials.
    if (!/^(?:https?:\/\/)?[a-z0-9.-]+\//i.test(token) || token.includes("\\")) return null;
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(token) ? token : "https://" + token);
    } catch {
      return null;
    }
    const { hostname, pathname, searchParams } = url;
    if (/\/(?:\.|%2e){1,2}(?:\/|$)/i.test(token.split(/[?#]/, 1)[0])) return null;
    if (hostname === "sidecourt.space" && /^\/mixtape\/?$/.test(pathname)) {
      return { tracks: fromHash(url.hash).tracks };
    }

    const youtube = youtubeHosts.has(hostname);
    if (!youtube && hostname !== "youtu.be") return null;
    const list = searchParams.get("list");
    if (searchParams.getAll("list").length > 1) return null;
    if (youtube && /^\/playlist\/?$/.test(pathname)) return list && playlistId.test(list) ? { playlist: list } : null;

    let id;
    if (!youtube) {
      id = /^\/([^/]+)\/?$/.exec(pathname)?.[1];
    } else if (/^\/watch\/?$/.test(pathname)) {
      if (searchParams.getAll("v").length !== 1) return null;
      id = searchParams.get("v");
    } else {
      id = /^\/(?:shorts|embed|live)\/([^/]+)\/?$/.exec(pathname)?.[1];
    }
    if (!validTrack(id)) return null;
    // Short private/system lists such as WL and LL still have valid individual songs.
    return list && playlistId.test(list) ? { tracks: [id], playlistOption: list } : { tracks: [id] };
  }

  function parse(raw, { wholeList = false } = {}) {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) throw new Error("Paste a YouTube link, video ID or shared mix.");
    // Commas inside a shared mix separate its tracks and belong to the fragment.
    const tokens = text.split(/\s+/).flatMap((part) => {
      const shared = /^(?:(?:https?:\/\/)?sidecourt\.space\/mixtape\/?)?#/i.test(part);
      return shared ? [part] : part.split(",").filter(Boolean);
    });
    const tracks = [];
    for (const [index, token] of tokens.entries()) {
      const item = readLink(token);
      if (!item) {
        throw new Error("Check link " + (index + 1) + ". Use a YouTube video or playlist link, an 11-character video ID or a shared mix.");
      }
      if (item.playlist) {
        if (tokens.length > 1) throw new Error("Paste one playlist at a time, separately from other tracks.");
        return item;
      }
      if (tokens.length === 1 && item.playlistOption) {
        return wholeList ? { playlist: item.playlistOption } : item;
      }
      tracks.push(...item.tracks);
    }
    return { tracks: merge([], tracks) };
  }

  const Mix = Object.freeze({ MAX, parse, fromHash, fragment, merge });
  if (typeof window !== "undefined") window.Mix = Mix;
  if (typeof module !== "undefined" && module.exports) module.exports = Mix;
})();
