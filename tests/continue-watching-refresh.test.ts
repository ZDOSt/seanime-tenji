import assert from "node:assert/strict"
import { test } from "node:test"
import {
    nextDesktopInputMode,
    shouldShowContinueRefreshHint,
    shouldShowDesktopRefreshButton,
    shouldTriggerContinueRefreshFromLeft,
    shouldTriggerSwipeRightRefresh,
} from "../src/lib/continue-watching-refresh.ts"

test("left refresh only triggers when the first card is focused and not already refreshing", () => {
    assert.equal(shouldTriggerContinueRefreshFromLeft({ firstCardFocused: true, refreshing: false }), true)
    assert.equal(shouldTriggerContinueRefreshFromLeft({ firstCardFocused: false, refreshing: false }), false)
    assert.equal(shouldTriggerContinueRefreshFromLeft({ firstCardFocused: true, refreshing: true }), false)
})

test("hint only shows while the first card is focused and nothing is in flight", () => {
    assert.equal(shouldShowContinueRefreshHint({ firstCardFocused: true, refreshing: false, justUpdated: false }), true)
    assert.equal(shouldShowContinueRefreshHint({ firstCardFocused: false, refreshing: false, justUpdated: false }), false)
    assert.equal(shouldShowContinueRefreshHint({ firstCardFocused: true, refreshing: true, justUpdated: false }), false)
    assert.equal(shouldShowContinueRefreshHint({ firstCardFocused: true, refreshing: false, justUpdated: true }), false)
})

test("desktop refresh button only shows for mouse use on the first card or the button itself", () => {
    assert.equal(shouldShowDesktopRefreshButton({ inputMode: "mouse", firstCardHovered: true, buttonHovered: false, refreshing: false }), true)
    assert.equal(shouldShowDesktopRefreshButton({ inputMode: "mouse", firstCardHovered: false, buttonHovered: true, refreshing: false }), true)
    assert.equal(shouldShowDesktopRefreshButton({ inputMode: "keyboard", firstCardHovered: true, buttonHovered: true, refreshing: false }), false)
    assert.equal(shouldShowDesktopRefreshButton({ inputMode: "mouse", firstCardHovered: true, buttonHovered: false, refreshing: true }), false)
})

test("swipe-right refresh requires the row at its start and enough travel", () => {
    assert.equal(shouldTriggerSwipeRightRefresh({ atRowStart: true, deltaX: 64 }), true)
    assert.equal(shouldTriggerSwipeRightRefresh({ atRowStart: true, deltaX: 63 }), false)
    assert.equal(shouldTriggerSwipeRightRefresh({ atRowStart: false, deltaX: 200 }), false)
})

test("desktop input mode switches on any key and on real pointer movement", () => {
    assert.equal(nextDesktopInputMode("mouse", { type: "keydown" }), "keyboard")
    assert.equal(nextDesktopInputMode("keyboard", { type: "pointermove", deltaX: 1, deltaY: 1 }), "keyboard")
    assert.equal(nextDesktopInputMode("keyboard", { type: "pointermove", deltaX: 6, deltaY: 0 }), "mouse")
    assert.equal(nextDesktopInputMode("keyboard", { type: "pointerdown" }), "mouse")
})
