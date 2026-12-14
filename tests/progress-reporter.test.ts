import assert from "node:assert/strict"
import { test } from "node:test"
import { isReportableProgress, shouldReportProgress } from "../src/lib/player/progress-reporter.ts"

test("first report always goes through, then at most one per interval", () => {
    assert.equal(shouldReportProgress(0, 1000), true)
    assert.equal(shouldReportProgress(1000, 5000), false)
    assert.equal(shouldReportProgress(1000, 11000), true)
})

test("progress needs ids, positive time and a sane duration", () => {
    assert.equal(isReportableProgress(1, 2, 30, 1440), true)
    assert.equal(isReportableProgress(undefined, 2, 30, 1440), false)
    assert.equal(isReportableProgress(1, undefined, 30, 1440), false)
    assert.equal(isReportableProgress(1, 2, 0, 1440), false)
    assert.equal(isReportableProgress(1, 2, 30, 0), false)
    assert.equal(isReportableProgress(1, 2, Number.NaN, 1440), false)
    assert.equal(isReportableProgress(1, 2, 2000, 1440), false)
})
