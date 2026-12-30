// Extends app.json with values that must not be committed.
// Set GOOGLE_MAPS_ANDROID_API_KEY in app/.env.local or as an EAS environment
// variable. Without it, Android builds succeed but every map is blank.
// iOS uses Apple Maps (react-native-maps' default) and needs no key.
module.exports = ({ config }) => {
    const apiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

    if (!apiKey) {
        const message = 'GOOGLE_MAPS_ANDROID_API_KEY is not set, so maps will not load on Android.';
        const isAndroidRelease =
            process.env.EAS_BUILD_PROFILE === 'production' &&
            process.env.EAS_BUILD_PLATFORM === 'android';
        if (isAndroidRelease) throw new Error(message);
        console.warn(message);
        return config;
    }

    return {
        ...config,
        android: { ...config.android, config: { googleMaps: { apiKey } } },
    };
};
