'use client';

export function ConfirmButton({
  message, className, children, name, value,
}: { message: string; className?: string; children: React.ReactNode; name?: string; value?: string }) {
  return (
    <button
      type="submit"
      className={className}
      name={name}
      value={value}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
