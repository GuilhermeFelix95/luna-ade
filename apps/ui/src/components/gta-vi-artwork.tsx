import { Image, View } from "react-native";
import { useAppSettings } from "@/hooks/use-settings";
import { StyleSheet } from "react-native-unistyles";

/** Local decorative art for the optional GTA VI palettes. */
export function GtaViArtwork({
  isDark,
  compact,
  surface,
}: {
  isDark: boolean;
  compact: boolean;
  surface: "home" | "workspace";
}) {
  const wallpaperOpacity = getWallpaperOpacity(surface, isDark);
  return (
    <View pointerEvents="none" style={styles.artwork}>
      <Image
        source={require("../../assets/themes/gta-vi-sunset.png")}
        resizeMode="cover"
        style={[styles.wallpaper, { opacity: wallpaperOpacity }]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      {!compact ? (
        <Image
          source={require("../../assets/themes/gta-vi-characters.png")}
          resizeMode="contain"
          style={[styles.charactersHome, { opacity: getCharactersOpacity(surface, isDark) }]}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
    </View>
  );
}

function getWallpaperOpacity(surface: "home" | "workspace", isDark: boolean) {
  if (surface === "home") return isDark ? 0.38 : 0.14;
  return isDark ? 0.28 : 0.1;
}

function getCharactersOpacity(surface: "home" | "workspace", isDark: boolean) {
  if (surface === "home") return isDark ? 0.96 : 0.76;
  return isDark ? 0.65 : 0.4;
}

export function GtaViSidebarWallpaper() {
  const { settings } = useAppSettings();
  if (settings.theme !== "gtaViDark" && settings.theme !== "gtaViLight") return null;
  return (
    <View pointerEvents="none" style={styles.sidebarWallpaperFrame}>
      <Image
        source={require("../../assets/themes/gta-vi-sunset.png")}
        resizeMode="cover"
        style={[styles.sidebarWallpaper, { opacity: settings.theme === "gtaViDark" ? 0.2 : 0.1 }]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  artwork: {
    position: "absolute",
    inset: 0,
    overflow: "hidden",
  },
  wallpaper: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
  },
  charactersHome: {
    position: "absolute",
    right: 0,
    bottom: 180,
    width: "36%",
    height: "64%",
  },
  sidebarWallpaperFrame: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 150,
  },
  sidebarWallpaper: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: 150,
  },
}));
