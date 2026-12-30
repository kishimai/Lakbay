import React from 'react';
import { Tabs } from 'expo-router';
import { useAuth } from '../../providers/AuthProvider';
import { useProfile } from "../../lib/useProfile";
import { Loading } from '../../components/ui';

const PASSENGER = ['home.passenger', 'routes.passenger', 'account.passenger'];
const OPERATOR = ['home.operator', 'routes.operator', 'account.operator'];

// Keeps the main screens open in the background. There is no bottom menu: the screens
// link to each other with their own buttons.
export default function MainLayout() {
    const { session, isLoading } = useAuth();
    const { profile, error: profileError } = useProfile(session);

    // Wait to learn who this is. Changing the order below later would
    // send an operator to the passenger home screen.
    if (isLoading || (session && !profile && !profileError)) return <Loading />;

    // The first screen is where the phone's own back button leads
    const isOperator = !!session && profile?.role === "operator";
    const screens = isOperator ? [...OPERATOR, ...PASSENGER] : [...PASSENGER, ...OPERATOR];

    return (
        <Tabs tabBar={() => null} screenOptions={{ headerShown: false }}>
            {screens.map(name => <Tabs.Screen key={name} name={name} />)}
        </Tabs>
    );
}
