import { nextDesktopInputMode, type DesktopInputMode } from "@/lib/continue-watching-refresh"
import * as React from "react"

/**
 * Last active input method on desktop: any key press switches to keyboard, actual pointer movement or a
 * click/scroll switches to mouse. Used so only the relevant refresh affordance is shown.
 */
export function useDesktopInputMode(initial: DesktopInputMode = "mouse"): DesktopInputMode {
    const [mode, setMode] = React.useState<DesktopInputMode>(initial)

    React.useEffect(() => {
        if (typeof window === "undefined") return
        let lastX = 0
        let lastY = 0
        let hasPointer = false

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.metaKey || event.ctrlKey || event.altKey) return
            setMode(current => nextDesktopInputMode(current, { type: "keydown" }))
        }
        const onPointerMove = (event: PointerEvent) => {
            if (!hasPointer) {
                hasPointer = true
                lastX = event.clientX
                lastY = event.clientY
                return
            }
            const dx = event.clientX - lastX
            const dy = event.clientY - lastY
            lastX = event.clientX
            lastY = event.clientY
            setMode(current => nextDesktopInputMode(current, { type: "pointermove", deltaX: dx, deltaY: dy }))
        }
        const onPointerDown = () => setMode(current => nextDesktopInputMode(current, { type: "pointerdown" }))
        const onWheel = () => setMode(current => nextDesktopInputMode(current, { type: "wheel" }))

        window.addEventListener("keydown", onKeyDown)
        window.addEventListener("pointermove", onPointerMove)
        window.addEventListener("pointerdown", onPointerDown)
        window.addEventListener("wheel", onWheel)
        return () => {
            window.removeEventListener("keydown", onKeyDown)
            window.removeEventListener("pointermove", onPointerMove)
            window.removeEventListener("pointerdown", onPointerDown)
            window.removeEventListener("wheel", onWheel)
        }
    }, [])

    return mode
}
