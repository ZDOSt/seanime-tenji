import { getStoredString, setStoredString } from "@/atoms/storage"
import { isManualOfflineModeEnabled } from "@/lib/connection-state"
import { toast } from "@/lib/utils/toast"
import Constants from "expo-constants"
import * as React from "react"
import { Alert, Linking, Platform } from "react-native"

type AppRelease = {
    tagName: string
    htmlUrl: string
    name?: string
}

// Updates are published by us, not upstream: a plain JSON file served next to the APKs. Pointing this at the
// original creator's repository (5rahim/seanime-tenji) offered releases that are not this app's builds.
const APP_RELEASE_FEED_URL = process.env.SEANIME_UPDATE_FEED || "https://deepseek.ldoc.me/dl/version.json"
const APP_RELEASE_URL = APP_RELEASE_FEED_URL
const APP_RELEASE_CHECK_DELAY_MS = 10000
const DISMISSED_APP_RELEASE_VERSION_KEY = "sea-app-release-dismissed-version"

export function AppReleaseUpdatePrompt() {
    const promptShownRef = React.useRef(false)

    React.useEffect(() => {
        if (__DEV__ || isManualOfflineModeEnabled()) {
            return
        }

        let cancelled = false

        const checkTimeout = setTimeout(() => {
            void findAvailableAppRelease()
                .then(release => {
                    if (cancelled || promptShownRef.current || !release) {
                        return
                    }

                    const dismissedVersion = getStoredString(DISMISSED_APP_RELEASE_VERSION_KEY)
                    if (dismissedVersion === release.tagName) {
                        return
                    }

                    promptShownRef.current = true
                    promptAppReleaseUpdate(release)
                })
                .catch(() => {
                    // expected
                })
        }, APP_RELEASE_CHECK_DELAY_MS)

        return () => {
            cancelled = true
            clearTimeout(checkTimeout)
        }
    }, [])

    return null
}

export async function checkForAppReleaseUpdateManually(): Promise<void> {
    if (isManualOfflineModeEnabled()) {
        toast.info("Disable offline mode to check app updates")
        return
    }

    try {
        const release = await findAvailableAppRelease()
        if (!release) {
            toast.info("No app update found")
            return
        }

        promptAppReleaseUpdate(release)
    }
    catch {
        toast.error("Failed to check app update")
    }
}

async function findAvailableAppRelease(): Promise<AppRelease | null> {
    const latestRelease = await fetchLatestAppRelease()
    if (!latestRelease) {
        return null
    }

    const currentVersion = Constants.expoConfig?.version ?? "0.0.0"
    return compareSemverLike(latestRelease.tagName, currentVersion) > 0 ? latestRelease : null
}

async function fetchLatestAppRelease(): Promise<AppRelease | null> {
    // The feed carries one entry per build variant so the TV app never offers a phone APK. Fetched with a query
    // string so a cached CDN copy cannot hide a fresh release.
    const response = await fetch(`${APP_RELEASE_FEED_URL}?t=${Date.now()}`, {
        headers: { Accept: "application/json" },
    })

    if (response.status === 404) {
        return null
    }

    if (!response.ok) {
        throw new Error(`update feed check failed with ${response.status}`)
    }

    const payload: unknown = await response.json()
    if (!isRecord(payload)) {
        return null
    }

    const entry = (payload[Platform.isTV ? "tv" : "phone"] ?? payload.latest) as unknown
    if (!isRecord(entry)) {
        return null
    }

    const version = readString(entry.version)
    const url = readString(entry.url)
    if (!version || !url) {
        return null
    }

    const notes = Array.isArray(entry.notes) ? entry.notes.filter((n): n is string => typeof n === "string") : []
    return {
        tagName: version,
        htmlUrl: url,
        name: notes[0] ?? `Seanime ${version}`,
    }
}

function promptAppReleaseUpdate(release: AppRelease) {
    const releaseName = release.name ?? release.tagName

    Alert.alert(
        "App update available",
        `${releaseName} is ready to download.`,
        [
            {
                text: "Later",
                style: "cancel",
                onPress: () => {
                    setStoredString(DISMISSED_APP_RELEASE_VERSION_KEY, release.tagName)
                },
            },
            {
                text: "Open",
                onPress: () => {
                    void Linking.openURL(release.htmlUrl)
                },
            },
        ],
    )
}

function compareSemverLike(nextVersion: string, currentVersion: string): number {
    const nextParts = parseSemverLike(nextVersion)
    const currentParts = parseSemverLike(currentVersion)

    for (let index = 0; index < 3; index += 1) {
        const nextPart = nextParts[index] ?? 0
        const currentPart = currentParts[index] ?? 0
        if (nextPart > currentPart) return 1
        if (nextPart < currentPart) return -1
    }

    return 0
}

function parseSemverLike(value: string): number[] {
    const cleanValue = value.trim().replace(/^v/i, "").split("-")[0]
    return cleanValue.split(".").slice(0, 3).map(part => {
        const parsed = Number.parseInt(part, 10)
        return Number.isFinite(parsed) ? parsed : 0
    })
}

function readString(value: unknown): string | undefined {
    return typeof value === "string" && value.length > 0 ? value : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null
}
