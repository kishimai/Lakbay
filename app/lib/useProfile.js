// app/lib/useProfile.js
import { useEffect, useState, useCallback, useRef } from 'react';
import { supabase } from './supabase';
import {
    getCachedProfile,
    setCachedProfile,
    clearCachedProfile,
    subscribeToProfiles,
} from './profileCache';

export function useProfile(session) {
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const isMounted = useRef(true);
    const fetchInProgress = useRef(null); // id of the user being fetched

    const fetchProfile = useCallback(async () => {
        // If no session, we cannot have a profile (user is not signed in at all)
        if (!session) {
            fetchInProgress.current = null;
            if (isMounted.current) {
                setProfile(null);
                setLoading(false);
            }
            return;
        }

        const userId = session.user.id;
        if (fetchInProgress.current === userId) return;
        fetchInProgress.current = userId;
        setLoading(true);
        setError(null);

        // False once this screen is gone or a different user has signed in
        const isCurrent = () => isMounted.current && fetchInProgress.current === userId;

        try {
            // Check cache first
            const cached = getCachedProfile(userId);
            if (cached) {
                if (isCurrent()) setProfile(cached);
                return;
            }

            // Fetch from database
            let { data, error: fetchError } = await supabase
                .from('users')
                .select('*')
                .eq('id', userId)
                .maybeSingle();

            if (fetchError && fetchError.code !== 'PGRST116') {
                throw fetchError;
            }

            // If no profile exists, create one
            if (!data) {
                const isGuest = !session.user.email; // anonymous users have no email
                const newProfile = {
                    id: userId,
                    is_guest: isGuest,
                    role: 'passenger',
                    email: session.user.email || null,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                };

                const { data: inserted, error: insertError } = await supabase
                    .from('users')
                    .insert(newProfile)
                    .select()
                    .single();

                if (insertError) {
                    // If conflict (race condition), fetch the existing profile
                    if (insertError.code === '23505') {
                        const { data: existing } = await supabase
                            .from('users')
                            .select('*')
                            .eq('id', userId)
                            .single();
                        if (existing) data = existing;
                    } else {
                        throw insertError;
                    }
                } else {
                    data = inserted;
                }
            }

            // Finish a sign-up that had to wait for email confirmation: the account
            // is registered, but its profile has no name yet or is still a guest's
            const { email, is_anonymous: isAnonymous, user_metadata: metadata } = session.user;
            const missingName = !data?.full_name && metadata?.full_name;
            if (data && email && !isAnonymous && (missingName || data.is_guest)) {
                const { data: finished, error: finishError } = await supabase
                    .from('users')
                    .update({
                        email,
                        full_name: data.full_name || metadata?.full_name || null,
                        is_guest: false,
                        upgraded_from_guest: data.is_guest || data.upgraded_from_guest,
                        updated_at: new Date().toISOString(),
                    })
                    .eq('id', userId)
                    .select()
                    .single();
                if (finishError) console.warn('Could not finish sign-up:', finishError);
                else data = finished;
            }

            // Another screen may have saved a newer profile while this was loading
            const newer = getCachedProfile(userId);
            if (!newer) setCachedProfile(userId, data);
            if (isCurrent()) setProfile(newer || data);
        } catch (err) {
            console.error('Error in fetchProfile:', err);
            if (isCurrent()) {
                setError(err instanceof Error ? err : new Error(String(err)));
            }
        } finally {
            if (isCurrent()) setLoading(false);
            if (fetchInProgress.current === userId) fetchInProgress.current = null;
        }
    }, [session]);

    // Initial fetch on mount and when session changes
    useEffect(() => {
        isMounted.current = true;
        fetchProfile();
        return () => {
            isMounted.current = false;
        };
    }, [fetchProfile]);

    // Pick up changes saved by other screens
    const userId = session?.user?.id;
    useEffect(() => subscribeToProfiles((changedUserId, changedProfile) => {
        if (changedUserId === userId) setProfile(changedProfile);
    }), [userId]);

    // Manual refresh
    const refresh = useCallback(async () => {
        if (session) {
            clearCachedProfile(session.user.id);
            await fetchProfile();
        }
    }, [session, fetchProfile]);

    // Update profile
    const updateProfile = useCallback(async (updates) => {
        if (!session?.user?.id) {
            return { success: false, error: new Error('Not authenticated') };
        }

        try {
            const { data, error: updateError } = await supabase
                .from('users')
                .update({ ...updates, updated_at: new Date().toISOString() })
                .eq('id', session.user.id)
                .select()
                .single();

            if (updateError) throw updateError;

            const updatedProfile = { ...profile, ...data };
            setCachedProfile(session.user.id, updatedProfile);
            if (isMounted.current) setProfile(updatedProfile);

            return { success: true };
        } catch (err) {
            console.error('Update profile error:', err);
            return { success: false, error: err };
        }
    }, [profile, session]);

    return { profile, loading, error, refresh, updateProfile };
}