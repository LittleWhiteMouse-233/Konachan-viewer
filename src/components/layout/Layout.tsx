import { Outlet } from 'react-router-dom';
import { NavBar } from './NavBar';
import { ToastContainer } from '../ui/Toast';

export function Layout() {
  return (
    <div className="h-full flex flex-col">
      <NavBar />
      <main className="flex-1 overflow-hidden">
        <Outlet />
      </main>
      <ToastContainer />
    </div>
  );
}
