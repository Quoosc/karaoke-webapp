import { ProductBadge } from '@karaoke/ui';

const foundationItems = ['Fast operator workflow', 'REST API ready', 'Realtime-ready boundary'];

export function InternalHomePage() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#120f0d] text-stone-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_15%,rgba(251,146,60,0.16),transparent_32%),radial-gradient(circle_at_12%_78%,rgba(239,68,68,0.12),transparent_28%)]" />

      <section className="relative mx-auto flex min-h-screen max-w-7xl flex-col px-6 py-8 lg:px-10">
        <header className="flex items-center justify-between border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-orange-400 font-black text-stone-950">
              K
            </span>
            <div>
              <p className="font-semibold tracking-tight">Karaoke Operations</p>
              <p className="text-xs text-stone-500">Internal workspace</p>
            </div>
          </div>
          <ProductBadge className="border-orange-300/40 text-orange-300">Phase 0</ProductBadge>
        </header>

        <div className="grid flex-1 items-center gap-12 py-16 lg:grid-cols-[1.2fr_0.8fr]">
          <div>
            <p className="mb-5 font-mono text-xs tracking-[0.28em] text-orange-300 uppercase">
              Platform foundation
            </p>
            <h1 className="max-w-3xl text-5xl font-black tracking-[-0.055em] text-balance sm:text-7xl">
              Internal Web is ready for the next verse.
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-stone-400">
              The operator shell, router, server-state provider, validation stack and shared UI
              boundary are connected. Business workflows arrive in later phases.
            </p>
          </div>

          <aside className="rounded-3xl border border-white/10 bg-white/[0.035] p-3 shadow-2xl shadow-black/40 backdrop-blur">
            <div className="rounded-2xl border border-white/8 bg-black/20 p-6 sm:p-8">
              <p className="text-xs font-semibold tracking-[0.2em] text-stone-500 uppercase">
                Bootstrap status
              </p>
              <div className="mt-8 space-y-4">
                {foundationItems.map((item, index) => (
                  <div
                    className="flex items-center justify-between rounded-xl border border-white/8 px-4 py-4"
                    key={item}
                  >
                    <span className="text-sm text-stone-300">{item}</span>
                    <span className="font-mono text-xs text-orange-300">0{index + 1} / ready</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-stone-600">
          <span>OWNER · CASHIER</span>
          <span>Vite · React · TanStack Query</span>
        </footer>
      </section>
    </main>
  );
}
