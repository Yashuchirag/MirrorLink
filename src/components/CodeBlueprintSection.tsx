import { ReactNode, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { CODE_BLUEPRINTS, PRODUCTION_ESSENTIALS, SIDELOAD_STEPS } from '../data/androidBlueprint';

// Safe React token highlighter — zero dangerouslySetInnerHTML
function highlightLine(line: string, lang: string): ReactNode {
  const trimmed = line.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('<!--') || trimmed.startsWith('*')) {
    return <span className="text-white/40 italic">{line}</span>;
  }

  if (lang === 'xml') {
    const parts = line.split(/("[^"]*")/g);
    return parts.map((part, i) => {
      if (part.startsWith('"') && part.endsWith('"')) {
        return (
          <span key={i} className="text-[#F5B78E]">
            {part}
          </span>
        );
      }
      return (
        <span key={i} className={part.includes('<') || part.includes('>') ? 'text-[#9CC2FF]' : 'text-white/85'}>
          {part}
        </span>
      );
    });
  }

  const parts = line.split(/("[^"]*")/g);
  return parts.map((part, i) => {
    if (part.startsWith('"') && part.endsWith('"')) {
      return (
        <span key={i} className="text-[#9EE0BA]">
          {part}
        </span>
      );
    }
    const tokens = part.split(
      /\b(package|import|class|override|fun|val|var|private|return|if|else|when|object|companion|null|true|false|super|dependencies|implementation|platform)\b/g
    );
    return tokens.map((tok, j) => {
      if (
        /^(package|import|class|override|fun|val|var|private|return|if|else|when|object|companion|null|true|false|super|dependencies|implementation|platform)$/.test(
          tok
        )
      ) {
        return (
          <span key={`${i}-${j}`} className="text-[#FF8D6B]">
            {tok}
          </span>
        );
      }
      return (
        <span key={`${i}-${j}`} className="text-white/88">
          {tok}
        </span>
      );
    });
  });
}

export function CodeBlueprintSection() {
  const [activeId, setActiveId] = useState<string>(CODE_BLUEPRINTS[0].id);
  const [copied, setCopied] = useState(false);

  const activeFile = CODE_BLUEPRINTS.find((f) => f.id === activeId) ?? CODE_BLUEPRINTS[0];
  const lines = activeFile.code.split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted in some preview frames
    }
  };

  return (
    <section id="blueprint" className="scroll-mt-20 py-16 md:py-24 bg-canvas border-t border-hairline">
      <div className="max-w-7xl mx-auto px-6">
        <div className="max-w-2xl mb-10">
          <p className="text-sm font-medium text-accent mb-2">04. Native Android Blueprint</p>
          <h2 className="font-display text-3xl md:text-4xl font-semibold tracking-[-0.02em] text-ink text-balance">
            Starter files for your Kotlin & Compose APK
          </h2>
          <p className="mt-3 text-base text-ink-secondary leading-relaxed">
            Copy these ready-made files into Android Studio for MediaProjection screen capture, WebSocket two-key pairing, and optional remote touch & navigation control.
          </p>
        </div>

        {/* Syntax-Highlighted Obsidian IDE Workbench */}
        <div className="rounded-3xl bg-hardware text-white overflow-hidden border border-white/12 shadow-[0_28px_60px_-28px_rgba(0,0,0,0.5)]">
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-hardware-elevated">
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Blueprint files">
              {CODE_BLUEPRINTS.map((file) => {
                const isSelected = file.id === activeFile.id;
                return (
                  <button
                    key={file.id}
                    role="tab"
                    aria-selected={isSelected}
                    type="button"
                    onClick={() => {
                      setActiveId(file.id);
                      setCopied(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-accent text-white font-semibold'
                        : 'text-white/65 hover:text-white hover:bg-white/8'
                    }`}
                  >
                    {file.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-signal-live" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy snippet'}
            </button>
          </div>

          <div className="px-5 sm:px-6 py-3 border-b border-white/8 text-xs text-white/60 flex items-center justify-between gap-4">
            <span>{activeFile.description}</span>
            <span className="font-mono text-white/40 shrink-0 tabular-nums">{lines.length} lines</span>
          </div>

          <div className="p-4 sm:p-6 overflow-x-auto max-h-[480px]">
            <pre className="font-mono text-xs sm:text-[13px] leading-relaxed">
              <code>
                {lines.map((line, idx) => (
                  <div key={idx} className="table-row">
                    <span className="table-cell pr-5 text-right select-none text-white/25 tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="table-cell whitespace-pre">
                      {highlightLine(line, activeFile.language)}
                    </span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        </div>

        {/* Production Essentials */}
        <div className="mt-20 pt-14 border-t border-hairline">
          <div className="mb-10 max-w-2xl">
            <p className="text-sm font-medium text-accent mb-2">05. Essential Details Before You Ship</p>
            <h3 className="font-display text-2xl md:text-3xl font-semibold tracking-[-0.02em] text-ink">
              Four things that catch most first-time builders off guard
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {PRODUCTION_ESSENTIALS.map((item) => (
              <article
                key={item.number}
                className="bg-surface border border-hairline rounded-2xl p-6 md:p-7 flex flex-col justify-between gap-4"
              >
                <div>
                  <span className="font-mono text-xs text-accent font-semibold tabular-nums">
                    {item.number}
                  </span>
                  <h4 className="font-display text-xl font-semibold text-ink mt-2 leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-sm text-ink-secondary mt-2.5 leading-relaxed">
                    {item.summary}
                  </p>
                  <p className="text-sm text-ink-muted mt-2 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
                <p className="pt-4 border-t border-hairline text-xs font-semibold text-ink">
                  Recommended: <span className="font-normal text-ink-secondary">{item.recommendation}</span>
                </p>
              </article>
            ))}
          </div>
        </div>

        {/* Private Sideload Guide */}
        <div className="mt-20 pt-14 border-t border-hairline">
          <div className="mb-10 max-w-2xl">
            <p className="text-sm font-medium text-accent mb-2">06. Install Privately (No Play Store)</p>
            <h3 className="font-display text-2xl md:text-3xl font-semibold tracking-[-0.02em] text-ink">
              Skip Play Store review with one private APK
            </h3>
            <p className="mt-3 text-base text-ink-secondary leading-relaxed">
              For your own two devices, sideloading is faster and unlocks full remote tap, swipe, and Back/Home/Recents control via <span className="font-mono text-sm text-ink">AccessibilityService</span> without policy delays.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {SIDELOAD_STEPS.map((item) => (
              <div
                key={item.step}
                className="bg-hardware text-white border border-white/10 rounded-2xl p-6 flex flex-col justify-between gap-6 hardware-dot-grid"
              >
                <div>
                  <span className="font-mono text-xs text-accent font-semibold tabular-nums">
                    Step {item.step}
                  </span>
                  <h4 className="font-display text-lg font-semibold text-white mt-2 leading-snug">
                    {item.title}
                  </h4>
                  <p className="text-sm text-white/70 mt-2.5 leading-relaxed">
                    {item.description}
                  </p>
                </div>
                <p className="pt-4 border-t border-white/10 text-xs text-white/55 leading-relaxed">
                  {item.tip}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
