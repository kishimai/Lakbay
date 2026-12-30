// Finds the best jeepney trip between two points, by riding one route or by
// transferring once between two. Kept free of React so that it can be tested.

export const MAX_WALK = 2000; // metres to or from a stop
export const TRANSFER_DIST = 300; // metres between two routes

const METERS_PER_DEGREE_LAT = 6371e3 * Math.PI / 180;

export const haversineDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3;
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) *
        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
};

const distanceBetween = (a, b) => haversineDistance(a.latitude, a.longitude, b.latitude, b.longitude);

const findNearestStop = (point, stops) => {
    let index = -1;
    let distance = Infinity;
    stops.forEach((stop, idx) => {
        const dist = distanceBetween(point, stop);
        if (dist < distance) {
            distance = dist;
            index = idx;
        }
    });
    return { index, distance };
};

// Distance ridden from the first stop to each stop
const measureRide = (stops) => {
    const travelled = [0];
    for (let i = 1; i < stops.length; i++) {
        travelled.push(travelled[i - 1] + distanceBetween(stops[i - 1], stops[i]));
    }
    return travelled;
};

const isBetter = (walk, ride, best) =>
    !best || walk < best.walk || (walk === best.walk && ride < best.ride);

/**
 * Returns the trip with the least walking, or null when no route fits:
 *   { type: 'single', route, userStopIndex, destStopIndex, ... } or
 *   { type: 'transfer', routeA, routeB, ... }
 */
export const findBestTrip = (routes, origin, destination) => {
    const candidates = routes
        .filter(route => route.normalizedPoints?.length)
        .map(route => {
            // Routes have no recorded stops, so any point on the line can be one
            const stops = route.normalizedPoints;
            return {
                route,
                stops,
                board: findNearestStop(origin, stops),
                alight: findNearestStop(destination, stops),
            };
        })
        .filter(c => c.board.distance <= MAX_WALK || c.alight.distance <= MAX_WALK);
    candidates.forEach(c => { c.travelled = measureRide(c.stops); });

    let bestSingle = null;
    for (const { route, stops, board, alight, travelled } of candidates) {
        if (alight.index <= board.index) continue;
        if (board.distance > MAX_WALK || alight.distance > MAX_WALK) continue;
        const walk = board.distance + alight.distance;
        const ride = travelled[alight.index] - travelled[board.index];
        if (isBetter(walk, ride, bestSingle)) {
            bestSingle = {
                type: 'single',
                walk,
                ride,
                route,
                userStopIndex: board.index,
                destStopIndex: alight.index,
                walkToDist: board.distance,
                walkFromDist: alight.distance,
                rideDist: ride,
                boardingStop: stops[board.index],
                alightingStop: stops[alight.index],
            };
        }
    }

    // A transfer is only used when it means less walking than the best single
    // ride, so pairs that already walk further than the best trip are skipped.
    let bestTransfer = null;
    const starts = candidates.filter(c => c.board.distance <= MAX_WALK);
    const ends = candidates.filter(c => c.alight.distance <= MAX_WALK);
    const maxLatGap = TRANSFER_DIST / METERS_PER_DEGREE_LAT;

    for (const a of starts) {
        for (const b of ends) {
            if (a.route.id === b.route.id) continue;
            const fixedWalk = a.board.distance + b.alight.distance;
            if (bestSingle && fixedWalk >= bestSingle.walk) continue;
            if (bestTransfer && fixedWalk > bestTransfer.walk) continue;

            for (let i = a.board.index + 1; i < a.stops.length; i++) {
                const stopA = a.stops[i];
                for (let j = 0; j < b.alight.index; j++) {
                    const stopB = b.stops[j];
                    // Cheap check first: most stops are nowhere near each other
                    if (Math.abs(stopA.latitude - stopB.latitude) > maxLatGap) continue;
                    const transferDist = distanceBetween(stopA, stopB);
                    if (transferDist > TRANSFER_DIST) continue;

                    const walk = fixedWalk + transferDist;
                    const ride1 = a.travelled[i] - a.travelled[a.board.index];
                    const ride2 = b.travelled[b.alight.index] - b.travelled[j];
                    if (isBetter(walk, ride1 + ride2, bestTransfer)) {
                        bestTransfer = {
                            type: 'transfer',
                            walk,
                            ride: ride1 + ride2,
                            routeA: a.route,
                            routeB: b.route,
                            boardStop: a.stops[a.board.index],
                            transferStopA: stopA,
                            transferStopB: stopB,
                            destStop: b.stops[b.alight.index],
                            walk1Dist: a.board.distance,
                            ride1Dist: ride1,
                            walkTransferDist: transferDist,
                            ride2Dist: ride2,
                            walk2Dist: b.alight.distance,
                            boardIndex: a.board.index,
                            transferIndexA: i,
                            transferIndexB: j,
                            destIndex: b.alight.index,
                        };
                    }
                }
            }
        }
    }

    if (bestSingle && (!bestTransfer || bestSingle.walk <= bestTransfer.walk)) return bestSingle;
    return bestTransfer;
};

const NAMED_PLACE_DIST = 150; // metres

/** Name of the mapped place closest to a point on a route, or null if none is near. */
export const findPlaceName = (point, places) => {
    let name = null;
    let nearest = NAMED_PLACE_DIST;
    for (const place of places || []) {
        if (!place.name || !place.coordinate) continue;
        const distance = distanceBetween(point, place.coordinate);
        if (distance <= nearest) {
            nearest = distance;
            name = place.name;
        }
    }
    return name;
};
