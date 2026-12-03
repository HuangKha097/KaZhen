"use client";

import Image from "next/image";
import { ArrowDown } from "lucide-react";
import { useUi } from "./ui-provider";

export function FeaturedLessonBanner() {
  const { t } = useUi();
  return (
    <div className="featured-banner">
      <Image
        className="featured-banner-image"
        src="/images/banners/kazhen-home-banner.png"
        width={2172}
        height={724}
        sizes="(max-width: 1023px) 100vw, 1076px"
        alt=""
        loading="eager"
        fetchPriority="high"
      />
      <a href="#lessons" className="primary featured-banner-cta">
        {t("Học ngay", "Start learning")}
        <ArrowDown size={16} aria-hidden="true" />
      </a>
    </div>
  );
}
