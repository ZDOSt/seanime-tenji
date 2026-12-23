import { toast } from "@/lib/utils/toast"
import * as React from "react"

const UPDATED_FLASH_MS = 900

/**
 * Single-flight manual refresh for the Continue Watching row. Shows a spinner while fetching and a brief
 * "Updated" flash afterwards without clearing the cards.
 */
export function useContinueWatchingRefresh(refetch: () => Promise<unknown> | unknown) {
    const [refreshing, setRefreshing] = React.useState(false)
    const [justUpdated, setJustUpdated] = React.useState(false)
    const runningRef = React.useRef(false)
    const flashTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

    React.useEffect(() => () => {
        if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    }, [])

    const refresh = React.useCallback(async () => {
        if (runningRef.current) return
        runningRef.current = true
        setJustUpdated(false)
        setRefreshing(true)
        try {
            const result: any = await refetch()
            if (result?.isError) throw result.error ?? new Error("Refresh failed")
            if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
            setJustUpdated(true)
            flashTimerRef.current = setTimeout(() => {
                setJustUpdated(false)
                flashTimerRef.current = null
            }, UPDATED_FLASH_MS)
        } catch {
            toast.error("Couldn't refresh Continue Watching. Try again.")
        } finally {
            runningRef.current = false
            setRefreshing(false)
        }
    }, [refetch])

    return { refreshing, justUpdated, refresh }
}
