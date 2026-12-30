import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { Card, HEADER_OVERLAP, Message, ScreenHeader } from "../../components/ui";
import { COLORS, SPACE } from "../../components/theme";

export default function OperatorRoutes() {
    return (
        <View style={styles.container}>
            <ScreenHeader title="Assigned routes" subtitle="Routes requiring monitoring or validation." backLabel="Back to home" onBack={() => router.navigate("/home.operator")} />
            <Card style={styles.card}>
                <Message icon="map" text="Assigned routes can't be viewed in the app yet." />
            </Card>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: COLORS.page },
    card: { marginTop: -HEADER_OVERLAP, marginHorizontal: SPACE.xl },
});
