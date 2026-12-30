// Supabase signs its one-time email links with crypto.getRandomValues and
// crypto.subtle.digest, which React Native does not provide.
import * as ExpoCrypto from 'expo-crypto';

const scope = globalThis as any;

if (!scope.crypto) scope.crypto = {};
if (typeof scope.crypto.getRandomValues !== 'function') {
    scope.crypto.getRandomValues = ExpoCrypto.getRandomValues;
}
if (!scope.crypto.subtle) {
    scope.crypto.subtle = {
        digest: (algorithm: string, data: BufferSource) =>
            ExpoCrypto.digest(algorithm as ExpoCrypto.CryptoDigestAlgorithm, data),
    };
}
