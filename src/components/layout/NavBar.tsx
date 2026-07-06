import { useLocation, useNavigate } from 'react-router-dom';
import { HamburgerMenu } from './HamburgerMenu';
import { SearchBar } from '../overview/SearchBar';

export function NavBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const isOverview = location.pathname === '/';

  return (
    <header className="sticky top-0 z-40 bg-gray-950/95 backdrop-blur border-b border-gray-800">
      <div className="flex items-center h-12 px-2 gap-2">
        <HamburgerMenu />
        <div className="flex-1 flex items-center justify-center">
          {isOverview ? (
            <SearchBar />
          ) : (
            <span className="text-gray-400 text-sm font-medium truncate">
              {location.pathname === '/favorites' && 'Favorites'}
              {location.pathname === '/downloads' && 'Downloads'}
              {location.pathname === '/settings' && 'Settings'}
              {location.pathname.startsWith('/preview') && 'Preview'}
            </span>
          )}
        </div>
        <button
          className="p-2 text-gray-300 hover:text-white transition-colors"
          onClick={() => navigate('/settings')}
          aria-label="Settings"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
          </svg>
        </button>
      </div>
    </header>
  );
}
