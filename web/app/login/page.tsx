import { GoogleButton } from "./google-button";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <main className="flex flex-1 items-center justify-center bg-gradient-to-br from-trello to-sky-400 p-6">
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-xl dark:bg-slate-900">
        <h1 className="text-3xl font-bold tracking-tight text-trello">KanGbang</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Boards, lists and cards for getting things done together.
        </p>
        {error ? (
          <p className="mt-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">
            Sign-in failed. Please try again.
          </p>
        ) : null}
        <div className="mt-8">
          <GoogleButton />
        </div>
      </div>
    </main>
  );
}
