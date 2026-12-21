export function SignOutButton({ className = "" }: { className?: string }) {
  return (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        className={`rounded px-3 py-1.5 text-sm font-medium hover:bg-black/10 ${className}`}
      >
        Sign out
      </button>
    </form>
  );
}
