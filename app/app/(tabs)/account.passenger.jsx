import { useRef, useEffect, useState, useCallback } from "react";
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    Alert,
    Animated,
    RefreshControl,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../lib/supabase";
import { router, useFocusEffect } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useAuth } from '../../providers/AuthProvider';
import { useProfile } from "../../lib/useProfile";
import { Button, Card, CardRow, HeaderBack, HeaderOverscroll, Loading, Message, Notice, ScreenStatusBar, SectionHeader, Stats } from "../../components/ui";
import { COLORS, SHADOW, SPACE, TYPE } from "../../components/theme";

// Helper to format relative time
const timeAgo = (timestamp) => {
    const now = new Date();
    const past = new Date(timestamp);
    const diffMs = now - past;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} min ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
};

export default function PassengerAccount() {
    const { session } = useAuth();
    const { profile, loading: profileLoading, refresh: refreshProfile } = useProfile(session);
    const isGuest = !session || profile?.is_guest;

    // State for passenger-specific data
    const [passengerData, setPassengerData] = useState(null);
    const [recentTrips, setRecentTrips] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [deleting, setDeleting] = useState(false);

    // Animations
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(20)).current;

    // Fade in once there is something to show. Starting earlier can leave the screen faded.
    const ready = isGuest || !(profileLoading || loading);
    useEffect(() => {
        if (!ready) return;
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 600, useNativeDriver: true }),
        ]).start();
    }, [ready, fadeAnim, slideAnim]);

    // Fetch passenger data and recent activity
    const fetchPassengerData = useCallback(async () => {
        if (!session || isGuest) {
            setLoading(false);
            return;
        }

        try {
            setError(null);

            // Fetch passenger record (includes total_trips and points)
            const { data: passenger, error: passengerError } = await supabase
                .from('passengers')
                .select('*')
                .eq('id', session.user.id)
                .single();

            if (passengerError) throw passengerError;
            setPassengerData(passenger);

            const { data: trips, error: tripsError } = await supabase
                .from('trips')
                .select('id, destination_name, points_awarded, ended_at')
                .eq('passenger_id', session.user.id)
                .eq('status', 'completed')
                .order('ended_at', { ascending: false })
                .limit(5);

            if (tripsError) throw tripsError;
            setRecentTrips(trips);
        } catch (err) {
            console.error('Error fetching passenger data:', err);
            setError(err.message);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [session, isGuest]);

    // This tab stays open in the background, so load again after a trip
    useFocusEffect(useCallback(() => {
        fetchPassengerData();
    }, [fetchPassengerData]));

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        refreshProfile();
        fetchPassengerData();
    }, [refreshProfile, fetchPassengerData]);

    const handleSignOut = () => {
        Alert.alert(
            "Sign out",
            "Are you sure you want to sign out?",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Sign Out",
                    style: "destructive",
                    onPress: async () => {
                        await supabase.auth.signOut();
                        router.replace("/login");
                    }
                }
            ]
        );
    };

    const deleteAccount = async () => {
        setDeleting(true);
        const { error: deleteError } = await supabase.rpc('delete_own_account');
        if (deleteError) {
            console.error('Could not delete the account:', deleteError);
            setDeleting(false);
            Alert.alert("Couldn't delete your account", 'Nothing was deleted. Check your connection and try again.');
            return;
        }
        // The account is gone, so only this phone's copy of the session is left to clear
        await supabase.auth.signOut({ scope: 'local' });
        router.replace("/login");
        Alert.alert('Account deleted', 'Your account and trips have been removed.');
    };

    const handleDeleteAccount = () => {
        Alert.alert(
            'Delete your account?',
            'This permanently removes your profile, points, trips and pending suggestions. Routes and places that were already approved stay on the map without your name. This cannot be undone.',
            [
                { text: 'Keep account', style: 'cancel' },
                { text: 'Delete account', style: 'destructive', onPress: deleteAccount },
            ]
        );
    };

    const enter = { opacity: fadeAnim, transform: [{ translateY: slideAnim }] };
    const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} tintColor={COLORS.primary} />;

    // --- Guest View ---
    if (isGuest) {
        return (
            <AccountScreen title="Your account" subtitle="You're browsing as a guest" icon="user" enter={enter} refreshControl={refreshControl}>
                <Card style={styles.guestCard}>
                    <Text style={styles.guestTitle} accessibilityRole="header">Help map your community</Text>
                    <Text style={styles.guestText}>Sign in to suggest routes and places, and to earn points for your trips.</Text>
                    <Button label="Sign in" onPress={() => router.push("/login")} />
                    <Button label="Create account" variant="secondary" onPress={() => router.push("/register")} />
                </Card>
            </AccountScreen>
        );
    }

    // --- Authenticated View ---
    if (profileLoading || loading) return <Loading />;

    // A dash means the value could not be loaded, which is different from zero.
    const stats = {
        trips: passengerData?.total_trips ?? '–',
        points: passengerData?.points ?? '–',
    };
    const contributor = profile?.is_contributor
        ? { icon: 'award', title: 'Contributor dashboard', subtitle: 'Manage your submissions', path: '/contributor/dashboard' }
        : { icon: 'user-plus', title: 'Become a contributor', subtitle: 'Help map routes and places for your community', path: '/contributor-application' };

    return (
        <AccountScreen
            title={profile?.full_name || 'Guest User'}
            subtitle={profile?.email || 'No email'}
            initial={(profile?.full_name || 'G').charAt(0).toUpperCase()}
            enter={enter}
            refreshControl={refreshControl}
        >
            <Card style={styles.stats}>
                <Stats items={[{ value: stats.points, label: 'Points' }, { value: stats.trips, label: 'Trips' }]} />
            </Card>

            {error && <View style={styles.notice}><Notice text="Couldn't load your latest trip data." action="Try again" onAction={onRefresh} /></View>}

            <SectionHeader title="Recent trips" />
            <Card style={styles.section}>
                {recentTrips.length === 0 ? (
                    <Message
                        icon="navigation"
                        text={error ? 'Trips unavailable' : 'No trips yet. Find a destination and tap Start trip.'}
                    />
                ) : (
                    recentTrips.map((trip, index) => (
                        <CardRow
                            key={trip.id}
                            title={trip.destination_name}
                            subtitle={timeAgo(trip.ended_at)}
                            right={<Text style={styles.tripPoints}>+{trip.points_awarded} points</Text>}
                            last={index === recentTrips.length - 1}
                        />
                    ))
                )}
            </Card>

            <Card style={styles.section}>
                <CardRow icon={contributor.icon} title={contributor.title} subtitle={contributor.subtitle} onPress={() => router.push(contributor.path)} />
                <CardRow icon="log-out" title="Sign out" onPress={handleSignOut} disabled={deleting} />
                <CardRow icon="trash-2" title="Delete account" danger onPress={handleDeleteAccount} busy={deleting} last />
            </Card>
            <Text style={styles.version}>Lakbay v1.0</Text>
        </AccountScreen>
    );
}

