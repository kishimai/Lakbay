import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    StatusBar,
    Animated,
    TextInput,
    Alert,
    ActivityIndicator,
    FlatList,
} from "react-native";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../providers/AuthProvider';
import { useProfile } from '../../lib/useProfile';
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import * as Location from 'expo-location';
import { supabase } from '../../lib/supabase';
import { IconButton, Message, RouteBadge, SectionHeader, Sheet, SheetRow, TextLink } from '../../components/ui';
import { COLORS, RADIUS, SPACE, TYPE } from '../../components/theme';

export default function PassengerHome() {
    const { session, isLoading } = useAuth();
    const { profile } = useProfile(session);
    const isGuest = !isLoading && (!session || !!profile?.is_guest);
    const insets = useSafeAreaInsets();

    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [poiResults, setPoiResults] = useState([]);
    const [showResults, setShowResults] = useState(false);
    const searchTimeout = useRef(null);
    const latestQuery = useRef('');

    // Nearby routes. Status: 'loading' | 'ready' | 'denied' | 'error'
    const [nearbyRoutes, setNearbyRoutes] = useState([]);
    const [nearbyStatus, setNearbyStatus] = useState('loading');
    const isMounted = useRef(true);

    // Animations
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(20)).current;

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
            Animated.timing(slideAnim, { toValue: 0, duration: 600, useNativeDriver: true }),
        ]).start();
        return () => { if (searchTimeout.current) clearTimeout(searchTimeout.current); };
    }, []);

    // --- Location and nearby routes fetching ---
    const loadNearbyRoutes = useCallback(async () => {
        setNearbyStatus('loading');
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                if (isMounted.current) setNearbyStatus('denied');
                return;
            }

            const location = await Location.getCurrentPositionAsync({});
            const { data, error } = await supabase
                .rpc('get_nearby_routes', {
                    user_lng: location.coords.longitude,
                    user_lat: location.coords.latitude,
                    radius_meters: 2000, // 2 km radius
                });

            if (error) throw error;

            if (isMounted.current) {
                setNearbyRoutes((data || []).map(route => ({
                    id: route.id,
                    code: route.route_code,
                    distance: route.distance < 1000
                        ? `${Math.round(route.distance)} m away`
                        : `${(route.distance / 1000).toFixed(1)} km away`,
                })));
                setNearbyStatus('ready');
            }
        } catch (err) {
            console.error('Error fetching nearby routes:', err);
            if (isMounted.current) setNearbyStatus('error');
        }
    }, []);

    useEffect(() => {
        isMounted.current = true;
        loadNearbyRoutes();
        return () => { isMounted.current = false; };
    }, [loadNearbyRoutes]);

    const navigateToRoutes = useCallback(() => router.push('/routes.passenger'), []);

    const openRoute = useCallback((routeId) => {
        router.push({ pathname: '/routes.passenger', params: { routeId } });
    }, []);

    // POI search - only show approved POIs to passengers
    const searchPOIs = useCallback(async (query) => {
        if (!query.trim()) {
            setPoiResults([]);
            return;
        }
        setIsSearching(true);
        try {
            const { data, error } = await supabase
                .from('points_of_interest')
                .select('id, name, type, geometry')
                .eq('status', 'approved')  // Only show approved POIs
                .ilike('name', `%${query}%`)
                .limit(10);

            if (error) throw error;

            if (!data || data.length === 0) {
                setPoiResults([]);
                setShowResults(true);
                return;
            }

            const results = data.map(poi => ({
                id: poi.id,
                name: poi.name,
                type: poi.type,
                latitude: poi.geometry.coordinates[1],
                longitude: poi.geometry.coordinates[0],
            }));

            setPoiResults(results);
            setShowResults(true);
        } catch (error) {
            console.warn('POI search error:', error);
            Alert.alert('Error', 'Failed to search places. Check your connection.');
        } finally {
            setIsSearching(false);
        }
    }, []);

    const handleSearchChange = useCallback((text) => {
        setSearchQuery(text);
        latestQuery.current = text;
        if (searchTimeout.current) clearTimeout(searchTimeout.current);
        searchTimeout.current = setTimeout(() => {
            const current = latestQuery.current;
            if (current.trim()) searchPOIs(current);
            else {
                setPoiResults([]);
                setShowResults(false);
            }
        }, 500);
    }, [searchPOIs]);

    const handleSearchSubmit = useCallback(() => {
        if (searchTimeout.current) clearTimeout(searchTimeout.current);
        if (searchQuery.trim()) searchPOIs(searchQuery);
    }, [searchQuery, searchPOIs]);

    const handleSelectPOI = useCallback((poi) => {
        setShowResults(false);
        setSearchQuery(poi.name);
        router.push({
            pathname: '/routes.passenger',
            params: {
                destinationPoiId: poi.id,
                endName: poi.name,
            },
        });
    }, []);

    const handleCloseModal = useCallback(() => {
        setShowResults(false);
        setPoiResults([]);
    }, []);

    const enter = { opacity: fadeAnim, transform: [{ translateY: slideAnim }] };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingTop: insets.top + SPACE.lg, paddingBottom: insets.bottom + SPACE.xxl }}
            >
                <Animated.View style={[styles.content, enter]}>
                    {/* Header */}
                    <View style={styles.header}>
                        <View>
                            <Text style={styles.logo} accessibilityRole="header">Lakbay</Text>
                            <Text style={styles.tagline}>Commute smarter</Text>
                        </View>
                        <IconButton icon="user" label="Account" onPress={() => router.push('/account.passenger')} />
                    </View>

                    {/* Search */}
                    <View style={styles.search}>
                        <Feather name="search" size={20} color={COLORS.text.secondary} />
                        <TextInput
                            accessibilityLabel="Search for a destination"
                            style={styles.searchInput}
                            placeholder="Where to?"
                            placeholderTextColor={COLORS.text.placeholder}
                            value={searchQuery}
                            onChangeText={handleSearchChange}
                            onSubmitEditing={handleSearchSubmit}
                            returnKeyType="search"
                            editable={!isSearching}
                        />
                        {isSearching && <ActivityIndicator size="small" color={COLORS.primary} />}
                    </View>

                    {/* Routes near the user (live data) */}
                    <SectionHeader title="Routes near you" right={<TextLink label="See all" accessibilityLabel="See all routes" onPress={navigateToRoutes} />} />

                    {nearbyStatus === 'loading' ? (
                        <View style={styles.loadingNearby}>
                            <ActivityIndicator size="small" color={COLORS.primary} />
                            <Text style={styles.loadingNearbyText}>Finding routes near you...</Text>
                        </View>
                    ) : nearbyStatus !== 'ready' ? (
                        <Message
                            error
                            text={nearbyStatus === 'denied'
                                ? 'Allow location access to see routes near you.'
                                : "Couldn't load nearby routes."}
                            action="Try again"
                            onAction={loadNearbyRoutes}
                        />
                    ) : nearbyRoutes.length === 0 ? (
                        <Message icon="map" text="No routes within 2 km of you" />
                    ) : (
                        nearbyRoutes.map(route => (
                            <TouchableOpacity
                                key={route.id}
                                accessibilityRole="button"
                                accessibilityLabel={`Route ${route.code}, ${route.distance}`}
                                accessibilityHint="Shows this route on the map"
                                style={styles.routeRow}
                                onPress={() => openRoute(route.id)}
                                activeOpacity={0.7}
                            >
                                <RouteBadge code={route.code} />
                                <Text style={styles.routeDistance}>{route.distance}</Text>
                                <Feather name="chevron-right" size={20} color={COLORS.iconMuted} />
                            </TouchableOpacity>
                        ))
                    )}

                    {isGuest && (
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="Create an account to suggest routes and places"
                            style={styles.guestHint}
                            onPress={() => router.push('/register')}
                            activeOpacity={0.8}
                        >
                            <Text style={styles.guestHintText}>Create an account to suggest routes and places</Text>
                            <Feather name="chevron-right" size={20} color={COLORS.primary} />
                        </TouchableOpacity>
                    )}
                </Animated.View>
            </ScrollView>

            <Sheet visible={showResults} title={poiResults.length > 0 ? 'Select a place' : 'No places found'} onClose={handleCloseModal}>
                <FlatList
                    data={poiResults}
                    keyExtractor={(item) => item.id}
                    keyboardShouldPersistTaps="handled"
                    renderItem={({ item }) => (
                        <SheetRow icon="map-pin" title={item.name} subtitle={item.type} accessibilityHint="Gets directions to this place" onPress={() => handleSelectPOI(item)} />
                    )}
                    ListEmptyComponent={<Message icon="search" text={`Nothing on the map matches "${searchQuery.trim()}". Try another name.`} />}
                />
            </Sheet>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    content: { paddingHorizontal: SPACE.xl },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACE.xl },
    logo: { ...TYPE.title, fontWeight: '800', color: COLORS.text.primary },
    tagline: { ...TYPE.body, color: COLORS.text.secondary },
    search: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACE.md,
        minHeight: 52,
        paddingHorizontal: SPACE.lg,
        marginBottom: SPACE.xxl,
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: COLORS.border,
        backgroundColor: COLORS.surface,
    },
    searchInput: { flex: 1, ...TYPE.body, color: COLORS.text.primary, paddingVertical: 14 },
    routeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACE.lg,
        paddingVertical: SPACE.lg,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
    },
    routeDistance: { flex: 1, ...TYPE.small, color: COLORS.text.secondary },
    loadingNearby: { paddingVertical: SPACE.xl, alignItems: 'center', gap: SPACE.sm },
    loadingNearbyText: { ...TYPE.small, color: COLORS.text.secondary },
    guestHint: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: SPACE.xxl,
        padding: SPACE.lg,
        borderRadius: RADIUS.lg,
        backgroundColor: COLORS.primarySoft,
    },
    guestHintText: { flex: 1, ...TYPE.label, color: COLORS.primary },
});
