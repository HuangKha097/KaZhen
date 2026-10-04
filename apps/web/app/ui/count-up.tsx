"use client";

import { animate, useInView, useMotionValue } from "motion/react";
import { useCallback, useEffect, useRef } from "react";

export interface CountUpProps {
  to: number;
  from?: number;
  direction?: "up" | "down";
  delay?: number;
  duration?: number;
  className?: string;
  startWhen?: boolean;
  separator?: string;
  decimals?: number;
  onStart?: () => void;
  onEnd?: () => void;
}

/**
 * React Bits - Count Up
 * Snappy animated number transitions using motion animate and motionValue.
 * https://www.reactbits.dev/text-animations/count-up
 */
export function CountUp({
  to,
  from = 0,
  direction = "up",
  delay = 0,
  duration = 0.8,
  className = "",
  startWhen = true,
  separator = "",
  decimals,
  onStart,
  onEnd,
}: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const startVal = direction === "down" ? to : from;
  const targetVal = direction === "down" ? from : to;
  const motionValue = useMotionValue(startVal);

  const isInView = useInView(ref, { once: true, margin: "0px" });

  const getDecimalPlaces = (num: number): number => {
    const str = num.toString();
    if (str.includes(".")) {
      const dec = str.split(".")[1];
      if (dec && parseInt(dec, 10) !== 0) {
        return dec.length;
      }
    }
    return 0;
  };

  const effectiveDecimals =
    decimals !== undefined
      ? decimals
      : Math.max(getDecimalPlaces(from), getDecimalPlaces(to));

  const formatValue = useCallback(
    (latest: number) => {
      const options: Intl.NumberFormatOptions = {
        useGrouping: Boolean(separator),
        minimumFractionDigits: effectiveDecimals,
        maximumFractionDigits: effectiveDecimals,
      };

      const formattedNumber = new Intl.NumberFormat("en-US", options).format(latest);

      return separator ? formattedNumber.replace(/,/g, separator) : formattedNumber;
    },
    [effectiveDecimals, separator]
  );

  useEffect(() => {
    if (ref.current) {
      ref.current.textContent = formatValue(startVal);
    }
  }, [startVal, formatValue]);

  useEffect(() => {
    if (!isInView || !startWhen) return;

    if (typeof onStart === "function") {
      onStart();
    }

    let animationControls: { stop: () => void } | null = null;

    const timeoutId = setTimeout(() => {
      // Snappy cubic-bezier easeOut curve: fast takeoff, crisp finish without endless drag
      animationControls = animate(motionValue, targetVal, {
        duration: Math.max(duration, 0.2),
        ease: [0.16, 1, 0.3, 1],
        onComplete: () => {
          if (ref.current) {
            ref.current.textContent = formatValue(targetVal);
          }
          if (typeof onEnd === "function") {
            onEnd();
          }
        },
      });
    }, delay * 1000);

    return () => {
      clearTimeout(timeoutId);
      if (animationControls) {
        animationControls.stop();
      }
    };
  }, [isInView, startWhen, motionValue, targetVal, delay, duration, onStart, onEnd, formatValue]);

  useEffect(() => {
    const unsubscribe = motionValue.on("change", (latest: number) => {
      if (ref.current) {
        ref.current.textContent = formatValue(latest);
      }
    });

    return () => unsubscribe();
  }, [motionValue, formatValue]);

  return <span className={className} ref={ref} />;
}

export default CountUp;
