import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import MapView, { Marker } from 'react-native-maps';
import { Button, Card, Chip, Field, HEADER_OVERLAP, Loading, MapCard, Message, PickerField, ScreenHeader, TextField } from '../../components/ui';
import { COLORS, SPACE } from '../../components/theme';

const POI_TYPES = ['terminal', 'stop', 'landmark', 'hub'];

export default function SuggestPOI() {
    const { session } = useAuth();
    const [loading, setLoading] = useState(false);
    const [location, setLocation] = useState(null);
    const [locationError, setLocationError] = useState(null);
    const [regions, setRegions] = useState([]);
    const [selectedRegion, setSelectedRegion] = useState(null);
    const [form, setForm] = useState({
        name: '',
        type: '',
        description: '',
    });
    const [errors, setErrors] = useState({});

    // Load regions on mount
    useEffect(() => {
        const fetchRegions = async () => {
            const { data } = await supabase
                .from('regions')
                .select('region_id, name')
                .eq('is_active', true)
                .order('name');
            if (data) setRegions(data.map(r => ({ id: r.region_id, name: r.name })));
        };
        fetchRegions();
    }, []);

    const findLocation = async () => {
        setLocationError(null);
        try {
            const { status } = await Location.requestForegroundPermissionsAsync();
            if (status !== 'granted') {
                setLocationError('Allow location access to place this on the map.');
                return;
            }
            const loc = await Location.getCurrentPositionAsync({});
            setLocation({
                latitude: loc.coords.latitude,
                longitude: loc.coords.longitude,
            });
        } catch (err) {
            console.error(err);
            setLocationError("Couldn't find your location.");
        }
    };

    useEffect(() => {
        findLocation();
    }, []);

    const validate = () => {
        const newErrors = {};
        if (!form.name.trim()) newErrors.name = 'Name is required';
        if (!form.type) newErrors.type = 'Please select a type';
        if (!selectedRegion) newErrors.region = 'Please select a region';
        if (!location) newErrors.location = 'Location not available';
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async () => {
        if (!validate()) return;
        setLoading(true);

        const geometry = {
            type: 'Point',
            coordinates: [location.longitude, location.latitude],
        };

        try {
            const { error } = await supabase
                .from('points_of_interest')
                .insert({
                    name: form.name,
                    type: form.type,
                    geometry,
                    metadata: { description: form.description },
                    region_id: selectedRegion,
                    status: 'pending',
                    submitted_by: session.user.id,
                });

            if (error) throw error;

            Alert.alert(
                'Place submitted',
                'Your suggestion has been sent for review.',
                [{ text: 'OK', onPress: () => router.back() }]
            );
        } catch (err) {
            console.error(err);
            Alert.alert('Error', 'Failed to submit this place. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    if (locationError) {
        return (
            <View style={styles.container}>
                <ScreenHeader title="Suggest a place" onBack={() => router.back()} />
                <View style={styles.content}><Card><Message error icon="map-pin" text={locationError} action="Try again" onAction={findLocation} /></Card></View>
            </View>
        );
    }

    if (!location) return <Loading text="Getting your location..." />;

    return (
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                <ScreenHeader title="Suggest a place" subtitle="Tap the map or drag the pin to set the location" onBack={() => router.back()} />

                <View style={styles.content}>
                    <MapCard>
                        <MapView
                            style={styles.flex}
                            initialRegion={{
                                latitude: location.latitude,
                                longitude: location.longitude,
                                latitudeDelta: 0.01,
                                longitudeDelta: 0.01,
                            }}
                            onPress={(e) => setLocation(e.nativeEvent.coordinate)}
                        >
                            <Marker coordinate={location} draggable onDragEnd={(e) => setLocation(e.nativeEvent.coordinate)} />
                        </MapView>
                    </MapCard>

                    <Card style={styles.form}>
                        <PickerField label="Region *" name="Region" placeholder="Select a region" options={regions} value={selectedRegion} onChange={setSelectedRegion} error={errors.region} />
                        <TextField label="Name *" accessibilityLabel="Name, required" value={form.name} onChangeText={(text) => setForm({ ...form, name: text })} placeholder="e.g., City Hall" error={errors.name} />
                        <Field label="Type *" error={errors.type}>
                            <View style={styles.types}>
                                {POI_TYPES.map((type) => (
                                    <Chip
                                        key={type}
                                        label={type.charAt(0).toUpperCase() + type.slice(1)}
                                        accessibilityLabel={`Type, ${type}`}
                                        selected={form.type === type}
                                        onPress={() => setForm({ ...form, type })}
                                    />
                                ))}
                            </View>
                        </Field>
                        <TextField label="Description (optional)" accessibilityLabel="Description, optional" value={form.description} onChangeText={(text) => setForm({ ...form, description: text })} placeholder="Any additional info" multiline />
                        <Button label="Submit suggestion" onPress={handleSubmit} busy={loading} />
                    </Card>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    flex: { flex: 1 },
    container: { flex: 1, backgroundColor: COLORS.page },
    scroll: { paddingBottom: SPACE.xxl * 2 },
    content: { marginTop: -HEADER_OVERLAP, paddingHorizontal: SPACE.xl, gap: SPACE.lg },
    form: { padding: SPACE.xl },
    types: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
});
