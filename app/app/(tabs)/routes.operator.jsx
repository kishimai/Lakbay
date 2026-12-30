import { View } from "react-native";
import { ScreenHeader } from "../../components/ui";
import { COLORS } from "../../components/theme";

export default function OperatorRoutes() {
    return (
        <View style={{ flex: 1, backgroundColor: COLORS.background }}>
            <ScreenHeader title="Assigned routes" subtitle="Routes requiring monitoring or validation." />
        </View>
    );
}
