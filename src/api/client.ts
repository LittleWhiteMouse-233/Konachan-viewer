export interface OverviewResponse {
  images: {
    imageId: number;
    thumbnailImgUrl: string;
    tags: string;
  }[];
  pagination: {
    currentPage: number;
    hasNext: boolean;
  };
}

export interface PreviewResponse {
  imageId: number;
  previewImgUrl: string;
  originalImgUrl: string;
  tags: string[];
  dimensions: string;
  source: string;
  rating: string;
  fileSize: string;
}

export async function fetchOverview(page: number, tags?: string): Promise<OverviewResponse> {
  const params = new URLSearchParams();
  params.set('page', String(page));
  if (tags) params.set('tags', tags);

  const url = `/api/overview?${params.toString()}`;
  console.log(`[ov] GET ${url}`);
  const res = await fetch(url);
  console.log(`[ov] ← status: ${res.status}`);
  if (!res.ok) throw new Error(`Overview fetch failed: ${res.status}`);
  const json = await res.json();
  console.log(`[ov] ← images: ${json.images?.length ?? 0}, hasNext: ${json.pagination?.hasNext}`);
  return json;
}

export async function fetchPreview(imageId: number): Promise<PreviewResponse> {
  const url = `/api/preview/${imageId}`;
  console.log(`[pv] GET ${url}`);
  const res = await fetch(url);
  console.log(`[pv] ← status: ${res.status}`);
  if (!res.ok) throw new Error(`Preview fetch failed: ${res.status}`);
  const json = await res.json();
  console.log(`[pv] ← tags: ${json.tags?.length ?? 0}`);
  return json;
}

export async function fetchImageBlob(url: string): Promise<Blob> {
  const proxyUrl = `/api/proxy-image?url=${encodeURIComponent(url)}`;
  const res = await fetch(proxyUrl);
  if (!res.ok) throw new Error(`Image proxy fetch failed: ${res.status}`);
  return res.blob();
}

export async function syncProxyToServer(enabled: boolean, url: string) {
  try {
    const res = await fetch('/api/settings/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, url }),
    });
    if (!res.ok) console.warn('[proxy] server rejected config:', res.status);
  } catch {
    console.warn('[proxy] server unreachable, saved locally only');
  }
}
