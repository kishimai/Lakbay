// Profiles shared by every mounted useProfile hook, so that a change made on
// one screen (such as creating an account) shows on the screens beneath it.
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

const entries = new Map();
const listeners = new Set();

export function getCachedProfile(userId) {
    const entry = entries.get(userId);
    if (!entry || Date.now() - entry.timestamp >= CACHE_TTL) return null;
    return entry.profile;
}

export function setCachedProfile(userId, profile) {
    entries.set(userId, { profile, timestamp: Date.now() });
    listeners.forEach(listener => listener(userId, profile));
}

export function clearCachedProfile(userId) {
    entries.delete(userId);
}

export function subscribeToProfiles(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}
