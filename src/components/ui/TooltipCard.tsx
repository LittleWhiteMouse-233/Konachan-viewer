import { type ReactNode } from 'react';
import { useImageIdTooltip } from '../../hooks/useImageIdTooltip';

interface TooltipCardProps {
  imageId: number;
  page?: number;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}

/** Wraps its children in a container that shows imageId (+ optional page) on hover or long-press. */
export function TooltipCard({ imageId, page, className, children, onClick }: TooltipCardProps) {
  const { tooltip, bindings } = useImageIdTooltip();

  return (
    <>
      <div
        data-image-id={imageId}
        className={className}
        onClick={onClick}
        onPointerEnter={(e) => bindings.onPointerEnter(e, imageId, page)}
        onPointerMove={(e) => bindings.onPointerMove(e, imageId, page)}
        onPointerLeave={bindings.onPointerLeave}
        onTouchStart={(e) => bindings.onTouchStart(e, imageId, page)}
        onTouchMove={(e) => bindings.onTouchMove(e, imageId, page)}
        onTouchEnd={bindings.onTouchEnd}
      >
        {children}
      </div>
      {tooltip && (
        <div
          className="fixed z-50 px-2 py-0.5 rounded bg-black/80 text-white text-xs font-mono pointer-events-none select-none"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          #{tooltip.imageId}
          {tooltip.page != null && (
            <span className="text-gray-400"> · page {tooltip.page}</span>
          )}
        </div>
      )}
    </>
  );
}
