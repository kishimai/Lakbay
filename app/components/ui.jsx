import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADIUS, SHADOW, SPACE, TOUCH, TYPE } from './theme';

const BUTTONS = {
    primary: { box: { backgroundColor: COLORS.primary, borderColor: COLORS.primary }, text: COLORS.text.onPrimary },
    secondary: { box: { backgroundColor: COLORS.background, borderColor: COLORS.primaryBorder }, text: COLORS.primary },
    danger: { box: { backgroundColor: COLORS.errorSoft, borderColor: COLORS.errorSoft }, text: COLORS.error },
};

/** @type {React.FC<any>} */
export const Button = ({ label, onPress, variant = 'primary', icon, busy = false, disabled = false, accessibilityLabel, style }) => {
    const look = BUTTONS[variant];
    const off = busy || disabled;
    return (
        <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel || label}
            accessibilityState={{ disabled: off, busy }}
            style={[styles.button, look.box, off && styles.buttonOff, style]}
            onPress={onPress}
            disabled={off}
            activeOpacity={0.8}
        >
            {busy ? <ActivityIndicator size="small" color={look.text} /> : (
                <>
                    {icon && <Feather name={icon} size={18} color={look.text} />}
                    <Text style={[styles.buttonText, { color: look.text }]}>{label}</Text>
                </>
            )}
        </TouchableOpacity>
    );
};

// `floating` is for buttons that sit on top of the map
/** @type {React.FC<any>} */
export const IconButton = ({ icon, label, onPress, floating = false, disabled = false, busy = false, expanded, color = COLORS.primary, style }) => (
    <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy, expanded }}
        style={[styles.iconButton, floating && styles.iconButtonFloating, style]}
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.7}
    >
        <Feather name={icon} size={20} color={disabled ? COLORS.iconMuted : color} />
    </TouchableOpacity>
);

/** @type {React.FC<any>} */
export const TextLink = ({ label, onPress, accessibilityLabel, disabled }) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={accessibilityLabel || label} onPress={onPress} disabled={disabled} hitSlop={12}>
        <Text style={styles.link}>{label}</Text>
    </TouchableOpacity>
);

/** @type {React.FC<any>} */
export const ScreenHeader = ({ title, subtitle, onBack, right }) => {
    const insets = useSafeAreaInsets();
    return (
        <View style={[styles.header, { paddingTop: insets.top + SPACE.lg }]}>
            <View style={styles.headerRow}>
                {onBack ? <IconButton icon="arrow-left" label="Go back" onPress={onBack} /> : <View />}
                {right}
            </View>
            <Text style={styles.headerTitle} accessibilityRole="header">{title}</Text>
            {subtitle ? <Text style={styles.headerSubtitle}>{subtitle}</Text> : null}
        </View>
    );
};

/** @type {React.FC<any>} */
export const SectionHeader = ({ title, right }) => (
    <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
        {right}
    </View>
);

/** @type {React.FC<any>} */
export const Field = ({ label, right, error, children }) => (
    <View style={styles.field}>
        <View style={styles.fieldLabelRow}>
            <Text style={styles.fieldLabel}>{label}</Text>
            {right}
        </View>
        {children}
        {error ? <Text style={styles.fieldError} accessibilityRole="alert">{error}</Text> : null}
    </View>
);

// `password` hides the text and adds a button that shows it
/** @type {React.FC<any>} */
export const TextField = ({ label, right, error, password = false, multiline = false, accessibilityLabel, ...input }) => {
    const [focused, setFocused] = useState(false);
    const [visible, setVisible] = useState(false);
    return (
        <Field label={label} right={right} error={error}>
            <View style={[styles.input, focused && styles.inputFocused, error && styles.inputError]}>
                <TextInput
                    {...input}
                    accessibilityLabel={accessibilityLabel || label}
                    placeholderTextColor={COLORS.text.placeholder}
                    multiline={multiline}
                    textAlignVertical={multiline ? 'top' : 'center'}
                    secureTextEntry={password && !visible}
                    autoCapitalize={password ? 'none' : input.autoCapitalize}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    style={[styles.inputText, multiline && styles.inputMultiline]}
                />
                {password && (
                    <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                        onPress={() => setVisible(!visible)}
                        style={styles.inputIcon}
                    >
                        <Feather name={visible ? 'eye-off' : 'eye'} size={20} color={COLORS.text.secondary} />
                    </TouchableOpacity>
                )}
            </View>
        </Field>
    );
};

// A panel that slides up from the bottom, for picking from a list
/** @type {React.FC<any>} */
export const Sheet = ({ visible, title, onClose, children }) => {
    const insets = useSafeAreaInsets();
    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <View style={styles.sheetOverlay}>
                <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACE.xl }]}>
                    <View style={styles.sheetHeader}>
                        <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
                        <IconButton icon="x" label="Close" onPress={onClose} />
                    </View>
                    {children}
                </View>
            </View>
        </Modal>
    );
};

