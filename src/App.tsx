import {
  ArrowDownRight,
  ArrowRight,
  KeyRound,
  MousePointerClick,
  PackageCheck,
  Radio,
} from 'lucide-react';
import { ArchitectureSection } from './components/ArchitectureSection';
import { CodeBlueprintSection } from './components/CodeBlueprintSection';
import { Header } from './components/Header';
import { PairingStudio } from './components/PairingStudio';
import { PermissionsSection } from './components/PermissionsSection';
import { DARK_HERO_IMAGE_PATH } from './data/androidBlueprint';
import { useMirrorSession } from './hooks/useMirrorSession';

const CAPABILITY_RAIL = [
  {
    icon: Radio,
    title: 'Wireless WebRTC',
    detail: 'Direct peer-to-peer streaming over Wi-Fi, 4G, or 5G with DTLS-SRTP encryption.',
  },
  {
    icon: KeyRound,
    title: 'Two-Key Access',
    detail: 'Permanent Device Key plus a rotating 6-digit code that saves trusted phones.',
  },
  {
    icon: MousePointerClick,
    title: 'Remote Control',
    detail: 'Forward taps, swipes, and Back / Home / Recents through AccessibilityService.',
  },
  {
    icon: PackageCheck,
    title: 'Private APK Install',
    detail: 'Sideload directly onto both phones with no Play Store review required.',
  },
];

export default function App() {
  const session = useMirrorSession();

  const jumpToStudio = (targetRole?: 'host' | 'viewer') => {
    if (targetRole) {
      session.setRole(targetRole);
    }
    const el = document.getElementById('live-pair');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div id="top" className="min-h-screen bg-canvas text-ink flex flex-col">
      <Header onStartPairing={() => jumpToStudio('host')} />

      <main className="flex-1">
        {/* Dramatic Dark Anodized Hardware Hero */}
        <section className="relative bg-hardware text-white overflow-hidden hardware-line-grid">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 obsidian-glow" />

          <div className="relative max-w-7xl mx-auto px-6 pt-12 pb-14 md:pt-20 md:pb-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-6 flex flex-col gap-7">
                <div className="flex flex-wrap items-center gap-2 text-xs text-white/60 tracking-wide">
                  <span className="text-accent font-medium">Android 10–15</span>
                  <span aria-hidden="true">·</span>
                  <span>Wireless Screen Mirroring</span>
                  <span aria-hidden="true">·</span>
                  <span>Remote Touch & Nav</span>
                </div>

                <h1 className="font-display text-4xl sm:text-5xl lg:text-[4rem] font-semibold leading-[1.02] tracking-[-0.03em] text-white text-balance">
                  Your second Android screen, paired in one code.
                </h1>

                <p className="text-base sm:text-lg text-white/70 leading-relaxed max-w-xl">
                  A tactile WebRTC pairing studio and complete native Android blueprint. Pair once using a permanent Device Key and one-time code, control taps and swipes live, and install privately on both devices.
                </p>

                <div className="flex flex-wrap items-center gap-3.5 pt-1">
                  <button
                    type="button"
                    onClick={() => jumpToStudio('host')}
                    className="min-h-[50px] px-7 py-3 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent-hover transition-all flex items-center gap-2.5 cursor-pointer whitespace-nowrap active:scale-[0.98]"
                  >
                    Launch Live Pairing
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToStudio('viewer')}
                    className="min-h-[50px] px-6 py-3 rounded-xl border border-white/18 bg-white/6 text-white text-sm font-medium hover:bg-white/12 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    Connect to a Device
                    <ArrowDownRight className="w-4 h-4 text-white/70" />
                  </button>
                </div>

                <div className="pt-4 border-t border-hardware-line flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-white/55 font-mono tabular-nums">
                  <span>Your Device Key: <strong className="text-white font-semibold">{session.hostDeviceKey}</strong></span>
                  <span>Saved hosts: <strong className="text-white font-semibold">{session.savedHosts.length}</strong></span>
                </div>
              </div>

              {/* Hero Studio Visual Frame */}
              <div className="lg:col-span-6 relative">
                <div className="relative rounded-3xl overflow-hidden border border-white/14 bg-hardware-elevated shadow-2xl shadow-black/60 aspect-[16/11] sm:aspect-[16/10]">
                  <img
                    src={DARK_HERO_IMAGE_PATH}
                    alt="Two matte-black Android smartphones with anodized vermilion frames hovering over a dark slate surface"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/10 to-transparent" />

                  {/* Corner registration marks for hardware manual polish */}
                  <span aria-hidden="true" className="absolute top-4 left-4 w-3 h-3 border-t border-l border-white/40" />
                  <span aria-hidden="true" className="absolute top-4 right-4 w-3 h-3 border-t border-r border-white/40" />

                  {/* Subtle bottom overlay caption */}
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-mono text-white/65">MediaProjection + AccessibilityService</p>
                      <p className="font-display text-lg sm:text-xl font-semibold text-white mt-0.5">
                        Dual-consent encrypted mirror
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => jumpToStudio('host')}
                      className="min-h-[40px] px-4 rounded-lg bg-white text-ink text-xs font-semibold hover:bg-accent hover:text-white transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      Try it live
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Anodized 4-Column Capability Rail */}
            <div className="mt-14 pt-8 border-t border-hardware-line grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {CAPABILITY_RAIL.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex flex-col gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-white/7 border border-white/10 flex items-center justify-center text-accent">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h2 className="font-display text-base font-semibold text-white">
                      {item.title}
                    </h2>
                    <p className="text-sm text-white/62 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <PairingStudio session={session} />
        <PermissionsSection />
        <ArchitectureSection />
        <CodeBlueprintSection />
      </main>

      <footer className="bg-hardware text-white/60 border-t border-hardware-line py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-white">MirrorLink</span>
            <span aria-hidden="true">·</span>
            <span>Android Remote Screen-Mirroring Studio</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#live-pair" className="hover:text-white transition-colors">Live Pair</a>
            <a href="#permissions" className="hover:text-white transition-colors">Permissions</a>
            <a href="#architecture" className="hover:text-white transition-colors">Architecture</a>
            <a href="#blueprint" className="hover:text-white transition-colors">Blueprint</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
