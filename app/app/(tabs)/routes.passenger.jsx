import React, { useCallback, useState, useEffect, useRef, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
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
import { router, useRoute } from 'expo-router';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DEFAULT_REGION, SCREEN_HEIGHT, MAX_ROUTES_SHOWN } from '../../components/passenger/constants';
import { Button, Card, CardRow, HeaderBack, IconButton, IconTile, Message, Notice, ScreenStatusBar } from '../../components/ui';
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

const RouteCard = React.memo(({ route, isActive, onPress, last }) => {
    const time = route.estimatedTime ? `about ${route.estimatedTime}` : 'travel time unknown';
    const source = ROUTE_SOURCES[route.originType];

    return (
        <CardRow
            icon="jeepney"
            tile={route.route_color}
            title={route.name || `Route ${route.code}`}
            subtitle={[route.name ? route.code : route.region, time].filter(Boolean).join(', ')}
            right={source && <Text style={styles.routeSource}>{source}</Text>}
            accessibilityLabel={[`Route ${route.code}`, route.name || route.region, time].filter(Boolean).join(', ')}
            accessibilityHint="Shows this route on the map"
            selected={isActive}
            onPress={onPress}
            last={last}
        />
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
                                  bottomPadding,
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
            mapPadding={{ top: 20, right: 20, bottom: bottomPadding, left: 20 }}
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
            {walkingCircles}
            {poiMarkers}
            {userLocation && (
                <Marker coordinate={userLocation} anchor={{ x: 0.5, y: 0.5 }} zIndex={25}>
                    <RNAnimated.View style={[styles.userLocationMarker, { opacity: markerOpacity }]}>
                        <View style={styles.userLocationInner} />
                    </RNAnimated.View>
                </Marker>
            )}
            {selectedLocation && (
                <Marker coordinate={selectedLocation} anchor={{ x: 0.5, y: 0.5 }} zIndex={25}>
                    <RNAnimated.View style={[styles.poiMarker, { backgroundColor: COLORS.error, opacity: markerOpacity }]}>
                        <MaterialIcons name="place" size={16} color={COLORS.text.onPrimary} />
                    </RNAnimated.View>
                </Marker>
            )}
        </MapView>
    );
});

