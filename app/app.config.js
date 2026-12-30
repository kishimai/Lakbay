// Extends app.json with values that must not be committed.
// Set GOOGLE_MAPS_ANDROID_API_KEY in app/.env.local or as an EAS environment
// variable. Without it every Android map is blank, so EAS Android builds fail.
// iOS uses Apple Maps (react-native-maps' default) and needs no key.
module.exports = ({ config }) => {
    const apiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

    if (!apiKey) {
        const message = 'GOOGLE_MAPS_ANDROID_API_KEY is not set, so maps will not load on Android.';
        // EAS sets this only on its build servers. Stop there instead of giving
        // testers an app with blank maps.
        if (process.env.EAS_BUILD_PLATFORM === 'android') throw new Error(message);
        console.warn(message);
        return config;
    }

    return {
        ...config,
        android: { ...config.android, config: { googleMaps: { apiKey } } },
    };
};