/** @type {React.FC<any>} */
export const SheetRow = ({ title, subtitle, icon, selected, onPress, accessibilityHint }) => (
    <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ selected: !!selected }}
        style={styles.sheetRow}
        onPress={onPress}
    >
        {icon && <Feather name={icon} size={20} color={COLORS.primary} />}
        <View style={styles.flex}>
            <Text style={styles.rowTitle}>{title}</Text>
            {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
        </View>
        {selected && <Feather name="check" size={20} color={COLORS.primary} />}
    </TouchableOpacity>
);

// `options` are { id, name }
/** @type {React.FC<any>} */
export const PickerField = ({ label, name, options, value, onChange, error, loading = false, placeholder }) => {
    const [open, setOpen] = useState(false);
    const chosen = options.find(option => option.id === value)?.name;
    return (
        <Field label={label} error={error}>
            <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={chosen ? `${name}, ${chosen}` : placeholder}
                style={[styles.input, styles.picker, error && styles.inputError]}
                onPress={() => setOpen(true)}
            >
                <Text style={[styles.flex, styles.pickerText, !chosen && styles.pickerPlaceholder]}>{chosen || placeholder}</Text>
                <Feather name="chevron-down" size={20} color={COLORS.text.secondary} />
            </TouchableOpacity>
            <Sheet visible={open} title={`Select ${name.toLowerCase()}`} onClose={() => setOpen(false)}>
                {loading ? <ActivityIndicator size="large" color={COLORS.primary} /> : (
                    <FlatList
                        data={options}
                        keyExtractor={option => option.id}
                        renderItem={({ item }) => (
                            <SheetRow title={item.name} selected={item.id === value} onPress={() => { onChange(item.id); setOpen(false); }} />
                        )}
                    />
                )}
            </Sheet>
        </Field>
    );
};

/** @type {React.FC<any>} */
export const Chip = ({ label, selected, onPress, accessibilityLabel }) => (
    <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || label}
        accessibilityState={{ selected }}
        style={[styles.chip, selected && styles.chipSelected]}
        onPress={onPress}
    >
        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </TouchableOpacity>
);

const STATUS = {
    approved: [COLORS.success, COLORS.successSoft],
    rejected: [COLORS.error, COLORS.errorSoft],
    pending: [COLORS.warning, COLORS.warningSoft],
};

/** @type {React.FC<any>} */
export const StatusBadge = ({ status }) => {
    const [color, backgroundColor] = STATUS[status] || STATUS.pending;
    return (
        <View style={[styles.badge, { backgroundColor }]}>
            <Text style={[styles.badgeText, { color }]}>{status}</Text>
        </View>
    );
};

/** @type {React.FC<any>} */
export const RouteBadge = ({ code }) => (
    <View style={styles.routeBadge}>
        <Text style={styles.routeBadgeText}>{code}</Text>
    </View>
);

// Covers "nothing here yet" and, with `error`, "this did not load"
/** @type {React.FC<any>} */
export const Message = ({ icon, title, text, action, onAction, error = false }) => (
    <View style={styles.message} accessibilityRole={error ? 'alert' : undefined}>
        {icon && <Feather name={icon} size={32} color={error ? COLORS.error : COLORS.iconMuted} />}
        {title ? <Text style={styles.messageTitle}>{title}</Text> : null}
        {text ? <Text style={styles.messageText}>{text}</Text> : null}
        {action ? <Button label={action} variant="secondary" onPress={onAction} style={styles.messageButton} /> : null}
    </View>
);

/** @type {React.FC<any>} */
export const Notice = ({ text, action, onAction }) => (
    <View style={styles.notice} accessibilityRole="alert">
        <Text style={styles.noticeText}>{text}</Text>
        <TextLink label={action} onPress={onAction} />
    </View>
);

/** @type {React.FC<any>} */
export const Loading = ({ text }) => (
    <View style={styles.loading}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        {text ? <Text style={styles.messageText}>{text}</Text> : null}
    </View>
);

