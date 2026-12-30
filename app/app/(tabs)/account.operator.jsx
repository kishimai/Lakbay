import { View } from "react-native";
import { supabase } from "../../lib/supabase";
import { router } from "expo-router";
import { Button, ScreenHeader } from "../../components/ui";
import { COLORS, SPACE } from "../../components/theme";

export default function OperatorAccount() {
    async function signOut() {
        await supabase.auth.signOut();
        router.replace("/login");
    }

    return (
        <View style={{ flex: 1, backgroundColor: COLORS.background }}>
            <ScreenHeader title="Account" subtitle="Operator privileges enabled." />
            <Button label="Sign out" icon="log-out" variant="danger" onPress={signOut} style={{ marginHorizontal: SPACE.xl }} />
        </View>
    );
}
