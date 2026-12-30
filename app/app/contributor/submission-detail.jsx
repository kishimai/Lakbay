import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert, ScrollView } from 'react-native';
import { supabase } from '../../lib/supabase';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { Loading, Message, ScreenHeader, StatusBadge } from '../../components/ui';
import { COLORS, RADIUS, SPACE, TYPE } from '../../components/theme';

export default function SubmissionDetail() {
    const { id, type } = useLocalSearchParams();
    const [isLoading, setIsLoading] = useState(true);
    const [submission, setSubmission] = useState(null);
    const [originalRoute, setOriginalRoute] = useState(null);
    const [region, setRegion] = useState(null);
    const [hasChanges, setHasChanges] = useState(false);

    useEffect(() => {
        fetchSubmission();
    }, []);

    const fetchSubmission = async () => {
        try {
            let data;
            if (type === 'poi') {
                const { data: poi, error } = await supabase
                    .from('points_of_interest')
                    .select('*')
                    .eq('id', id)
                    .single();
                if (error) throw error;
                data = poi;
                setSubmission(data);

                if (data.geometry) {
                    const coords = data.geometry.coordinates;
                    setRegion({
                        latitude: coords[1],
                        longitude: coords[0],
                        latitudeDelta: 0.01,
                        longitudeDelta: 0.01,
                    });
                }
            }
            else if (type === 'route') {
                const { data: route, error } = await supabase
                    .from('route_suggestions')
                    .select(`
                        *,
                        suggested_route:suggested_route_id (
                            id,
                            route_code,
                            route_color,
                            region:region_id (
                                name,
                                code
                            )
                        )
                    `)
                    .eq('id', id)
                    .single();
                if (error) throw error;
                data = route;
                setSubmission(data);

                if (data.change_type === 'edit' && data.suggested_route_id) {
                    setOriginalRoute(data.suggested_route);
                    setHasChanges(true);
                }

                if (data.raw_geometry && data.raw_geometry.coordinates) {
                    const coords = data.raw_geometry.coordinates;
                    if (coords.length > 0) {
                        setRegion({
                            latitude: coords[0][1],
                            longitude: coords[0][0],
                            latitudeDelta: 0.02,
                            longitudeDelta: 0.02,
                        });
                    }
                }
            }
        } catch (err) {
            console.error('Error fetching submission:', err);
            Alert.alert('Error', 'Failed to load submission details');
        } finally {
            setIsLoading(false);
        }
    };

    const getChangeTypeLabel = (changeType) => {
        return changeType === 'edit' ? 'Edit to a route' : 'New route';
    };

    const formatDate = (dateString) => {
        if (!dateString) return 'N/A';
        return new Date(dateString).toLocaleString();
    };

    const renderPOIDetails = () => (
        <>
            <View style={styles.card}>
                <View style={styles.detailsGrid}>
                    <View style={styles.detailItem}>
                        <Text style={styles.detailLabel}>Type</Text>
                        <Text style={[styles.detailValue, styles.capitalize]}>{submission.type}</Text>
                    </View>
                    <View style={styles.detailItem}>
                        <Text style={styles.detailLabel}>Submitted</Text>
                        <Text style={styles.detailValue}>{formatDate(submission.created_at)}</Text>
                    </View>
                    {submission.reviewed_at && (
                        <View style={styles.detailItem}>
                            <Text style={styles.detailLabel}>Reviewed</Text>
                            <Text style={styles.detailValue}>{formatDate(submission.reviewed_at)}</Text>
                        </View>
                    )}
                </View>

                {submission.metadata?.description && (
                    <View style={styles.detailItem}>
                        <Text style={styles.detailLabel}>Description</Text>
                        <Text style={styles.detailValue}>{submission.metadata.description}</Text>
                    </View>
                )}
            </View>
        </>
    );

    const renderRouteDetails = () => (
        <>
            <View style={styles.card}>
                <View style={styles.detailsGrid}>
                    <View style={styles.detailItem}>
                        <Text style={styles.detailLabel}>Change type</Text>
                        <Text style={styles.detailValue}>{getChangeTypeLabel(submission.change_type)}</Text>
                    </View>
                    <View style={styles.detailItem}>
                        <Text style={styles.detailLabel}>Submitted</Text>
                        <Text style={styles.detailValue}>{formatDate(submission.submitted_at)}</Text>
                    </View>
                    {submission.reviewed_at && (
                        <View style={styles.detailItem}>
                            <Text style={styles.detailLabel}>Reviewed</Text>
                            <Text style={styles.detailValue}>{formatDate(submission.reviewed_at)}</Text>
                        </View>
                    )}
                    {submission.length_meters && (
                        <View style={styles.detailItem}>
                            <Text style={styles.detailLabel}>Length</Text>
                            <Text style={styles.detailValue}>
                                {submission.length_meters < 1000
                                    ? `${submission.length_meters} m`
                                    : `${(submission.length_meters / 1000).toFixed(2)} km`}
                            </Text>
                        </View>
                    )}
                </View>

                {submission.description && (
                    <View style={styles.detailItem}>
                        <Text style={styles.detailLabel}>Description</Text>
                        <Text style={styles.detailValue}>{submission.description}</Text>
                    </View>
                )}

                {submission.proposed_color && (
                    <View style={styles.detailItem}>
                        <Text style={styles.detailLabel}>Proposed color</Text>
                        <View style={styles.colorRow}>
                            <View style={[styles.colorPreview, { backgroundColor: submission.proposed_color }]} />
                            <Text style={styles.detailValue}>{submission.proposed_color}</Text>
                        </View>
                    </View>
                )}
            </View>

            {hasChanges && originalRoute && (
                <View style={styles.card}>
                    <Text style={styles.cardTitle}>Changes from the original route</Text>

                    {(submission.proposed_name && submission.proposed_name !== originalRoute.route_code) && (
                        <View style={styles.comparisonRow}>
                            <Text style={styles.detailLabel}>Route code</Text>
                            <View style={styles.comparisonValues}>
                                <Text style={styles.oldValue}>{originalRoute.route_code}</Text>
                                <Feather name="arrow-right" size={14} color={COLORS.text.secondary} />
                                <Text style={styles.newValue}>{submission.proposed_name}</Text>
                            </View>
                        </View>
                    )}

                    {(submission.proposed_color && submission.proposed_color !== originalRoute.route_color) && (
                        <View style={styles.comparisonRow}>
                            <Text style={styles.detailLabel}>Color</Text>
                            <View style={styles.comparisonValues}>
                                <View style={[styles.colorPreview, { backgroundColor: originalRoute.route_color || COLORS.border }]} />
                                <Feather name="arrow-right" size={14} color={COLORS.text.secondary} />
                                <View style={[styles.colorPreview, { backgroundColor: submission.proposed_color }]} />
                                <Text style={styles.newValue}>{submission.proposed_color}</Text>
                            </View>
                        </View>
                    )}

                    {submission.raw_geometry && (
                        <View style={styles.comparisonRow}>
                            <Text style={styles.detailLabel}>Path</Text>
                            <View style={styles.comparisonValues}>
                                <Text style={styles.oldValue}>Original</Text>
                                <Feather name="arrow-right" size={14} color={COLORS.text.secondary} />
                                <Text style={styles.newValue}>New path recorded</Text>
                            </View>
                        </View>
                    )}

                    {submission.description && (
                        <View style={styles.comparisonRow}>
                            <Text style={styles.detailLabel}>Description</Text>
                            <View style={styles.comparisonValues}>
                                <Text style={styles.oldValue}>None</Text>
                                <Feather name="arrow-right" size={14} color={COLORS.text.secondary} />
                                <Text style={styles.newValue}>{submission.description}</Text>
                            </View>
                        </View>
                    )}
                </View>
            )}
        </>
    );

    const renderMap = () => {
        if (!region) return null;

        if (type === 'poi' && submission && submission.geometry) {
            return (
                <MapView style={styles.map} initialRegion={region}>
                    <Marker
                        coordinate={{
                            latitude: submission.geometry.coordinates[1],
                            longitude: submission.geometry.coordinates[0],
                        }}
                        title={submission.name}
                        description={submission.type}
                    />
                </MapView>
            );
        }

        if (type === 'route' && submission && submission.raw_geometry && submission.raw_geometry.coordinates) {
            const coordinates = submission.raw_geometry.coordinates.map(c => ({
                latitude: c[1],
                longitude: c[0],
            }));

            return (
                <MapView style={styles.map} initialRegion={region}>
                    <Polyline
                        coordinates={coordinates}
                        strokeColor={submission.proposed_color || COLORS.primary}
                        strokeWidth={4}
                    />
                </MapView>
            );
        }

        return null;
    };

    if (isLoading) return <Loading />;

    if (!submission) {
        return (
            <View style={styles.container}>
                <ScreenHeader title="Submission" onBack={() => router.back()} />
                <Message icon="inbox" text="Submission not found" />
            </View>
        );
    }

    return (
        <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
            <ScreenHeader
                title={type === 'poi' ? submission.name : submission.route_code || 'Route suggestion'}
                right={<StatusBadge status={submission.status} />}
                onBack={() => router.back()}
            />
            <View style={styles.content}>
                {region && <View style={styles.mapContainer}>{renderMap()}</View>}
                {type === 'poi' ? renderPOIDetails() : renderRouteDetails()}
                {submission.reviewer_notes && (
                    <View style={styles.card}>
                        <Text style={styles.cardTitle}>Reviewer notes</Text>
                        <Text style={styles.notesText}>{submission.reviewer_notes}</Text>
                    </View>
                )}
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    scroll: { paddingBottom: SPACE.xxl * 2 },
    content: { paddingHorizontal: SPACE.xl, gap: SPACE.lg },
    mapContainer: { height: 240, borderRadius: RADIUS.lg, overflow: 'hidden' },
    map: { flex: 1 },
    card: { padding: SPACE.lg, borderRadius: RADIUS.lg, backgroundColor: COLORS.surface },
    cardTitle: { ...TYPE.label, color: COLORS.text.primary, marginBottom: SPACE.sm },
    detailsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.lg },
    detailItem: { flex: 1, minWidth: '45%', marginBottom: SPACE.sm },
    detailLabel: { ...TYPE.caption, color: COLORS.text.secondary, marginBottom: SPACE.xs },
    detailValue: { ...TYPE.small, color: COLORS.text.primary },
    capitalize: { textTransform: 'capitalize' },
    colorRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
    colorPreview: { width: 20, height: 20, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border },
    comparisonRow: { marginBottom: SPACE.md },
    comparisonValues: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, flexWrap: 'wrap' },
    oldValue: { ...TYPE.small, color: COLORS.text.secondary, textDecorationLine: 'line-through' },
    newValue: { ...TYPE.small, color: COLORS.success, fontWeight: '600' },
    notesText: { ...TYPE.small, color: COLORS.text.secondary, lineHeight: 20 },
});
