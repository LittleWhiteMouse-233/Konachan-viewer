import { useNavigate } from 'react-router-dom';
import { TooltipCard } from '../ui/TooltipCard';

interface ThumbnailCardProps {
  imageId: number;
  thumbnailImgUrl: string;
  tags?: string;
  page?: number;
  /** When provided (from Overview), appends source=overview&tags=... to preview URL */
  tagsQuery?: string;
}

export function ThumbnailCard({ imageId, thumbnailImgUrl: thumbnailUrl, tags, page, tagsQuery }: ThumbnailCardProps) {
  const navigate = useNavigate();

  const handleClick = () => {
    if (tagsQuery !== undefined) {
      navigate(`/preview/${imageId}?source=overview&tags=${encodeURIComponent(tagsQuery)}`);
    } else {
      navigate(`/preview/${imageId}?source=favorites`);
    }
  };

  return (
    <TooltipCard
      imageId={imageId}
      page={page}
      className="aspect-[4/3] cursor-pointer rounded-lg overflow-hidden bg-gray-900 hover:ring-2 hover:ring-indigo-500 transition-all active:scale-[0.98]"
      onClick={handleClick}
    >
      <img
        src={thumbnailUrl}
        alt={tags || `Image ${imageId}`}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-contain block"
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = 'none';
        }}
      />
    </TooltipCard>
  );
}
