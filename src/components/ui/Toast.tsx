import { useAppContext } from '../../store/AppContext';

export function ToastContainer() {
  const { toasts } = useAppContext();

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 pointer-events-none">
      {toasts.map(toast => (
        <div
          key={toast.id}
          className={`px-4 py-2 rounded-lg text-sm font-medium shadow-lg pointer-events-auto transition-all animate-fade-in ${
            toast.type === 'error'
              ? 'bg-red-600 text-white'
              : toast.type === 'success'
              ? 'bg-green-600 text-white'
              : 'bg-gray-800 text-gray-100'
          }`}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}
