import { View } from "react-native";
import { ScreenHeader } from "../../components/ui";
import { COLORS } from "../../components/theme";

export default function OperatorHome() {
    return (
        <View style={{ flex: 1, backgroundColor: COLORS.background }}>
            <ScreenHeader title="Field operator" subtitle="Monitor and validate transport operations." />
        </View>
    );
}
