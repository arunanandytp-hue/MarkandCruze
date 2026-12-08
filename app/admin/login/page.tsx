import { signIn } from '../actions';

export default async function AdminLogin({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const message = error === 'setup'
    ? 'Admin sign-in is temporarily unavailable.'
    : error === 'credentials' ? 'Unable to sign in. Check your email and password.' : null;

  return (
    <main className="shell py-16">
      <section className="card mx-auto max-w-md p-7">
        <h1 className="text-3xl">Admin sign-in</h1>
        {message && <p role="alert" className="mt-4 text-gold">{message}</p>}
        <form action={signIn} className="mt-6 grid gap-4">
          <label className="grid gap-2">
            Email
            <input type="email" name="email" autoComplete="username" required maxLength={254}
              className="rounded border border-white/20 bg-black px-3 py-2" />
          </label>
          <label className="grid gap-2">
            Password
            <input type="password" name="password" autoComplete="current-password" required maxLength={1024}
              className="rounded border border-white/20 bg-black px-3 py-2" />
          </label>
          <button className="button mt-2" type="submit">Sign in</button>
        </form>
      </section>
    </main>
  );
}
