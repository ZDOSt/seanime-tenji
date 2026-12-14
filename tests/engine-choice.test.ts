import assert from "node:assert/strict"
import { test } from "node:test"
import { choosePlaybackEngine } from "../src/lib/player/engine-choice.ts"

test("mp4, webm and hls use the native player", () => {
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/ep01.mp4" }), "native")
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/ep01.webm?token=1" }), "native")
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/master.m3u8" }), "native")
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/x", mimeType: "video/mp4" }), "native")
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/x", mimeType: "application/x-mpegURL" }), "native")
})

test("mkv and hevc-style containers use mpv", () => {
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/ep01.mkv" }), "mpv")
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/x", mimeType: "video/x-matroska" }), "mpv")
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/ep01.m2ts" }), "mpv")
})

test("streams that need http headers always use mpv", () => {
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/ep01.mp4", headers: { Referer: "https://a" } }), "mpv")
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/ep01.mp4", headers: {} }), "native")
})

test("unknown urls without extension default to mpv rather than failing silently", () => {
    assert.equal(choosePlaybackEngine({ url: "https://cdn.example/stream/abc123" }), "mpv")
})
