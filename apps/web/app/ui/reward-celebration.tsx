"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { AppIcon } from "./app-icon";

export interface RewardCelebrationData {
  previousXp: number;
  newXp: number;
  previousStreak: number;
  newStreak: number;
  xpAwarded: number;
  hasChanged: boolean;
  timestamp: number;
}

export const PENDING_REWARD_KEY = "kazhen_pending_reward";

export function setPendingReward(data: RewardCelebrationData) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(PENDING_REWARD_KEY, JSON.stringify(data));
  } catch {
    // sessionStorage not available or quota exceeded
  }
}

export function getPendingReward(): RewardCelebrationData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PENDING_REWARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RewardCelebrationData;
    // Expire if older than 10 minutes
    if (Date.now() - parsed.timestamp > 10 * 60 * 1000) {
      sessionStorage.removeItem(PENDING_REWARD_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingReward() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(PENDING_REWARD_KEY);
  } catch {
    // ignore
  }
}

interface Particle {
  id: number;
  type: "star" | "xp";
  size: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  arcX: number;
  arcY: number;
  delay: number;
  duration: number;
}

export function RewardCelebrationOverlay({
  onImpact,
  onComplete,
}: {
  onImpact?: () => void;
  onComplete?: () => void;
}) {
  const [particles, setParticles] = useState<Particle[]>([]);
  const hasImpacted = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Locate header progress items
    const headerEl = document.querySelector(".header-progress");
    const rect = headerEl?.getBoundingClientRect();

    const targetX = rect ? rect.left + rect.width * 0.7 : window.innerWidth - 90;
    const targetY = rect ? rect.top + rect.height * 0.5 : 32;

    const centerX = window.innerWidth / 2;
    const centerY = window.innerHeight * 0.65;

    const list: Particle[] = [];
    const count = 10;

    for (let i = 0; i < count; i++) {
      const isStar = i % 2 === 0;
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spreadRadius = 40 + Math.random() * 80;

      const startX = centerX + Math.cos(angle) * spreadRadius;
      const startY = centerY + Math.sin(angle) * spreadRadius;

      // Curve midpoint
      const midX = (startX + targetX) / 2 + (Math.random() - 0.5) * 120;
      const midY = Math.min(startY, targetY) - (50 + Math.random() * 100);

      list.push({
        id: i,
        type: isStar ? "star" : "xp",
        size: isStar ? 28 : 26,
        startX,
        startY,
        targetX: targetX + (Math.random() - 0.5) * 30,
        targetY: targetY + (Math.random() - 0.5) * 15,
        arcX: midX,
        arcY: midY,
        delay: 0.05 + i * 0.07,
        duration: 0.85 + Math.random() * 0.2,
      });
    }

    setParticles(list);

    // Trigger impact event at roughly halfway
    const impactTimer = setTimeout(() => {
      if (!hasImpacted.current) {
        hasImpacted.current = true;
        onImpact?.();
        window.dispatchEvent(new CustomEvent("kazhen:reward-impact"));
      }
    }, 600);

    // Complete whole celebration
    const endTimer = setTimeout(() => {
      onComplete?.();
    }, 2200);

    return () => {
      clearTimeout(impactTimer);
      clearTimeout(endTimer);
    };
  }, [onImpact, onComplete]);

  return (
    <div
      className="fixed inset-0 pointer-events-none z-[9999] overflow-hidden"
      aria-hidden="true"
    >
      <AnimatePresence>
        {particles.map((p) => (
          <motion.div
            key={p.id}
            initial={{
              x: p.startX,
              y: p.startY,
              scale: 0.2,
              opacity: 0,
              rotate: 0,
            }}
            animate={{
              x: [p.startX, p.arcX, p.targetX],
              y: [p.startY, p.arcY, p.targetY],
              scale: [0.2, 1.35, 1.1, 0.4],
              opacity: [0, 1, 1, 0],
              rotate: [0, p.type === "star" ? 180 : -90, p.type === "star" ? 360 : 0],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              filter: "drop-shadow(0 4px 12px rgba(234, 179, 8, 0.6))",
            }}
          >
            <AppIcon name={p.type} size={p.size} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
