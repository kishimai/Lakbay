import test from 'node:test';
import assert from 'node:assert/strict';
import { findBestTrip, findPlaceName } from './directions.js';

const at = (latitude, longitude) => ({ latitude, longitude });
const line = (id, ...points) => ({ id, code: id, normalizedPoints: points.map(p => at(...p)) });

// About 1.1 km between points
const eastbound = line('A', [14.60, 121.00], [14.60, 121.01], [14.60, 121.02], [14.60, 121.03]);
const northbound = line('B', [14.601, 121.03], [14.61, 121.03], [14.62, 121.03], [14.63, 121.03]);

test('rides one route from the closest point to the closest point', () => {
    const trip = findBestTrip([eastbound], at(14.601, 121.00), at(14.601, 121.03));
    assert.equal(trip.type, 'single');
    assert.deepEqual([trip.userStopIndex, trip.destStopIndex], [0, 3]);
    assert.ok(Math.abs(trip.rideDist - 3228) < 10);
});

test('does not ride a route backwards', () => {
    assert.equal(findBestTrip([eastbound], at(14.60, 121.03), at(14.60, 121.00)), null);
});

test('transfers between two routes', () => {
    const trip = findBestTrip([northbound, eastbound], at(14.60, 121.00), at(14.63, 121.03));
    assert.equal(trip.type, 'transfer');
    assert.deepEqual([trip.routeA.id, trip.routeB.id], ['A', 'B']);
    assert.deepEqual([trip.transferIndexA, trip.transferIndexB], [3, 0]);
});

test('finds the right route however far down the list it is', () => {
    const far = Array.from({ length: 1000 }, (_, i) => line(`far-${i}`, [16, 121 + i / 1e4], [16.1, 121 + i / 1e4]));
    const trip = findBestTrip([...far, eastbound], at(14.60, 121.00), at(14.60, 121.03));
    assert.equal(trip.route.id, 'A');
});

test('returns null for no routes, empty routes and places out of reach', () => {
    assert.equal(findBestTrip([], at(14.6, 121), at(14.6, 121.03)), null);
    assert.equal(findBestTrip([{ id: 'x', normalizedPoints: [] }], at(14.6, 121), at(14.6, 121.03)), null);
    assert.equal(findBestTrip([eastbound], at(14.6, 121), at(11, 123)), null);
});

test('names a stop only after a mapped place close to it', () => {
    const places = [
        { name: 'Market', coordinate: at(14.6010, 121) }, // 111 m
        { name: 'Terminal', coordinate: at(14.6005, 121) }, // 56 m
        { name: 'Church', coordinate: at(14.62, 121) },
    ];
    assert.equal(findPlaceName(at(14.60, 121), places), 'Terminal');
    assert.equal(findPlaceName(at(14.61, 121), places), null);
    assert.equal(findPlaceName(at(14.61, 121), undefined), null);
});

test('keeps the walk at each end within the limit', () => {
    // About 2.8 km to the route, although the destination is right on it
    assert.equal(findBestTrip([eastbound], at(14.625, 121.00), at(14.60, 121.03)), null);
    assert.equal(findBestTrip([eastbound], at(14.60, 121.00), at(14.625, 121.03)), null);
});
