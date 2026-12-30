// The one place that defines how Lakbay looks. Screens use these values and the
// components in ui.jsx instead of their own colors, sizes and corners.

export const COLORS = {
    // White text on `primary` and `primary` text on white both pass WCAG AA
    primary: '#1070B8',
    primarySoft: '#E8F3FC',
    primaryBorder: '#C5DFF4',
    background: '#FFFFFF',
    surface: '#F6F8FA',
    text: {
        primary: '#111827',
        secondary: '#4B5563',
        placeholder: '#6B7280',
        onPrimary: '#FFFFFF',
        onPrimaryMuted: 'rgba(255, 255, 255, 0.9)',
    },
    // Decorative icons only: too light for text
    iconMuted: '#9CA3AF',
    border: '#E5E7EB',
    success: '#047857',
    successSoft: '#E7F6F0',
    warning: '#B45309',
    warningSoft: '#FDF3E3',
    error: '#DC2626',
    errorSoft: '#FDECEC',
    overlay: 'rgba(17, 24, 39, 0.5)',
};

// Map pins, by kind of place
export const PLACE_COLORS = {
    terminal: '#7C3AED',
    stop: COLORS.success,
    landmark: COLORS.warning,
    hub: COLORS.error,
};

/** @type {Record<string, import('react-native').TextStyle>} */
export const TYPE = {
    display: { fontSize: 40, fontWeight: '800', letterSpacing: -0.5 },
    title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.3 },
    heading: { fontSize: 18, fontWeight: '700' },
    bodyStrong: { fontSize: 16, fontWeight: '600' },
    body: { fontSize: 16, fontWeight: '400' },
    label: { fontSize: 14, fontWeight: '600' },
    small: { fontSize: 14, fontWeight: '400' },
    caption: { fontSize: 12, fontWeight: '500' },
};

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32 };

export const RADIUS = { sm: 8, md: 12, lg: 16, sheet: 24, full: 999 };

// Smallest comfortable touch target
export const TOUCH = 44;

// For things that float over the map
export const SHADOW = {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
};