// Blue header over a white panel, shared by sign in, sign up and password reset
/** @type {React.FC<any>} */
export const AuthScreen = ({ title, subtitle, children }) => {
    const insets = useSafeAreaInsets();
    const enter = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        Animated.timing(enter, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    }, [enter]);
    const translateY = enter.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.auth}>
            <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled" bounces={false}>
                <View style={[styles.authTop, { paddingTop: insets.top + 56 }]}>
                    <Text style={styles.authTitle} accessibilityRole="header">{title}</Text>
                    <Text style={styles.authSubtitle} accessibilityLiveRegion="polite">{subtitle}</Text>
                </View>
                <View style={[styles.authPanel, { paddingBottom: insets.bottom + SPACE.xxl }]}>
                    <Animated.View style={{ opacity: enter, transform: [{ translateY }] }}>{children}</Animated.View>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },

    button: { minHeight: 52, borderRadius: RADIUS.md, borderWidth: 1, paddingHorizontal: SPACE.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACE.sm },
    buttonOff: { opacity: 0.6 },
    buttonText: { ...TYPE.bodyStrong },
    iconButton: { width: TOUCH, height: TOUCH, borderRadius: RADIUS.full, backgroundColor: COLORS.primarySoft, alignItems: 'center', justifyContent: 'center' },
    iconButtonFloating: { backgroundColor: COLORS.background, ...SHADOW },
    link: { ...TYPE.label, color: COLORS.primary },

    header: { paddingHorizontal: SPACE.xl, paddingBottom: SPACE.xl },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACE.lg },
    headerTitle: { ...TYPE.title, color: COLORS.text.primary },
    headerSubtitle: { ...TYPE.body, color: COLORS.text.secondary, marginTop: SPACE.xs, lineHeight: 22 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACE.md },
    sectionTitle: { ...TYPE.heading, color: COLORS.text.primary },

    field: { marginBottom: SPACE.xl },
    fieldLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACE.sm },
    fieldLabel: { ...TYPE.label, color: COLORS.text.primary },
    fieldError: { ...TYPE.small, color: COLORS.error, marginTop: SPACE.xs },
    input: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
    inputFocused: { borderColor: COLORS.primary, backgroundColor: COLORS.background },
    inputError: { borderColor: COLORS.error },
    inputText: { flex: 1, ...TYPE.body, color: COLORS.text.primary, paddingHorizontal: SPACE.lg, paddingVertical: 14 },
    inputMultiline: { minHeight: 96 },
    inputIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
    picker: { paddingHorizontal: SPACE.lg },
    pickerText: { ...TYPE.body, color: COLORS.text.primary },
    pickerPlaceholder: { color: COLORS.text.placeholder },

    sheetOverlay: { flex: 1, backgroundColor: COLORS.overlay, justifyContent: 'flex-end' },
    sheet: { backgroundColor: COLORS.background, borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, maxHeight: '70%', padding: SPACE.xl },
    sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACE.sm },
    sheetRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, minHeight: 52, paddingVertical: SPACE.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    rowTitle: { ...TYPE.body, color: COLORS.text.primary },
    rowSubtitle: { ...TYPE.small, color: COLORS.text.secondary, marginTop: 2, textTransform: 'capitalize' },

    chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: SPACE.lg, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
    chipSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
    chipText: { ...TYPE.label, color: COLORS.text.secondary },
    chipTextSelected: { color: COLORS.text.onPrimary },
    badge: { paddingHorizontal: SPACE.sm, paddingVertical: SPACE.xs, borderRadius: RADIUS.sm },
    badgeText: { ...TYPE.caption, fontWeight: '600', textTransform: 'capitalize' },
    routeBadge: { minWidth: 52, alignItems: 'center', paddingHorizontal: SPACE.md, paddingVertical: 6, borderRadius: RADIUS.sm, backgroundColor: COLORS.primarySoft },
    routeBadgeText: { ...TYPE.bodyStrong, color: COLORS.primary },

    message: { alignItems: 'center', paddingVertical: SPACE.xxl, paddingHorizontal: SPACE.xl, gap: SPACE.sm },
    messageTitle: { ...TYPE.bodyStrong, color: COLORS.text.primary, textAlign: 'center' },
    messageText: { ...TYPE.small, color: COLORS.text.secondary, textAlign: 'center', lineHeight: 20 },
    messageButton: { marginTop: SPACE.sm, minHeight: TOUCH },
    notice: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, padding: SPACE.lg, borderRadius: RADIUS.md, backgroundColor: COLORS.errorSoft },
    noticeText: { flex: 1, ...TYPE.small, color: COLORS.text.primary },
    loading: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: SPACE.lg, backgroundColor: COLORS.background },

    auth: { flex: 1, backgroundColor: COLORS.primary },
    authScroll: { flexGrow: 1 },
    authTop: { paddingBottom: 48, paddingHorizontal: SPACE.xl, alignItems: 'center' },
    authTitle: { ...TYPE.display, color: COLORS.text.onPrimary, textAlign: 'center' },
    authSubtitle: { ...TYPE.body, color: COLORS.text.onPrimaryMuted, textAlign: 'center', marginTop: SPACE.sm },
    authPanel: { flexGrow: 1, backgroundColor: COLORS.background, borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingHorizontal: SPACE.xl, paddingTop: SPACE.xxl },
});
