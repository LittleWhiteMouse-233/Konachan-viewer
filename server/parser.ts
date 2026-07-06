import * as cheerio from 'cheerio';

// ============================================================
// CSS SELECTOR CONFIGURATION
// ============================================================
// Adjust these selectors based on actual konachan.net HTML structure.
// The current values are placeholders based on common image board layouts.
// ============================================================

interface OverviewImage {
  imageId: number;
  thumbnailImgUrl: string;
  tags: string;
}

interface OverviewPageData {
  images: OverviewImage[];
  pagination: {
    currentPage: number;
    hasNext: boolean;
  };
}

interface PreviewPageData {
  imageId: number;
  previewImgUrl: string;
  originalImgUrl: string;
  tags: string[];
  dimensions: string;
  source: string;
  rating: string;
  fileSize: string;
}

export function parseOverview(html: string, page: number): OverviewPageData {
  const $ = cheerio.load(html);
  const images: OverviewImage[] = [];

  // TODO: Update selectors to match actual konachan.net structure
  // Common patterns for image board overview pages:
  // - Each thumbnail is typically in a <li> or <div> with class "thumb"
  // - The link to the preview page contains the image ID
  // - The thumbnail <img> src is the small preview
  $('#post-list-posts li[id^="p"]').each((_, el) => {
    const $el = $(el);
    const $link = $el.find('.inner a.thumb').first();
    const $img = $el.find('.inner a.thumb img.preview').first();

    const previewHref = $link.attr('href') || '';
    const imageIdMatch = previewHref.match(/\/post\/show\/(\d+)/);
    const imageId = imageIdMatch ? parseInt(imageIdMatch[1], 10) : -1;
    const thumbnailImgUrl = $img.attr('src') || $img.attr('data-cfsrc') || '';
    // Tags might be in data attributes or alt text
    const altText = $img.attr('alt') || $img.attr('title') || '';
    const tagsMatch = altText.match(/Tags:\s*(.+?)\s+User:/);
    const tags = tagsMatch ? tagsMatch[1] : '';

    if (imageId > 0) {
      images.push({ imageId: imageId, thumbnailImgUrl: thumbnailImgUrl, tags });
    }
  });

  // TODO: Update pagination selector
  const hasNext = $('.pagination .next, .next_page, a[rel="next"], .next').length > 0;

  return {
    images,
    pagination: {
      currentPage: page,
      hasNext,
    },
  };
}

export function parsePreview(html: string, imageId: number): PreviewPageData {
  const $ = cheerio.load(html);

  // TODO: Update selectors to match actual konachan.net structure
  // Common patterns for image board preview pages

  // Preview image (the large displayed image)
  const previewImgUrl = $('#image').attr('src') || '';

  // Original download link
  const originalImgUrl =
    $('#png').attr('href') ||
    $('#highres').attr('href') ||
    '';

  // Tags
  const tagElements = $('#tag-sidebar li');
  const tags: string[] = [];
  tagElements.each((_, el) => {
    const $li = $(el)
    const tagName = $li.find('a').eq(1).text().trim();
    if (tagName) tags.push(tagName);
  });

  // Stats (Dimensions, Source, Rating)
  let previewId = -1;
  let dimensions = '';
  let source = '';
  let rating = '';

  $('#stats ul li').each((_, el) => {
    const $li = $(el)
    const txt = $li.text().trim();
    const prevIdMatch = txt.match(/Id:\s*(\d+)/i);
    // Match Image Id (in preview page)
    if (prevIdMatch) {
      previewId = parseInt(prevIdMatch[1], 10);
    }
    // Match Dimensions
    const dimMatch = txt.match(/Size:\s*(\d+)\s*[x×]\s*(\d+)/i);
    if (dimMatch) {
      dimensions = `${dimMatch[1]}x${dimMatch[2]}`;
    }
    // Match Source (image soruce link)
    const srcMatch = txt.match(/Source:\s*(.+)/i);
    if (srcMatch && srcMatch[1].trim()) {
      source = $li.find('a').first().attr('href') || '';
    }
    // Match Rating
    const ratingMatch = txt.match(/Rating:\s*(.+)/i);
    if (ratingMatch) {
      rating = ratingMatch[1].trim()
    }
  })

  // Verify that the parsed image ID matches the requested image ID
  if (previewId !== -1 && previewId !== imageId) {
    throw new Error(`ID mismatch: requested ${imageId}, page shows ${previewId}`);
  }

  // Match File Size
  const sizeText =
    $('#png').text() ||
    $('#highres').text() ||
    '';
  const sizeMatch = sizeText.match(/(\d+\.?\d*)\s*(KB|MB|GB)/i);
  const fileSize = sizeMatch ? `${sizeMatch[1]} ${sizeMatch[2]}` : '';

  return {
    imageId: imageId,
    previewImgUrl: previewImgUrl,
    originalImgUrl: originalImgUrl,
    tags,
    dimensions,
    source,
    rating,
    fileSize,
  };
}
