import { useState, useEffect, useRef } from "react";
import { View, Text, Alert, StyleSheet } from "react-native";
import { supabase } from "../lib/supabase";
import { router } from "expo-router";
import { useAuth } from '../providers/AuthProvider';
import { useProfile } from "../lib/useProfile";
import { setCachedProfile } from "../lib/profileCache";
import { useIsFocused } from "@react-navigation/native";
import { AuthScreen, Button, Loading, TextField, TextLink } from "../components/ui";
import { COLORS, SPACE, TYPE } from "../components/theme";

export default function Register() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [fullName, setFullName] = useState("");
    const [loading, setLoading] = useState(false);
    const [formErrors, setFormErrors] = useState({ email: "", password: "", confirm: "", name: "" });

    const authContext = useAuth();
    const session = authContext?.session ?? null;
    const isLoading = authContext?.isLoading ?? false;
    const { profile, loading: profileLoading } = useProfile(session);
    const isFocused = useIsFocused();
    const isSubmitting = useRef(false);

    // Redirect if already a registered user (non‑guest)
    useEffect(() => {
        // While submitting, handleCreateAccount does the redirect once the name is saved
        if (!isFocused || isSubmitting.current) return;
        if (!isLoading && !profileLoading && session && profile && !profile.is_guest) {
            router.replace("/account.passenger");
        }
    }, [session, profile, isLoading, profileLoading, isFocused]);

    const validateForm = () => {
        const errors = { email: "", password: "", confirm: "", name: "" };
        let hasError = false;

        if (!fullName.trim()) {
            errors.name = "Full name is required";
            hasError = true;
        }

        if (!email.trim()) {
            errors.email = "Email is required";
            hasError = true;
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            errors.email = "Please enter a valid email address";
            hasError = true;
        }

        if (!password) {
            errors.password = "Password is required";
            hasError = true;
        } else if (password.length < 6) {
            errors.password = "Password must be at least 6 characters";
            hasError = true;
        }

        if (password !== confirmPassword) {
            errors.confirm = "Passwords do not match";
            hasError = true;
        }

        setFormErrors(errors);
        return !hasError;
    };

    const handleCreateAccount = async () => {
        if (!validateForm()) return;

        setLoading(true);
        isSubmitting.current = true;

        try {
            const credentials = { email: email.trim(), password };
            // Kept with the account, so useProfile can save it if email confirmation interrupts this
            const metadata = { full_name: fullName.trim() };
            const { data: { session: currentSession } } = await supabase.auth.getSession();
            let user = currentSession?.user ?? null;
            const wasGuest = !!user?.is_anonymous;

            // 1. Create the account. A guest session only exists once Routes has
            //    been opened, so a fresh install signs up from scratch. A user who
            //    is already registered here is retrying after step 2 failed.
            if (!user || wasGuest) {
                const { data, error } = user
                    ? await supabase.auth.updateUser({ ...credentials, data: metadata })
                    : await supabase.auth.signUp({ ...credentials, options: { data: metadata } });
                if (error) throw error;
                user = data.user;

                const awaitingConfirmation = wasGuest ? user.is_anonymous : !data.session;
                if (awaitingConfirmation) {
                    Alert.alert("Check Your Email", `Open the link we sent to ${credentials.email} to finish creating your account.`);
                    return;
                }
            }

            // 2. Update the profile in the `users` table
            const updates = {
                email: user.email || credentials.email,
                full_name: metadata.full_name,
                is_guest: false,
                updated_at: new Date().toISOString(),
            };
            if (wasGuest) updates.upgraded_from_guest = true;

            const { data: savedProfile, error: profileError } = await supabase
                .from('users')
                .update(updates)
                .eq('id', user.id)
                .select()
                .single();

            if (profileError) throw profileError;

            // 3. Share the saved profile with every screen
            setCachedProfile(user.id, savedProfile);

            // 4. Redirect to account dashboard
            router.replace("/account.passenger");
        } catch (error) {
            console.error('Create account error:', error);
            Alert.alert(
                "Could Not Create Account",
                error.message || "Could not create account. Please try again."
            );
        } finally {
            isSubmitting.current = false;
            setLoading(false);
        }
    };

    if (isLoading || profileLoading) return <Loading text="Setting up your account..." />;

    // Typing in a field clears the error under it
    const edit = (field, setValue) => (text) => {
        setValue(text);
        if (formErrors[field]) setFormErrors({ ...formErrors, [field]: "" });
    };

    return (
        <AuthScreen title="Create account" subtitle="Start your journey with Lakbay">
            <TextField
                label="Full name"
                placeholder="Juan Dela Cruz"
                value={fullName}
                onChangeText={edit("name", setFullName)}
                error={formErrors.name}
                editable={!loading}
            />
            <TextField
                label="Email address"
                placeholder="you@example.com"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={edit("email", setEmail)}
                error={formErrors.email}
                editable={!loading}
            />
            <TextField
                label="Password"
                placeholder="At least 6 characters"
                password
                value={password}
                onChangeText={edit("password", setPassword)}
                error={formErrors.password}
                editable={!loading}
            />
            <TextField
                label="Confirm password"
                placeholder="Re-enter password"
                password
                value={confirmPassword}
                onChangeText={edit("confirm", setConfirmPassword)}
                error={formErrors.confirm}
                editable={!loading}
            />
            <Button label="Create account" onPress={handleCreateAccount} busy={loading} />
            <View style={styles.footer}>
                <Text style={styles.footerText}>Already have an account?</Text>
                <TextLink label="Sign in" accessibilityLabel="Sign in to an existing account" onPress={() => router.push("/login")} disabled={loading} />
            </View>
        </AuthScreen>
    );
}

const styles = StyleSheet.create({
    footer: { flexDirection: "row", justifyContent: "center", gap: SPACE.xs, marginTop: SPACE.xl },
    footerText: { ...TYPE.small, color: COLORS.text.secondary },
});
