import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from './store/AppContext';
import { Layout } from './components/layout/Layout';
import { OverviewPage } from './components/overview/OverviewPage';
import { PreviewPage } from './components/preview/PreviewPage';
import { FavoritesPage } from './components/favorites/FavoritesPage';
import { DownloadsPage } from './components/downloads/DownloadsPage';
import { SettingsPage } from './components/settings/SettingsPage';

export function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<OverviewPage />} />
            <Route path="preview/:imageId" element={<PreviewPage />} />
            <Route path="favorites" element={<FavoritesPage />} />
            <Route path="downloads" element={<DownloadsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </AppProvider>
    </BrowserRouter>
  );
}
