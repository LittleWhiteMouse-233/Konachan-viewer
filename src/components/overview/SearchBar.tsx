import { useState, useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ParsedTag } from '../../utils/tags';
import { parseTagInput, tagsToQueryString } from '../../utils/tags';

export function SearchBar() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const parseTagsFromQuery = useCallback((query: string): ParsedTag[] => {
    if (!query) return [];
    return query.split('+').filter(Boolean).map(part => parseTagInput(part));
  }, []);

  const [tags, setTags] = useState<ParsedTag[]>(() =>
    parseTagsFromQuery(searchParams.get('tags') || '')
  );
  const [input, setInput] = useState('');

  // Sync tags from URL when it changes externally
  useEffect(() => {
    const urlTags = searchParams.get('tags') || '';
    const parsed = parseTagsFromQuery(urlTags);
    if (tagsToQueryString(parsed) !== tagsToQueryString(tags)) {
      setTags(parsed);
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitInput = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed) return;
    const parsed = parseTagInput(trimmed);
    if (tags.some(t => t.normalized === parsed.normalized && t.isExclusion === parsed.isExclusion)) {
      setInput('');
      return;
    }
    setTags(prev => [...prev, parsed]);
    setInput('');
  }, [input, tags]);

  const removeTag = useCallback((index: number) => {
    setTags(prev => prev.filter((_, i) => i !== index));
  }, []);

  const handleSearch = () => {
    const query = tagsToQueryString(tags);
    if (query) {
      navigate(`/?tags=${encodeURIComponent(query)}`);
    } else {
      navigate('/');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitInput();
    }
  };

  return (
    <div className="flex items-center gap-1.5 w-full max-w-md">
      <div className="flex-1 flex items-center flex-wrap gap-1 bg-gray-800 rounded-lg px-2 py-1.5 min-w-0">
        {tags.map((tag, i) => (
          <span
            key={i}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${
              tag.isExclusion
                ? 'bg-red-900/60 text-red-300 border border-red-700'
                : 'bg-green-900/60 text-green-300 border border-green-700'
            }`}
          >
            {tag.isExclusion ? '-' : ''}{tag.normalized}
            <button
              className="ml-0.5 hover:text-white transition-colors"
              onClick={() => removeTag(i)}
            >
              ×
            </button>
          </span>
        ))}
        <input
          className="flex-1 bg-transparent text-sm text-gray-200 placeholder-gray-500 outline-none min-w-[80px] py-0.5"
          placeholder={tags.length === 0 ? 'Search tags...' : ''}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={commitInput}
        />
      </div>
      <button
        className="p-1.5 text-gray-300 hover:text-white hover:bg-gray-800 rounded-lg transition-colors flex-shrink-0"
        onClick={handleSearch}
        aria-label="Search"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8" />
          <path d="M21 21l-4.35-4.35" />
        </svg>
      </button>
    </div>
  );
}
