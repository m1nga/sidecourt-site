"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const source = readFileSync(require.resolve("../website/mixtape/youtube.js"), "utf8");
const tracks = ["sO8_NGzO39g", "bA9qpIB8xQM", "sO8_NGzO39g"];
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const host = { replaceChildren(...children) { this.children = children; } };
  const players = [];
  class Player {
    constructor(_, options) {
      const { events, playerVars } = options;
      if ("videoId" in options && !options.videoId) throw new TypeError("Invalid video id");
      this.options = options;
      players.push(this);
      this.events = events;
      this.vars = playerVars;
      queueMicrotask(() => events.onReady({ target: this }));
    }
    cuePlaylist({ list }) { this.list = list; }
    getPlaylist() { return this.ids; }
    loadPlaylist(ids, index) { this.ids = [...ids]; this.index = index; }
    getPlaylistIndex() { return this.index; }
    destroy() { this.closed = true; }
  }
  const window = { YT: { Player } };
  const location = { protocol: "https:", origin: "https://sidecourt.space" };
  const document = { createElement: () => ({}) };
  vm.runInNewContext(source, { window, location, document, DOMException, setTimeout, clearTimeout, setInterval, clearInterval });
  return { api: window.MixYouTube, players, host };
}

test("cue a public playlist without playing and preserve repeat positions", async () => {
  const { api, host, players } = fixture();
  const result = api.playlist("PL1234567890", host, new AbortController().signal);
  await tick();
  const [player] = players;
  assert.equal("videoId" in player.options, false);
  assert.equal(player.vars.listType, "playlist");
  assert.equal(player.vars.list, "PL1234567890");
  assert.equal(player.vars.autoplay, 0);
  assert.equal(player.vars.origin, "https://sidecourt.space");
  assert.equal(player.list, "PL1234567890");
  assert.equal(player.index, undefined);
  player.ids = tracks;
  assert.deepEqual(await result, tracks);
  assert.ok(player.closed);
  assert.deepEqual(host.children, []);
});

test("a non-embeddable recording does not discard an available queue", async () => {
  for (const data of [101, 150]) {
    const { api, host, players } = fixture();
    const result = api.playlist("PL1234567890", host, new AbortController().signal);
    await tick();
    const [target] = players;
    target.ids = tracks;
    target.events.onError({ data, target });
    assert.deepEqual(await result, tracks);
    assert.ok(target.closed);
    assert.deepEqual(host.children, []);
  }
});

test("embedding errors cannot import an empty queue", async () => {
  const { api, host, players } = fixture();
  const result = api.playlist("PL1234567890", host, new AbortController().signal);
  await tick();
  players[0].ids = [];
  players[0].events.onError({ data: 150 });
  await assert.rejects(result, /public playlist/);
  assert.ok(players[0].closed);
});

test("cancellation and restricted playlists dispose the player and reject", async () => {
  for (const cancel of [true, false]) {
    const { api, host, players } = fixture();
    const controller = new AbortController();
    const pending = api.playlist("PL1234567890", host, controller.signal);
    await tick();
    if (cancel) controller.abort();
    else players[0].events.onError({ data: 100 });
    await assert.rejects(pending, cancel ? { name: "AbortError" } : /public playlist/);
    assert.ok(players[0].closed);
    assert.deepEqual(host.children, []);
  }
});

test("playback starts at the requested occurrence and ignores stale player events", async () => {
  const { api, host, players } = fixture();
  const changes = [];
  const player = api.start(host, tracks, 2, (...args) => changes.push(args), assert.fail);
  await tick();
  const [target] = players;
  assert.equal(target.options.videoId, tracks[2]);
  assert.equal("list" in target.vars, false);
  assert.deepEqual(target.ids, tracks);
  assert.equal(target.index, 2);
  target.events.onAutoplayBlocked();
  target.events.onStateChange({ data: 1, target });
  player.destroy();
  target.events.onStateChange({ data: 2, target });
  assert.deepEqual(changes, [[-1, 2], [1, 2]]);
});
