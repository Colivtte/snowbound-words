import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkSleepTimerAt,
  consumeSleepTimerStepEnd,
  formatSleepRemaining,
  getSleepTimer,
  registerSleepTimerExpire,
  setSleepTimerPreset,
  setSleepTimerStopAmbience,
} from "./sleepTimer";

describe("sleepTimer", () => {
  it("triggers expiry when countdown passes deadline and formats remaining time", () => {
    setSleepTimerPreset("off");
    setSleepTimerStopAmbience(true);

    let fired: { stopAmbience: boolean; reason: string } | null = null;
    const unsub = registerSleepTimerExpire((info) => {
      fired = info;
    });

    const t0 = 1_700_000_000_000;
    setSleepTimerPreset(15, t0);
    assert.equal(getSleepTimer().mode, "minutes");
    assert.equal(formatSleepRemaining(getSleepTimer().remainingMs), "15:00");

    checkSleepTimerAt(t0 + 65_000);
    assert.equal(formatSleepRemaining(getSleepTimer().remainingMs), "13:55");
    assert.equal(fired, null);

    checkSleepTimerAt(t0 + 15 * 60_000);
    assert.equal(getSleepTimer().mode, "off");
    assert.deepEqual(fired, { stopAmbience: true, reason: "countdown" });

    unsub();
  });

  it("consumes step-end stop once when preset is step", () => {
    setSleepTimerPreset("off");
    setSleepTimerStopAmbience(false);

    let fired: { stopAmbience: boolean; reason: string } | null = null;
    const unsub = registerSleepTimerExpire((info) => {
      fired = info;
    });

    assert.equal(consumeSleepTimerStepEnd(), false);

    setSleepTimerPreset("step");
    assert.equal(getSleepTimer().mode, "step");
    assert.equal(consumeSleepTimerStepEnd(), true);
    assert.equal(getSleepTimer().mode, "off");
    assert.deepEqual(fired, { stopAmbience: false, reason: "step" });

    // Second call does nothing
    assert.equal(consumeSleepTimerStepEnd(), false);
    unsub();
  });
});
