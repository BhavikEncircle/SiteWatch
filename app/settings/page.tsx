'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Nav from '@/components/nav';
import { DEFAULT_SETTINGS } from '@/lib/types';
import type { AppSettings } from '@/lib/types';
import { loadSettings, saveSettings, clearSettings } from '@/lib/settings';

// ── Reusable field row ─────────────────────────────────────────────────────
function FieldRow({
  label,
  hint,
  control,
}: {
  label: string;
  hint?: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 py-4 border-b" style={{ borderColor: 'var(--color-border)' }}>
      <div className="flex-1">
        <p className="text-[13.5px] font-medium" style={{ color: 'var(--color-ink)' }}>{label}</p>
        {hint && <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--color-ink-3)' }}>{hint}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="w-10 h-[22px] rounded-full flex items-center px-0.5 transition-colors duration-200"
      style={{ background: value ? 'var(--color-accent)' : 'var(--color-border-2)' }}
    >
      <span
        className="w-[18px] h-[18px] rounded-full bg-white transition-transform duration-200 shadow-sm"
        style={{ transform: value ? 'translateX(18px)' : 'translateX(0)' }}
      />
    </button>
  );
}

function Select<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="btn-ghost h-9 px-3 pr-8 rounded-[9px] border text-[13.5px] appearance-none cursor-pointer"
      style={{
        background: 'var(--color-surface)',
        borderColor: 'var(--color-border-2)',
        color: 'var(--color-ink)',
        boxShadow: 'var(--shadow-sm)',
        backgroundImage: `url("data:image/svg+xml,%3Csvg width='10' height='6' viewBox='0 0 10 6' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%23918FA6' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 10px center',
      }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

// ── Section wrapper ────────────────────────────────────────────────────────
function Section({
  title,
  description,
  badge,
  icon,
  disabled,
  children,
}: {
  title: string;
  description: string;
  badge?: string;
  icon: React.ReactNode;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-1 animate-in">
      <div className="mb-3 flex items-center gap-2.5">
        <div
          className="w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0"
          style={{ background: 'var(--color-accent-tint)', color: 'var(--color-accent)' }}
        >
          {icon}
        </div>
        <h2 className="text-[15.5px] font-semibold" style={{ color: 'var(--color-ink)', fontFamily: 'var(--font-display)' }}>{title}</h2>
        {badge && (
          <span
            className="text-[10px] font-bold uppercase tracking-[.05em] px-1.5 py-0.5 rounded-full"
            style={{ background: 'var(--color-sunken)', color: 'var(--color-ink-3)' }}
          >
            {badge}
          </span>
        )}
      </div>
      <p className="text-[13px] mb-3 ml-[42px]" style={{ color: 'var(--color-ink-3)' }}>{description}</p>
      <div
        className="rounded-[18px] border px-4"
        style={{
          background: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          boxShadow: 'var(--shadow-sm)',
          opacity: disabled ? 0.5 : 1,
          pointerEvents: disabled ? 'none' : 'auto',
        }}
      >
        {children}
      </div>
    </div>
  );
}

// ── Icons ───────────────────────────────────────────────────────────────────
const SparkleIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
  </svg>
);
const GaugeIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path d="M12 12 16 8M12 20a8 8 0 1 1 8-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="12" cy="20" r="1.4" fill="currentColor"/>
  </svg>
);
const ExportIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

// ── Page ──────────────────────────────────────────────────────────────────
export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testState, setTestState] = useState<{ status: 'idle' | 'testing' | 'ok' | 'error'; message?: string }>({ status: 'idle' });

  useEffect(() => {
    const frame = requestAnimationFrame(() => setSettings(loadSettings()));
    return () => cancelAnimationFrame(frame);
  }, []);

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setSaved(false);
  }

  function updateViewport(key: 'emulateMobile' | 'emulateDesktop', value: boolean) {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      if (!next.emulateMobile && !next.emulateDesktop) {
        return prev;
      }
      return next;
    });
    setDirty(true);
    setSaved(false);
  }

  function handleSave() {
    saveSettings(settings);
    setDirty(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function handleReset() {
    setSettings(DEFAULT_SETTINGS);
    clearSettings();
    setDirty(false);
    setSaved(false);
  }

  async function handleTestConnection() {
    setTestState({ status: 'testing' });
    try {
      const response = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ apiKey: settings.apiKey, providerId: settings.aiProvider }),
      });
      const data = await response.json();
      if (!response.ok) {
        setTestState({ status: 'error', message: data.error ?? 'Test failed.' });
        return;
      }
      setTestState({ status: 'ok', message: data.text });
    } catch {
      setTestState({ status: 'error', message: 'Could not reach the AI test endpoint.' });
    }
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--color-ground)' }}>
      <Nav
        backHref="/"
        right={
          <Link
            href="/"
            className="btn-ghost px-3.5 py-1.5 rounded-full text-[13px] font-medium"
            style={{ color: 'var(--color-ink-2)' }}
          >
            ← Back
          </Link>
        }
      />

      <main className="flex-1 w-full max-w-[640px] mx-auto px-6 py-10 flex flex-col gap-8">
        <div className="animate-in">
          <h1 className="text-[24px] font-bold tracking-[-0.5px]" style={{ color: 'var(--color-ink)' }}>
            Settings
          </h1>
          <p className="text-[13.5px] mt-1" style={{ color: 'var(--color-ink-2)' }}>
            Configuration is stored locally and never sent to a server.
          </p>
        </div>

        {/* AI Provider */}
        <Section
          title="AI Provider"
          icon={<SparkleIcon />}
          badge="Gemini only, for now"
          description="Off by default — scans and reports work exactly the same either way. Turn on to get an AI-written summary and AI grouping of related issues by root cause (Gemini only for now)."
        >
          <FieldRow
            label="Enable AI"
            hint="When off, reports always use the built-in deterministic summary and list issues individually, with no grouping."
            control={<Toggle value={settings.enableAi} onChange={(v) => update('enableAi', v)} />}
          />
          <FieldRow
            label="Model"
            hint="Choose which AI model analyses your site."
            control={
              <Select
                value={settings.aiProvider}
                options={[
                  { value: 'gpt-4o',             label: 'GPT-4o (OpenAI)' },
                  { value: 'claude-3-5-sonnet',  label: 'Claude 3.5 Sonnet (Anthropic)' },
                  { value: 'gemini-1-5-pro',     label: 'Gemini 1.5 Pro (Google)' },
                  { value: 'local',              label: 'Local (Ollama)' },
                ]}
                onChange={(v) => update('aiProvider', v)}
              />
            }
          />
          <FieldRow
            label="API Key"
            hint="Stored only in your browser. Never sent to SiteWatch servers."
            control={
              <div
                className="flex items-center h-9 rounded-[9px] border overflow-hidden"
                style={{ borderColor: 'var(--color-border-2)', background: 'var(--color-surface)', boxShadow: 'var(--shadow-sm)' }}
              >
                <input
                  type={showKey ? 'text' : 'password'}
                  value={settings.apiKey}
                  onChange={(e) => update('apiKey', e.target.value)}
                  placeholder="sk-…"
                  className="w-[200px] px-3 text-[13px] bg-transparent outline-none font-mono"
                  style={{ color: 'var(--color-ink)', fontFamily: 'var(--font-mono)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="btn-ghost px-2.5 h-full border-l text-[11px] font-medium"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-ink-3)' }}
                >
                  {showKey ? 'Hide' : 'Show'}
                </button>
              </div>
            }
          />
          <FieldRow
            label="Test connection"
            hint={
              testState.status === 'error' ? testState.message
              : testState.status === 'ok' ? `Gemini replied: “${testState.message}”`
              : 'Send a tiny test prompt to verify the key and provider work.'
            }
            control={
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testState.status === 'testing' || !settings.apiKey || !settings.enableAi}
                className="btn-ghost px-3 py-1.5 rounded-[9px] text-[13px] font-medium border transition-colors"
                style={{
                  color: 'var(--color-ink-2)',
                  borderColor: 'var(--color-border-2)',
                  background: 'var(--color-surface)',
                  boxShadow: 'var(--shadow-sm)',
                  opacity: !settings.apiKey || !settings.enableAi ? 0.5 : 1,
                  cursor: !settings.apiKey || !settings.enableAi ? 'not-allowed' : 'pointer',
                }}
              >
                {testState.status === 'testing' ? 'Testing…' : 'Test connection'}
              </button>
            }
          />
        </Section>

        {/* Scan Behavior */}
        <Section
          title="Scan Behaviour"
          icon={<GaugeIcon />}
          description="Control how deep and broad each scan runs."
        >
          <FieldRow
            label="Crawl depth"
            hint={`Scans up to ${settings.scanDepth} level${settings.scanDepth !== 1 ? 's' : ''} deep from the root URL.`}
            control={
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={settings.scanDepth}
                  onChange={(e) => update('scanDepth', Number(e.target.value))}
                  className="w-24 cursor-pointer"
                  style={{ accentColor: 'var(--color-accent)' }}
                />
                <span
                  className="text-[13px] font-semibold tabular w-4 text-center"
                  style={{ color: 'var(--color-ink)' }}
                >
                  {settings.scanDepth}
                </span>
              </div>
            }
          />
          <FieldRow
            label="Max pages"
            hint="Stop crawling after this many pages."
            control={
              <input
                type="number"
                min={1}
                max={500}
                value={settings.maxPages}
                onChange={(e) => update('maxPages', Number(e.target.value))}
                className="w-20 h-9 px-3 rounded-[9px] border text-[13.5px] text-right outline-none"
                style={{
                  background: 'var(--color-surface)',
                  borderColor: 'var(--color-border-2)',
                  color: 'var(--color-ink)',
                  boxShadow: 'var(--shadow-sm)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
            }
          />
          <FieldRow
            label="Mobile emulation"
            hint="Simulate a mobile viewport during scans."
            control={<Toggle value={settings.emulateMobile} onChange={(v) => updateViewport('emulateMobile', v)} />}
          />
          <FieldRow
            label="Desktop emulation"
            hint="Also run a desktop viewport scan."
            control={<Toggle value={settings.emulateDesktop} onChange={(v) => updateViewport('emulateDesktop', v)} />}
          />
        </Section>

        {/* Export */}
        <Section
          title="Export"
          icon={<ExportIcon />}
          description="The report page always offers PDF, Word, RTF, and JSON — pick which one appears first in that menu."
        >
          <FieldRow
            label="Preferred format"
            control={
              <Select
                value={settings.exportFormat}
                options={[
                  { value: 'pdf',  label: 'PDF' },
                  { value: 'word', label: 'Word (.doc)' },
                  { value: 'rtf',  label: 'RTF' },
                  { value: 'json', label: 'JSON' },
                ]}
                onChange={(v) => update('exportFormat', v)}
              />
            }
          />
          <FieldRow
            label="Include AI summary"
            hint="Append the AI analysis section to exports."
            control={<Toggle value={settings.includeAiInExport} onChange={(v) => update('includeAiInExport', v)} />}
          />
        </Section>

        {/* Footer actions */}
        <div className="flex items-center justify-between pt-2 animate-in">
          <button
            type="button"
            onClick={handleReset}
            className="btn-ghost px-4 py-2 rounded-[10px] text-[13.5px] font-medium border"
            style={{
              color: 'var(--color-ink-2)',
              borderColor: 'var(--color-border-2)',
              background: 'transparent',
            }}
          >
            Reset to defaults
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty}
            className="btn-primary px-5 py-2 rounded-[10px] text-[13.5px] font-semibold"
          >
            {saved ? '✓ Saved' : 'Save changes'}
          </button>
        </div>
      </main>
    </div>
  );
}
