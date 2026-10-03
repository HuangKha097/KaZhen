"use client";

import { useState, type FocusEvent } from "react";
import { useReducedMotion } from "motion/react";
import { useUi } from "./ui-provider";
import MorphSlider from "./ui/react-bits/MorphSlider";

const BANNERS = [
  { image: "/images/banners/banner-study-book.jpg" },
  { image: "/images/banners/banner-cafe.jpg" },
  { image: "/images/banners/banner-conversation.jpg" },
  { image: "/images/banners/banner-journey.jpg" },
];

export function FeaturedLessonSlider() {
  const { t } = useUi();
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  return <section className="featured-banner" aria-label={t("Minh họa học tiếng Trung", "Chinese learning illustrations")}>
    <MorphSlider items={BANNERS} fit="cover" transition="melt" duration={0.65} intensity={0.3} aberration={0} drift={0} overlayColor="#FFE8D4" radius={0}
      showCaptions={false} showControls={false} showIndicators={false} autoplay={!reduced && !focused} autoplayDelay={6}
      onFocusCapture={() => setFocused(true)} onBlurCapture={(event: FocusEvent<HTMLDivElement>) => { setFocused(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)); }}
      labels={{ previous: "", next: "", carousel: t("Banner minh họa; dùng phím trái/phải để đổi ảnh", "Illustration banners; use left/right arrows to change image"), slides: "", slide: () => "" }} />
  </section>;
}