// --- Subcomponents ---

// Blue header with the person's name, and cards that overlap it
const AccountScreen = ({ title, subtitle, initial, enter, refreshControl, children }) => {
    const insets = useSafeAreaInsets();
    return (
        <View style={styles.container}>
            <ScreenStatusBar light />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + SPACE.xxl }} refreshControl={refreshControl}>
                <View style={[styles.header, { paddingTop: insets.top + SPACE.lg }]}>
                    <HeaderOverscroll />
                    <HeaderBack label="Back to home" onPress={() => router.navigate('/home.passenger')} />
                    <View style={styles.avatar}>
                        {initial ? <Text style={styles.avatarText}>{initial}</Text> : <Feather name="user" size={28} color={COLORS.primary} />}
                    </View>
                    <View style={styles.flex}>
                        <Text style={styles.userName} accessibilityRole="header">{title}</Text>
                        <Text style={styles.userEmail} numberOfLines={1}>{subtitle}</Text>
                    </View>
                </View>
                <Animated.View style={[styles.content, enter]}>{children}</Animated.View>
            </ScrollView>
        </View>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: COLORS.page },
    header: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, paddingLeft: SPACE.md, paddingRight: SPACE.xl, paddingBottom: 86, backgroundColor: COLORS.primary },
    avatar: { width: 56, height: 56, borderRadius: 18, backgroundColor: COLORS.background, justifyContent: 'center', alignItems: 'center' },
    avatarText: { ...TYPE.title, fontSize: 24, color: COLORS.primary },
    userName: { ...TYPE.title, fontSize: 22, color: COLORS.text.onPrimary },
    userEmail: { ...TYPE.small, color: COLORS.text.onPrimary, marginTop: 2 },
    content: { paddingHorizontal: SPACE.xl, marginTop: -54 },

    guestCard: { padding: SPACE.xl, gap: SPACE.md, ...SHADOW },
    guestTitle: { ...TYPE.heading, color: COLORS.text.primary },
    guestText: { ...TYPE.body, color: COLORS.text.secondary, lineHeight: 24, marginBottom: SPACE.sm },

    stats: { marginBottom: SPACE.xl, ...SHADOW },
    notice: { marginBottom: SPACE.xl },
    section: { marginBottom: SPACE.xl },
    tripPoints: { ...TYPE.label, color: COLORS.primary },
    version: { ...TYPE.caption, color: COLORS.text.secondary, textAlign: 'center' },
});
