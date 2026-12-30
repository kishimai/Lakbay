import { useState, useEffect } from "react";
import { View, Text, Alert, StyleSheet } from "react-native";
import { supabase } from "../lib/supabase";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { useIsFocused } from "@react-navigation/native";
import { useAuth } from '../providers/AuthProvider';
import { useProfile } from "../lib/useProfile";
import { AuthScreen, Button, Loading, TextField, TextLink } from "../components/ui";
import { COLORS, SPACE, TYPE } from "../components/theme";

export default function Login() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [formErrors, setFormErrors] = useState({ email: "", password: "" });

    const authContext = useAuth();
    const session = authContext?.session ?? null;
    const isLoading = authContext?.isLoading ?? false;
    const { profile, loading: profileLoading } = useProfile(session);
    const isFocused = useIsFocused();

    // Redirect only if the user is a registered (non‑guest) user
    useEffect(() => {
        // A reset link signs the user in while this screen is still underneath
        if (!isFocused) return;
        if (!isLoading && !profileLoading && session && profile && !profile.is_guest) {
            // User is authenticated and not a guest → go to account dashboard
            router.replace("/account.passenger");
        }
    }, [session, profile, isLoading, profileLoading, isFocused]);

    const validateAndSignIn = async () => {
        const errors = { email: "", password: "" };
        let hasError = false;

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

        setFormErrors(errors);
        if (hasError) return;

        setLoading(true);

        const { error } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
        });

        if (error) {
            Alert.alert("Sign In Failed", "The email address or password is incorrect.");
            setLoading(false);
        }
        // Success: session changes, useEffect above will redirect when profile loads
    };

    const handleForgotPassword = async () => {
        if (!email.trim()) {
            setFormErrors({ ...formErrors, email: "Enter your email to reset your password" });
            return;
        }
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: Linking.createURL("reset-password"),
        });
        if (error) {
            Alert.alert("Unable to Send", "Could not send a reset email.");
        } else {
            Alert.alert("Check Your Email", `If an account exists for ${email}, you will receive a password reset link. Open it on this phone.`);
        }
    };

    if (isLoading || profileLoading) return <Loading text="Checking your account..." />;

    return (
        <AuthScreen title="Lakbay" subtitle="Welcome back to your journey">
            <TextField
                label="Email address"
                placeholder="you@example.com"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={(text: string) => { setEmail(text); if (formErrors.email) setFormErrors({ ...formErrors, email: "" }); }}
                error={formErrors.email}
                editable={!loading}
            />
            <TextField
                label="Password"
                placeholder="Enter your password"
                password
                value={password}
                onChangeText={(text: string) => { setPassword(text); if (formErrors.password) setFormErrors({ ...formErrors, password: "" }); }}
                error={formErrors.password}
                editable={!loading}
                right={<TextLink label="Forgot password?" accessibilityLabel="Forgot password" onPress={handleForgotPassword} disabled={loading} />}
            />
            <Button label="Sign in" onPress={validateAndSignIn} busy={loading} />
            <View style={styles.footer}>
                <Text style={styles.footerText}>New to Lakbay?</Text>
                <TextLink label="Create account" onPress={() => router.push("/register")} disabled={loading} />
            </View>
        </AuthScreen>
    );
}

const styles = StyleSheet.create({
    footer: { flexDirection: "row", justifyContent: "center", gap: SPACE.xs, marginTop: SPACE.xl },
    footerText: { ...TYPE.small, color: COLORS.text.secondary },
});
