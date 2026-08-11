import { ProductBadge } from '@karaoke/ui';

export default function HomePage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#f2eee5] text-[#1d1914]">
      <section className="mx-auto flex min-h-screen max-w-[1440px] flex-col px-6 py-7 sm:px-10 lg:px-16">
        <header className="flex items-center justify-between border-b border-black/15 pb-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-full bg-[#d4482f] font-black text-white">
              K
            </span>
            <span className="text-sm font-bold tracking-[0.16em] uppercase">Karaoke Webapp</span>
          </div>
          <ProductBadge className="border-[#d4482f]/40 text-[#b33420]">Coming soon</ProductBadge>
        </header>

        <div className="grid flex-1 items-center gap-14 py-14 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="relative z-10">
            <p className="mb-5 font-mono text-xs font-semibold tracking-[0.3em] text-[#b33420] uppercase">
              Sing · Gather · Remember
            </p>
            <h1 className="max-w-4xl font-serif text-6xl leading-[0.88] font-black tracking-[-0.065em] text-balance sm:text-8xl lg:text-[7.8rem]">
              Your night deserves a better chorus.
            </h1>
            <p className="mt-8 max-w-xl text-lg leading-8 text-black/60">
              Trang công khai đang được chuẩn bị. Thông tin phòng, bảng giá và trải nghiệm đặt phòng
              sẽ xuất hiện trong những giai đoạn tiếp theo.
            </p>
          </div>

          <div className="relative mx-auto aspect-[4/5] w-full max-w-lg">
            <div className="absolute inset-0 rotate-3 rounded-[3rem] bg-[#d4482f]" />
            <div className="absolute inset-4 -rotate-2 overflow-hidden rounded-[2.5rem] border border-black/15 bg-[#26211c] p-7 text-stone-100 shadow-2xl">
              <div className="flex h-full flex-col justify-between rounded-[1.9rem] border border-white/15 bg-[radial-gradient(circle_at_68%_24%,rgba(244,183,64,0.28),transparent_22%),linear-gradient(145deg,#322b24,#171411)] p-7">
                <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.2em] text-stone-400 uppercase">
                  <span>Room tone</span>
                  <span>33 rpm</span>
                </div>
                <div className="grid place-items-center">
                  <div className="grid size-48 place-items-center rounded-full border-[22px] border-[#111] bg-[#d4482f] shadow-[0_0_0_1px_rgba(255,255,255,.15)] sm:size-60">
                    <div className="size-5 rounded-full bg-[#171411]" />
                  </div>
                </div>
                <div>
                  <p className="font-serif text-4xl font-bold tracking-tight">Opening track</p>
                  <p className="mt-2 text-sm text-stone-400">Phase 0 · The foundation</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <footer className="flex flex-wrap justify-between gap-3 border-t border-black/15 pt-5 text-xs font-semibold tracking-[0.14em] text-black/45 uppercase">
          <span>Public experience</span>
          <span>Next.js · Server Components</span>
        </footer>
      </section>
    </main>
  );
}
