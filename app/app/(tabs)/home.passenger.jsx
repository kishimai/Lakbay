import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    StatusBar,
    Platform,
    Animated,
    TextInput,
    Alert,
    ActivityIndicator,
    FlatList,
    Modal,
} from "react-native";
import { useAuth } from '../../providers/AuthProvider';
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import * as Location from 'expo-location';
import { supabase } from '../../lib/supabase';

const COLORS = {
    primary: "#39A0ED",
    background: "#FFFFFF",
    text: {
        primary: "#111827",
        secondary: "#6B7280",
        light: "#FFFFFF",
    },
    surface: "#F9FAFB",
    accent: "#10B981",
    border: {
        light: "#F3F4F6",
    },
};

export default function PassengerHome() {
    const { session } = useAuth();
    const isGuest = session?.type === 'guest';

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
    const buttonScale = useRef(new Animated.Value(1)).current;
    // We'll create card animations dynamically based on nearbyRoutes length
    const [cardAnimations, setCardAnimations] = useState([]);

    // Update cardAnimations when nearbyRoutes changes
    useEffect(() => {
        setCardAnimations(nearbyRoutes.map(() => new Animated.Value(1)));
    }, [nearbyRoutes]);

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

    const handlePressIn = useCallback((anim) => {
        Animated.spring(anim, { toValue: 0.96, useNativeDriver: true, friction: 8 }).start();
    }, []);
    const handlePressOut = useCallback((anim) => {
        Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 8 }).start();
    }, []);
    const handleCardPressIn = useCallback((index) => {
        if (cardAnimations[index]) {
            Animated.spring(cardAnimations[index], { toValue: 0.98, useNativeDriver: true, friction: 8 }).start();
        }
    }, [cardAnimations]);
    const handleCardPressOut = useCallback((index) => {
        if (cardAnimations[index]) {
            Animated.spring(cardAnimations[index], { toValue: 1, useNativeDriver: true, friction: 8 }).start();
        }
    }, [cardAnimations]);
    const navigateToRoutes = useCallback(() => router.push('/routes.passenger'), []);

    // POI search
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

    const navigateToAccount = useCallback(() => {
        router.push(isGuest ? '/register' : '/account.passenger');
    }, [isGuest]);

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
                {/* Header */}
                <View style={styles.headerSection}>
                    <View style={styles.headerRow}>
                        <Animated.View style={[styles.headerContent, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                            <Text style={styles.logo}>Lakbay</Text>
                            <Text style={styles.headerSubtitle}>Commute smarter</Text>
                        </Animated.View>
                        <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                            <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel="Account"
                                style={styles.accountButton}
                                onPress={navigateToAccount}
                                onPressIn={() => handlePressIn(buttonScale)}
                                onPressOut={() => handlePressOut(buttonScale)}
                                activeOpacity={0.8}
                            >
                                <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
                                    <Feather name={isGuest ? "compass" : "user"} size={20} color={COLORS.primary} />
                                </Animated.View>
                            </TouchableOpacity>
                        </Animated.View>
                    </View>
                </View>

                {/* Search Input */}
                <Animated.View style={[styles.searchContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                    <View style={styles.searchInputWrapper}>
                        <Feather name="search" size={18} color={COLORS.text.secondary} />
                        <TextInput
                            accessibilityLabel="Search for a destination"
                            style={styles.searchInput}
                            placeholder="Where to?"
                            placeholderTextColor={COLORS.text.secondary}
                            value={searchQuery}
                            onChangeText={handleSearchChange}
                            onSubmitEditing={handleSearchSubmit}
                            returnKeyType="search"
                            editable={!isSearching}
                        />
                        {isSearching && <ActivityIndicator size="small" color={COLORS.primary} />}
                    </View>
                </Animated.View>

                {/* POI Results Modal */}
                <Modal
                    visible={showResults && poiResults.length > 0}
                    transparent
                    animationType="fade"
                    onRequestClose={handleCloseModal}
                >
                    <View style={styles.modalOverlay}>
                        <View style={styles.modalContent}>
                            <View style={styles.modalHeader}>
                                <Text style={styles.modalTitle}>Select a place</Text>
                                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" onPress={handleCloseModal}>
                                    <Feather name="x" size={24} color={COLORS.text.primary} />
                                </TouchableOpacity>
                            </View>
                            <FlatList
                                data={poiResults}
                                keyExtractor={(item) => item.id}
                                renderItem={({ item }) => (
                                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${item.name}, ${item.type}`} accessibilityHint="Gets directions to this place" style={styles.poiItem} onPress={() => handleSelectPOI(item)}>
                                        <Feather name="map-pin" size={20} color={COLORS.primary} />
                                        <View style={styles.poiInfo}>
                                            <Text style={styles.poiName}>{item.name}</Text>
                                            <Text style={styles.poiType}>{item.type}</Text>
                                        </View>
                                    </TouchableOpacity>
                                )}
                                initialNumToRender={10}
                                maxToRenderPerBatch={10}
                                windowSize={5}
                            />
                        </View>
                    </View>
                </Modal>

                {/* Routes Near You (live data) */}
                <Animated.View style={[styles.section, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                    <View style={styles.sectionHeader}>
                        <View style={styles.sectionTitleRow}>
                            <Feather name="map" size={16} color={COLORS.primary} />
                            <Text style={styles.sectionTitle}>Routes Near You</Text>
                        </View>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="See all routes"
                            onPress={navigateToRoutes}
                            onPressIn={() => handlePressIn(buttonScale)}
                            onPressOut={() => handlePressOut(buttonScale)}
                            activeOpacity={0.8}
                        >
                            <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
                                <Feather name="chevron-right" size={18} color={COLORS.primary} />
                            </Animated.View>
                        </TouchableOpacity>
                    </View>

                    {nearbyStatus === 'loading' ? (
                        <View style={styles.loadingNearby}>
                            <ActivityIndicator size="small" color={COLORS.primary} />
                            <Text style={styles.loadingNearbyText}>Finding routes near you...</Text>
                        </View>
                    ) : nearbyStatus !== 'ready' ? (
                        <View style={styles.emptyNearby} accessibilityRole="alert">
                            <Text style={styles.emptyNearbyText}>
                                {nearbyStatus === 'denied'
                                    ? 'Allow location access to see routes near you.'
                                    : "Couldn't load nearby routes."}
                            </Text>
                            <TouchableOpacity style={styles.retryButton} onPress={loadNearbyRoutes} accessibilityRole="button">
                                <Text style={styles.retryButtonText}>Try again</Text>
                            </TouchableOpacity>
                        </View>
                    ) : nearbyRoutes.length === 0 ? (
                        <View style={styles.emptyNearby}>
                            <Text style={styles.emptyNearbyText}>No routes within 2 km of you</Text>
                        </View>
                    ) : (
                        nearbyRoutes.map((route, index) => (
                            <Animated.View
                                key={route.id}
                                style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }, { scale: cardAnimations[index] || 1 }] }}
                            >
                                <TouchableOpacity
                                    accessibilityRole="button"
                                    accessibilityLabel={`Route ${route.code}, ${route.time} away`}
                                    accessibilityHint="Opens the routes map"
                                    style={styles.routeCard}
                                    onPress={navigateToRoutes}
                                    onPressIn={() => handleCardPressIn(index)}
                                    onPressOut={() => handleCardPressOut(index)}
                                    activeOpacity={0.9}
                                    delayPressIn={50}
                                >
                                    <View style={styles.routeBadge}>
                                        <Text style={styles.routeCode}>{route.code}</Text>
                                    </View>
                                    <View style={styles.routeInfo}>
                                        <Text style={styles.routeDistance}>{route.distance}</Text>
                                    </View>
                                </TouchableOpacity>
                            </Animated.View>
                        ))
                    )}
                </Animated.View>

                {/* Guest hint */}
                {isGuest && (
                    <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel="Sign up to save routes"
                            style={styles.guestSection}
                            onPress={() => router.push('/register')}
                            onPressIn={() => handlePressIn(buttonScale)}
                            onPressOut={() => handlePressOut(buttonScale)}
                            activeOpacity={0.8}
                        >
                            <Feather name="star" size={16} color={COLORS.primary} />
                            <Text style={styles.guestText}>Sign up to save routes</Text>
                            <Feather name="chevron-right" size={16} color={COLORS.primary} />
                        </TouchableOpacity>
                    </Animated.View>
                )}
                <View style={{ height: 40 }} />
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: COLORS.background,
    },
    scrollContent: {
        flexGrow: 1,
        paddingTop: Platform.OS === 'ios' ? 60 : 40,
        paddingBottom: 40,
    },
    headerSection: {
        paddingHorizontal: 20,
        paddingBottom: 24,
    },
    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
    },
    headerContent: {
        flex: 1,
    },
    accountButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(57, 160, 237, 0.1)',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 4,
    },
    logo: {
        fontSize: 32,
        fontWeight: '800',
        color: COLORS.text.primary,
        letterSpacing: -0.5,
        marginBottom: 4,
    },
    headerSubtitle: {
        fontSize: 16,
        color: COLORS.primary,
        fontWeight: '500',
    },
    searchContainer: {
        marginHorizontal: 20,
        marginBottom: 32,
    },
    searchInputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.surface,
        borderRadius: 20,
        paddingHorizontal: 16,
        paddingVertical: Platform.OS === 'ios' ? 16 : 12,
        borderWidth: 1,
        borderColor: 'rgba(57, 160, 237, 0.02)',
    },
    searchInput: {
        flex: 1,
        marginLeft: 12,
        fontSize: 16,
        color: COLORS.text.primary,
        padding: 0,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'flex-end',
    },
    modalContent: {
        backgroundColor: COLORS.surface,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        maxHeight: '70%',
        padding: 20,
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: '600',
        color: COLORS.text.primary,
    },
    poiItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border.light,
    },
    poiInfo: {
        marginLeft: 12,
        flex: 1,
    },
    poiName: {
        fontSize: 16,
        color: COLORS.text.primary,
        fontWeight: '500',
    },
    poiType: {
        fontSize: 14,
        color: COLORS.text.secondary,
        marginTop: 2,
    },
    section: {
        marginBottom: 32,
    },
    sectionHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 20,
        marginBottom: 16,
    },
    sectionTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    sectionTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: COLORS.text.primary,
    },
    routeBadge: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        backgroundColor: 'rgba(57, 160, 237, 0.1)',
        borderRadius: 8,
        minWidth: 44,
        alignItems: 'center',
    },
    routeCode: {
        fontSize: 14,
        fontWeight: '700',
        color: COLORS.primary,
    },
    routeCard: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(0, 0, 0, 0.05)',
    },
    routeInfo: {
        flex: 1,
        marginLeft: 16,
    },
    routeDistance: {
        fontSize: 14,
        color: COLORS.text.secondary,
    },
    loadingNearby: {
        paddingVertical: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loadingNearbyText: {
        marginTop: 8,
        fontSize: 14,
        color: COLORS.text.secondary,
    },
    emptyNearby: {
        paddingVertical: 20,
        alignItems: 'center',
    },
    emptyNearbyText: {
        fontSize: 14,
        color: COLORS.text.secondary,
    },
    retryButton: {
        marginTop: 12,
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderRadius: 12,
        backgroundColor: 'rgba(57, 160, 237, 0.1)',
    },
    retryButtonText: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.primary,
    },
    guestSection: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginHorizontal: 20,
        padding: 12,
        backgroundColor: 'rgba(57, 160, 237, 0.05)',
        borderRadius: 12,
        gap: 8,
    },
    guestText: {
        fontSize: 14,
        color: COLORS.primary,
        fontWeight: '500',
    },
});