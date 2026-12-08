import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";

export interface ChatChip {
  key: string;
  testID: string;
  label: string;
  tone: "primary" | "secondary" | "ghost";
  disabled: boolean;
  loading: boolean;
  onPress: () => void;
}

const VARIANT_BY_TONE = {
  primary: "default",
  secondary: "outline",
  ghost: "ghost",
} as const;

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
  },
  // Brand rose replaces accent on the onboarding chat's primary and secondary chips.
  brandPrimary: {
    backgroundColor: theme.colors.brandRose,
    borderColor: theme.colors.brandRose,
  },
  brandPrimaryText: {
    color: theme.colors.brandRoseForeground,
  },
  brandSecondary: {
    borderColor: theme.colors.brandRose,
  },
  brandSecondaryText: {
    color: theme.colors.brandRose,
  },
}));

// Read inside render, not at module scope, so Unistyles keeps the theme values live.
function brandStyleFor(tone: ChatChip["tone"]) {
  if (tone === "primary") {
    return { style: styles.brandPrimary, textStyle: styles.brandPrimaryText };
  }
  if (tone === "secondary") {
    return { style: styles.brandSecondary, textStyle: styles.brandSecondaryText };
  }
  return { style: undefined, textStyle: undefined };
}

export function ChatChips({ chips }: { chips: readonly ChatChip[] }) {
  return (
    <View style={styles.row}>
      {chips.map((chip) => {
        const brand = brandStyleFor(chip.tone);
        return (
          <Button
            key={chip.key}
            variant={VARIANT_BY_TONE[chip.tone]}
            style={brand.style}
            textStyle={brand.textStyle}
            disabled={chip.disabled}
            loading={chip.loading}
            onPress={chip.onPress}
            testID={chip.testID}
          >
            {chip.label}
          </Button>
        );
      })}
    </View>
  );
}
