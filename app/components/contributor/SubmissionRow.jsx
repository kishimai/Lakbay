import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { StatusBadge } from '../ui';
import { COLORS, SPACE, TYPE } from '../theme';

// One submitted place or route. Opens its details.
export default function SubmissionRow({ item }) {
    const date = new Date(item.date).toLocaleDateString();
    return (
        <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={[item.title, item.subtitle, item.status].filter(Boolean).join(', ')}
            accessibilityHint="Opens this submission"
            style={styles.row}
            onPress={() => router.push({
                pathname: '/contributor/submission-detail',
                params: { id: item.id, type: item.type },
            })}
            activeOpacity={0.7}
        >
            <Feather name={item.icon} size={20} color={COLORS.primary} />
            <View style={styles.info}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.detail}>{[item.subtitle, date].filter(Boolean).join(' · ')}</Text>
            </View>
            <StatusBadge status={item.status} />
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: SPACE.lg, paddingVertical: SPACE.md, borderBottomWidth: 1, borderBottomColor: COLORS.border },
    info: { flex: 1 },
    title: { ...TYPE.bodyStrong, color: COLORS.text.primary },
    detail: { ...TYPE.small, color: COLORS.text.secondary, marginTop: 2, textTransform: 'capitalize' },
});
