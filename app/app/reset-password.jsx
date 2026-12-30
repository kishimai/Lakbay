import { useState, useEffect } from "react";
import { Text, StyleSheet, ActivityIndicator } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { supabase } from "../lib/supabase";
import { AuthScreen, Button, TextField } from "../components/ui";
import { COLORS, SPACE, TYPE } from "../components/theme";

const MIN_PASSWORD_LENGTH = 6;

const SUBTITLES = {
    checking: "Checking your link...",
    ready: "Choose a new password",
    invalid: "This link can't be used",
    done: "Your password is updated",
};

// Where the link in a password reset email lands. The link carries a one-time
// code, which signs the user in so that a new password can be saved.
export default function ResetPassword() {
    const { code } = useLocalSearchParams();

    const [status, setStatus] = useState("checking");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState({ password: "", confirm: "", form: "" });

    useEffect(() => {
        let cancelled = false;

        const openLink = async () => {
            // Expired links come back with an error in place of a code
            if (!code) {
                setStatus("invalid");
                return;
            }
            setStatus("checking");
            const { error } = await supabase.auth.exchangeCodeForSession(String(code));
            if (cancelled) return;
            if (error) console.warn("Password reset link rejected:", error.message);
            setStatus(error ? "invalid" : "ready");
        };

        openLink();
        return () => { cancelled = true; };
    }, [code]);

    const savePassword = async () => {
        const nextErrors = { password: "", confirm: "", form: "" };
        if (password.length < MIN_PASSWORD_LENGTH) {
            nextErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
        }
        if (password !== confirmPassword) nextErrors.confirm = "Passwords do not match";
        setErrors(nextErrors);
        if (nextErrors.password || nextErrors.confirm) return;

        setSaving(true);
        const { error } = await supabase.auth.updateUser({ password });
        setSaving(false);

        if (error) {
            setErrors({ ...nextErrors, form: error.message || "Could not save your password. Please try again." });
        } else {
            setStatus("done");
        }
    };

    return (
        <AuthScreen title="Reset password" subtitle={SUBTITLES[status]}>
            {status === "checking" && <ActivityIndicator size="large" color={COLORS.primary} />}

            {status === "invalid" && (
                <>
                    <Text style={styles.message}>
                        Reset links work once, expire after a while, and only open on the phone that asked for them. Enter your email on the sign in screen and tap "Forgot password?" to get a new one.
                    </Text>
                    <Button label="Back to sign in" onPress={() => router.replace("/login")} />
                </>
            )}

            {status === "ready" && (
                <>
                    <TextField
                        label="New password"
                        placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                        password
                        autoComplete="new-password"
                        textContentType="newPassword"
                        value={password}
                        onChangeText={setPassword}
                        error={errors.password}
                        editable={!saving}
                    />
                    <TextField
                        label="Confirm new password"
                        placeholder="Re-enter password"
                        password
                        autoComplete="new-password"
                        textContentType="newPassword"
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                        error={errors.confirm}
                        editable={!saving}
                    />
                    {errors.form ? <Text style={styles.formError} accessibilityRole="alert">{errors.form}</Text> : null}
                    <Button label="Save password" onPress={savePassword} busy={saving} />
                </>
            )}

            {status === "done" && (
                <>
                    <Text style={styles.message}>You're signed in. Use your new password next time.</Text>
                    <Button label="Continue" onPress={() => router.replace("/account.passenger")} />
                </>
            )}
        </AuthScreen>
    );
}

const styles = StyleSheet.create({
    message: { ...TYPE.body, lineHeight: 24, color: COLORS.text.primary, marginBottom: SPACE.xl },
    formError: { ...TYPE.small, color: COLORS.error, marginBottom: SPACE.lg },
});
