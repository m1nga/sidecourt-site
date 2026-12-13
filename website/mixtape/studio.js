"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const seed = {
    title: "After the rain",
    tracks: ["sO8_NGzO39g", "bA9qpIB8xQM", "3f5KfgdY8BM"],
    demo: true,
  };
  const info = new Map([
    [seed.tracks[0], { title: "Bossa Antigua", artist: "Paul Desmond", sleeve: 1 }],
    [seed.tracks[1], { title: "Django", artist: "Grant Green", sleeve: 2 }],
    [seed.tracks[2], { title: "The Sun in September", artist: "Matthew Halsall", sleeve: 3 }],
  ]);
  const undo = [];
  const editor = $("tracks");
  const queue = $("tracklist");
  let mix, player, current = -1, playing = false, loading = false;
  let importing, dragged, generation = 0, metadataRequest;
  const count = n => n + (n === 1 ? " track" : " tracks");
  const number = n => String(n).padStart(2, "0");
  const empty = () => ({ title: "Untitled mix", tracks: [] });

  function notice(id, text = "", error = false) {
    $(id).textContent = text;
    $(id).classList.toggle("error", error);
  }

  function updateTransport() {
    document.body.classList.toggle("is-playing", playing);
    $("cover").hidden = !!player;
    $("play").disabled = loading || !mix.tracks.length;
    $("play").querySelector("use").setAttribute("href", playing ? "#i-pause" : "#i-play");
    $("play").querySelector("span").textContent = loading ? "Loading…" : playing ? "Pause" : player ? "Resume" : "Play mix";
    $("source").textContent = player ? (playing ? "Playing" : loading ? "Opening YouTube" : "Paused") :
      mix.demo ? "Studio selection" : "Your mixtape";
    const detail = info.get(mix.tracks[current]);
    $("summary").textContent = player ? number(current + 1) + " / " + number(mix.tracks.length) + "  ·  " +
      (detail?.title || "YouTube track") : mix.demo ? "3 tracks  ·  21:18  ·  Instrumental jazz" : count(mix.tracks.length);
    for (const row of queue.children) {
      if (Number(row.dataset.index) === current) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    }
  }

  function stop() {
    player?.destroy();
    player = null;
    playing = loading = false;
    current = -1;
    notice("play-status");
    $("listen-elsewhere").hidden = true;
  }

  function play(index) {
    if (!mix.tracks[index]) return;
    notice("play-status");
    if (player && !loading) {
      current = index;
      player.go(index);
      return;
    }
    stop();
    current = index;
    loading = true;
    player = MixYouTube.start($("player"), mix.tracks, index, (state, position) => {
      current = position;
      loading = state === 3;
      playing = state === 1;
      notice("play-status", state === -1 ? "Press play in the YouTube player to start." : loading ? "Buffering…" : "");
      if (state === 0 && current === mix.tracks.length - 1) stop();
      updateTransport();
    }, message => {
      const id = mix.tracks[current] || mix.tracks[index];
      player = null;
      stop();
      notice("play-status", message, true);
      $("open-music").href = "https://music.youtube.com/watch?v=" + id;
      $("open-youtube").href = "https://www.youtube.com/watch?v=" + id;
      $("listen-elsewhere").hidden = false;
      updateTransport();
    });
    updateTransport();
  }
  $("play").onclick = () => {
    if (!player) play(0);
    else if (playing) player.pause();
    else player.resume();
  };

  function describe(row, id) {
    const detail = info.get(id);
    const title = detail?.title || "YouTube track " + number(Number(row.dataset.index) + 1);
    row.querySelector("strong").textContent = title;
    row.querySelector(".song-copy span").textContent = detail?.artist || id;
    row.querySelector(".song").setAttribute("aria-label", "Play " + title);
    row.querySelector(".song").title = title;
    for (const [selector, action] of [["a", "Open on YouTube"], ["[data-action=up]", "Move up"],
      ["[data-action=down]", "Move down"], ["[data-action=remove]", "Remove"]]) {
      const button = row.querySelector(selector);
      button.title = action;
      button.setAttribute("aria-label", action + " · " + title);
    }
  }

  function trackRow(id, index) {
    const row = $("track").content.firstElementChild.cloneNode(true);
    row.dataset.index = index;
    row.querySelector(".position").textContent = number(index + 1);
    row.querySelector(".grip").draggable = true;
    row.querySelector("a").href = "https://www.youtube.com/watch?v=" + id;
    row.querySelector("[data-action=up]").disabled = index === 0;
    row.querySelector("[data-action=down]").disabled = index === mix.tracks.length - 1;
    const art = row.querySelector(".art");
    const sleeve = info.get(id)?.sleeve;
    if (sleeve) art.dataset.sleeve = sleeve;
    else {
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      image.onerror = () => image.remove();
      image.src = "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg";
      art.prepend(image);
    }
    describe(row, id);
    return row;
  }

  // Render immediately and hydrate at most four distinct recordings at a time.
  function loadNames() {
    metadataRequest?.abort();
    const batch = metadataRequest = new AbortController();
    const pending = [...new Set(mix.tracks)].filter(id => !info.has(id));
    async function next() {
      while (pending.length && !batch.signal.aborted) {
        const id = pending.shift();
        const request = new AbortController();
        const cancel = () => request.abort();
        const timeout = setTimeout(cancel, 7000);
        batch.signal.addEventListener("abort", cancel);
        try {
          const detail = await MixYouTube.metadata(id, request.signal);
          if (!detail || batch.signal.aborted) continue;
          info.set(id, detail);
          mix.tracks.forEach((track, index) => {
            if (track === id) describe(queue.children[index], id);
          });
          if (mix.tracks[current] === id) updateTransport();
        } catch {
          // Preserve the ID, artwork fallback and playable row when oEmbed is unavailable.
        } finally {
          clearTimeout(timeout);
          batch.signal.removeEventListener("abort", cancel);
        }
      }
    }
    for (let i = 0; i < 4; i++) next();
  }

  function render(selection) {
    generation++;
    const changedTracks = mix?.tracks !== selection.tracks;
    if (changedTracks) stop();
    mix = selection;
    $("mix-title").textContent = mix.title;
    $("name").value = mix.title;
    $("renaming").hidden = true;
    $("mix-title").parentElement.hidden = false;
    $("count").textContent = number(mix.tracks.length);
    $("undo").hidden = !undo.length;
    $("store").disabled = $("reset").disabled = $("share").disabled = !mix.tracks.length;
    $("blank").hidden = !!mix.tracks.length;
    $("share-url").hidden = true;
    notice("share-status");
    notice("edit-status");
    $("format").textContent = mix.demo ? "YouTube & YouTube Music · Import songs or a public playlist to replace the demo." :
      "Add YouTube or YouTube Music links, video IDs or a public playlist. Up to " + Mix.MAX + " tracks.";
    if (changedTracks) queue.replaceChildren(...mix.tracks.map(trackRow));
    updateTransport();
    if (changedTracks) loadNames();
  }

  function remember() {
    if (undo.length === 30) undo.shift();
    undo.push(mix);
  }
  function save(selection, saveUndo = true) {
    let hash;
    if (!selection.tracks.length) hash = "#new&" + new URLSearchParams({ title: selection.title });
    else if (selection.demo && selection.title === seed.title) hash = "";
    else hash = Mix.fragment(selection) + (selection.demo ? "&demo=1" : "");
    if (saveUndo) remember();
    render(selection);
    try { history.replaceState(null, "", hash || location.pathname + location.search); }
    catch { /* The mix still works if the browser blocks history updates. */ }
  }
  function openLink() {
    importing?.abort();
    undo.length = 0;
    editor.value = "";
    inputChanged();
    if (!location.hash) return render(seed);
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.has("new") && !params.has("tracks")) {
      const title = params.get("title")?.trim().slice(0, 120);
      return render(title ? { title, tracks: [] } : empty());
    }
    try {
      const selection = Mix.fromHash(location.hash);
      selection.demo = params.get("demo") === "1" && selection.tracks.join() === seed.tracks.join();
      render(selection);
    }
    catch (error) {
      render(seed);
      notice("edit-status", "This link is invalid. Showing the demo. " + error.message, true);
    }
  }
  window.addEventListener("hashchange", openLink);

  function inputChanged() {
    const value = editor.value.trim();
    $("import").textContent = value ? "Import" : "Paste & import";
    notice("edit-status");
    editor.style.height = "auto";
    if (value) editor.style.height = Math.min(editor.scrollHeight, 140) + "px";
    let option;
    try { option = value && Mix.parse(value).playlistOption; } catch { /* Wait until submit. */ }
    $("playlist-option").hidden = !option;
    $("whole-list").checked = false;
  }
  editor.oninput = inputChanged;
  editor.onkeydown = event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $("import").click();
    }
  };

  async function readPlaylist(list, signal) {
    const dialog = $("importing");
    dialog.showModal();
    try { return await MixYouTube.playlist(list, $("playlist-player"), signal); }
    finally { dialog.close(); }
  }
  $("cancel").onclick = () => importing?.abort();
  $("importing").oncancel = () => importing?.abort();
  $("editor").onsubmit = async event => {
    event.preventDefault();
    if (importing) return;
    const version = generation;
    const request = importing = new AbortController();
    $("import").disabled = true;
    notice("edit-status");
    try {
      if (!editor.value.trim()) {
        let value;
        try { value = await navigator.clipboard.readText(); } catch { /* Offer manual paste below. */ }
        if (version !== generation || editor.value.trim()) return;
        if (!value?.trim()) {
          editor.focus();
          throw new Error("Paste a YouTube link in the field, then select Import.");
        }
        editor.value = value;
        inputChanged();
      }
      const parsed = Mix.parse(editor.value, { wholeList: $("whole-list").checked });
      const additions = parsed.playlist ? await readPlaylist(parsed.playlist, request.signal) : parsed.tracks;
      if (request.signal.aborted || version !== generation) return;
      const existing = mix.demo ? [] : mix.tracks;
      const tracks = Mix.merge(existing, additions);
      const title = mix.demo && mix.title === seed.title ? "My mixtape" : mix.title;
      save({ title: !existing.length && title === "Untitled mix" ? "My mixtape" : title, tracks });
      editor.value = "";
      inputChanged();
      const hint = parsed.playlist ? " imported from the YouTube player. Unavailable songs may be missing." : " added.";
      notice("edit-status", count(additions.length) + hint);
    } catch (error) {
      if (error.name !== "AbortError" && version === generation) notice("edit-status", error.message, true);
    } finally {
      importing = null;
      $("import").disabled = false;
    }
  };

  function reorder(from, to, remove = false) {
    const tracks = mix.tracks.slice();
    if (!tracks[from] || !remove && (!tracks[to] || from === to)) return;
    const [id] = tracks.splice(from, 1);
    if (!remove) tracks.splice(to, 0, id);
    save({ tracks, title: mix.title });
    const focus = queue.children[Math.min(to, tracks.length - 1)];
    (focus?.querySelector(".song") || editor).focus({ preventScroll: true });
    notice("edit-status", remove ? "Track removed." : "Moved to track " + (to + 1) + ".");
  }
  queue.onclick = event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const index = Number(button.closest("li").dataset.index);
    switch (button.dataset.action) {
      case "play": play(index); break;
      case "up": reorder(index, index - 1); break;
      case "down": reorder(index, index + 1); break;
      case "remove": reorder(index, index, true); break;
    }
  };
  function clearDrop() { queue.querySelector(".drop")?.classList.remove("drop"); }
  queue.ondragstart = event => {
    if (!event.target.closest(".grip")) return;
    dragged = Number(event.target.closest("li").dataset.index);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(dragged));
  };
  queue.ondragover = event => {
    if (dragged == null) return;
    event.preventDefault();
    clearDrop();
    event.target.closest("li")?.classList.add("drop");
  };
  queue.ondrop = event => {
    const row = event.target.closest("li");
    if (dragged == null || !row) return;
    event.preventDefault();
    clearDrop();
    reorder(dragged, Number(row.dataset.index));
    dragged = null;
  };
  queue.ondragend = () => { dragged = null; clearDrop(); };
  $("undo").onclick = () => { if (undo.length) save(undo.pop(), false); };
  $("reset").onclick = () => {
    save(empty());
    editor.value = "";
    inputChanged();
    editor.focus();
  };

  $("rename").onclick = () => {
    $("renaming").hidden = false;
    $("mix-title").parentElement.hidden = true;
    $("name").select();
  };
  $("name").onkeydown = event => {
    if (event.key === "Escape") {
      $("name").value = mix.title;
      $("renaming").hidden = true;
      $("mix-title").parentElement.hidden = false;
      $("rename").focus();
    }
  };
  $("renaming").onsubmit = event => {
    event.preventDefault();
    const title = $("name").value.trim() || "Untitled mix";
    if (title !== mix.title) save({ ...mix, title });
    $("renaming").hidden = true;
    $("mix-title").parentElement.hidden = false;
    $("rename").focus();
  };
  $("share").onclick = async () => {
    const version = generation;
    const url = "https://sidecourt.space/mixtape/" + Mix.fragment(mix);
    try {
      await navigator.clipboard.writeText(url);
      if (version === generation) notice("share-status", "Mix link copied.");
    } catch {
      if (version !== generation) return;
      $("share-url").hidden = false;
      $("share-url").value = url;
      $("share-url").select();
      notice("share-status", "Copy the selected link.");
    }
  };
  const libraryKey = "mixtape.library.v1";
  const libraryDialog = $("saved");
  const libraryWarning = "Browser storage is unavailable. Use Copy link to keep a copy of your mix.";

  function library() {
    const saved = JSON.parse(localStorage.getItem(libraryKey) || "[]");
    if (!Array.isArray(saved)) throw new Error();
    return saved.map(hash => Mix.fromHash(hash));
  }
  function writeLibrary(entries) {
    localStorage.setItem(libraryKey, JSON.stringify(entries.map(Mix.fragment)));
  }
  function showSaved() {
    const container = $("saved-list");
    container.replaceChildren();
    try {
      const entries = library();
      if (!entries.length) {
        container.textContent = "No mixes saved yet.";
        return;
      }
      for (const entry of entries) {
        const row = document.createElement("div");
        row.className = "library-row";
        const load = document.createElement("button");
        const length = document.createElement("span");
        length.textContent = count(entry.tracks.length);
        load.textContent = entry.title;
        load.append(length);
        load.onclick = () => {
          save(entry);
          editor.value = "";
          inputChanged();
          libraryDialog.close();
        };
        const remove = document.createElement("button");
        remove.textContent = "Delete";
        remove.setAttribute("aria-label", "Delete " + entry.title);
        remove.onclick = () => {
          if (!window.confirm("Delete “" + entry.title + "” from this browser?")) return;
          try {
            const key = Mix.fragment(entry);
            writeLibrary(library().filter(item => Mix.fragment(item) !== key));
            notice("library-status", "Deleted from this browser.");
            showSaved();
          } catch { notice("library-status", libraryWarning, true); }
        };
        row.append(load, remove);
        container.append(row);
      }
    } catch { notice("library-status", libraryWarning, true); }
  }
  function openLibrary(saving) {
    $("save-form").hidden = !saving;
    $("saved-title").textContent = saving ? "Save mix" : "My mixes";
    $("save-name").value = mix.title;
    notice("library-status");
    showSaved();
    libraryDialog.showModal();
    if (saving) $("save-name").select();
  }
  $("shelf").onclick = () => openLibrary(false);
  $("store").onclick = () => openLibrary(true);
  $("close-saved").onclick = () => libraryDialog.close();
  $("save-form").onsubmit = event => {
    event.preventDefault();
    const title = $("save-name").value.trim();
    if (!title) return notice("library-status", "Enter a mix title.", true);
    const entry = { title, tracks: mix.tracks };
    try {
      const entries = library();
      const existing = entries.find(item => item.title === title);
      if (existing && Mix.fragment(existing) !== Mix.fragment(entry) &&
          !window.confirm("Replace the saved tracks in “" + title + "” with this tracklist?")) return;
      writeLibrary([entry, ...entries.filter(item => item.title !== title)]);
    } catch { return notice("library-status", libraryWarning, true); }
    if (mix.title !== entry.title || mix.demo) save(entry);
    libraryDialog.close();
    notice("share-status", "Saved to My mixes in this browser.");
  };

  openLink();
})();
