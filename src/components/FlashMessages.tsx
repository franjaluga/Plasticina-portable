import type { ClassNameProps, FlashMessage } from './types';

const typeClass: Record<string, string> = {
  success: 'bg-emerald-50 border-emerald-500 text-emerald-700',
  error: 'bg-red-50 border-red-500 text-red-700',
  warning: 'bg-amber-50 border-amber-500 text-amber-900',
  info: 'bg-blue-50 border-blue-500 text-blue-800',
};

export interface FlashMessagesProps extends ClassNameProps {
  messages: readonly FlashMessage[];
  onDismiss?: (index: number) => void;
}

export function FlashMessages({ messages, onDismiss, className = '' }: FlashMessagesProps) {
  if (messages.length === 0) return null;

  return (
    <div className={`mb-4 space-y-2 ${className}`.trim()}>
      {messages.map((message, index) => (
        <div
          key={`${message.type}-${index}`}
          role="alert"
          className={`mb-5 border-l-4 p-4 text-xs font-semibold rounded-r-lg ${
            typeClass[message.type] ?? 'bg-gray-50 border-gray-300 text-gray-800'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <span>{message.text}</span>
            {onDismiss !== undefined && (
              <button
                type="button"
                className="text-xs font-bold text-slate-400 hover:text-slate-600"
                aria-label="Cerrar mensaje"
                onClick={() => onDismiss(index)}
              >
                ×
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
