import { AppState } from "react-native"
import { useFocusEffect } from "expo-router"
import * as React from "react"

/**
 * True while the library screen is focused and the app is in the foreground. Used to enable the 60-second
 * fallback polling on the collection query, and to stop it when the TV sleeps or another screen is open.
 */
export function useLibraryLive() {
    const [focused, setFocused] = React.useState(false)
    const [appActive, setAppActive] = React.useState(() => {
        const state = AppState.currentState
        return state ? state === "active" : true
    })

    useFocusEffect(React.useCallback(() => {
        setFocused(true)
        return () => setFocused(false)
    }, []))

    React.useEffect(() => {
        const subscription = AppState.addEventListener("change", (state) => {
            setAppActive(state === "active")
        })
        return () => subscription.remove()
    }, [])

    return focused && appActive
}
