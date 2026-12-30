import React, { useCallback, useState, useEffect, useRef, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    StatusBar,
    Platform,
    RefreshControl,
    Alert,
    ActivityIndicator,
    LayoutAnimation,
    PanResponder,
    Animated as RNAnimated,
} from 'react-native';
import MapView, { Polyline, Marker } from 'react-native-maps';
import { MaterialIcons, Feather } from '@expo/vector-icons';
import { router, useNavigation, useRoute } from 'expo-router';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DEFAULT_REGION, SCREEN_HEIGHT, MAX_ROUTES_SHOWN } from '../../components/passenger/constants';
import { Button, IconButton, Message, Notice, RouteBadge } from '../../components/ui';
import { COLORS, PLACE_COLORS, RADIUS, SHADOW, SPACE, TYPE } from '../../components/theme';
import { useRouteData } from '../../components/passenger/hooks/useRouteData';
import { isShortTrip, useTrip } from '../../components/passenger/hooks/useTrip';
import { findBestTrip, findPlaceName } from '../../components/passenger/directions';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';

// ---------- CUSTOM MAP STYLE ----------
const reducedMapStyle = [
    { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'administrative', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'road', elementType: 'labels', stylers: [{ visibility: 'on' }] }
];

// ---------- MAPBOX WALKING API ----------
const MAPBOX_ACCESS_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;

const fetchWalkingRoute = async (startLat, startLng, endLat, endLng) => {
    const url = `https://api.mapbox.com/directions/v5/mapbox/walking/${startLng},${startLat};${endLng},${endLat}?geometries=polyline&access_token=${MAPBOX_ACCESS_TOKEN}`;
    try {
        const response = await fetch(url);
        const json = await response.json();
        if (json.code !== 'Ok' || !json.routes?.length) {
            throw new Error(json.code || 'Unknown error');
        }
        const points = json.routes[0].geometry;
        return decodePolyline(points);
    } catch (err) {
        console.error('[fetchWalkingRoute] Error:', err);
        return null;
    }
};

const decodePolyline = (encoded) => {
    let points = [];
    let index = 0, len = encoded.length;
    let lat = 0, lng = 0;
    while (index < len) {
        let b, shift = 0, result = 0;
        do {
            b = encoded.charCodeAt(index++) - 63;
            result |= (b & 0x1f) << shift;
            shift += 5;
        } while (b >= 0x20);
        let dlat = (result & 1) ? ~(result >> 1) : (result >> 1);
        lat += dlat;
        shift = 0;
        result = 0;
        do {
            b = encoded.charCodeAt(index++) - 63;
            result |= (b & 0x1f) << shift;
            shift += 5;
        } while (b >= 0x20);
        let dlng = (result & 1) ? ~(result >> 1) : (result >> 1);
        lng += dlng;
        points.push({ latitude: lat * 1e-5, longitude: lng * 1e-5 });
    }
    return points;
};

// ---------- SUB-COMPONENTS ----------
const LoadingScreen = React.memo(() => (
    <View style={styles.loadingContainer}>
        <View style={styles.loadingContent}>
            <MaterialIcons name="directions-bus" size={48} color={COLORS.primary} />
            <Text style={styles.loadingTitle}>Loading jeepney routes</Text>
        </View>
    </View>
));

const OfflineIndicator = React.memo(({ isOffline, top }) => {
    if (!isOffline) return null;
    return (
        <View style={[styles.offlineIndicator, { top }]}>
            <Feather name="wifi-off" size={14} color={COLORS.text.onPrimary} />
            <Text style={styles.offlineText}>Offline</Text>
        </View>
    );
});

const ROUTE_SOURCES = { community: 'Community', field: 'Field mapped' };

