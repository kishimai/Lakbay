// The one place that defines how Lakbay looks. Screens use these values and the
// components in ui.jsx instead of their own colors, sizes and corners.

export const COLORS = {
    // White text on `primary` and `primary` text on white both pass WCAG AA
    primary: '#1070B8',
    primaryDark: '#0E5C99',
    primarySoft: '#E6F2FC',
    primaryBorder: '#C5DFF4',
    background: '#FFFFFF',
    // Behind white cards
    page: '#EDF4FA',
    surface: '#F6F8FA',
    text: {
        primary: '#0B2A42',
        secondary: '#4A6275',
        placeholder: '#5B7183',
        onPrimary: '#FFFFFF',
        onPrimaryMuted: 'rgba(255, 255, 255, 0.9)',
    },
    // Decorative icons only: too light for text
    iconMuted: '#9CA3AF',
    border: '#DFE9F1',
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

// Black or white, whichever is easier to read on this color. Route colors can be anything.
export const textOn = (hex) => {
    const [r, g, b] = [1, 3, 5].map(i => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.22 ? COLORS.text.primary : COLORS.text.onPrimary;
};

// Loaded in app/_layout.jsx. Each weight is its own family: with a custom font,
// Android ignores or fakes `fontWeight`, so use these instead.
export const FONTS = {
    regular: 'PlusJakartaSans_500Medium',
    semibold: 'PlusJakartaSans_600SemiBold',
    bold: 'PlusJakartaSans_700Bold',
    heavy: 'PlusJakartaSans_800ExtraBold',
};

/** @type {Record<string, import('react-native').TextStyle>} */
export const TYPE = {
    display: { fontSize: 40, fontFamily: FONTS.heavy, letterSpacing: -0.5 },
    title: { fontSize: 26, fontFamily: FONTS.heavy, letterSpacing: -0.3 },
    heading: { fontSize: 18, fontFamily: FONTS.heavy },
    bodyStrong: { fontSize: 16, fontFamily: FONTS.bold },
    body: { fontSize: 16, fontFamily: FONTS.regular },
    label: { fontSize: 14, fontFamily: FONTS.bold },
    small: { fontSize: 14, fontFamily: FONTS.regular },
    caption: { fontSize: 12, fontFamily: FONTS.semibold },
};

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32 };

export const RADIUS = { sm: 8, md: 12, lg: 16, sheet: 24, full: 999 };

// Smallest comfortable touch target
export const TOUCH = 44;

// For things that float over the map or a blue header
export const SHADOW = {
    shadowColor: '#0B2A42',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
};

// For white cards on the page color
export const CARD_SHADOW = { ...SHADOW, shadowOpacity: 0.07, elevation: 2 };
