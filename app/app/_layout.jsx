import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import AuthProvider from '../providers/AuthProvider';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
    const [fontsLoaded, fontError] = useFonts({
        PlusJakartaSans_500Medium,
        PlusJakartaSans_600SemiBold,
        PlusJakartaSans_700Bold,
        PlusJakartaSans_800ExtraBold,
    });
    // Without the font the app still works, in the phone's own font
    const ready = fontsLoaded || !!fontError;
    useEffect(() => { if (ready) SplashScreen.hideAsync(); }, [ready]);
    if (!ready) return null;

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <AuthProvider>
                <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="index" />
                    <Stack.Screen name="login" />
                    <Stack.Screen name="register" />
                    <Stack.Screen name="reset-password" />
                    <Stack.Screen name="(tabs)" />

                    {/* Contributor screens */}
                    <Stack.Screen name="contributor-application" options={{ headerShown: false }} />
                    <Stack.Screen name="contributor/dashboard" options={{ headerShown: false }} />
                    <Stack.Screen name="contributor/suggest-poi" options={{ headerShown: false }} />
                    <Stack.Screen name="contributor/suggest-route" options={{ headerShown: false }} />
                    <Stack.Screen name="contributor/all-submissions" options={{ headerShown: false }} />
                    <Stack.Screen name="contributor/submission-detail" options={{ headerShown: false }} />
                    {/* my-pois and my-routes not yet implemented */}
                </Stack>
            </AuthProvider>
        </GestureHandlerRootView>
    );
}