import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList, ScrollView } from 'react-native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { router } from 'expo-router';
import SubmissionRow from '../../components/contributor/SubmissionRow';
import { Card, Chip, HEADER_OVERLAP, Loading, Message, ScreenHeader } from '../../components/ui';
import { COLORS, SPACE } from '../../components/theme';

// Tabs for filtering
const TABS = ['All', 'Places', 'Routes', 'Pending', 'Approved', 'Rejected'];

export default function AllSubmissions() {
    const { session } = useAuth();
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [submissions, setSubmissions] = useState([]);
    const [filteredSubmissions, setFilteredSubmissions] = useState([]);
    const [activeTab, setActiveTab] = useState('All');

    useEffect(() => {
        loadData();
    }, [session]);

    useEffect(() => {
        filterSubmissions();
    }, [activeTab, submissions]);

    const loadData = async () => {
        if (!session) return;
        try {
            // Fetch POIs
            const { data: pois, error: poiError } = await supabase
                .from('points_of_interest')
                .select('id, name, type, status, created_at')
                .eq('submitted_by', session.user.id)
                .order('created_at', { ascending: false });

            if (poiError) throw poiError;

            const poiItems = pois.map(p => ({
                id: p.id,
                type: 'poi',
                title: p.name,
                subtitle: p.type,
                status: p.status,
                date: new Date(p.created_at).getTime(),
                icon: 'map-pin',
            }));

            // Fetch routes
            const { data: routes, error: routeError } = await supabase
                .from('route_suggestions')
                .select('id, route_code, status, submitted_at')
                .eq('contributor_id', session.user.id)
                .order('submitted_at', { ascending: false });

            if (routeError) throw routeError;

            const routeItems = routes.map(r => ({
                id: r.id,
                type: 'route',
                title: r.route_code || 'Unnamed Route',
                subtitle: null,
                status: r.status,
                date: new Date(r.submitted_at).getTime(),
                icon: 'navigation',
            }));

            const all = [...poiItems, ...routeItems].sort((a, b) => b.date - a.date);
            setSubmissions(all);
            setFailed(false);
        } catch (err) {
            console.error(err);
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    const filterSubmissions = () => {
        if (activeTab === 'All') {
            setFilteredSubmissions(submissions);
        } else if (activeTab === 'Places') {
            setFilteredSubmissions(submissions.filter(s => s.type === 'poi'));
        } else if (activeTab === 'Routes') {
            setFilteredSubmissions(submissions.filter(s => s.type === 'route'));
        } else {
            // filter by status
            const status = activeTab.toLowerCase();
            setFilteredSubmissions(submissions.filter(s => s.status === status));
        }
    };

    if (loading) return <Loading />;

    return (
        <View style={styles.container}>
            <ScreenHeader title="All submissions" onBack={() => router.back()} overlap={failed} />

            {failed ? (
                <Card style={styles.card}><Message error icon="alert-circle" text="Couldn't load your submissions." action="Try again" onAction={() => { setLoading(true); loadData(); }} /></Card>
            ) : (
                <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
                        {TABS.map(tab => (
                            <Chip key={tab} label={tab} accessibilityLabel={`Show ${tab}`} selected={activeTab === tab} onPress={() => setActiveTab(tab)} />
                        ))}
                    </ScrollView>
                    <FlatList
                        data={filteredSubmissions}
                        keyExtractor={item => `${item.type}-${item.id}`}
                        renderItem={({ item, index }) => <SubmissionRow item={item} last={index === filteredSubmissions.length - 1} />}
                        contentContainerStyle={styles.list}
                        ListEmptyComponent={<Message icon="inbox" text="No submissions found" />}
                    />
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.page },
    card: { marginTop: -HEADER_OVERLAP, marginHorizontal: SPACE.xl },
    tabs: { flexGrow: 0 },
    tabsContent: { paddingHorizontal: SPACE.xl, paddingVertical: SPACE.lg, gap: SPACE.sm },
    list: { marginHorizontal: SPACE.xl, marginBottom: SPACE.xxl * 2, borderRadius: 20, backgroundColor: COLORS.background },
});
