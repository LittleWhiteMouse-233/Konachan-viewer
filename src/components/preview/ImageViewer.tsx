import { useRef, useState, useEffect, useCallback } from 'react';
import { getAutoRotate } from '../../store/AppContext';
import { useImageZoom } from '../../hooks/useImageZoom';

interface ImageViewerProps {
  src: string;
}

export function ImageViewer({ src }: ImageViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [imgLoaded, setImgLoaded] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);

  useEffect(() => {
    getAutoRotate().then(setAutoRotate);
  }, []);

  // Reset loaded state when src changes
  useEffect(() => {
    setImgLoaded(false);
    setImageSize({ width: 0, height: 0 });
  }, [src]);

  // Track container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      setContainerSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Determine if auto-rotate should apply
  const shouldRotate = autoRotate && imgLoaded && (() => {
    if (!imageSize.width || !imageSize.height || !containerSize.width || !containerSize.height) return false;
    const imgRatio = imageSize.width / imageSize.height;
    const screenRatio = containerSize.width / containerSize.height;
    return (imgRatio > 1 && screenRatio < 1) || (imgRatio < 1 && screenRatio > 1);
  })();

  const handleImageLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
    setImgLoaded(true);
  }, []);

  // ── Gesture hook ─────────────────────────────────────────────
  const { transform, fittedSize, isZoomed, isDragging } = useImageZoom({
    containerRef,
    imgRef,
    imageSize,
    containerSize,
    isAutoRotated: shouldRotate,
    enabled: imgLoaded,
  });

  const { tx, ty, scale } = transform;
  const { width: fittedW, height: fittedH } = fittedSize;
  const showImage = imgLoaded && fittedW > 0 && fittedH > 0;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 overflow-hidden bg-black no-select"
      style={{ touchAction: 'none' }}
    >
      {src && (
        <>
          {/* Hidden img: always in DOM so browser loads it and fires onLoad.
              Positioned off-screen with opacity 0 to avoid blocking pointer events. */}
          {!imgLoaded && (
            <img
              src={src}
              alt=""
              onLoad={handleImageLoad}
              style={{
                position: 'absolute',
                width: 1,
                height: 1,
                opacity: 0,
                pointerEvents: 'none',
              }}
              draggable={false}
            />
          )}
          {/* Visible img with gestures — only shown after load + fit calculation */}
          {showImage && (
            <div
              className="no-select"
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: fittedW,
                height: fittedH,
                marginLeft: -fittedW / 2,
                marginTop: -fittedH / 2,
                ...(shouldRotate ? { transform: 'rotate(90deg)' } : {}),
              }}
            >
              <img
                ref={imgRef}
                src={src}
                alt="Preview"
                style={{
                  display: 'block',
                  width: fittedW,
                  height: fittedH,
                  transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
                  transformOrigin: 'center center',
                  cursor: isDragging ? 'grabbing' : isZoomed ? 'grab' : 'default',
                }}
                draggable={false}
              />
            </div>
          )}
        </>
      )}
      {!showImage && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-gray-600 border-t-indigo-400 rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
}
