"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Mix = require("../website/mixtape/mix.js");

const a = "sO8_NGzO39g";
const b = "bA9qpIB8xQM";
const list = "PL1234567_89-0";
const album = "OLAK5uy_m-0123456789";
const hash = "#title=Blue%20%26%20green&tracks=" + [a, b, a].join(",");
const share = "https://sidecourt.space/mixtape/" + hash;

test("works as a classic browser script without CommonJS", () => {
  const context = { window: {}, URL, URLSearchParams };
  require("node:vm").runInNewContext(require("node:fs").readFileSync(require.resolve("../website/mixtape/mix.js"), "utf8"), context);
  assert.equal(context.window.Mix.parse(a).tracks[0], a);
});

test("imports a batch in order, including duplicate songs", () => {
  const raw = [
    "https://www.youtube.com/watch?v=" + a + "&t=12",
    "music.youtube.com/watch?si=abc&v=" + b,
    "youtu.be/" + a + "?si=test",
    "https://m.youtube.com/shorts/" + b + "/",
    "http://youtube.com/live/" + a,
    "youtube.com/embed/" + b,
    a + "," + b + ", " + a,
  ].join("\n");
  assert.deepEqual(Mix.parse("youtu.be/" + a + "#t=30," + b), { tracks: [a, b] });
  assert.deepEqual(Mix.parse(raw), { tracks: [a, b, a, b, a, b, a, b, a] });
});

test("distinguishes playlist and YouTube Music album links", () => {
  assert.deepEqual(Mix.parse("www.youtube.com/playlist?list=" + list), { playlist: list });
  assert.deepEqual(Mix.parse("https://music.youtube.com/playlist?list=" + album + "&si=abc"), { playlist: album });
});

test("defaults to the selected song and only expands a single link on request", () => {
  assert.deepEqual(Mix.parse("music.youtube.com/watch?v=" + a + "&list=LL"), { tracks: [a] });
  for (const link of ["youtube.com/watch?v=" + a + "&list=" + list, "https://youtu.be/" + a + "?list=" + list]) {
    assert.deepEqual(Mix.parse(link), { tracks: [a], playlistOption: list });
    assert.deepEqual(Mix.parse(link, { wholeList: true }), { playlist: list });
    assert.deepEqual(Mix.parse(link + " " + b), { tracks: [a, b] });
  }
});

test("reads legacy share URLs and preserves the original hash format", () => {
  const selection = { title: "Blue & green", tracks: [a, b, a] };
  assert.deepEqual(Mix.fromHash(hash), selection);
  assert.equal(Mix.fragment(selection), hash);
  assert.deepEqual(Mix.parse(share), { tracks: selection.tracks });
  assert.deepEqual(Mix.parse(hash + "\n" + b), { tracks: [a, b, a, b] });
  assert.equal(Mix.fromHash("#tracks=" + a).title, "Untitled mix");
  const title = "Sun + sea 🌞 #1, 100%";
  assert.equal(Mix.fromHash(Mix.fragment({ title, tracks: [a] })).title, title);
});

test("rejects bad links and mixed playlists without returning a partial batch", () => {
  for (const bad of [
    "", " ", "not-an-id", "ftp://youtube.com/watch?v=" + a, "https://youtube.com.evil.test/watch?v=" + a,
    "https://evil.test@youtu.be/" + a, "https://youtu.be:9000/" + a, "https:///youtu.be/" + a,
    "youtu.be/other/../" + a, "https://youtu.be/" + a + "/more", "youtube.com/watch?v=" + a + "&v=" + b,
    "youtube.com/playlist?list=", "youtube.com/playlist?list=unsafe%2Fvalue", "youtube.com/watch?list=" + list,
    "https://example.com/" + hash, "sidecourt.space/other/" + hash,
    a + "\nbad\n" + b, a + " youtube.com/playlist?list=" + list,
  ]) assert.throws(() => Mix.parse(bad), Error, bad);
  assert.throws(() => Mix.parse(a + "\nbad"), /2/);
});

test("rejects corrupted shares and invalid track arrays", () => {
  for (const bad of ["", "#title=empty", hash + ",", hash + "&tracks=" + b, hash + ",oops"]) {
    assert.throws(() => Mix.fromHash(bad));
  }
  for (const bad of [[], [null], [12345678901], Array(2), ["invalid"]]) {
    assert.throws(() => Mix.fragment({ title: "Bad", tracks: bad }));
    assert.throws(() => Mix.merge([], bad));
  }
});

test("enforces the 100-track limit without mutating inputs or truncating duplicates", () => {
  assert.equal(Mix.MAX, 100);
  const current = Object.freeze(Array(99).fill(a));
  const full = Mix.merge(current, Object.freeze([a]));
  assert.deepEqual(full, Array(100).fill(a));
  assert.deepEqual(Mix.parse(full.join(",")), { tracks: full });
  assert.deepEqual(Mix.fromHash(Mix.fragment({ title: "Full", tracks: full })).tracks, full);
  assert.throws(() => Mix.merge(full, [b]), /100/);
  assert.throws(() => Mix.parse(full.join(",") + " " + share), /100/);
  assert.throws(() => Mix.fromHash("#tracks=" + full.join(",") + "," + b), /100/);
  assert.equal(full.length, 100);
});
