import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Card, CardRow, HEADER_OVERLAP, ScreenHeader } from "../../components/ui";
import { COLORS, SPACE } from "../../components/theme";

export default function OperatorHome() {
    return (
        <View style={styles.container}>
            <ScreenHeader title="Field operator" subtitle="Monitor and validate transport operations." />
            <Card style={styles.card}>
                <CardRow icon="map" title="Assigned routes" subtitle="Routes to monitor or validate" onPress={() => router.push("/routes.operator")} />
                <CardRow icon="user" title="Account" onPress={() => router.push("/account.operator")} last />
            </Card>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.page },
    card: { marginTop: -HEADER_OVERLAP, marginHorizontal: SPACE.xl },
});
