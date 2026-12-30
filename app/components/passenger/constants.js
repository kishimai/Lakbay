import { Dimensions } from 'react-native';

const { height } = Dimensions.get('window');

export const SCREEN_HEIGHT = height;

// Stays under the server's limit of 1,000 rows per request
export const ROUTES_PAGE_SIZE = 500;

// Directions search every route, but drawing them all would slow the phone down
export const MAX_ROUTES_SHOWN = 10;

// Minimalist Map Style - Hides all labels
export const minimalMapStyle = [
    { featureType: "all", elementType: "labels", stylers: [{ visibility: "off" }] },
    { featureType: "administrative", elementType: "all", stylers: [{ visibility: "off" }] },
    { featureType: "poi", elementType: "all", stylers: [{ visibility: "off" }] },
    { featureType: "road", elementType: "geometry", stylers: [{ visibility: "on" }] },
    { featureType: "road", elementType: "labels", stylers: [{ visibility: "off" }] },
    { featureType: "transit", elementType: "all", stylers: [{ visibility: "off" }] },
    { featureType: "water", elementType: "geometry", stylers: [{ visibility: "on" }] },
    { featureType: "water", elementType: "labels", stylers: [{ visibility: "off" }] },
    { featureType: "landscape", elementType: "all", stylers: [{ visibility: "on" }] }
];

// Add to your existing constants file
export const MAP_CONSTANTS = {
    MIN_ZOOM: 10,
    MAX_ZOOM: 18,
    ROUTE_WIDTH: 4,
    ACTIVE_ROUTE_WIDTH: 6,
    ANIMATION_DURATION: 300,
};

export const ANIMATION = {
    BOTTOM_SHEET_SNAP_POINTS: ['20%', '50%', '90%'],
    FADE_DURATION: 200,
};

// Default region (Philippines center)
export const DEFAULT_REGION = {
    latitude: 12.8797,
    longitude: 121.7740,
    latitudeDelta: 5,
    longitudeDelta: 5,
};