const DirectionsHeader = React.memo(({ title, subtitle, onBack }) => {
    const insets = useSafeAreaInsets();
    return (
        <View style={[styles.directionsHeader, { paddingTop: insets.top + SPACE.sm }]}>
            <HeaderBack label="Close directions" onPress={onBack} />
            <View style={styles.flex}>
                <Text style={styles.directionsTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
                <Text style={styles.directionsSubtitle} numberOfLines={1}>{subtitle}</Text>
            </View>
        </View>
    );
});

const goHome = () => router.navigate('/home.passenger');

const startedAt = (trip) => `Started at ${new Date(trip.started_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;

const TripActions = React.memo(({ onFinish, onCancel, busy }) => (
    <View style={styles.tripActions}>
        <Button label="Cancel" accessibilityLabel="Cancel trip" variant="secondary" onPress={onCancel} disabled={busy} style={styles.flex} />
        <Button label="Finish trip" onPress={onFinish} busy={busy} style={styles.finishButton} />
    </View>
));

// Walking about 80 m a minute, riding about 250 m a minute
const stepMinutes = (step) => step.type === 'alight' ? 0 : Math.max(1, Math.round(step.cost / (step.type === 'walk' ? 80 : 250)));

const STEP_ICONS = { walk: 'walk', ride: 'jeepney', alight: 'map-pin' };

const DirectionStep = React.memo(({ step }) => {
    const minutes = stepMinutes(step);
    const detail = step.type === 'walk' ? `${Math.round(step.cost)} m` : step.routeName;
    return (
        <View style={styles.step}>
            <IconTile icon={STEP_ICONS[step.type]} color={step.color || COLORS.primary} />
            <View style={styles.flex}>
                <Text style={styles.rowTitle}>{step.description}</Text>
                {detail ? <Text style={styles.rowText}>{detail}</Text> : null}
            </View>
            {minutes > 0 && <Text style={styles.stepDuration}>{minutes} min</Text>}
        </View>
    );
});

// ---------- MAIN COMPONENT ----------
export default function PassengerRoutes() {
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
    const isDirections = mode === 'directions';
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
                    { type: 'ride', routeName: bestSingle.route.name, color: bestSingle.route.route_color, cost: rideDist, description: `Ride ${routeCode}` },
                    { type: 'alight', description: `Get off at ${alightAt || `the closest point to ${destName}`}` },
                    { type: 'walk', cost: walkFromDist, description: `Walk to ${destName}` },
                ];

                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setWalkingPaths([walkTo, walkFrom]);
                setSteps(steps);
                setDirectionsSegments([{ routeId: bestSingle.route.id, startIndex: userStopIndex, endIndex: destStopIndex }]);
                setMode('directions');
                setNoRouteFound(false);
                setDirectionsLoading(false);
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
                    { type: 'ride', routeName: bestTransfer.routeA.name, color: bestTransfer.routeA.route_color, cost: bestTransfer.ride1Dist, description: `Ride ${bestTransfer.routeA.code}` },
                    { type: 'walk', cost: bestTransfer.walkTransferDist, description: `Get off and walk to the ${bestTransfer.routeB.code} route` },
                    { type: 'ride', routeName: bestTransfer.routeB.name, color: bestTransfer.routeB.route_color, cost: bestTransfer.ride2Dist, description: `Ride ${bestTransfer.routeB.code}` },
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
    }, [state.routes]);

    const exitDirectionsMode = useCallback(() => {
        setMode('routes');
        setEndText('');
        setWalkingPaths([]);
        setSteps([]);
        setSelectedLocation(null);
        setUserLocationCoords(null);
        setNoRouteFound(false);
        setDirectionsSegments([]);
        prevSelectedLocationRef.current = null;
    }, []);

    // Directions show the map in a card, so wait until it has that size before framing the trip
    useEffect(() => {
        if (!isDirections || walkingPaths.length === 0) return;
        const timer = setTimeout(() => {
            mapRef.current?.fitToCoordinates(walkingPaths.flat(), { edgePadding: { top: 40, right: 40, bottom: 40, left: 40 }, animated: true });
        }, 400);
        return () => clearTimeout(timer);
    }, [isDirections, walkingPaths, mapRef]);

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
    const memoizedRegion = useMemo(() => state.mapRegion || DEFAULT_REGION, [state.mapRegion]);
    // Most used first. Directions pick from the full list, so they can draw any route.
    const shownRoutes = useMemo(() => {
        const top = state.routes.slice(0, MAX_ROUTES_SHOWN);
        const active = state.routes.find(r => r.id === state.activeRoute);
        return active && !top.includes(active) ? [active, ...top] : top;
    }, [state.routes, state.activeRoute]);
    const shouldHideRoutes = useMemo(() => walkingPaths.length > 0, [walkingPaths]);

    // Directions to somewhere else keep their own Start trip button
    const showTrip = trip && (!isDirections || endText === trip.destination_name);
    const tripActions = <TripActions onFinish={handleFinishTrip} onCancel={handleCancelTrip} busy={tripBusy} />;
    const rides = steps.filter(step => step.type === 'ride').length;

    if (state.loading) return <LoadingScreen />;

    return (
        <View style={styles.container}>
            <ScreenStatusBar light={isDirections} />
            {isDirections ? (
                <DirectionsHeader
                    title={endText || 'Destination'}
                    subtitle={showTrip ? startedAt(trip) : 'From your location'}
                    onBack={exitDirectionsMode}
                />
            ) : showTrip ? (
                <Card style={[styles.tripCard, { top: floatingTop }]}>
                    <View style={styles.tripTop}>
                        <IconButton icon="arrow-left" label="Back to home" onPress={goHome} />
                        <View style={styles.flex}>
                            <Text style={styles.rowTitle} numberOfLines={1}>Trip to {trip.destination_name}</Text>
                            <Text style={styles.rowText}>{startedAt(trip)}</Text>
                        </View>
                    </View>
                    {tripActions}
                </Card>
            ) : (
                <>
                    <IconButton icon="arrow-left" label="Back to home" floating onPress={goHome} style={[styles.homeButton, { top: floatingTop }]} />
                    <OfflineIndicator isOffline={isOffline} top={floatingTop} />
                </>
            )}

            {/* One map for both views: full size with the route list, a card in directions */}
            <View style={isDirections ? styles.mapCard : styles.flex}>
                <View style={isDirections ? styles.mapClip : styles.flex}>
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
                        hidePois={isDirections}
                        bottomPadding={isDirections ? 20 : 0.2 * SCREEN_HEIGHT}
                        onRegionChangeComplete={updateMarkerOpacity}
                    />
                </View>
            </View>

            {isDirections && (
                <>
                    <ScrollView style={styles.flex} contentContainerStyle={styles.steps} showsVerticalScrollIndicator={false}>
                        {steps.length === 0 ? (
                            <Card>
                                <Message
                                    icon="map"
                                    title={noRouteFound ? 'No jeepney route found' : 'Finding a route...'}
                                    text={noRouteFound ? 'No mapped route connects these two places yet.' : undefined}
                                />
                            </Card>
                        ) : (
                            <>
                                <View style={styles.summary}>
                                    <Text style={styles.total}>About {steps.reduce((sum, step) => sum + stepMinutes(step), 0)} minutes</Text>
                                    <Text style={styles.rides}>{rides} {rides === 1 ? 'ride' : 'rides'}</Text>
                                </View>
                                {steps.map((step, idx) => <DirectionStep key={idx} step={step} />)}
                            </>
                        )}
                    </ScrollView>
                    {steps.length > 0 && (
                        <View style={[styles.actionBar, { paddingBottom: insets.bottom + SPACE.lg }]}>
                            {showTrip ? tripActions : (
                                <Button label="Start trip" onPress={handleGo} busy={directionsLoading || tripBusy} disabled={directionsSegments.length === 0} />
                            )}
                        </View>
                    )}
                </>
            )}

            {directionsLoading && (
                <View style={styles.loadingOverlay}>
                    <ActivityIndicator size="large" color={COLORS.primary} />
                </View>
            )}

            {!isDirections && (
                <RNAnimated.View
                    style={[styles.bottomSheet, { height: SHEET_HEIGHT, transform: [{ translateY }] }]}
                    {...panResponder.panHandlers}
                >
                    <View style={styles.sheetToggle}>
                        <Text style={styles.sheetTitle} accessibilityRole="header">Jeepney routes</Text>
                        {!isOffline && state.routes.length > 0 && (
                            <IconButton icon="refresh-cw" label="Refresh routes" onPress={onRefresh} disabled={state.refreshing} busy={state.refreshing} />
                        )}
                        <IconButton icon="navigation" label="Center map on my location" onPress={centerOnUser} disabled={!state.userLocation} />
                        <IconButton
                            icon={snapIndex === 2 ? 'chevron-down' : 'chevron-up'}
                            label={snapIndex === 2 ? 'Collapse route list' : 'Expand route list'}
                            expanded={snapIndex === 2}
                            onPress={toggleSheet}
                        />
                    </View>

                    <ScrollView
                        style={styles.flex}
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ paddingBottom: insets.bottom + SPACE.xxl }}
                        scrollEventThrottle={16}
                        scrollEnabled={snapIndex === 2}
                        refreshControl={!isOffline ? (
                            <RefreshControl refreshing={state.refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} tintColor={COLORS.primary} />
                        ) : undefined}
                    >
                        {state.routes.length === 0 ? (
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
                                {shownRoutes.map((route, index) => (
                                    <RouteCard key={route.id} route={route} isActive={state.activeRoute === route.id} onPress={() => focusOnRoute(route)} last={index === shownRoutes.length - 1} />
                                ))}
                            </View>
                        )}
                    </ScrollView>
                </RNAnimated.View>
            )}
        </View>
    );
}

// ---------- STYLES ----------
const styles = StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: COLORS.page },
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
    tripCard: { position: 'absolute', left: SPACE.xl, right: SPACE.xl, gap: SPACE.md, padding: SPACE.lg, zIndex: 100, ...SHADOW },
    tripTop: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
    tripActions: { flexDirection: 'row', gap: SPACE.sm },
    finishButton: { flex: 2 },

    // Directions
    directionsHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xs, paddingHorizontal: SPACE.md, paddingBottom: 66, backgroundColor: COLORS.primary },
    directionsTitle: { ...TYPE.title, fontSize: 22, color: COLORS.text.onPrimary },
    directionsSubtitle: { ...TYPE.small, color: COLORS.text.onPrimary, marginTop: 2 },
    mapCard: { height: 230, marginTop: -50, marginHorizontal: SPACE.xl, borderRadius: 22, backgroundColor: COLORS.background, ...SHADOW },
    mapClip: { flex: 1, margin: 4, borderRadius: 18, overflow: 'hidden' },
    steps: { padding: SPACE.xl, gap: 10 },
    summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
    total: { ...TYPE.title, fontSize: 22, color: COLORS.text.primary },
    rides: { ...TYPE.label, color: COLORS.primaryDark, backgroundColor: COLORS.primarySoft, paddingHorizontal: SPACE.md, paddingVertical: 6, borderRadius: 10, overflow: 'hidden' },
    step: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: 68, paddingHorizontal: SPACE.lg, paddingVertical: SPACE.md, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.background },
    stepDuration: { ...TYPE.label, color: COLORS.primary },
    actionBar: { paddingTop: SPACE.lg, paddingHorizontal: SPACE.xl, backgroundColor: COLORS.background, ...SHADOW },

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
    sheetToggle: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, paddingVertical: SPACE.md, paddingHorizontal: SPACE.xl },
    sheetTitle: { flex: 1, ...TYPE.heading, color: COLORS.text.primary },
    notice: { padding: SPACE.lg },

    // Rows
    routeSource: { ...TYPE.caption, color: COLORS.text.secondary },
    rowTitle: { ...TYPE.bodyStrong, color: COLORS.text.primary, flexShrink: 1 },
    rowText: { ...TYPE.small, color: COLORS.text.secondary, marginTop: 2 },
});
