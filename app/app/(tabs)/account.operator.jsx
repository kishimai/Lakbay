import { StyleSheet, View } from "react-native";
import { supabase } from "../../lib/supabase";
import { router } from "expo-router";
import { Card, CardRow, HEADER_OVERLAP, ScreenHeader } from "../../components/ui";
import { COLORS, SPACE } from "../../components/theme";

export default function OperatorAccount() {
    async function signOut() {
        await supabase.auth.signOut();
        router.replace("/login");
    }

    return (
        <View style={styles.container}>
            <ScreenHeader title="Account" subtitle="Operator privileges enabled." backLabel="Back to home" onBack={() => router.navigate("/home.operator")} />
            <Card style={styles.card}>
                <CardRow icon="log-out" title="Sign out" onPress={signOut} last />
            </Card>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.page },
    card: { marginTop: -HEADER_OVERLAP, marginHorizontal: SPACE.xl },
});
