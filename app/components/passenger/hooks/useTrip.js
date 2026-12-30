import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';

// The server decides whether a trip counts. These match its rules, for the messages.
const MIN_TRIP_MS = 3 * 60 * 1000;
const MAX_TRIP_MS = 12 * 60 * 60 * 1000;

export const isShortTrip = (trip) => Date.now() - new Date(trip.started_at) < MIN_TRIP_MS;

// The open trip lives in the database, so it is still there after the app closes.
export function useTrip(session) {
    const [trip, setTrip] = useState(null);
    const [busy, setBusy] = useState(false);
    const userId = session?.user?.id;

    useEffect(() => {
        let current = true;
        setTrip(null);
        if (!userId) return;
        supabase
            .from('trips')
            .select('*')
            .eq('passenger_id', userId)
            .eq('status', 'active')
            .gte('started_at', new Date(Date.now() - MAX_TRIP_MS).toISOString())
            .maybeSingle()
            .then(({ data, error }) => {
                if (error) console.warn('Could not load the open trip:', error.message);
                // A trip started while this was loading is newer
                else if (current && data) setTrip(existing => existing || data);
            });
        return () => { current = false; };
    }, [userId]);

    const call = useCallback(async (name, args) => {
        setBusy(true);
        try {
            const { data, error } = await supabase.rpc(name, args);
            if (error) throw error;
            return data;
        } finally {
            setBusy(false);
        }
    }, []);

    const startTrip = useCallback(async (destinationName, routeIds) => {
        const started = await call('start_trip', { p_destination_name: destinationName, p_route_ids: routeIds });
        setTrip(started);
    }, [call]);

    const finishTrip = useCallback(async () => {
        const finished = await call('finish_trip', { p_trip_id: trip.id });
        setTrip(null);
        return finished;
    }, [call, trip]);

    const cancelTrip = useCallback(async () => {
        await call('cancel_trip', { p_trip_id: trip.id });
        setTrip(null);
    }, [call, trip]);

    return { trip, busy, startTrip, finishTrip, cancelTrip };
}
