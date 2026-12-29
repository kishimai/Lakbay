import { useState, useEffect } from "react";
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    KeyboardAvoidingView,
    ScrollView,
    Platform,
    StyleSheet,
    ActivityIndicator,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { supabase } from "../lib/supabase";

const COLORS = {
    background: "#39A0ED",
    surface: "#FFFFFF",
    text: "#1F2937",
    textMuted: "#6B7280",
    textLight: "#FFFFFF",
    textLightMuted: "rgba(255, 255, 255, 0.85)",
    primary: "#39A0ED",
    accent: "#F87171",
    border: "#E5E7EB",
};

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
    const [passwordVisible, setPasswordVisible] = useState(false);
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
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.container}>
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                <View style={styles.topSection}>
                    <Text style={styles.title} accessibilityRole="header">Reset Password</Text>
                    <Text style={styles.subtitle} accessibilityLiveRegion="polite">{SUBTITLES[status]}</Text>
                </View>

                <View style={styles.bottomSection}>
                    {status === "checking" && <ActivityIndicator size="large" color={COLORS.primary} />}

                    {status === "invalid" && (
                        <>
                            <Text style={styles.message}>
                                Reset links work once, expire after a while, and only open on the phone that asked for them. Enter your email on the sign in screen and tap "Forgot password?" to get a new one.
                            </Text>
                            <PrimaryButton label="Back to Sign In" onPress={() => router.replace("/login")} />
                        </>
                    )}

                    {status === "ready" && (
                        <>
                            <PasswordField
                                label="New Password"
                                placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                                value={password}
                                onChangeText={setPassword}
                                visible={passwordVisible}
                                onToggleVisible={() => setPasswordVisible(!passwordVisible)}
                                error={errors.password}
                                editable={!saving}
                            />
                            <PasswordField
                                label="Confirm New Password"
                                placeholder="Re-enter password"
                                value={confirmPassword}
                                onChangeText={setConfirmPassword}
                                visible={passwordVisible}
                                error={errors.confirm}
                                editable={!saving}
                            />
                            {errors.form ? <Text style={[styles.errorText, styles.formError]} accessibilityRole="alert">{errors.form}</Text> : null}
                            <PrimaryButton label="Save Password" onPress={savePassword} busy={saving} />
                        </>
                    )}

                    {status === "done" && (
                        <>
                            <Text style={styles.message}>You're signed in. Use your new password next time.</Text>
                            <PrimaryButton label="Continue" onPress={() => router.replace("/account.passenger")} />
                        </>
                    )}
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const PasswordField = ({ label, visible, onToggleVisible, error, ...inputProps }) => (
    <View style={styles.inputGroup}>
        <Text style={styles.inputLabel}>{label}</Text>
        <View style={[styles.inputWrapper, error && styles.inputError]}>
            <TextInput
                {...inputProps}
                accessibilityLabel={label}
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!visible}
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                style={styles.input}
            />
            {onToggleVisible && (
                <TouchableOpacity
                    onPress={onToggleVisible}
                    style={styles.visibilityToggle}
                    accessibilityRole="button"
                    accessibilityLabel={visible ? "Hide password" : "Show password"}
                >
                    <Feather name={visible ? "eye-off" : "eye"} size={20} color={COLORS.textMuted} />
                </TouchableOpacity>
            )}
        </View>
        {error ? <Text style={styles.errorText} accessibilityRole="alert">{error}</Text> : null}
    </View>
);

const PrimaryButton = ({ label, onPress, busy = false }) => (
    <TouchableOpacity
        style={[styles.button, busy && styles.buttonBusy]}
        onPress={onPress}
        disabled={busy}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: busy, busy }}
    >
        {busy ? <ActivityIndicator size="small" color={COLORS.textLight} /> : <Text style={styles.buttonText}>{label}</Text>}
    </TouchableOpacity>
);

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.background },
    scroll: { flexGrow: 1 },
    topSection: { paddingTop: 110, paddingBottom: 50, paddingHorizontal: 24, alignItems: "center" },
    title: { fontSize: 36, fontWeight: "800", color: COLORS.textLight, marginBottom: 12, textAlign: "center" },
    subtitle: { fontSize: 16, fontWeight: "500", color: COLORS.textLightMuted, textAlign: "center" },
    bottomSection: { flex: 1, backgroundColor: COLORS.surface, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingHorizontal: 24, paddingVertical: 40 },
    message: { fontSize: 16, lineHeight: 24, color: COLORS.text, marginBottom: 28 },
    inputGroup: { marginBottom: 28 },
    inputLabel: { fontSize: 15, fontWeight: "600", color: COLORS.text, marginBottom: 10 },
    inputWrapper: { flexDirection: "row", alignItems: "center", borderRadius: 14, backgroundColor: "#F9FAFB", borderWidth: 1.5, borderColor: COLORS.border },
    inputError: { borderColor: COLORS.accent },
    input: { flex: 1, paddingHorizontal: 18, paddingVertical: 18, fontSize: 16, color: COLORS.text, fontWeight: "500" },
    visibilityToggle: { padding: 14 },
    errorText: { color: COLORS.accent, fontSize: 13, marginTop: 8, marginLeft: 4, fontWeight: "500" },
    formError: { marginTop: 0, marginBottom: 16 },
    button: { backgroundColor: COLORS.primary, borderRadius: 14, paddingVertical: 18, alignItems: "center" },
    buttonBusy: { opacity: 0.7 },
    buttonText: { color: COLORS.textLight, fontSize: 17, fontWeight: "700" },
});
