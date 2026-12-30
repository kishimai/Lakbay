import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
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
import { Card, CardRow, JeepneyHeader, Message, ScreenStatusBar, SectionHeader, Sheet, SheetRow, Shortcut } from '../../components/ui';
import { getRouteColor, getRouteName } from '../../components/passenger/utils';
import { COLORS, RADIUS, SHADOW, SPACE, TYPE } from '../../components/theme';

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
                    name: getRouteName(route),
                    color: getRouteColor(route),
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

    const firstName = isGuest ? '' : (profile?.full_name || '').trim().split(/\s+/)[0];
    const suggestPath = isGuest ? '/register' : profile?.is_contributor ? '/contributor/dashboard' : '/contributor-application';
    const enter = { opacity: fadeAnim, transform: [{ translateY: slideAnim }] };

    return (
        <View style={styles.container}>
            <ScreenStatusBar light />
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + SPACE.xxl }}>
                <JeepneyHeader
                    title={firstName ? `Hi, ${firstName}.\nWhere to?` : 'Where to?'}
                    right={
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Account" style={styles.accountButton} onPress={() => router.push('/account.passenger')} activeOpacity={0.8}>
                            {firstName
                                ? <Text style={styles.accountInitial}>{firstName.charAt(0).toUpperCase()}</Text>
                                : <Feather name="user" size={22} color={COLORS.primary} />}
                        </TouchableOpacity>
                    }
                />

                <Animated.View style={[styles.content, enter]}>
                    <View style={styles.search}>
                        <Feather name="search" size={22} color={COLORS.primary} />
                        <TextInput
                            accessibilityLabel="Search for a destination"
                            style={styles.searchInput}
                            placeholder="Search for a destination"
                            placeholderTextColor={COLORS.text.placeholder}
                            value={searchQuery}
                            onChangeText={handleSearchChange}
                            onSubmitEditing={handleSearchSubmit}
                            returnKeyType="search"
                            editable={!isSearching}
                        />
                        {isSearching && <ActivityIndicator size="small" color={COLORS.primary} />}
                    </View>

                    <View style={styles.shortcuts}>
                        <Shortcut icon="map" label="All routes" onPress={navigateToRoutes} />
                        <Shortcut icon="star" label="My trips" onPress={() => router.push('/account.passenger')} />
                        <Shortcut icon="plus" label="Suggest" hint="Add a route or place to the map" onPress={() => router.push(suggestPath)} />
                    </View>

                    {/* Routes near the user (live data) */}
                    <SectionHeader title="Near you" />

                    <Card style={styles.nearby}>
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
                        nearbyRoutes.map((route, index) => (
                            <CardRow
                                key={route.id}
                                icon="jeepney"
                                tile={route.color}
                                title={route.name || `Route ${route.code}`}
                                subtitle={route.name ? `${route.code}, ${route.distance}` : route.distance}
                                accessibilityLabel={`Route ${route.code}, ${route.name ? `${route.name}, ` : ''}${route.distance}`}
                                accessibilityHint="Shows this route on the map"
                                onPress={() => openRoute(route.id)}
                                last={index === nearbyRoutes.length - 1}
                            />
                        ))
                    )}
                    </Card>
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
    container: { flex: 1, backgroundColor: COLORS.page },
    accountButton: { width: 48, height: 48, borderRadius: RADIUS.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.background },
    accountInitial: { ...TYPE.heading, fontSize: 20, color: COLORS.primary },
    content: { paddingHorizontal: SPACE.xl, marginTop: -30 },
    search: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACE.md,
        minHeight: 60,
        paddingHorizontal: SPACE.lg,
        borderRadius: 18,
        backgroundColor: COLORS.background,
        ...SHADOW,
    },
    searchInput: { flex: 1, ...TYPE.body, color: COLORS.text.primary, paddingVertical: SPACE.lg },
    shortcuts: { flexDirection: 'row', gap: 10, marginTop: SPACE.xl, marginBottom: SPACE.xl },
    nearby: { minHeight: 72, justifyContent: 'center' },
    loadingNearby: { paddingVertical: SPACE.xl, alignItems: 'center', gap: SPACE.sm },
    loadingNearbyText: { ...TYPE.small, color: COLORS.text.secondary },
});
