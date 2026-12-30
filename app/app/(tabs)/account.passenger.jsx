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
import { router } from "expo-router";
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
    const [recentActivity, setRecentActivity] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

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

            // Fetch recent passenger events (board/alight) – limit 5
            const { data: events, error: eventsError } = await supabase
                .from('passenger_events')
                .select('*, routes(route_code)')
                .eq('passenger_id', session.user.id)
                .order('recorded_at', { ascending: false })
                .limit(5);

            if (eventsError) throw eventsError;

            // Transform events for display
            const formatted = events.map(event => ({
                id: event.id,
                type: event.event_type,
                routeCode: event.routes?.route_code || 'Unknown',
                time: timeAgo(event.recorded_at),
                location: event.location,
                icon: event.event_type === 'board' ? 'log-in' : 'log-out',
                color: event.event_type === 'board' ? COLORS.success : COLORS.warning,
            }));
            setRecentActivity(formatted);
        } catch (err) {
            console.error('Error fetching passenger data:', err);
            setError(err.message);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [session, isGuest]);

    // Initial load
    useEffect(() => {
        fetchPassengerData();
    }, [fetchPassengerData]);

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

                    {/* Recent activity */}
                    <SectionHeader title="Recent activity" />
                    {recentActivity.length === 0 ? (
                        <Message icon="clock" text={error ? 'Activity unavailable' : 'No recent activity'} />
                    ) : (
                        recentActivity.map((item) => (
                            <ActivityRow
                                key={item.id}
                                icon={item.icon}
                                title={item.type === 'board' ? `Boarded ${item.routeCode}` : `Alighted from ${item.routeCode}`}
                                time={item.time}
                                color={item.color}
                            />
                        ))
                    )}

                    <Button label="Sign out" icon="log-out" variant="danger" onPress={handleSignOut} style={styles.signOut} />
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

const ActivityRow = ({ icon, title, time, color }) => (
    <View style={styles.activityRow}>
        <Feather name={icon} size={20} color={color} />
        <View style={styles.flex}>
            <Text style={styles.cardTitle}>{title}</Text>
            <Text style={styles.cardSubtitle}>{time}</Text>
        </View>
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
    activityRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, paddingVertical: SPACE.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },

    signOut: { marginTop: SPACE.xxl },
    version: { ...TYPE.caption, color: COLORS.text.secondary, textAlign: 'center', marginTop: SPACE.lg },
});
