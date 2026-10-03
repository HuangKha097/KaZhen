import Image from "next/image";
import { appIconSources } from "./app-icon-assets";

export type AppIconName = keyof typeof appIconSources;

interface AppIconProps {
  name: AppIconName;
  size?: number;
  /** Leave empty beside text; icon-only controls need their own accessible label. */
  alt?: string;
  className?: string;
}

export function AppIcon({ name, size = 24, alt = "", className = "" }: AppIconProps) {
  return <Image
    src={appIconSources[name]}
    width={size}
    height={size}
    alt={alt}
    aria-hidden={alt ? undefined : true}
    draggable={false}
    className={`inline-block shrink-0 object-contain align-middle ${className}`}
    style={{ width: size, height: size }}
  />;
}
