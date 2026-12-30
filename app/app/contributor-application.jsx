import React, { useState, useEffect } from 'react';
import { StyleSheet, ScrollView, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import { useProfile } from '../lib/useProfile';
import { router } from 'expo-router';
import { Button, Card, HEADER_OVERLAP, PickerField, ScreenHeader, TextField } from '../components/ui';
import { COLORS, SPACE } from '../components/theme';

export default function ContributorApplication() {
    const { session } = useAuth();
    const { profile } = useProfile(session);
    const [loading, setLoading] = useState(false);
    const [regions, setRegions] = useState([]);
    const [selectedRegion, setSelectedRegion] = useState(null);
    const [form, setForm] = useState({
        fullName: '',
        email: '',
        phone: '',
        reason: '',
    });
    const [errors, setErrors] = useState({});

    // Pre-fill from profile
    useEffect(() => {
        if (profile) {
            setForm({
                fullName: profile.full_name || '',
                email: profile.email || '',
                phone: profile.phone || '',
                reason: '',
            });
        }
    }, [profile]);

    // Load regions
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

    const validate = () => {
        const newErrors = {};
        if (!form.fullName.trim()) newErrors.fullName = 'Full name is required';
        if (!form.email.trim()) newErrors.email = 'Email is required';
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) newErrors.email = 'Invalid email';
        if (!form.reason.trim()) newErrors.reason = 'Please tell us why you want to contribute';
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async () => {
        if (!validate()) return;

        setLoading(true);
        try {
            const { error } = await supabase
                .from('contributor_applications')
                .insert({
                    user_id: session.user.id,
                    full_name: form.fullName,
                    email: form.email,
                    phone: form.phone || null,
                    reason: form.reason,
                    region_interest: selectedRegion,
                    status: 'pending',
                });

            if (error) throw error;

            Alert.alert(
                'Application submitted',
                'Your application is pending review. You will be notified once approved.',
                [{ text: 'OK', onPress: () => router.back() }]
            );
        } catch (err) {
            console.error(err);
            Alert.alert('Error', 'Failed to submit application. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const edit = (field) => (text) => setForm({ ...form, [field]: text });

    return (
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                <ScreenHeader title="Become a contributor" subtitle="Help improve transit data for your community" onBack={() => router.back()} />
                <Card style={styles.form}>
                    <TextField label="Full name *" accessibilityLabel="Full name, required" value={form.fullName} onChangeText={edit('fullName')} placeholder="Your full name" error={errors.fullName} />
                    <TextField label="Email *" accessibilityLabel="Email, required" value={form.email} onChangeText={edit('email')} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" error={errors.email} />
                    <TextField label="Phone (optional)" accessibilityLabel="Phone, optional" value={form.phone} onChangeText={edit('phone')} placeholder="+63 ..." keyboardType="phone-pad" />
                    <PickerField label="Region of interest (optional)" name="Region" placeholder="Select a region" options={regions} value={selectedRegion} onChange={setSelectedRegion} />
                    <TextField label="Why do you want to contribute? *" accessibilityLabel="Why do you want to contribute? Required" value={form.reason} onChangeText={edit('reason')} placeholder="Tell us about your motivation and any local knowledge" multiline error={errors.reason} />
                    <Button label="Submit application" onPress={handleSubmit} busy={loading} />
                </Card>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.page },
    scroll: { paddingBottom: SPACE.xxl * 2 },
    form: { marginTop: -HEADER_OVERLAP, marginHorizontal: SPACE.xl, padding: SPACE.xl },
});
