"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useUi } from "../ui-provider";

type Point = { x: number; y: number };
type Region = Point & { width: number; height: number };
const maxImageLength = 160_000;

function pointerPosition(event: PointerEvent<HTMLDivElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect();
  const percent = (distance: number, length: number) => Math.max(0, Math.min(100, 100 * distance / length));
  return { x: percent(event.clientX - bounds.left, bounds.width), y: percent(event.clientY - bounds.top, bounds.height) };
}

function makeCrop(image: HTMLImageElement, region: Region) {
  const x = Math.round(image.naturalWidth * region.x / 100);
  const y = Math.round(image.naturalHeight * region.y / 100);
  const width = Math.min(image.naturalWidth - x, Math.round(image.naturalWidth * region.width / 100));
  const height = Math.min(image.naturalHeight - y, Math.round(image.naturalHeight * region.height / 100));
  if (width < 12 || height < 12) return;

  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 900 / Math.max(width, height));
  canvas.width = Math.round(scale * width);
  canvas.height = Math.round(scale * height);
  const context = canvas.getContext("2d");
  if (!context) return;
  context.drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.86, 0.72, 0.56, 0.42]) {
    const imageUrl = canvas.toDataURL("image/jpeg", quality);
    if (imageUrl.startsWith("data:image/jpeg;") && imageUrl.length <= maxImageLength) return imageUrl;
  }
}

export function PdfImageCrop({ page, loadPage, onCrop, onClose }: {
  page: number;
  loadPage: (page: number, signal: AbortSignal) => Promise<string>;
  onCrop: (source: string) => void;
  onClose: () => void;
}) {
  const { t } = useUi();
  const [source, setSource] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [cropFailed, setCropFailed] = useState(false);
  const [region, setRegion] = useState<Region>({ x: 15, y: 15, width: 70, height: 60 });
  const origin = useRef<Point | null>(null);
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const request = new AbortController();
    loadPage(page, request.signal).then(url => {
      if (!request.signal.aborted) setSource(url);
    }).catch(() => {
      if (!request.signal.aborted) setLoadFailed(true);
    });
    return () => request.abort();
  }, [loadPage, page]);

  function drawSelection(event: PointerEvent<HTMLDivElement>) {
    if (!origin.current) return;
    const point = pointerPosition(event);
    setRegion({ x: Math.min(point.x, origin.current.x), y: Math.min(point.y, origin.current.y),
      width: Math.abs(point.x - origin.current.x), height: Math.abs(point.y - origin.current.y) });
  }

  function confirmCrop() {
    const crop = image.current && makeCrop(image.current, region);
    if (crop) onCrop(crop);
    else setCropFailed(true);
  }

  const fields = [
    { key: "x", label: t("Trái (%)", "Left (%)"), max: 99 },
    { key: "y", label: t("Trên (%)", "Top (%)"), max: 99 },
    { key: "width", label: t("Rộng (%)", "Width (%)"), max: 100 - region.x },
    { key: "height", label: t("Cao (%)", "Height (%)"), max: 100 - region.y },
  ] as const;

  return (
    <div className="space-y-3 rounded-lg border border-lavender bg-white p-3">
      {loadFailed ? <p role="alert">{t("Không tải được ảnh trang PDF. Hãy mở lại phần cắt ảnh.", "Could not render the PDF page. Reopen the crop tool.")}</p> : source ? (
        <>
          <p className="text-sm text-ink-muted">{t("Kéo để khoanh hình. Bạn cũng có thể nhập vị trí và kích thước theo phần trăm.", "Drag to select the image or enter its position and size as percentages.")}</p>
          <div className="relative max-w-xl touch-none overflow-hidden rounded-md border border-lavender cursor-crosshair"
            onPointerDown={event => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              origin.current = pointerPosition(event);
              setCropFailed(false);
              drawSelection(event);
            }} onPointerMove={drawSelection}
            onPointerUp={event => { drawSelection(event); origin.current = null; }}
            onPointerCancel={() => { origin.current = null; }}>
            <img src={source} ref={image} draggable={false} className="block h-auto w-full" alt={t(`Trang ${page} của PDF`, `PDF page ${page}`)} />
            <div aria-hidden="true" className="pointer-events-none absolute border-2 border-white outline-2 outline-indigo-600"
              style={{ left: `${region.x}%`, top: `${region.y}%`, width: `${Math.min(region.width, 100 - region.x)}%`,
                height: `${Math.min(region.height, 100 - region.y)}%`, boxShadow: "0 0 0 150vw rgb(15 23 42 / 45%)" }} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {fields.map(({ key, label, max }) => <label key={key} className="space-y-1 text-xs">
              {label}
              <input type="number" min={0} max={Math.floor(max)} value={Math.floor(Math.min(max, region[key]))}
                onChange={event => setRegion(current => ({ ...current, [key]: Math.max(0, Math.min(max, Number(event.target.value))) }))}
                className="w-full rounded-md border border-lavender px-2 py-1" />
            </label>)}
          </div>
          {cropFailed && <p role="alert" className="text-sm text-red-800">{t("Chọn một vùng ảnh rõ, đủ lớn và nằm trong trang.", "Choose a clear region large enough and inside the page.")}</p>}
        </>
      ) : <p role="status">{t("Đang tải trang để cắt ảnh…", "Rendering the page for cropping…")}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="secondary" onClick={onClose}>{t("Đóng vùng cắt", "Close crop tool")}</button>
        <button type="button" className="primary" onClick={confirmCrop} disabled={!source}>{t("Dùng vùng đã cắt", "Use selected crop")}</button>
      </div>
    </div>
  );
}
