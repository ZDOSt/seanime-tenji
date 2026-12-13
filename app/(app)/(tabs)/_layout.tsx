import { useCurrentUser } from "@/atoms/server.atoms"
import { AppTabConfig, TabBar } from "@/components/layout/tabs"
import { TVNavBar } from "@/components/tv/tv-nav-bar"
import { TVNavigationProvider } from "@/components/tv/tv-focus"
import { Stack, Tabs } from "expo-router"
import * as React from "react"
import { Platform, View } from "react-native"
import { isTVInterface, isDesktopWeb } from "@/lib/desktop-platform"
import { DesktopRouter } from "@/components/desktop/desktop-router"

export default function TabLayout() {

    const user = useCurrentUser()

    const tabs: AppTabConfig[] = [
        {
            show: true,
            name: "(library)",
            displayName: "Anime",
            icon: "tv",
        },
        {
            show: true,
            name: "(manga)",
            displayName: "Manga",
            icon: "book",
        },
        {
            show: true,
            name: "schedule",
            displayName: "Schedule",
            icon: "calendar",
        },
        {
            show: true,
            name: "discover",
            displayName: "Discover",
            icon: "compass",
        },
        {
            show: true,
            name: "(profile)",
            displayName: "Profile",
            icon: "cog-outline",
        },
        {
            show: false,
            name: "my-lists",
            displayName: "My Lists",
            icon: "albums",
        },
    ]

    // Desktop: our own shell, no react-navigation tab navigator (it does not lay out under react-native-web).
    if (isDesktopWeb) {
        return <DesktopRouter />
    }

    if (isTVInterface) {
        return (
            <TVNavigationProvider>
                <View className="flex-1 bg-background">
                    <View className="flex-1">
                        <Tabs
                            initialRouteName="(library)"
                            detachInactiveScreens={!isDesktopWeb}
                            screenOptions={{
                                headerShown: false,
                                freezeOnBlur: !isDesktopWeb,
                                animation: "none",
                                tabBarStyle: { display: "none" },
                                sceneStyle: { flex: 1, backgroundColor: "transparent" },
                            }}
                        >
                            {tabs.map(tab => (
                                <Tabs.Screen
                                    key={tab.name}
                                    name={tab.name}
                                    options={{
                                        ...tab.options,
                                        headerTitle: tab.displayName,
                                    }}
                                />
                            ))}
                        </Tabs>
                    </View>
                    <TVNavBar />
                </View>
            </TVNavigationProvider>
        )
    }

    return (
        <Tabs
            initialRouteName="(library)"
            screenOptions={{ headerShown: false, freezeOnBlur: true }}
            tabBar={props => <TabBar user={user} tabs={tabs} {...props} />}
        >
            {tabs.map(tab => (
                <Tabs.Screen
                    key={tab.name}
                    name={tab.name}
                    options={{
                        ...tab.options,
                        headerTitle: tab.displayName,
                    }}
                />
            ))}
        </Tabs>
    )
}
