import { useMemo, useState } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { ANDROID_PERMISSIONS } from '../data/androidBlueprint';
import { PermissionCategory } from '../types/mirror';

const CATEGORIES: Array<{ id: PermissionCategory; label: string }> = [
  { id: 'all', label: 'All Permissions' },
  { id: 'capture', label: 'Screen Capture' },
  { id: 'service', label: 'Background Service' },
  { id: 'network', label: 'Networking' },
  { id: 'optional', label: 'Optional Control' },
];

export function PermissionsSection() {
  const [filter, setFilter] = useState<PermissionCategory>('all');
  const [checkedIds, setCheckedIds] = useState<string[]>(['media-projection', 'internet']);
  const [expandedId, setExpandedId] = useState<string>('media-projection');

  const filtered = useMemo(() => {
    if (filter === 'all') return ANDROID_PERMISSIONS;
    return ANDROID_PERMISSIONS.filter((p) => p.category === filter);
  }, [filter]);

  const requiredCount = ANDROID_PERMISSIONS.filter((p) => p.required).length;
  const checkedRequiredCount = ANDROID_PERMISSIONS.filter(
    (p) => p.required && checkedIds.includes(p.id)
  ).length;
  const progress = requiredCount > 0 ? checkedRequiredCount / requiredCount : 0;
  const circumference = 2 * Math.PI * 22;

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <section id="permissions" className="scroll-mt-20 py-16 md:py-24 bg-canvas border-t border-hairline">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-10">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-accent mb-2">02. Necessary Android Permissions</p>
            <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-[-0.02em] text-ink text-balance">
              What Android requires before a single pixel leaves the device
            </h2>
            <p className="mt-3 text-base text-ink-secondary leading-relaxed">
              Modern Android (API 33–35) separates screen capture, foreground persistence, notifications, and touch injection. Check off each requirement as you build your APK.
            </p>
          </div>

          <div className="flex items-center gap-5 shrink-0 bg-surface border border-hairline rounded-2xl px-5 py-4">
            <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
              <svg width="56" height="56" viewBox="0 0 56 56" className="-rotate-90" aria-hidden="true">
                <circle cx="28" cy="28" r="22" fill="none" stroke="rgba(15,17,20,0.08)" strokeWidth="4" />
                <circle
                  cx="28"
                  cy="28"
                  r="22"
                  fill="none"
                  stroke="#E8491B"
                  strokeWidth="4"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - progress)}
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />
              </svg>
              <span className="absolute font-mono text-xs font-semibold text-ink tabular-nums">
                {checkedRequiredCount}/{requiredCount}
              </span>
            </div>
            <div>
              <div className="text-sm font-semibold text-ink">Core Checklist</div>
              <button
                type="button"
                onClick={() => setCheckedIds([])}
                className="mt-1 text-xs font-medium text-ink-muted hover:text-accent transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Reset progress
              </button>
            </div>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center gap-1 p-1.5 bg-surface-muted rounded-2xl w-fit mb-8">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilter(cat.id)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                filter === cat.id
                  ? 'bg-hardware text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Crisp Architectural Spec Sheet */}
        <div className="bg-surface border border-hairline rounded-3xl divide-y divide-hairline overflow-hidden shadow-[0_20px_50px_-32px_rgba(15,17,20,0.2)]">
          {filtered.map((item, idx) => {
            const isChecked = checkedIds.includes(item.id);
            const isExpanded = expandedId === item.id;
            return (
              <div key={item.id} className="transition-colors hover:bg-canvas/45">
                <div className="flex items-start sm:items-center gap-4 px-5 sm:px-7 py-5">
                  <button
                    type="button"
                    onClick={() => toggleChecked(item.id)}
                    aria-label={isChecked ? `Uncheck ${item.name}` : `Check ${item.name}`}
                    className={`mt-0.5 sm:mt-0 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                      isChecked
                        ? 'bg-accent border-accent text-white'
                        : 'border-ink/25 bg-surface hover:border-ink'
                    }`}
                  >
                    {isChecked && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                  </button>

                  <span className="hidden sm:inline font-mono text-xs text-ink-muted/70 tabular-nums w-6 shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? '' : item.id)}
                    className="flex-1 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span
                          className={`text-base font-semibold ${
                            isChecked ? 'text-ink-secondary line-through decoration-ink/25' : 'text-ink'
                          }`}
                        >
                          {item.name}
                        </span>
                        <span className="text-xs font-mono text-ink-muted">
                          {item.manifestKey}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <span className={item.required ? 'text-accent font-medium' : 'text-ink-muted'}>
                          {item.required ? 'Required for MVP' : 'Optional'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.apiLevel}</span>
                      </div>
                    </div>

                    <ChevronDown
                      className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-200 ${
                        isExpanded ? 'rotate-180 text-accent' : ''
                      }`}
                    />
                  </button>
                </div>

                {isExpanded && (
                  <div className="px-5 sm:px-16 pb-6 pt-4 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm border-t border-hairline/70 bg-canvas/45">
                    <div>
                      <p className="text-xs font-semibold text-ink mb-1.5">Why Android needs it</p>
                      <p className="text-ink-secondary leading-relaxed">{item.whyNeeded}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-ink mb-1.5">What the user sees</p>
                      <p className="text-ink-secondary leading-relaxed">{item.userPrompt}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-ink mb-1.5">Play Store & security note</p>
                      <p className="text-ink-secondary leading-relaxed">{item.storeNote}</p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
