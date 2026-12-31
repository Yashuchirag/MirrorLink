import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ARCHITECTURE_STAGES, CONTROL_DETAIL_IMAGE_PATH } from '../data/androidBlueprint';

export function ArchitectureSection() {
  const [selectedId, setSelectedId] = useState<string>(ARCHITECTURE_STAGES[0].id);
  const activeStage =
    ARCHITECTURE_STAGES.find((stage) => stage.id === selectedId) ?? ARCHITECTURE_STAGES[0];
  const activeIndex = ARCHITECTURE_STAGES.findIndex((stage) => stage.id === activeStage.id);

  return (
    <section
      id="architecture"
      className="scroll-mt-20 py-16 md:py-24 bg-hardware text-white hardware-line-grid relative overflow-hidden"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 obsidian-glow opacity-70" />

      <div className="relative max-w-7xl mx-auto px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-accent mb-2">03. Real-Time Signal Architecture</p>
            <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-[-0.02em] text-white text-balance">
              Six hops from a Device Key to encrypted live video
            </h2>
            <p className="mt-3 text-base text-white/65 leading-relaxed">
              Tap any stage to inspect the Android APIs, security boundary, and typical latency budget along the path.
            </p>
          </div>
          <span className="font-mono text-xs text-white/55 tabular-nums">
            Stage {activeStage.step} / 06
          </span>
        </div>

        {/* Interactive 6-Node Pipeline with progress rail */}
        <div className="relative mb-8">
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-1/2 left-4 right-4 h-[1px] bg-white/12 -translate-y-1/2"
          />
          <div
            aria-hidden="true"
            className="hidden lg:block absolute top-1/2 left-4 h-[2px] bg-accent -translate-y-1/2 transition-all duration-300"
            style={{ width: `calc(${(activeIndex / (ARCHITECTURE_STAGES.length - 1)) * 100}% - 24px)` }}
          />

          <div className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {ARCHITECTURE_STAGES.map((stage, index) => {
              const isActive = stage.id === activeStage.id;
              const isPassed = index < activeIndex;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setSelectedId(stage.id)}
                  className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-4 min-h-[118px] ${
                    isActive
                      ? 'bg-accent border-accent text-white shadow-lg shadow-accent/25'
                      : isPassed
                      ? 'bg-hardware-raised border-accent/40 text-white hover:border-accent'
                      : 'bg-hardware-elevated border-white/12 text-white/85 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isActive ? 'text-white' : isPassed ? 'text-accent' : 'text-white/50'
                      }`}
                    >
                      {stage.step}
                    </span>
                    {index < ARCHITECTURE_STAGES.length - 1 && (
                      <ArrowRight
                        className={`hidden lg:block w-3.5 h-3.5 ${
                          isActive ? 'text-white/80' : 'text-white/30'
                        }`}
                      />
                    )}
                  </div>
                  <div>
                    <div className="font-display text-base font-semibold leading-snug">
                      {stage.shortLabel}
                    </div>
                    <div
                      className={`text-xs mt-1 font-mono tabular-nums ${
                        isActive ? 'text-white/85' : 'text-white/50'
                      }`}
                    >
                      {stage.latencyBudget}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Inspector Split with Tactile Hardware Macro Visual */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-hardware-elevated border border-white/12 rounded-3xl p-7 md:p-9 flex flex-col justify-between gap-8">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-white/60 mb-3">
                <span className="font-mono text-accent font-medium">Step {activeStage.step}</span>
                <span aria-hidden="true">·</span>
                <span>{activeStage.layer}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-white/80">{activeStage.latencyBudget}</span>
              </div>
              <h3 className="font-display text-2xl md:text-3xl font-semibold text-white tracking-tight">
                {activeStage.title}
              </h3>
              <p className="mt-4 text-base text-white/70 leading-relaxed">
                {activeStage.summary}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-white/10">
              <div>
                <p className="text-xs font-semibold text-white mb-2.5">Key APIs & components</p>
                <ul className="space-y-1.5 text-sm font-mono text-white/72">
                  {activeStage.androidApis.map((api) => (
                    <li key={api}>{api}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold text-white mb-2.5">Security boundary</p>
                <p className="text-sm text-white/68 leading-relaxed">
                  {activeStage.securityNote}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 relative rounded-3xl overflow-hidden border border-white/12 bg-hardware-elevated min-h-[300px]">
            <img
              src={CONTROL_DETAIL_IMAGE_PATH}
              alt="Machined matte-black aluminum control surface with anodized vermilion tactile button"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/25 to-transparent flex flex-col justify-end p-7 md:p-8 text-white">
              <p className="font-mono text-xs text-accent mb-2">
                Zero server video relay
              </p>
              <p className="font-display text-xl font-semibold leading-snug text-balance">
                Your server only introduces the two phones. Encrypted video and touch coordinates stay direct via WebRTC.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
