import { useLayoutEffect, useMemo, useState } from "react";
import { Animated, PanResponder, Platform, View } from "react-native";
import { pageCount } from "@/services/quran-repository";
import { Page, type Highlights } from "./page";
import { useReducedMotion } from "@/components/reduced-motion";
import type { ThemeName } from "@/theme";
interface Props {
  page: number;
  theme: ThemeName;
  roomy: boolean;
  paint: Highlights;
  toggle: () => void;
  select: (n: number) => void;
  turn: (n: number) => void;
}
export function Pager(props: Props) {
  const [{ width, height }, size] = useState({ width: 0, height: 0 }),
    [offset] = useState(() => new Animated.Value(0));
  const [center, setCenter] = useState(props.page);
  const turn = props.turn,
    busy = props.page !== center;
  const reduce = useReducedMotion();
  if (busy && (reduce || Math.abs(props.page - center) > 1))
    setCenter(props.page);
  useLayoutEffect(() => {
    offset.setValue(0);
  }, [center, width, offset]);
  useLayoutEffect(() => {
    if (props.page === center || !width) return;
    const target = props.page;
    offset.stopAnimation();

    Animated.timing(offset, {
      toValue: (target - center) * width,
      duration: 160,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setCenter(target);
      }
    });
    return () => offset.stopAnimation();
  }, [props.page, center, width, offset, reduce]);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          !busy && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_, g) =>
          offset.setValue(
            (center === 1 && g.dx < 0) || (center === pageCount && g.dx > 0)
              ? 0
              : Math.max(-width, Math.min(width, g.dx)),
          ),
        onPanResponderRelease: (_, g) => {
          const step = g.dx > 0 ? 1 : -1,
            next = center + step;
          if (
            (Math.abs(g.dx) > width * 0.16 || Math.abs(g.vx) > 0.45) &&
            next >= 1 &&
            next <= pageCount
          )
            turn(next);
          else
            Animated.timing(offset, {
              toValue: 0,
              duration: reduce ? 0 : 120,
              useNativeDriver: true,
            }).start();
        },
        onPanResponderTerminate: () => offset.setValue(0),
      }),
    [center, width, offset, reduce, turn, busy],
  );
  return (
    <View
      style={{
        flex: 1,
        overflow: "hidden",
        direction: "ltr",
        ...(Platform.OS === "web" && { touchAction: "pan-y" }),
      }}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        size((old) =>
          old.width === w && old.height === h ? old : { width: w, height: h },
        );
      }}
      {...pan.panHandlers}
    >
      {width > 0 && height > 0 && (
        <Animated.View
          style={{ width, height, transform: [{ translateX: offset }] }}
        >
          {[center + 1, center, center - 1]
            .filter((n) => n >= 1 && n <= pageCount)
            .map((n) => (
              <View
                key={n}
                accessibilityElementsHidden={n !== center}
                importantForAccessibility={
                  n === center ? "auto" : "no-hide-descendants"
                }
                style={{
                  position: "absolute",
                  left: (center - n) * width,
                  top: 0,
                  width,
                  height,
                }}
              >
                <Page
                  number={n}
                  width={width}
                  height={height}
                  theme={props.theme}
                  roomy={props.roomy}
                  paint={props.paint}
                  select={props.select}
                  toggle={props.toggle}
                />
              </View>
            ))}
        </Animated.View>
      )}
    </View>
  );
}
