import { useRef, useEffect, useState, useCallback } from "react";
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Alert,
    Animated,
    RefreshControl,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../lib/supabase";
import { router, useFocusEffect } from "expo-router";
import { useAuth } from '../../providers/AuthProvider';
import { useProfile } from "../../lib/useProfile";
import { Feather } from "@expo/vector-icons";
import { Button, IconButton, Loading, Message, Notice, SectionHeader } from "../../components/ui";
import { COLORS, RADIUS, SPACE, TYPE } from "../../components/theme";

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
    const insets = useSafeAreaInsets();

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
    const padding = { paddingTop: insets.top + SPACE.lg, paddingBottom: insets.bottom + SPACE.xxl };

    // --- Guest View ---
    if (isGuest) {
        return (
            <View style={styles.container}>
                <ScrollView contentContainerStyle={[styles.guestScroll, padding]} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
                    <Animated.View style={[styles.guestContent, enter]}>
                        <View style={styles.guestIcon}>
                            <Feather name="user" size={32} color={COLORS.primary} />
                        </View>
                        <Text style={styles.guestTitle} accessibilityRole="header">Welcome to Lakbay</Text>
                        <Text style={styles.guestSubtitle}>
                            Sign in to suggest routes and places for your community.
                        </Text>
                        <Button label="Sign in" onPress={() => router.push("/login")} style={styles.guestButton} />
                        <Button label="Create account" variant="secondary" onPress={() => router.push("/register")} style={styles.guestButton} />
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="Back to home"
                            style={styles.backLink}
                            onPress={() => router.push("/home.passenger")}
                        >
                            <Feather name="chevron-left" size={16} color={COLORS.text.secondary} />
                            <Text style={styles.backLinkText}>Back to home</Text>
                        </TouchableOpacity>
                    </Animated.View>
                </ScrollView>
            </View>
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
        <View style={styles.container}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={padding} refreshControl={refreshControl}>
                <Animated.View style={[styles.content, enter]}>
                    {/* Profile */}
                    <View style={styles.profileRow}>
                        <View style={styles.avatar}>
                            <Text style={styles.avatarText}>
                                {profile?.full_name ? profile.full_name.charAt(0).toUpperCase() : 'G'}
                            </Text>
                        </View>
                        <View style={styles.flex}>
                            <Text style={styles.userName}>{profile?.full_name || 'Guest User'}</Text>
                            <Text style={styles.userEmail}>{profile?.email || 'No email'}</Text>
                        </View>
                        <IconButton icon="home" label="Go to home" onPress={() => router.push("/home.passenger")} />
                    </View>

                    <View style={styles.statsRow}>
                        <StatCard icon="star" value={stats.points} label="Points" />
                        <StatCard icon="navigation" value={stats.trips} label="Trips" />
                    </View>

                    {error && <Notice text="Couldn't load your latest trip data." action="Try again" onAction={onRefresh} />}

                    {/* Contributor */}
                    <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={contributor.title}
                        accessibilityHint={contributor.subtitle}
                        style={styles.contributorCard}
                        onPress={() => router.push(contributor.path)}
                        activeOpacity={0.8}
                    >
                        <Feather name={contributor.icon} size={24} color={COLORS.primary} />
                        <View style={styles.flex}>
                            <Text style={styles.cardTitle}>{contributor.title}</Text>
                            <Text style={styles.cardSubtitle}>{contributor.subtitle}</Text>
                        </View>
                        <Feather name="chevron-right" size={20} color={COLORS.primary} />
                    </TouchableOpacity>

                    <SectionHeader title="Recent trips" />
                    {recentTrips.length === 0 ? (
                        <Message
                            icon="navigation"
                            text={error ? 'Trips unavailable' : 'No trips yet. Find a destination and tap Go to start one.'}
                        />
                    ) : (
                        recentTrips.map((trip) => (
                            <View key={trip.id} style={styles.tripRow}>
                                <Feather name="navigation" size={20} color={COLORS.primary} />
                                <View style={styles.flex}>
                                    <Text style={styles.cardTitle}>{trip.destination_name}</Text>
                                    <Text style={styles.cardSubtitle}>{timeAgo(trip.ended_at)}</Text>
                                </View>
                                <Text style={styles.tripPoints}>+{trip.points_awarded} points</Text>
                            </View>
                        ))
                    )}

                    <Button label="Sign out" icon="log-out" variant="secondary" onPress={handleSignOut} style={styles.signOut} disabled={deleting} />
                    <Button label="Delete account" variant="danger" onPress={handleDeleteAccount} busy={deleting} style={styles.deleteAccount} />
                    <Text style={styles.version}>Lakbay v1.0</Text>
                </Animated.View>
            </ScrollView>
        </View>
    );
}

// --- Subcomponents ---

const StatCard = ({ icon, value, label }) => (
    <View style={styles.statCard}>
        <Feather name={icon} size={20} color={COLORS.primary} />
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
    </View>
);

const styles = StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: COLORS.background },
    content: { paddingHorizontal: SPACE.xl },

    guestScroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: SPACE.xl },
    guestContent: { alignItems: 'center' },
    guestIcon: { width: 72, height: 72, borderRadius: RADIUS.full, backgroundColor: COLORS.primarySoft, justifyContent: 'center', alignItems: 'center', marginBottom: SPACE.xl },
    guestTitle: { ...TYPE.title, color: COLORS.text.primary, textAlign: 'center', marginBottom: SPACE.sm },
    guestSubtitle: { ...TYPE.body, color: COLORS.text.secondary, textAlign: 'center', lineHeight: 24, maxWidth: 300, marginBottom: SPACE.xxl },
    guestButton: { width: '100%', marginBottom: SPACE.md },
    backLink: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs, minHeight: 44 },
    backLinkText: { ...TYPE.small, color: COLORS.text.secondary },

    profileRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, marginBottom: SPACE.xl },
    avatar: { width: 56, height: 56, borderRadius: RADIUS.full, backgroundColor: COLORS.primary, justifyContent: 'center', alignItems: 'center' },
    avatarText: { ...TYPE.title, fontSize: 24, color: COLORS.text.onPrimary },
    userName: { ...TYPE.heading, color: COLORS.text.primary },
    userEmail: { ...TYPE.small, color: COLORS.text.secondary, marginTop: 2 },

    statsRow: { flexDirection: 'row', gap: SPACE.md, marginBottom: SPACE.lg },
    statCard: { flex: 1, alignItems: 'center', gap: SPACE.xs, paddingVertical: SPACE.lg, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface },
    statValue: { ...TYPE.heading, fontSize: 20, color: COLORS.text.primary },
    statLabel: { ...TYPE.caption, color: COLORS.text.secondary },

    contributorCard: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, marginVertical: SPACE.lg, padding: SPACE.lg, borderRadius: RADIUS.lg, backgroundColor: COLORS.primarySoft },
    cardTitle: { ...TYPE.bodyStrong, color: COLORS.text.primary },
    cardSubtitle: { ...TYPE.small, color: COLORS.text.secondary, marginTop: 2 },
    tripRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, paddingVertical: SPACE.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },

    tripPoints: { ...TYPE.label, color: COLORS.primary },
    signOut: { marginTop: SPACE.xxl },
    deleteAccount: { marginTop: SPACE.md },
    version: { ...TYPE.caption, color: COLORS.text.secondary, textAlign: 'center', marginTop: SPACE.lg },
});