const RouteCard = React.memo(({ route, isActive, onPress }) => {
    const name = route.region || 'Jeepney route';
    const time = route.estimatedTime ? `Est. ${route.estimatedTime} end to end` : 'Travel time unavailable';
    const source = ROUTE_SOURCES[route.originType];

    return (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Route ${route.code}, ${name}, ${time}`} accessibilityHint="Shows this route on the map" accessibilityState={{ selected: isActive }} style={[styles.routeCard, isActive && styles.routeCardActive]} onPress={onPress} activeOpacity={0.7}>
            <RouteBadge code={route.code} />
            <View style={styles.flex}>
                <Text style={styles.rowTitle}>{name}</Text>
                <Text style={styles.rowText}>{time}</Text>
            </View>
            {source && <Text style={styles.routeSource}>{source}</Text>}
        </TouchableOpacity>
    );
});

const PLACE_ICONS = { terminal: 'directions-bus', stop: 'stop', hub: 'hub' };

const MapRoutes = React.memo(({
                                  routes,
                                  activeRoute,
                                  directionsSegments,
                                  pois,
                                  mapRef,
                                  region,
                                  userLocation,
                                  selectedLocation,
                                  walkingPaths,
                                  hideRoutes = false,
                                  markerOpacity,
                                  hidePois = false,
                                  onRegionChangeComplete
                              }) => {

    const routeLines = useMemo(() => {
        const polylines = [];

        const routesToShow = hideRoutes && directionsSegments
            ? routes.filter(r => directionsSegments.some(ds => ds.routeId === r.id))
            : routes;

        routesToShow.forEach(route => {
            if (!route.normalizedPoints || route.normalizedPoints.length < 2) return;

            let coordinatesToDraw = route.normalizedPoints;
            if (hideRoutes && directionsSegments) {
                const segment = directionsSegments.find(ds => ds.routeId === route.id);
                if (segment && segment.startIndex >= 0 && segment.endIndex < route.normalizedPoints.length && segment.startIndex < segment.endIndex) {
                    coordinatesToDraw = route.normalizedPoints.slice(segment.startIndex, segment.endIndex + 1);
                }
            }

            const routeColor = route.route_color || COLORS.primary;
            const isActive = activeRoute === route.id || (hideRoutes && directionsSegments?.some(ds => ds.routeId === route.id));

            if (isActive) {
                polylines.push(
                    <Polyline
                        key={`glow-${route.id}`}
                        coordinates={coordinatesToDraw}
                        strokeColor={routeColor}
                        strokeWidth={10}
                        strokeOpacity={0.3}
                        lineCap="round"
                        lineJoin="round"
                        zIndex={5}
                    />
                );
            }

            polylines.push(
                <Polyline
                    key={`main-${route.id}`}
                    coordinates={coordinatesToDraw}
                    strokeColor={routeColor}
                    strokeWidth={isActive ? 6 : 4}
                    strokeOpacity={isActive ? 1 : 0.9}
                    lineCap="round"
                    lineJoin="round"
                    zIndex={isActive ? 6 : 4}
                />
            );
        });

        return polylines;
    }, [routes, activeRoute, directionsSegments, hideRoutes]);

    const poiMarkers = useMemo(() => {
        if (hidePois || !pois?.length) return null;
        return pois.map(poi => {
            if (!poi.coordinate) return null;
            const iconName = PLACE_ICONS[poi.type] || 'place';
            const backgroundColor = PLACE_COLORS[poi.type] || COLORS.primary;
            return (
                <Marker key={`poi-${poi.id}`} coordinate={poi.coordinate} anchor={{ x: 0.5, y: 0.5 }}>
                    <RNAnimated.View style={[styles.poiMarker, { backgroundColor, opacity: markerOpacity }]}>
                        <MaterialIcons name={iconName} size={16} color={COLORS.text.onPrimary} />
                    </RNAnimated.View>
                </Marker>
            );
        });
    }, [pois, hidePois, markerOpacity]);

    const walkingCircles = useMemo(() => {
        if (!walkingPaths?.length) return null;
        const circles = [];
        walkingPaths.forEach((path, pathIdx) => {
            if (!path || path.length < 2) return;
            const targetCount = 30;
            const interval = Math.max(1, Math.floor(path.length / targetCount));
            for (let i = 0; i < path.length; i += interval) {
                circles.push(
                    <Marker key={`walk-${pathIdx}-${i}`} coordinate={path[i]} anchor={{ x: 0.5, y: 0.5 }} zIndex={20}>
                        <View style={styles.walkingCircle} />
                    </Marker>
                );
            }
            circles.push(
                <Marker key={`walk-${pathIdx}-last`} coordinate={path[path.length - 1]} anchor={{ x: 0.5, y: 0.5 }} zIndex={20}>
                    <View style={styles.walkingCircle} />
                </Marker>
            );
        });
        return circles;
    }, [walkingPaths]);

    const mapProps = Platform.select({
        ios: { userInterfaceStyle: 'light' },
        android: {},
        default: {},
    });

    return (
        <MapView
            ref={mapRef}
            style={styles.map}
            {...mapProps}
            showsUserLocation
            showsMyLocationButton={false}
            showsCompass
            showsScale
            showsTraffic={false}
            showsBuildings={false}
            showsPointsOfInterest={false}
            showsIndoors={false}
            region={region}
            mapPadding={{ top: 20, right: 20, bottom: 0.2 * SCREEN_HEIGHT, left: 20 }}
            minZoomLevel={10}
            maxZoomLevel={18}
            rotateEnabled={false}
            customMapStyle={reducedMapStyle}
            onRegionChangeComplete={onRegionChangeComplete}
        >
            {routeLines}
            {walkingPaths && walkingPaths.length > 0 && walkingPaths.map((path, idx) => {
                if (!path || path.length < 2) return null;
                return (
                    <Polyline
                        key={`walk-poly-${idx}`}
                        coordinates={path}
                        strokeColor={COLORS.primary}
                        strokeWidth={4}
                        strokeOpacity={0.8}
                        lineCap="round"
                        lineJoin="round"
                        zIndex={7}
                        lineDashPattern={[5, 5]}
                    />
                );
            })}
            {poiMarkers}
            {userLocation && (
                <Marker coordinate={userLocation} anchor={{ x: 0.5, y: 0.5 }} zIndex={15}>
                    <RNAnimated.View style={[styles.userLocationMarker, { opacity: markerOpacity }]}>
                        <View style={styles.userLocationInner} />
                    </RNAnimated.View>
                </Marker>
            )}
            {selectedLocation && (
                <Marker coordinate={selectedLocation} anchor={{ x: 0.5, y: 0.5 }} zIndex={15}>
                    <RNAnimated.View style={[styles.poiMarker, { backgroundColor: COLORS.error, opacity: markerOpacity }]}>
                        <MaterialIcons name="place" size={16} color={COLORS.text.onPrimary} />
                    </RNAnimated.View>
                </Marker>
            )}
            {walkingCircles}
        </MapView>
    );
});

const DirectionsHeader = React.memo(({ top, onBack, startText, endText, onGo, isLoading, canGo }) => (
    <View style={[styles.directionsHeader, { top }]}>
        <IconButton icon="arrow-left" label="Close directions" floating onPress={onBack} />
        <View style={styles.directionsCard}>
            <View style={styles.flex}>
                <View style={styles.location}>
                    <MaterialIcons name="my-location" size={16} color={COLORS.primary} />
                    <Text style={styles.locationText} numberOfLines={1}>{startText || 'Current location'}</Text>
                </View>
                <View style={styles.location}>
                    <MaterialIcons name="place" size={16} color={COLORS.error} />
                    <Text style={styles.locationText} numberOfLines={1}>{endText || 'Destination'}</Text>
                </View>
            </View>
            <Button label="Go" onPress={onGo} busy={isLoading} disabled={!canGo} style={styles.goButton} />
        </View>
    </View>
));

const TripHeader = React.memo(({ top, trip, backIcon, backLabel, onBack, onFinish, onCancel, busy }) => (
    <View style={[styles.directionsHeader, { top }]}>
        <IconButton icon={backIcon} label={backLabel} floating onPress={onBack} />
        <View style={[styles.directionsCard, styles.tripCard]}>
            <View>
                <Text style={styles.rowTitle} numberOfLines={1}>Trip to {trip.destination_name}</Text>
                <Text style={styles.rowText}>
                    Started at {new Date(trip.started_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </Text>
            </View>
            <View style={styles.tripActions}>
                <Button label="Cancel" accessibilityLabel="Cancel trip" variant="secondary" onPress={onCancel} disabled={busy} style={styles.tripButton} />
                <Button label="Finish trip" onPress={onFinish} busy={busy} style={styles.tripButton} />
            </View>
        </View>
    </View>
));

const DirectionStep = React.memo(({ step, index, isLast }) => {
    const distance = step.cost;
    const walkDuration = Math.round(distance / 80);
    const rideDuration = Math.round(step.cost / 250);

    let icon, backgroundColor;
    if (step.type === 'walk') {
        icon = <MaterialIcons name="directions-walk" size={20} color={COLORS.primary} />;
        backgroundColor = COLORS.primarySoft;
    } else if (step.type === 'ride') {
        icon = <MaterialIcons name="directions-bus" size={20} color={COLORS.text.onPrimary} />;
        backgroundColor = COLORS.primary;
    } else {
        icon = <MaterialIcons name="place" size={20} color={COLORS.text.onPrimary} />;
        backgroundColor = COLORS.success;
    }

    return (
        <View style={styles.stepContainer}>
            {!isLast && <View style={styles.timelineLine} />}
            <View style={styles.stepRow}>
                <View style={[styles.stepIconContainer, { backgroundColor }]}>{icon}</View>
                <View style={styles.stepContent}>
                    <View style={styles.stepHeader}>
                        <Text style={styles.rowTitle}>{step.description}</Text>
                        {step.type !== 'alight' && (
                            <Text style={styles.stepDuration}>
                                {step.type === 'walk' ? walkDuration : rideDuration} min
                            </Text>
                        )}
                    </View>
                    <View style={styles.stepDetails}>
                        {step.type === 'walk' && (
                            <View style={styles.stepDetailItem}>
                                <Feather name="map-pin" size={14} color={COLORS.iconMuted} />
                                <Text style={styles.stepDetailText}>{Math.round(distance)} m</Text>
                            </View>
                        )}
                        {step.type === 'ride' && step.routeCode && (
                            <View style={styles.stepDetailItem}>
                                <MaterialIcons name="directions-bus" size={14} color={COLORS.iconMuted} />
                                <Text style={styles.stepDetailText}>{step.routeCode}</Text>
                            </View>
                        )}
                        {step.type === 'alight' && step.stopName && (
                            <View style={styles.stepDetailItem}>
                                <MaterialIcons name="location-on" size={14} color={COLORS.iconMuted} />
                                <Text style={styles.stepDetailText}>{step.stopName}</Text>
                            </View>
                        )}
                    </View>
                </View>
            </View>
        </View>
    );
});

// ---------- MAIN COMPONENT ----------
export default function PassengerRoutes() {
    const navigation = useNavigation();
    const route = useRoute();
    const {
        state,
        isOffline,
        mapRef,
        focusOnRoute,
        centerOnUser,
        onRefresh,
        loadRoutes,
    } = useRouteData();

    const { session } = useAuth();
    const { trip, busy: tripBusy, startTrip, finishTrip, cancelTrip } = useTrip(session);
    const [mode, setMode] = useState('routes');
    const [startText, setStartText] = useState('');
    const [endText, setEndText] = useState('');
    const [walkingPaths, setWalkingPaths] = useState([]);
    const [steps, setSteps] = useState([]);
    const [directionsLoading, setDirectionsLoading] = useState(false);
    const [selectedLocation, setSelectedLocation] = useState(null);
    const [userLocationCoords, setUserLocationCoords] = useState(null);
    const [noRouteFound, setNoRouteFound] = useState(false);
    const [pendingDestinationId, setPendingDestinationId] = useState(null);
    const [pendingRouteId, setPendingRouteId] = useState(null);
    const insets = useSafeAreaInsets();
    const floatingTop = insets.top + SPACE.md;
    const [directionsSegments, setDirectionsSegments] = useState([]);

    const [markerOpacity] = useState(new RNAnimated.Value(1));
    const prevSelectedLocationRef = useRef(null);
    const poisRef = useRef(state.pois);
    poisRef.current = state.pois;
    const params = useMemo(() => route.params || {}, [route.params]);

    // ---------- Bottom Sheet with Offset‑Based Dragging ----------
    const HEADER_HEIGHT = 60;
    const EXTRA_VISIBLE = 30;
    const MAX_SHEET_VISIBLE = 0.7 * SCREEN_HEIGHT;
    const SHEET_HEIGHT = MAX_SHEET_VISIBLE;

    const MINIMAL_SNAP = SHEET_HEIGHT - HEADER_HEIGHT - EXTRA_VISIBLE;
    const MODERATE_SNAP = SHEET_HEIGHT * 0.4;
    const EXPANDED_SNAP = 0;

    const snapPoints = [MINIMAL_SNAP, MODERATE_SNAP, EXPANDED_SNAP];
    const [snapIndex, setSnapIndex] = useState(1);

    const translateY = useRef(new RNAnimated.Value(snapPoints[snapIndex])).current;
    const offsetY = useRef(0);

    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: (evt, gestureState) => {
                if (snapIndex === 2) {
                    const sheetTop = SCREEN_HEIGHT - SHEET_HEIGHT + translateY._value;
                    const localY = gestureState.y0 - sheetTop;
                    return localY < HEADER_HEIGHT;
                }
                return true;
            },
            onMoveShouldSetPanResponder: (evt, gestureState) => {
                return Math.abs(gestureState.dy) > 2;
            },
            onPanResponderGrant: () => {
                offsetY.current = translateY._value;
            },
            onPanResponderMove: (evt, gestureState) => {
                let newY = offsetY.current + gestureState.dy;
                newY = Math.min(MAX_SHEET_VISIBLE, Math.max(0, newY));
                translateY.setValue(newY);
            },
            onPanResponderRelease: (evt, gestureState) => {
                const currentY = translateY._value;
                let targetIndex = 0;
                let minDiff = Math.abs(currentY - snapPoints[0]);
                for (let i = 1; i < snapPoints.length; i++) {
                    const diff = Math.abs(currentY - snapPoints[i]);
                    if (diff < minDiff) {
                        minDiff = diff;
                        targetIndex = i;
                    }
                }
                setSnapIndex(targetIndex);
                RNAnimated.spring(translateY, {
                    toValue: snapPoints[targetIndex],
                    useNativeDriver: true,
                    damping: 20,
                    stiffness: 200,
                }).start();
            },
        })
    ).current;

    const toggleSheet = () => {
        const nextIndex = (snapIndex + 1) % snapPoints.length;
        setSnapIndex(nextIndex);
        RNAnimated.spring(translateY, {
            toValue: snapPoints[nextIndex],
            useNativeDriver: true,
            damping: 20,
            stiffness: 200,
        }).start();
    };
    // ---------- End Bottom Sheet ----------

    const updateMarkerOpacity = useCallback((region) => {
        const zoomLevel = Math.log2(360 / region.latitudeDelta);
        const opacity = zoomLevel < 11 ? 0 : Math.min(1, (zoomLevel - 11) / 4);
        RNAnimated.timing(markerOpacity, { toValue: opacity, duration: 200, useNativeDriver: true }).start();
    }, [markerOpacity]);

    useEffect(() => {
        if (params.zoomToLat && params.zoomToLng) {
            const location = {
                latitude: parseFloat(params.zoomToLat),
                longitude: parseFloat(params.zoomToLng),
                name: params.zoomToName,
                id: params.zoomToId,
            };
            setSelectedLocation(location);
            prevSelectedLocationRef.current = location;
            mapRef.current?.animateToRegion({ ...location, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 1000);
        }
        if (params.destinationPoiId) {
            setPendingDestinationId(params.destinationPoiId);
        }
        if (params.routeId) {
            setPendingRouteId(params.routeId);
        }
    }, [params]);

    // A route tapped on the home screen
    useEffect(() => {
        if (!pendingRouteId || state.loading || state.routes.length === 0) return;
        const wanted = state.routes.find(r => r.id === pendingRouteId);
        if (wanted) {
            setMode('routes');
            focusOnRoute(wanted);
        }
        setPendingRouteId(null);
    }, [pendingRouteId, state.loading, state.routes, focusOnRoute]);

    useEffect(() => {
        if (pendingDestinationId && !state.loading && state.routes.length > 0) {
            fetchJeepneyDirections(pendingDestinationId);
            setPendingDestinationId(null);
        }
    }, [pendingDestinationId, state.loading, state.routes]);

    const fetchJeepneyDirections = useCallback(async (poiId) => {
        setDirectionsLoading(true);
        setWalkingPaths([]);
        setSteps([]);
        setNoRouteFound(false);
        setDirectionsSegments([]);

        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                Alert.alert('Permission denied', 'Location required for directions.');
                setDirectionsLoading(false);
                return;
            }
            const loc = await Location.getCurrentPositionAsync({});
            const userCoord = {
                latitude: loc.coords.latitude,
                longitude: loc.coords.longitude,
            };
            setUserLocationCoords(userCoord);

            const { data: poiData, error } = await supabase
                .from('points_of_interest')
                .select('geometry, name')
                .eq('id', poiId)
                .single();
            if (error || !poiData) {
                Alert.alert('Error', 'Destination not found.');
                setDirectionsLoading(false);
                return;
            }
            const destCoord = {
                latitude: poiData.geometry.coordinates[1],
                longitude: poiData.geometry.coordinates[0],
            };
            const destName = poiData.name || 'Destination';
            setSelectedLocation({ ...destCoord, name: destName });
            setEndText(destName);
            setStartText('Current location');

            const trip = findBestTrip(state.routes, userCoord, destCoord);

            if (trip?.type === 'single') {
                const bestSingle = trip;
                const { boardingStop, alightingStop, userStopIndex, destStopIndex, walkToDist, walkFromDist, rideDist } = bestSingle;

                const walkTo = await fetchWalkingRoute(
                    userCoord.latitude, userCoord.longitude,
                    boardingStop.latitude, boardingStop.longitude
                ) || [
                    { latitude: userCoord.latitude, longitude: userCoord.longitude },
                    { latitude: boardingStop.latitude, longitude: boardingStop.longitude },
                ];

                const walkFrom = await fetchWalkingRoute(
                    alightingStop.latitude, alightingStop.longitude,
                    destCoord.latitude, destCoord.longitude
                ) || [
                    { latitude: alightingStop.latitude, longitude: alightingStop.longitude },
                    { latitude: destCoord.latitude, longitude: destCoord.longitude },
                ];

                const routeCode = bestSingle.route.code;
                const boardAt = findPlaceName(boardingStop, poisRef.current);
                const alightAt = findPlaceName(alightingStop, poisRef.current);
                const steps = [
                    { type: 'walk', cost: walkToDist, description: `Walk to ${boardAt || `the ${routeCode} route`}` },
                    { type: 'ride', routeCode, cost: rideDist, description: `Ride ${routeCode}` },
                    { type: 'alight', description: `Get off at ${alightAt || `the closest point to ${destName}`}`, stopName: alightAt },
                    { type: 'walk', cost: walkFromDist, description: `Walk to ${destName}` },
                ];

                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setWalkingPaths([walkTo, walkFrom]);
                setSteps(steps);
                setDirectionsSegments([{ routeId: bestSingle.route.id, startIndex: userStopIndex, endIndex: destStopIndex }]);
                setMode('directions');
                setNoRouteFound(false);
                setDirectionsLoading(false);

                const allPoints = [...walkTo, ...walkFrom];
                mapRef.current?.fitToCoordinates(allPoints, { edgePadding: { top: 50, right: 50, bottom: 200, left: 50 }, animated: true });
                return;
            }

            if (trip?.type === 'transfer') {
                const bestTransfer = trip;
                const walk1 = await fetchWalkingRoute(
                    userCoord.latitude, userCoord.longitude,
                    bestTransfer.boardStop.latitude, bestTransfer.boardStop.longitude
                ) || [
                    { latitude: userCoord.latitude, longitude: userCoord.longitude },
                    { latitude: bestTransfer.boardStop.latitude, longitude: bestTransfer.boardStop.longitude },
                ];

                const walkTransfer = await fetchWalkingRoute(
                    bestTransfer.transferStopA.latitude, bestTransfer.transferStopA.longitude,
                    bestTransfer.transferStopB.latitude, bestTransfer.transferStopB.longitude
                ) || [
                    { latitude: bestTransfer.transferStopA.latitude, longitude: bestTransfer.transferStopA.longitude },
                    { latitude: bestTransfer.transferStopB.latitude, longitude: bestTransfer.transferStopB.longitude },
                ];

                const walk2 = await fetchWalkingRoute(
                    bestTransfer.transferStopB.latitude, bestTransfer.transferStopB.longitude,
                    destCoord.latitude, destCoord.longitude
                ) || [
                    { latitude: bestTransfer.transferStopB.latitude, longitude: bestTransfer.transferStopB.longitude },
                    { latitude: destCoord.latitude, longitude: destCoord.longitude },
                ];

                const boardAt = findPlaceName(bestTransfer.boardStop, poisRef.current);
                const steps = [
                    { type: 'walk', cost: bestTransfer.walk1Dist, description: `Walk to ${boardAt || `the ${bestTransfer.routeA.code} route`}` },
                    { type: 'ride', routeCode: bestTransfer.routeA.code, cost: bestTransfer.ride1Dist, description: `Ride ${bestTransfer.routeA.code}` },
                    { type: 'walk', cost: bestTransfer.walkTransferDist, description: `Get off and walk to the ${bestTransfer.routeB.code} route` },
                    { type: 'ride', routeCode: bestTransfer.routeB.code, cost: bestTransfer.ride2Dist, description: `Ride ${bestTransfer.routeB.code}` },
                    { type: 'walk', cost: bestTransfer.walk2Dist, description: `Walk to ${destName}` },
                ];

                const segments = [
                    { routeId: bestTransfer.routeA.id, startIndex: bestTransfer.boardIndex, endIndex: bestTransfer.transferIndexA },
                    { routeId: bestTransfer.routeB.id, startIndex: bestTransfer.transferIndexB, endIndex: bestTransfer.destIndex },
                ];

                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setWalkingPaths([walk1, walkTransfer, walk2]);
                setSteps(steps);
                setDirectionsSegments(segments);
                setMode('directions');
                setNoRouteFound(false);
                setDirectionsLoading(false);

                const allPoints = [...walk1, ...walkTransfer, ...walk2];
                mapRef.current?.fitToCoordinates(allPoints, { edgePadding: { top: 50, right: 50, bottom: 200, left: 50 }, animated: true });
                return;
            }

            // The "no route" message is part of the directions view
            setMode('directions');
            setNoRouteFound(true);
            setDirectionsLoading(false);
        } catch (err) {
            console.error('[fetchJeepneyDirections] Unhandled error:', err);
            Alert.alert('Error', 'Failed to calculate jeepney route.');
            setDirectionsLoading(false);
        }
    }, [state.routes, mapRef]);

    const exitDirectionsMode = useCallback(() => {
        setMode('routes');
        setStartText('');
        setEndText('');
        setWalkingPaths([]);
        setSteps([]);
        setSelectedLocation(null);
        setUserLocationCoords(null);
        setNoRouteFound(false);
        setDirectionsSegments([]);
        prevSelectedLocationRef.current = null;
    }, []);

    // ---------- Trips ----------
    const beginTrip = useCallback(async () => {
        try {
            await startTrip(endText, directionsSegments.map(segment => segment.routeId));
        } catch (err) {
            console.error('Could not start the trip:', err);
            Alert.alert("Couldn't start the trip", 'Check your connection and try again.');
        }
    }, [startTrip, endText, directionsSegments]);

    const handleGo = useCallback(() => {
        if (!session) {
            Alert.alert('Sign in to start a trip', 'Finished trips add points to your account.', [
                { text: 'Not now', style: 'cancel' },
                { text: 'Sign in', onPress: () => router.push('/login') },
            ]);
        } else if (trip) {
            Alert.alert('Start a new trip?', `Your trip to ${trip.destination_name} is still open. It will be cancelled and earn no points.`, [
                { text: 'Keep it', style: 'cancel' },
                { text: 'Start new trip', onPress: beginTrip },
            ]);
        } else {
            beginTrip();
        }
    }, [session, trip, beginTrip]);

    const endTrip = useCallback(async (finish) => {
        try {
            const finished = await (finish ? finishTrip() : cancelTrip());
            exitDirectionsMode();
            if (!finish) return;
            Alert.alert(
                'Trip finished',
                finished.points_awarded > 0
                    ? `You earned ${finished.points_awarded} points.${session?.user?.email ? '' : ' Create an account to keep them.'}`
                    : 'This trip did not earn points.'
            );
        } catch (err) {
            console.error('Could not end the trip:', err);
            Alert.alert("Couldn't end the trip", 'Your trip is still open. Check your connection and try again.');
        }
    }, [finishTrip, cancelTrip, exitDirectionsMode, session]);

    const handleFinishTrip = useCallback(() => {
        if (!isShortTrip(trip)) {
            endTrip(true);
            return;
        }
        Alert.alert('Finish already?', 'Trips shorter than 3 minutes do not earn points.', [
            { text: 'Keep going', style: 'cancel' },
            { text: 'Finish anyway', onPress: () => endTrip(true) },
        ]);
    }, [trip, endTrip]);

    const handleCancelTrip = useCallback(() => {
        Alert.alert('Cancel this trip?', 'It will not earn points.', [
            { text: 'Keep going', style: 'cancel' },
            { text: 'Cancel trip', style: 'destructive', onPress: () => endTrip(false) },
        ]);
    }, [endTrip]);

    const handleRetryConnection = useCallback(() => loadRoutes(true), [loadRoutes]);
    const goHome = useCallback(() => {
        if (mode === 'directions') exitDirectionsMode();
        else navigation.canGoBack() ? navigation.goBack() : router.replace('/home.passenger');
    }, [mode, exitDirectionsMode, navigation]);

    const memoizedRegion = useMemo(() => state.mapRegion || DEFAULT_REGION, [state.mapRegion]);
    // Most used first. Directions pick from the full list, so they can draw any route.
    const shownRoutes = useMemo(() => {
        const top = state.routes.slice(0, MAX_ROUTES_SHOWN);
        const active = state.routes.find(r => r.id === state.activeRoute);
        return active && !top.includes(active) ? [active, ...top] : top;
    }, [state.routes, state.activeRoute]);
    const shouldHideRoutes = useMemo(() => walkingPaths.length > 0, [walkingPaths]);

    // Directions to somewhere else keep their own header, with its Go button
    const showTrip = trip && (mode !== 'directions' || endText === trip.destination_name);

    if (state.loading) return <LoadingScreen />;

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" />
            {showTrip ? (
                <TripHeader
                    top={floatingTop}
                    trip={trip}
                    backIcon={mode === 'directions' ? 'arrow-left' : 'home'}
                    backLabel={mode === 'directions' ? 'Close directions' : 'Go to home'}
                    onBack={goHome}
                    onFinish={handleFinishTrip}
                    onCancel={handleCancelTrip}
                    busy={tripBusy}
                />
            ) : mode === 'directions' ? (
                <DirectionsHeader top={floatingTop} onBack={exitDirectionsMode} startText={startText} endText={endText}
                                  onGo={handleGo} isLoading={directionsLoading || tripBusy} canGo={directionsSegments.length > 0} />
            ) : (
                <>
                    <IconButton icon="home" label="Go to home" floating onPress={goHome} style={[styles.homeButton, { top: floatingTop }]} />
                    <OfflineIndicator isOffline={isOffline} top={floatingTop} />
                </>
            )}

            <MapRoutes
                routes={shouldHideRoutes ? state.routes : shownRoutes}
                pois={state.pois}
                activeRoute={state.activeRoute}
                directionsSegments={directionsSegments}
                mapRef={mapRef}
                region={memoizedRegion}
                userLocation={userLocationCoords || state.userLocation}
                selectedLocation={selectedLocation}
                walkingPaths={walkingPaths}
                hideRoutes={shouldHideRoutes}
                markerOpacity={markerOpacity}
                hidePois={mode === 'directions'}
                onRegionChangeComplete={updateMarkerOpacity}
            />

            {directionsLoading && (
                <View style={styles.loadingOverlay}>
                    <ActivityIndicator size="large" color={COLORS.primary} />
                </View>
            )}

            <RNAnimated.View
                style={[styles.bottomSheet, { height: SHEET_HEIGHT, transform: [{ translateY }] }]}
                {...panResponder.panHandlers}
            >
                <View style={styles.sheetToggle}>
                    <View style={styles.toggleContent}>
                        <IconButton
                            icon={snapIndex === 2 ? 'chevron-down' : 'chevron-up'}
                            label={snapIndex === 2 ? 'Collapse route list' : 'Expand route list'}
                            expanded={snapIndex === 2}
                            onPress={toggleSheet}
                        />
                        <View style={styles.headerButtons}>
                            {mode === 'routes' && !isOffline && state.routes.length > 0 && (
                                <IconButton icon="refresh-cw" label="Refresh routes" onPress={onRefresh} disabled={state.refreshing} busy={state.refreshing} />
                            )}
                            <IconButton icon="navigation" label="Center map on my location" onPress={centerOnUser} disabled={!state.userLocation} />
                        </View>
                    </View>
                </View>

                <View style={styles.sheetContent}>
                    <ScrollView
                        style={styles.routesList}
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={styles.routesListContent}
                        scrollEventThrottle={16}
                        scrollEnabled={snapIndex === 2}
                        refreshControl={mode === 'routes' && !isOffline ? (
                            <RefreshControl refreshing={state.refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} tintColor={COLORS.primary} />
                        ) : undefined}
                    >
                        {mode === 'routes' ? (
                            state.routes.length === 0 ? (
                                state.loadError ? (
                                    <Message
                                        error
                                        icon={isOffline ? 'wifi-off' : 'alert-circle'}
                                        title="Couldn't load routes"
                                        text={isOffline ? "You're offline. Reconnect, then try again." : 'Something went wrong. Please try again.'}
                                        action="Try again"
                                        onAction={handleRetryConnection}
                                    />
                                ) : (
                                    <Message
                                        icon={isOffline ? 'wifi-off' : 'map'}
                                        title={isOffline ? "You're offline" : 'No routes yet'}
                                        text={isOffline ? 'Reconnect to load routes.' : 'Routes will appear here once they are added.'}
                                        action={isOffline ? 'Try again' : 'Refresh'}
                                        onAction={handleRetryConnection}
                                    />
                                )
                            ) : (
                                <View>
                                    {state.loadError && (
                                        <View style={styles.notice}>
                                            <Notice text="Couldn't refresh. Showing routes loaded earlier." action="Try again" onAction={onRefresh} />
                                        </View>
                                    )}
                                    {shownRoutes.map(route => (
                                        <RouteCard key={route.id} route={route} isActive={state.activeRoute === route.id} onPress={() => focusOnRoute(route)} />
                                    ))}
                                </View>
                            )
                        ) : (
                            steps.length === 0 ? (
                                <Message
                                    icon="map"
                                    title={directionsLoading ? 'Finding a route...' : (noRouteFound ? 'No jeepney route found' : 'No route yet')}
                                    text={directionsLoading ? undefined : (noRouteFound ? 'No mapped route connects these two places yet.' : 'Select a destination.')}
                                />
                            ) : (
                                <View style={styles.stepsContainer}>
                                    {steps.map((step, idx) => (
                                        <DirectionStep key={idx} step={step} index={idx} isLast={idx === steps.length - 1} />
                                    ))}
                                </View>
                            )
                        )}
                    </ScrollView>
                </View>
            </RNAnimated.View>
        </View>
    );
}

// ---------- STYLES ----------
const styles = StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: COLORS.background },
    map: { flex: 1 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
    loadingContent: { alignItems: 'center', gap: SPACE.lg },
    loadingTitle: { ...TYPE.heading, color: COLORS.text.primary },
    loadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(255, 255, 255, 0.7)', justifyContent: 'center', alignItems: 'center', zIndex: 200 },

    // Floating over the map
    homeButton: { position: 'absolute', left: SPACE.xl, zIndex: 100 },
    offlineIndicator: {
        position: 'absolute',
        right: SPACE.xl,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACE.sm,
        paddingHorizontal: SPACE.lg,
        borderRadius: RADIUS.full,
        backgroundColor: COLORS.error,
        zIndex: 101,
        ...SHADOW,
    },
    offlineText: { ...TYPE.label, color: COLORS.text.onPrimary },
    directionsHeader: { position: 'absolute', left: SPACE.xl, right: SPACE.xl, flexDirection: 'row', alignItems: 'center', gap: SPACE.md, zIndex: 100 },
    directionsCard: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACE.md, padding: SPACE.md, borderRadius: RADIUS.lg, backgroundColor: COLORS.background, ...SHADOW },
    location: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, paddingVertical: 2 },
    locationText: { flex: 1, ...TYPE.small, color: COLORS.text.primary },
    goButton: { minHeight: 44 },
    tripCard: { flexDirection: 'column', alignItems: 'stretch' },
    tripActions: { flexDirection: 'row', gap: SPACE.sm },
    tripButton: { flex: 1, minHeight: 44, paddingHorizontal: SPACE.sm },

    // Map markers
    userLocationMarker: { width: 20, height: 20, borderRadius: RADIUS.full, borderWidth: 2, borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft, justifyContent: 'center', alignItems: 'center' },
    userLocationInner: { width: 10, height: 10, borderRadius: RADIUS.full, backgroundColor: COLORS.primary },
    poiMarker: { width: 32, height: 32, borderRadius: RADIUS.full, borderWidth: 2, borderColor: COLORS.background, justifyContent: 'center', alignItems: 'center', ...SHADOW },
    walkingCircle: { width: 10, height: 10, borderRadius: RADIUS.full, borderWidth: 2, borderColor: COLORS.primary, backgroundColor: COLORS.background },

    // Bottom sheet
    bottomSheet: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: COLORS.background,
        borderTopLeftRadius: RADIUS.sheet,
        borderTopRightRadius: RADIUS.sheet,
        zIndex: 95,
        overflow: 'hidden',
        ...SHADOW,
    },
    sheetToggle: { paddingVertical: SPACE.md, paddingHorizontal: SPACE.xl, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    toggleContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headerButtons: { flexDirection: 'row', gap: SPACE.md },
    sheetContent: { flex: 1 },
    routesList: { flex: 1 },
    routesListContent: { paddingBottom: SPACE.xxl },
    notice: { padding: SPACE.lg },

    // Rows
    routeCard: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, paddingHorizontal: SPACE.xl, paddingVertical: SPACE.lg, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    routeCardActive: { backgroundColor: COLORS.primarySoft },
    routeSource: { ...TYPE.caption, color: COLORS.text.secondary },
    rowTitle: { ...TYPE.bodyStrong, color: COLORS.text.primary, flexShrink: 1 },
    rowText: { ...TYPE.small, color: COLORS.text.secondary, marginTop: 2 },

    // Direction steps
    stepsContainer: { padding: SPACE.xl },
    stepContainer: { position: 'relative', marginBottom: SPACE.lg },
    timelineLine: { position: 'absolute', left: 19, top: 40, bottom: -SPACE.lg, width: 2, backgroundColor: COLORS.border },
    stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACE.md },
    stepIconContainer: { width: 40, height: 40, borderRadius: RADIUS.full, justifyContent: 'center', alignItems: 'center' },
    stepContent: { flex: 1, paddingBottom: SPACE.sm },
    stepHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: SPACE.md, marginBottom: SPACE.xs },
    stepDuration: { ...TYPE.label, color: COLORS.primary },
    stepDetails: { flexDirection: 'row', gap: SPACE.md },
    stepDetailItem: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs },
    stepDetailText: { ...TYPE.small, color: COLORS.text.secondary },
});
