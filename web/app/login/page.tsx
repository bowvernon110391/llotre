import { GoogleButton } from "./google-button";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;
  const joining = typeof next === "string" && next.startsWith("/join/");
  return (
    <main className="flex flex-1 items-center justify-center bg-gradient-to-br from-trello to-sky-400 p-6">
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-xl dark:bg-slate-900">
        <h1 className="text-3xl font-bold tracking-tight text-trello">Llotre</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Boards, lists and cards for getting things done together.
        </p>
        {error ? (
          <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">
            Sign-in failed. Please try again.
          </p>
        ) : null}
        {joining ? (
          <p className="mt-4 rounded bg-sky-50 px-3 py-2 text-sm text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
            You were invited to a board. Sign in to join it.
          </p>
        ) : null}
        <div className="mt-8">
          <GoogleButton next={typeof next === "string" ? next : undefined} />
        </div>
      </div>
    </main>
  );
}
