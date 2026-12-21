import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractWaveformPeaks, generateFallbackPeaks } from "./waveform";

describe("waveform peaks", () => {
  it("extracts normalized amplitude bars in [0.12..1] from PCM Float32Array", () => {
    const pcm = new Float32Array(2048);
    for (let i = 0; i < pcm.length; i++) {
      // Quiet first half, loud second half
      pcm[i] = i < 1024 ? 0.05 * Math.sin(i * 0.2) : 0.8 * Math.sin(i * 0.2);
    }
    const peaks = extractWaveformPeaks(pcm, 32);
    assert.equal(peaks.length, 32);
    for (const v of peaks) {
      assert.ok(v >= 0.12 && v <= 1, `Peak out of bounds: ${v}`);
    }
    const avgFirst = peaks.slice(0, 16).reduce((a, b) => a + b, 0) / 16;
    const avgSecond = peaks.slice(16).reduce((a, b) => a + b, 0) / 16;
    assert.ok(avgSecond > avgFirst * 1.5, `Expected louder second half (${avgSecond} vs ${avgFirst})`);
  });

  it("generates deterministic fallback peaks for any seed string", () => {
    const a = generateFallbackPeaks("Would you mind if I sat here?", 48);
    const b = generateFallbackPeaks("Would you mind if I sat here?", 48);
    assert.equal(a.length, 48);
    assert.deepEqual(a, b);
  });
});
