import Image from "next/image";
import { appIconSources } from "./app-icon-assets";

export type AppIconName = keyof typeof appIconSources;

interface AppIconProps {
  name: AppIconName;
  size?: number;
  /** Leave empty beside text; icon-only controls need their own accessible label. */
  alt?: string;
  className?: string;
  /** Opt-in GPU-accelerated micro-animation for supported icons (streak, xp, star). */
  animated?: boolean;
}

export function AppIcon({ name, size = 24, alt = "", className = "", animated = false }: AppIconProps) {
  if (animated && name === "star") {
    return (
      <span
        className={`relative inline-flex items-center justify-center shrink-0 self-center leading-none ${className}`}
        style={{ width: size, height: size }}
      >
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          viewBox="0 0 50 50"
          aria-hidden="true"
        >
          <path
            className="anim-icon-sparkle-1"
            transform="translate(8, 8)"
            d="M0 -4 C0.5 -1 1 -0.5 4 0 C1 0.5 0.5 1 0 4 C-0.5 1 -1 0.5 -4 0 C-1 -0.5 -0.5 -1 0 -4 Z"
            fill="#FDE047"
          />
          <path
            className="anim-icon-sparkle-2"
            transform="translate(38, 12)"
            d="M0 -3 C0.4 -0.8 0.8 -0.4 3 0 C0.8 0.4 0.4 0.8 0 3 C-0.4 0.8 -0.8 0.4 -3 0 C-0.8 -0.4 -0.4 -0.8 0 -3 Z"
            fill="#FBBF24"
          />
        </svg>
        <Image
          src={appIconSources[name]}
          width={size}
          height={size}
          alt={alt}
          aria-hidden={alt ? undefined : true}
          draggable={false}
          className="anim-icon-star block h-full w-full object-contain"
        />
      </span>
    );
  }

  if (animated && name === "trophy") {
    return (
      <span
        className={`relative inline-flex items-center justify-center shrink-0 self-center leading-none ${className}`}
        style={{ width: size, height: size }}
      >
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          viewBox="0 0 50 50"
          aria-hidden="true"
        >
          <path
            className="anim-icon-sparkle-1"
            transform="translate(6, 10)"
            d="M0 -3 C0.4 -0.8 0.8 -0.4 3 0 C0.8 0.4 0.4 0.8 0 3 C-0.4 0.8 -0.8 0.4 -3 0 C-0.8 -0.4 -0.4 -0.8 0 -3 Z"
            fill="#FDE047"
          />
          <path
            className="anim-icon-sparkle-2"
            transform="translate(42, 8)"
            d="M0 -3.5 C0.5 -0.9 0.9 -0.5 3.5 0 C0.9 0.5 0.5 0.9 0 3.5 C-0.5 0.9 -0.9 0.5 -3.5 0 C-0.9 -0.5 -0.5 -0.9 0 -3.5 Z"
            fill="#FBBF24"
          />
        </svg>
        <Image
          src={appIconSources[name]}
          width={size}
          height={size}
          alt={alt}
          aria-hidden={alt ? undefined : true}
          draggable={false}
          className="anim-icon-trophy block h-full w-full object-contain"
        />
      </span>
    );
  }

  const animationClass = animated
    ? name === "streak"
      ? "anim-icon-streak"
      : name === "xp"
      ? "anim-icon-lightning"
      : name === "trophy"
      ? "anim-icon-trophy"
      : ""
    : "";

  return <Image
    src={appIconSources[name]}
    width={size}
    height={size}
    alt={alt}
    aria-hidden={alt ? undefined : true}
    draggable={false}
    className={`inline-block shrink-0 object-contain align-middle ${animationClass} ${className}`.trim()}
    style={{ width: size, height: size }}
  />;
}
