import React from 'react';
import { router } from 'expo-router';
import { CardRow, StatusBadge } from '../ui';

// One submitted place or route. Opens its details.
export default function SubmissionRow({ item, last }) {
    const kind = item.subtitle && item.subtitle.charAt(0).toUpperCase() + item.subtitle.slice(1);
    return (
        <CardRow
            icon={item.icon}
            title={item.title}
            subtitle={[kind, new Date(item.date).toLocaleDateString()].filter(Boolean).join(', ')}
            right={<StatusBadge status={item.status} />}
            accessibilityLabel={[item.title, item.subtitle, item.status].filter(Boolean).join(', ')}
            accessibilityHint="Opens this submission"
            onPress={() => router.push({
                pathname: '/contributor/submission-detail',
                params: { id: item.id, type: item.type },
            })}
            last={last}
        />
    );
}
