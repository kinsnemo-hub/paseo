import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { StyleSheet as RNStyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";
import { shouldRenderSyncedStatusLoader, type StatusLoaderBucket } from "@/utils/status-loader";

const SWEEP_WIDTH = 156;
const SWEEP_DURATION_MS = 2800;

export function SidebarWorkingRowGlow({ bucket }: { bucket: StatusLoaderBucket }) {
  const isPanelActive = useRetainedPanelActive();
  if (!isPanelActive || !shouldRenderSyncedStatusLoader({ bucket })) return null;
  return <WorkingRowGlow />;
}

function WorkingRowGlow() {
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const gradientId = `sidebar-working-row-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const SweepTrack = isWeb ? WebSweepTrack : NativeSweepTrack;

  return (
    <View
      style={styles.overlay}
      onLayout={reducedMotion ? undefined : (event) => setWidth(event.nativeEvent.layout.width)}
      testID="sidebar-working-row-glow"
    >
      <View style={styles.tint} />
      {!reducedMotion && width > 0 ? (
        <SweepTrack width={width}>
          <ThemedSweep gradientId={gradientId} uniProps={mapRunningColor} />
        </SweepTrack>
      ) : null}
    </View>
  );
}

function NativeSweepTrack({ width, children }: { width: number; children: ReactNode }) {
  const translateX = useSharedValue(-SWEEP_WIDTH);
  const sweepStyle = useAnimatedStyle(() => ({ transform: [{ translateX: translateX.get() }] }));

  useEffect(() => {
    translateX.set(-SWEEP_WIDTH);
    translateX.set(
      withRepeat(
        withTiming(width, { duration: SWEEP_DURATION_MS, easing: Easing.linear }),
        -1,
        false,
        undefined,
        ReduceMotion.System,
      ),
    );
    return () => cancelAnimation(translateX);
  }, [translateX, width]);

  return <Animated.View style={[sweepGeometry.track, sweepStyle]}>{children}</Animated.View>;
}

function WebSweepTrack({ width, children }: { width: number; children: ReactNode }) {
  const ref = useRef<View>(null);
  useEffect(() => {
    const element = ref.current;
    if (!(element instanceof HTMLElement)) return;
    const animation = element.animate(
      { transform: [`translateX(${-SWEEP_WIDTH}px)`, `translateX(${width}px)`] },
      { duration: SWEEP_DURATION_MS, easing: "linear", iterations: Infinity },
    );
    return () => animation.cancel();
  }, [width]);
  return (
    <View ref={ref} style={sweepGeometry.track}>
      {children}
    </View>
  );
}

function Sweep({ gradientId, color }: { gradientId: string; color: string }) {
  return (
    <Svg width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0%" stopColor={color} stopOpacity={0} />
          <Stop offset="44%" stopColor={color} stopOpacity={0.13} />
          <Stop offset="56%" stopColor={color} stopOpacity={0.29} />
          <Stop offset="100%" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
    </Svg>
  );
}

const ThemedSweep = withUnistyles(Sweep);
const mapRunningColor = (theme: Theme) => ({ color: theme.colors.statusDotRunning });

const sweepGeometry = RNStyleSheet.create({
  track: { position: "absolute", top: 0, bottom: 0, left: 0, width: SWEEP_WIDTH },
});

const styles = StyleSheet.create((theme) => ({
  overlay: {
    ...RNStyleSheet.absoluteFill,
    pointerEvents: "none",
    overflow: "hidden",
    borderRadius: theme.borderRadius.lg,
  },
  tint: {
    ...RNStyleSheet.absoluteFill,
    backgroundColor: theme.colors.statusDotRunning,
    opacity: 0.065,
  },
}));
