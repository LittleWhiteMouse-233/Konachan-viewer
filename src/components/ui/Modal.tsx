interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
}

export function Modal({ open, onClose, title, children }: ModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="bg-gray-900 border border-gray-700 rounded-xl p-5 mx-4 max-w-sm w-full shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {title && <h3 className="text-lg font-semibold mb-3 text-white">{title}</h3>}
        <div className="text-gray-300 text-sm">{children}</div>
        <button
          className="mt-4 w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium transition-colors"
          onClick={onClose}
        >
          Close
        </button>
      </div>
    </div>
  );
}
