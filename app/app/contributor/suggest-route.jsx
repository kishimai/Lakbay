import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Alert, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import MapView, { Polyline } from 'react-native-maps';
import { Button, Chip, IconButton, PickerField, ScreenHeader, TextField } from '../../components/ui';
import { COLORS, RADIUS, SPACE, TYPE } from '../../components/theme';

// Haversine distance helper
const haversineDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3;
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;
    const a = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
};

export default function SuggestRoute() {
    const { session } = useAuth();
    const [mode, setMode] = useState('new'); // 'new' or 'edit'
    const [selectedRoute, setSelectedRoute] = useState(null);
    const [routes, setRoutes] = useState([]);
    const [regions, setRegions] = useState([]);
    const [selectedRegion, setSelectedRegion] = useState(null);
    const [loadingRoutes, setLoadingRoutes] = useState(false);
    const [loadingRegions, setLoadingRegions] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Form state
    const [routeCode, setRouteCode] = useState('');
    const [description, setDescription] = useState('');
    const [errors, setErrors] = useState({});

    // Recording state
    const [recording, setRecording] = useState(false);
    const [recordedPoints, setRecordedPoints] = useState([]);
    const [elapsedTime, setElapsedTime] = useState(0);
    const [distance, setDistance] = useState(0);
    const watchSubscription = useRef(null);
    const startTimeRef = useRef(null);
    const timerInterval = useRef(null);
    const lastPointRef = useRef(null);

    // Load regions for new route
    useEffect(() => {
        fetchRegions();
    }, []);

    // Load routes for edit mode
    useEffect(() => {
        if (mode === 'edit') {
            fetchRoutes();
        }
    }, [mode]);

    const fetchRegions = async () => {
        setLoadingRegions(true);
        try {
            const { data, error } = await supabase
                .from('regions')
                .select('region_id, name')
                .eq('is_active', true)
                .order('name');
            if (error) throw error;
            setRegions((data || []).map(r => ({ id: r.region_id, name: r.name })));
        } catch (err) {
            console.error(err);
            Alert.alert('Error', 'Failed to load regions');
        } finally {
            setLoadingRegions(false);
        }
    };

    const fetchRoutes = async () => {
        setLoadingRoutes(true);
        try {
            const { data, error } = await supabase
                .from('routes')
                .select('id, route_code')
                .eq('status', 'active')
                .order('route_code');
            if (error) throw error;
            setRoutes((data || []).map(r => ({ id: r.id, name: r.route_code })));
        } catch (err) {
            console.error(err);
            Alert.alert('Error', 'Failed to load routes');
        } finally {
            setLoadingRoutes(false);
        }
    };

    // Recording functions (unchanged)
    const startRecording = async () => {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') {
            Alert.alert('Permission needed', 'Location permission is required to record a route.');
            return;
        }

        setRecording(true);
        setRecordedPoints([]);
        setDistance(0);
        setElapsedTime(0);
        startTimeRef.current = Date.now();

        timerInterval.current = setInterval(() => {
            setElapsedTime(Math.floor((Date.now() - startTimeRef.current) / 1000));
        }, 1000);

        watchSubscription.current = await Location.watchPositionAsync(
            {
                accuracy: Location.Accuracy.High,
                distanceInterval: 5,
                timeInterval: 2000,
            },
            (location) => {
                const newPoint = {
                    latitude: location.coords.latitude,
                    longitude: location.coords.longitude,
                };
                setRecordedPoints(prev => {
                    const updated = [...prev, newPoint];
                    if (lastPointRef.current) {
                        const dist = haversineDistance(
                            lastPointRef.current.latitude,
                            lastPointRef.current.longitude,
                            newPoint.latitude,
                            newPoint.longitude
                        );
                        setDistance(d => d + dist);
                    }
                    lastPointRef.current = newPoint;
                    return updated;
                });
            }
        );
    };

    const stopRecording = () => {
        setRecording(false);
        if (watchSubscription.current) {
            watchSubscription.current.remove();
            watchSubscription.current = null;
        }
        if (timerInterval.current) {
            clearInterval(timerInterval.current);
            timerInterval.current = null;
        }
        lastPointRef.current = null;
    };

    const resetRecording = () => {
        stopRecording();
        setRecordedPoints([]);
        setDistance(0);
        setElapsedTime(0);
    };

    const validate = () => {
        const newErrors = {};
        if (mode === 'new') {
            if (!routeCode.trim()) newErrors.routeCode = 'Route code is required (e.g., JEEP-001)';
            if (!selectedRegion) newErrors.region = 'Please select a region';
        }
        if (recordedPoints.length < 5) newErrors.recording = 'Please record at least 5 points';
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async () => {
        if (!validate()) return;
        setIsSubmitting(true);

        const coordinates = recordedPoints.map(p => [p.longitude, p.latitude]);
        const rawGeometry = {
            type: 'LineString',
            coordinates,
        };

        try {
            if (mode === 'new') {
                const { error } = await supabase
                    .from('route_suggestions')
                    .insert({
                        contributor_id: session.user.id,
                        route_code: routeCode.trim(),
                        raw_geometry: rawGeometry,
                        length_meters: Math.round(distance),
                        description: description.trim(),
                        status: 'pending',
                        change_type: 'new',
                        proposed_region_id: selectedRegion,
                    });
                if (error) throw error;
            } else {
                // Edit mode
                const { error } = await supabase
                    .from('route_suggestions')
                    .insert({
                        contributor_id: session.user.id,
                        suggested_route_id: selectedRoute.id,
                        route_code: selectedRoute.name,
                        raw_geometry: rawGeometry,
                        length_meters: Math.round(distance),
                        description: description.trim(),
                        status: 'pending',
                        change_type: 'edit',
                    });
                if (error) throw error;
            }

            Alert.alert(
                'Route submitted',
                mode === 'new'
                    ? 'Your new route suggestion has been sent for review.'
                    : 'Your suggested route change has been sent for review.',
                [{ text: 'OK', onPress: () => router.back() }]
            );
        } catch (err) {
            console.error(err);
            Alert.alert('Error', 'Failed to submit suggestion. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    };

    const formatDistance = (meters) => {
        if (meters < 1000) return `${Math.round(meters)} m`;
        return `${(meters / 1000).toFixed(2)} km`;
    };

    const missingDetails = mode === 'edit' ? !selectedRoute : !routeCode.trim() || !selectedRegion;

    return (
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                <ScreenHeader title="Suggest a route" subtitle="Record your ride to add a new route or correct an existing one" onBack={() => router.back()} />

                <View style={styles.form}>
                    <View style={styles.modes}>
                        <Chip label="New route" selected={mode === 'new'} onPress={() => setMode('new')} />
                        <Chip label="Edit route" selected={mode === 'edit'} onPress={() => setMode('edit')} />
                    </View>

                    {mode === 'edit' ? (
                        <PickerField
                            label="Route to edit *"
                            name="Route"
                            placeholder="Select a route"
                            options={routes}
                            loading={loadingRoutes}
                            value={selectedRoute?.id}
                            onChange={(id) => setSelectedRoute(routes.find(r => r.id === id))}
                        />
                    ) : (
                        <>
                            <TextField label="Route code *" accessibilityLabel="Route code, required" value={routeCode} onChangeText={setRouteCode} placeholder="e.g., JEEP-001" autoCapitalize="characters" error={errors.routeCode} />
                            <PickerField label="Region *" name="Region" placeholder="Select a region" options={regions} loading={loadingRegions} value={selectedRegion} onChange={setSelectedRegion} error={errors.region} />
                        </>
                    )}

                    <TextField
                        label="Description (optional)"
                        accessibilityLabel="Description, optional"
                        value={description}
                        onChangeText={setDescription}
                        placeholder={mode === 'new'
                            ? 'Describe the route (start, end, landmarks)'
                            : "Describe the changes you're suggesting (e.g., new path, detour)"}
                        multiline
                    />

                    {recordedPoints.length > 0 && (
                        <View style={styles.mapContainer}>
                            <MapView
                                style={styles.flex}
                                initialRegion={{
                                    latitude: recordedPoints[0].latitude,
                                    longitude: recordedPoints[0].longitude,
                                    latitudeDelta: 0.02,
                                    longitudeDelta: 0.02,
                                }}
                            >
                                <Polyline coordinates={recordedPoints} strokeColor={COLORS.primary} strokeWidth={4} />
                            </MapView>
                        </View>
                    )}

                    <View style={styles.panel}>
                        <View style={styles.statsRow}>
                            <Stat value={formatTime(elapsedTime)} label="Time" />
                            <Stat value={formatDistance(distance)} label="Distance" />
                            <Stat value={recordedPoints.length} label="Points" />
                        </View>
                        <View style={styles.recordingButtons}>
                            {recording
                                ? <Button label="Stop recording" icon="square" variant="danger" onPress={stopRecording} style={styles.flex} />
                                : <Button label="Start recording" icon="circle" variant="secondary" onPress={startRecording} style={styles.flex} />}
                            {recordedPoints.length > 0 && !recording && (
                                <IconButton icon="trash-2" label="Delete recording" color={COLORS.error} onPress={resetRecording} />
                            )}
                        </View>
                        {errors.recording && <Text style={styles.errorText} accessibilityRole="alert">{errors.recording}</Text>}
                    </View>

                    <Button label="Submit suggestion" onPress={handleSubmit} busy={isSubmitting} disabled={missingDetails} />
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const Stat = ({ value, label }) => (
    <View style={styles.stat}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
    </View>
);

const styles = StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: COLORS.background },
    scroll: { paddingBottom: SPACE.xxl * 2 },
    form: { paddingHorizontal: SPACE.xl },
    modes: { flexDirection: 'row', gap: SPACE.sm, marginBottom: SPACE.xl },
    mapContainer: { height: 240, borderRadius: RADIUS.lg, overflow: 'hidden', marginBottom: SPACE.xl },
    panel: { padding: SPACE.lg, marginBottom: SPACE.xl, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface },
    statsRow: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: SPACE.lg },
    stat: { alignItems: 'center' },
    statValue: { ...TYPE.heading, fontSize: 20, color: COLORS.text.primary },
    statLabel: { ...TYPE.caption, color: COLORS.text.secondary, marginTop: SPACE.xs },
    recordingButtons: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
    errorText: { ...TYPE.small, color: COLORS.error, marginTop: SPACE.sm },
});
