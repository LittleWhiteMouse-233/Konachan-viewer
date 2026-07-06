import { useNavigate } from 'react-router-dom';
import { TooltipCard } from '../ui/TooltipCard';

interface ThumbnailCardProps {
  imageId: number;
  thumbnailImgUrl: string;
  tags?: string;
  page?: number;
}

export function ThumbnailCard({ imageId, thumbnailImgUrl: thumbnailUrl, tags, page }: ThumbnailCardProps) {
  const navigate = useNavigate();

  return (
    <TooltipCard
      imageId={imageId}
      page={page}
      className="break-inside-avoid mb-3 cursor-pointer rounded-lg overflow-hidden bg-gray-900 hover:ring-2 hover:ring-indigo-500 transition-all active:scale-[0.98]"
      onClick={() => navigate(`/preview/${imageId}`)}
    >
      <img
        src={thumbnailUrl}
        alt={tags || `Image ${imageId}`}
        loading="lazy"
        decoding="async"
        className="w-full h-auto block"
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = 'none';
        }}
      />
    </TooltipCard>
  );
}
