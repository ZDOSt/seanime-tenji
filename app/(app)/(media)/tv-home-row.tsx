import { TVHomeRowScreen } from "@/components/tv/tv-home-row-screen"
import { parseTVHomeRowSource } from "@/lib/tv/tv-home-row-source"
import { useLocalSearchParams } from "expo-router"
import * as React from "react"

export default function TVHomeRowRoute() {
    const params = useLocalSearchParams()
    const source = React.useMemo(() => parseTVHomeRowSource(params), [params])

    return <TVHomeRowScreen source={source} />
}
