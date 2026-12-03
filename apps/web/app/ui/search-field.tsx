"use client";

import { AppIcon } from "./app-icon";
import { NavigationIcon } from "./navigation-icon";
import { useUi } from "../ui-provider";
import { useRef } from "react";

export function SearchField({ id, label, placeholder, value, onChange, size = "regular" }: {
  id?: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  size?: "compact" | "regular";
}) {
  const { t } = useUi();
  const input = useRef<HTMLInputElement>(null);
  return <div className="search-field" data-size={size}>
    <NavigationIcon name="search" aria-hidden="true" />
    <input ref={input} id={id} type="search" aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />
    {value && <button type="button" onClick={() => { onChange(""); input.current?.focus(); }} aria-label={t("Xóa tìm kiếm", "Clear search")}>
      <AppIcon name="close" size={16} />
    </button>}
  </div>;
}
