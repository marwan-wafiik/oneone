import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, ImageOff } from 'lucide-react';
import type { DetectionBox } from '../types/smartcity';
import { useApp } from '../context/AppContext';

interface BBoxCanvasOverlayProps {
  imageUrl: string | null;
  alt: string;
  detections: DetectionBox[];
  minConfidence?: number;
  showBoxes?: boolean;
  onToggleBoxes?: () => void;
  className?: string;
}

export const BBoxCanvasOverlay: React.FC<BBoxCanvasOverlayProps> = ({
  imageUrl,
  alt,
  detections,
  minConfidence = 0,
  showBoxes = true,
  onToggleBoxes,
  className = '',
}) => {
  const { lang, t } = useApp();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const visibleBoxes = detections.filter((d) => d.confidence >= minConfidence);

  const drawBoxes = () => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (!showBoxes) return;

    visibleBoxes.forEach((box, idx) => {
      const [nx1, ny1, nx2, ny2] = box.bbox_norm;
      const x = nx1 * rect.width;
      const y = ny1 * rect.height;
      const w = Math.max(4, (nx2 - nx1) * rect.width);
      const h = Math.max(4, (ny2 - ny1) * rect.height);
      const isWaste = box.model_key === 'waste' || box.label.toLowerCase().includes('waste');
      const stroke = isWaste ? '#16A34A' : '#EA580C';
      const isHovered = hoveredIdx === idx;

      ctx.lineWidth = isHovered ? 3 : 2;
      ctx.strokeStyle = stroke;
      ctx.fillStyle = isHovered ? `${stroke}33` : `${stroke}1A`;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      const labelText = `${box.label} ${(box.confidence * 100).toFixed(0)}%`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(labelText).width + 10;
      const ly = y > 20 ? y - 20 : y + 2;
      ctx.fillStyle = stroke;
      ctx.fillRect(x, ly, tw, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(labelText, x + 5, ly + 13);
    });
  };

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  useEffect(() => {
    drawBoxes();
    const onResize = () => drawBoxes();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!showBoxes || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const found = visibleBoxes.findIndex((b) => {
      const [nx1, ny1, nx2, ny2] = b.bbox_norm;
      return (
        mx >= nx1 * rect.width &&
        mx <= nx2 * rect.width &&
        my >= ny1 * rect.height &&
        my <= ny2 * rect.height
      );
    });
    setHoveredIdx(found >= 0 ? found : null);
  };

  if (!imageUrl || imgFailed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-8 text-center text-[var(--text-muted)] ${className}`}
      >
        <ImageOff className="w-8 h-8 mb-2 opacity-60" aria-hidden="true" />
        <p className="text-sm font-medium">
          {lang === 'ar' ? 'لا توجد صورة مرفقة لهذا البلاغ' : 'No street photograph attached'}
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
        <img
          ref={imgRef}
          src={imageUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onLoad={drawBoxes}
          onError={() => setImgFailed(true)}
          className="block w-full max-h-[420px] object-contain mx-auto select-none"
        />
        <canvas
          ref={canvasRef}
          data-testid="bbox-canvas"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoveredIdx(null)}
          className="absolute inset-0 m-auto pointer-events-auto cursor-crosshair"
        />
        {onToggleBoxes && (
          <button
            type="button"
            onClick={onToggleBoxes}
            className="absolute top-3 end-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900/80 text-white hover:bg-slate-900 transition-colors whitespace-nowrap"
          >
            {showBoxes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{t('detail_toggle_boxes')}</span>
          </button>
        )}
      </div>

      {hoveredIdx !== null && visibleBoxes[hoveredIdx] && (
        <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
          <span className="font-semibold">{visibleBoxes[hoveredIdx].label}</span>
          <span className="font-mono text-[var(--text-secondary)] tabular-nums">
            conf {(visibleBoxes[hoveredIdx].confidence * 100).toFixed(1)}% · area{' '}
            {(visibleBoxes[hoveredIdx].area_ratio * 100).toFixed(1)}%
          </span>
        </div>
      )}
    </div>
  );
};
