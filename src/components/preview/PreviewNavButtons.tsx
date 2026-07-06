interface PreviewNavButtonsProps {
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
}

export function PreviewNavButtons({ onPrev, onNext, hasPrev, hasNext }: PreviewNavButtonsProps) {
  return (
    <>
      {/* Left arrow */}
      <button
        className={`absolute left-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10
          bg-gray-900/80 backdrop-blur rounded-full flex items-center justify-center
          text-gray-300 shadow-lg border border-gray-700 transition-all
          ${hasPrev
            ? 'hover:text-white hover:bg-gray-800 cursor-pointer'
            : 'opacity-50 pointer-events-none'
          }`}
        onClick={hasPrev ? onPrev : undefined}
        aria-label="Previous image"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </button>

      {/* Right arrow */}
      <button
        className={`absolute right-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10
          bg-gray-900/80 backdrop-blur rounded-full flex items-center justify-center
          text-gray-300 shadow-lg border border-gray-700 transition-all
          ${hasNext
            ? 'hover:text-white hover:bg-gray-800 cursor-pointer'
            : 'opacity-50 pointer-events-none'
          }`}
        onClick={hasNext ? onNext : undefined}
        aria-label="Next image"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M9 18l6-6-6-6" />
        </svg>
      </button>
    </>
  );
}
