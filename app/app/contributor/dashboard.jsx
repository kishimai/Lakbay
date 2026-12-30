import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { router } from 'expo-router';
import SubmissionRow from '../../components/contributor/SubmissionRow';
import { Card, HEADER_OVERLAP, Loading, Message, ScreenHeader, SectionHeader, Shortcut, Stats, TextLink } from '../../components/ui';
import { COLORS, SHADOW, SPACE } from '../../components/theme';

export default function ContributorDashboard() {
    const { session } = useAuth();
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [failed, setFailed] = useState(false);
    const [stats, setStats] = useState({
        totalPOIs: 0,
        pendingPOIs: 0,
        approvedPOIs: 0,
        rejectedPOIs: 0,
        totalRoutes: 0,
        pendingRoutes: 0,
        approvedRoutes: 0,
        rejectedRoutes: 0,
    });
    const [recentSubmissions, setRecentSubmissions] = useState([]);

    const loadData = async () => {
        if (!session) return;
        try {
            // Fetch POI stats and recent
            const { data: pois, error: poiError } = await supabase
                .from('points_of_interest')
                .select('id, name, type, status, created_at')
                .eq('submitted_by', session.user.id)
                .order('created_at', { ascending: false });

            if (poiError) throw poiError;

            const poiStats = {
                totalPOIs: pois.length,
                pendingPOIs: pois.filter(p => p.status === 'pending').length,
                approvedPOIs: pois.filter(p => p.status === 'approved').length,
                rejectedPOIs: pois.filter(p => p.status === 'rejected').length,
            };

            // Transform POIs to submission format
            const poiSubmissions = pois.map(p => ({
                id: p.id,
                type: 'poi',
                title: p.name,
                subtitle: p.type,
                status: p.status,
                date: new Date(p.created_at).getTime(),
                icon: 'map-pin',
            }));

            // Fetch route stats and recent
            const { data: routes, error: routeError } = await supabase
                .from('route_suggestions')
                .select('id, route_code, status, submitted_at')
                .eq('contributor_id', session.user.id)
                .order('submitted_at', { ascending: false });

            if (routeError) throw routeError;

            const routeStats = {
                totalRoutes: routes.length,
                pendingRoutes: routes.filter(r => r.status === 'pending').length,
                approvedRoutes: routes.filter(r => r.status === 'approved').length,
                rejectedRoutes: routes.filter(r => r.status === 'rejected').length,
            };

            // Transform routes to submission format
            const routeSubmissions = routes.map(r => ({
                id: r.id,
                type: 'route',
                title: r.route_code || 'Unnamed Route',
                subtitle: null,
                status: r.status,
                date: new Date(r.submitted_at).getTime(),
                icon: 'navigation',
            }));

            // Merge and sort by date (most recent first)
            const allSubmissions = [...poiSubmissions, ...routeSubmissions]
                .sort((a, b) => b.date - a.date);

            setFailed(false);
            setStats({ ...poiStats, ...routeStats });
            setRecentSubmissions(allSubmissions.slice(0, 5)); // show top 5
        } catch (err) {
            console.error(err);
            setFailed(true);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        loadData();
    }, [session]);

    const onRefresh = () => {
        setRefreshing(true);
        loadData();
    };

    if (loading) return <Loading />;

    // Without this, a failed load would look like zero submissions
    if (failed) {
        return (
            <View style={styles.container}>
                <ScreenHeader title="Contributor dashboard" onBack={() => router.back()} />
                <View style={styles.content}><Card><Message error icon="alert-circle" text="Couldn't load your submissions." action="Try again" onAction={() => { setLoading(true); loadData(); }} /></Card></View>
            </View>
        );
    }

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.scroll}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} tintColor={COLORS.primary} />}
        >
            <ScreenHeader title="Contributor dashboard" subtitle={`${stats.totalPOIs + stats.totalRoutes} submitted in total`} onBack={() => router.back()} />

            <View style={styles.content}>
                <Card style={styles.stats}>
                    <Stats
                        items={[
                            { label: 'Pending', value: stats.pendingPOIs + stats.pendingRoutes, color: COLORS.warning },
                            { label: 'Approved', value: stats.approvedPOIs + stats.approvedRoutes, color: COLORS.success },
                            { label: 'Rejected', value: stats.rejectedPOIs + stats.rejectedRoutes, color: COLORS.error },
                        ]}
                    />
                </Card>

                <View style={styles.actions}>
                    <Shortcut icon="map-pin" label="Suggest a place" onPress={() => router.push('/contributor/suggest-poi')} />
                    <Shortcut icon="navigation" label="Suggest a route" onPress={() => router.push('/contributor/suggest-route')} />
                </View>

                <SectionHeader
                    title="Recent submissions"
                    right={recentSubmissions.length > 0 && <TextLink label="See all" accessibilityLabel="See all submissions" onPress={() => router.push('/contributor/all-submissions')} />}
                />
                <Card>
                    {recentSubmissions.length === 0
                        ? <Message icon="inbox" text="No submissions yet" />
                        : recentSubmissions.map((item, index) => <SubmissionRow key={`${item.type}-${item.id}`} item={item} last={index === recentSubmissions.length - 1} />)}
                </Card>
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.page },
    scroll: { paddingBottom: SPACE.xxl * 2 },
    content: { paddingHorizontal: SPACE.xl, marginTop: -HEADER_OVERLAP },
    stats: { ...SHADOW },
    actions: { flexDirection: 'row', gap: SPACE.md, marginVertical: SPACE.xl },
});
