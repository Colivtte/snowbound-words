import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeWavBlob, isOggUrl } from "./oggAudio";

test("detects Ogg URLs including Fandom revision paths", () => {
  assert.equal(isOggUrl("https://static.wikia.nocookie.net/gensin-impact/images/4/4a/Vo_zdaq7030_1_paimon_01.ogg/revision/latest?cb=20261107194004"), true);
  assert.equal(isOggUrl("https://example.com/voice.OGG?v=1"), true);
  assert.equal(isOggUrl("https://example.com/sfx/amb-snow.mp3"), false);
  assert.equal(isOggUrl("https://example.com/ogg-folder/clip.mp3"), false);
});

test("encodes Float32 PCM channels into a valid 16-bit RIFF/WAVE Blob", async () => {
  const left = new Float32Array([0, 0.5, -0.5, 1.5, -1.5]);
  const right = new Float32Array([0, -0.25, 0.25, 1, -1]);
  const blob = encodeWavBlob([left, right], 48000);
  assert.equal(blob.type, "audio/wav");
  const buf = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(buf.buffer);
  assert.equal(buf.byteLength, 44 + 5 * 2 * 2);
  assert.equal(String.fromCharCode(...buf.slice(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...buf.slice(8, 12)), "WAVE");
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 2); // stereo
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint16(34, true), 16); // 16-bit
  // Clamped +1.5 -> +32767, -1.5 -> -32768
  assert.equal(view.getInt16(44 + 3 * 4, true), 32767);
  assert.equal(view.getInt16(44 + 4 * 4, true), -32768);
});
