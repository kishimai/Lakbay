// app/(tabs)/_layout.js
import React from 'react';
import { Tabs } from 'expo-router';
import { StatusBar } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../providers/AuthProvider';
import { useProfile } from "../../lib/useProfile";
import { COLORS } from '../../components/theme';

const tabIcon = (name) => ({ color, size }) => <Feather name={name} color={color} size={size} />;

export default function TabsLayout() {
    const { session } = useAuth();
    const { profile } = useProfile(session);
    const insets = useSafeAreaInsets();

    const isOperator = !!session && profile?.role === "operator";

    // For operators, use traditional tabs
    if (isOperator) {
        return (
            <>
                <Tabs
                    screenOptions={{
                        headerShown: false,
                        tabBarActiveTintColor: COLORS.primary,
                        tabBarInactiveTintColor: COLORS.text.secondary,
                        tabBarStyle: {
                            backgroundColor: COLORS.background,
                            borderTopColor: COLORS.border,
                            height: 64 + insets.bottom,
                            paddingBottom: 6 + insets.bottom,
                            paddingTop: 6,
                        },
                    }}
                >
                    <Tabs.Screen
                        name="home.operator"
                        options={{
                            title: "Home",
                            tabBarIcon: tabIcon("home"),
                        }}
                    />
                    <Tabs.Screen
                        name="routes.operator"
                        options={{
                            title: "Routes",
                            tabBarIcon: tabIcon("map"),
                        }}
                    />
                    <Tabs.Screen
                        name="account.operator"
                        options={{
                            title: "Account",
                            tabBarIcon: tabIcon("user"),
                        }}
                    />
                    {/* Passenger screens are not part of the operator's tabs */}
                    <Tabs.Screen name="home.passenger" options={{ href: null }} />
                    <Tabs.Screen name="routes.passenger" options={{ href: null }} />
                    <Tabs.Screen name="account.passenger" options={{ href: null }} />
                </Tabs>
                <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
            </>
        );
    }

    // For passengers/guests, NO bottom tabs - screens will handle their own navigation
    return (
        <>
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />

            <Tabs
                screenOptions={{
                    headerShown: false,
                    tabBarStyle: { display: 'none' },
                }}
            >
                <Tabs.Screen
                    name="home.passenger"
                    options={{
                        title: "Home",
                        href: !isOperator ? undefined : null,
                    }}
                />
                <Tabs.Screen
                    name="routes.passenger"
                    options={{
                        title: "Routes",
                        href: !isOperator ? undefined : null,
                    }}
                />
                <Tabs.Screen
                    name="account.passenger"
                    options={{
                        title: "Account",
                        href: !isOperator ? undefined : null,
                    }}
                />
            </Tabs>
        </>
    );
}
