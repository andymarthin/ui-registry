import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Folder,
  Globe,
  Layers,
  Lock,
  Menu,
  Monitor,
  Palette,
  RotateCcw,
  Scan,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
  X,
} from 'lucide-react';
import {
  buildCustomizationPromptClause,
  countActiveCustomizations,
  countTemplateLocalOverrides,
  createDefaultCustomization,
  resolveTemplateCustomization,
} from '../templates/customize';
import { generateDesignGuideMarkdown } from '../templates/design-guide';
import {
  THEME_SCHEMES,
  getThemeSchemeById,
  resolveEffectiveDesignSchema,
} from '../templates/design-schema';
import { generateTemplateMarkdown } from '../templates/markdown';
import {
  buildDesignGuideUrl,
  buildOneLinePrompt,
  buildPreviewHref,
  buildRawManifestUrl,
  resolveBaseUrl,
} from '../templates/prompt';
import {
  getAllTemplates,
  type TemplateCategory,
  type TemplateCustomization,
  type TemplateEntry,
} from '../templates/registry';
import type {
  DesignGuideTarget,
  PerTemplateOverride,
  TemplateTokenOverrides,
} from '../templates/types';
import CustomizeMenu from './CustomizeMenu';
import MarkdownViewer, { type MarkdownViewMode } from './MarkdownViewer';

type CategoryFilter = 'All' | TemplateCategory;
type WorkspaceTab = 'preview' | 'design' | 'raw' | 'prompt';
type ViewportSize = 'desktop' | 'tablet' | 'mobile';

const CATEGORIES: readonly CategoryFilter[] = [
  'All',
  'Portfolio',
  'Web',
  'Analytics',
  'Infrastructure',
  'Logistics',
];

const ENV_BASE_URL = (import.meta.env.PUBLIC_HUB_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
const BASE_PATH = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const REPO_URL =
  (import.meta.env.PUBLIC_REPO_URL ?? '').trim() ||
  'https://github.com/andymarthin/ui-registry';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to textarea copy below
  }

  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

export interface HubAppProps {
  bearerAuthAvailable?: boolean;
}

export default function HubApp({ bearerAuthAvailable = false }: HubAppProps) {
  const templates = useMemo(() => getAllTemplates(), []);

  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('All');
  const [selectedSlug, setSelectedSlug] = useState<string>(() => {
    const preferred = templates.find((t) => t.meta.slug === 'glass-portfolio');
    return preferred?.meta.slug ?? templates[0]?.meta.slug ?? '';
  });
  const [baseUrl, setBaseUrl] = useState<string>(ENV_BASE_URL);
  const [detectedOrigin, setDetectedOrigin] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('preview');
  const [designViewMode, setDesignViewMode] =
    useState<MarkdownViewMode>('preview');
  const [rawViewMode, setRawViewMode] = useState<MarkdownViewMode>('preview');
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [inspect, setInspect] = useState<boolean>(false);
  const [globalSchemeId, setGlobalSchemeId] = useState<string>('default');
  const [overridesBySlug, setOverridesBySlug] = useState<
    Record<string, PerTemplateOverride>
  >({});
  const [themeDropdownOpen, setThemeDropdownOpen] = useState<boolean>(false);
  const themeDropdownRef = useRef<HTMLDivElement | null>(null);
  const themeTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mobileDrawerRef = useRef<HTMLElement | null>(null);
  const customizeDrawerRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Record<WorkspaceTab, HTMLButtonElement | null>>({
    preview: null,
    design: null,
    raw: null,
    prompt: null,
  });
  const [customizeOpen, setCustomizeOpen] = useState<boolean>(false);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [schemeUndoSnapshot, setSchemeUndoSnapshot] = useState<{
    schemeId: string;
    overridesBySlug: Record<string, PerTemplateOverride>;
  } | null>(null);

  const [targetDir, setTargetDir] = useState<string>(() => {
    const preferred =
      templates.find((t) => t.meta.slug === 'glass-portfolio') ?? templates[0];
    return preferred?.meta.targetDir ?? '';
  });
  const [instruction, setInstruction] = useState<string>('');
  const targetDirDirtyRef = useRef<boolean>(false);
  const instructionDirtyRef = useRef<boolean>(false);
  const [strictVerbatim, setStrictVerbatim] = useState<boolean>(true);
  const [bearerAuth, setBearerAuth] = useState<boolean>(false);
  const [designGuideTarget, setDesignGuideTarget] =
    useState<DesignGuideTarget>('root');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyErrorKey, setCopyErrorKey] = useState<string | null>(null);
  const [copyStatusMessage, setCopyStatusMessage] = useState<string>('');

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      All: templates.length,
      Portfolio: 0,
      Web: 0,
      Analytics: 0,
      Infrastructure: 0,
      Logistics: 0,
    };
    for (const entry of templates) {
      counts[entry.meta.category] += 1;
    }
    return counts;
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    if (activeCategory === 'All') return templates;
    return templates.filter((entry) => entry.meta.category === activeCategory);
  }, [templates, activeCategory]);

  const activeTemplate: TemplateEntry | null = useMemo(() => {
    if (filteredTemplates.length === 0) return null;
    return (
      filteredTemplates.find((entry) => entry.meta.slug === selectedSlug) ??
      filteredTemplates[0] ??
      null
    );
  }, [filteredTemplates, selectedSlug]);

  useEffect(() => {
    if (activeTemplate && activeTemplate.meta.slug !== selectedSlug) {
      setSelectedSlug(activeTemplate.meta.slug);
    }
  }, [activeTemplate, selectedSlug]);

  useEffect(() => {
    if (!activeTemplate) return;
    if (!targetDirDirtyRef.current) {
      setTargetDir((current) =>
        current.trim() === '' ? '' : activeTemplate.meta.targetDir,
      );
    }
    if (!instructionDirtyRef.current) {
      setInstruction(activeTemplate.meta.defaultInstruction);
    }
  }, [activeTemplate?.meta.slug]);

  const activeSchemePreset = useMemo(
    () => getThemeSchemeById(globalSchemeId) ?? THEME_SCHEMES[0],
    [globalSchemeId],
  );

  const activeOverride = activeTemplate
    ? overridesBySlug[activeTemplate.meta.slug]
    : undefined;

  const activeCustomization: TemplateCustomization = useMemo(() => {
    if (!activeTemplate) return createDefaultCustomization();
    return resolveTemplateCustomization(
      globalSchemeId,
      activeOverride,
      activeTemplate.meta,
    );
  }, [activeTemplate, globalSchemeId, activeOverride]);

  const localOverrideCount = useMemo(() => {
    if (!activeTemplate) return 0;
    return countTemplateLocalOverrides(
      globalSchemeId,
      activeOverride,
      activeTemplate.meta,
    );
  }, [activeTemplate, globalSchemeId, activeOverride]);

  const activeCustomizationCount = useMemo(() => {
    if (!activeTemplate) return 0;
    return countActiveCustomizations(activeCustomization, activeTemplate.meta);
  }, [activeCustomization, activeTemplate]);

  const isCustomized =
    globalSchemeId !== 'default' ||
    localOverrideCount > 0 ||
    activeCustomizationCount > 0;

  const handleSelectGlobalScheme = (schemeId: string) => {
    const preset = getThemeSchemeById(schemeId) ?? THEME_SCHEMES[0];
    if (preset.id === globalSchemeId) return;
    const hadTokenOverrides = Object.values(overridesBySlug).some(
      (entry) => entry.tokens && Object.keys(entry.tokens).length > 0,
    );
    if (hadTokenOverrides) {
      setSchemeUndoSnapshot({
        schemeId: globalSchemeId,
        overridesBySlug,
      });
    } else {
      setSchemeUndoSnapshot(null);
    }
    setGlobalSchemeId(preset.id);
    setOverridesBySlug((prev) => {
      let changed = false;
      const next: Record<string, PerTemplateOverride> = {};
      for (const [slug, entry] of Object.entries(prev)) {
        if (entry.tokens) {
          changed = true;
        }
        if (entry.copy && Object.keys(entry.copy).length > 0) {
          next[slug] = { copy: entry.copy };
        }
      }
      return changed ? next : prev;
    });
  };

  const handleUndoSchemeSwitch = () => {
    if (!schemeUndoSnapshot) return;
    setGlobalSchemeId(schemeUndoSnapshot.schemeId);
    setOverridesBySlug(schemeUndoSnapshot.overridesBySlug);
    setSchemeUndoSnapshot(null);
  };

  const handleUpdateLocalToken = <K extends keyof TemplateTokenOverrides>(
    key: K,
    value: TemplateTokenOverrides[K],
  ) => {
    if (!activeTemplate) return;
    const slug = activeTemplate.meta.slug;
    const baseToken = activeSchemePreset.tokens[key];
    const matchesBase =
      typeof value === 'string' && typeof baseToken === 'string'
        ? value.toUpperCase() === baseToken.toUpperCase()
        : value === baseToken;

    setOverridesBySlug((prev) => {
      const current = prev[slug];
      const nextTokens: TemplateTokenOverrides = { ...(current?.tokens ?? {}) };
      if (value === undefined || matchesBase) {
        delete nextTokens[key];
      } else {
        nextTokens[key] = value;
      }

      const hasTokens = Object.keys(nextTokens).length > 0;
      const hasCopy = Boolean(current?.copy && Object.keys(current.copy).length > 0);
      if (!hasTokens && !hasCopy) {
        if (!(slug in prev)) return prev;
        const next = { ...prev };
        delete next[slug];
        return next;
      }

      return {
        ...prev,
        [slug]: {
          ...(hasTokens ? { tokens: nextTokens } : {}),
          ...(hasCopy ? { copy: current?.copy } : {}),
        },
      };
    });
  };

  const handleUpdateCopyField = (key: string, value: string) => {
    if (!activeTemplate) return;
    const slug = activeTemplate.meta.slug;
    const defaultValue =
      activeTemplate.meta.customFields?.find((f) => f.key === key)
        ?.defaultValue ?? '';

    setOverridesBySlug((prev) => {
      const current = prev[slug];
      const nextCopy: Record<string, string> = { ...(current?.copy ?? {}) };
      if (value === defaultValue) {
        delete nextCopy[key];
      } else {
        nextCopy[key] = value;
      }

      const hasTokens = Boolean(
        current?.tokens && Object.keys(current.tokens).length > 0,
      );
      const hasCopy = Object.keys(nextCopy).length > 0;
      if (!hasTokens && !hasCopy) {
        if (!(slug in prev)) return prev;
        const next = { ...prev };
        delete next[slug];
        return next;
      }

      return {
        ...prev,
        [slug]: {
          ...(hasTokens ? { tokens: current?.tokens } : {}),
          ...(hasCopy ? { copy: nextCopy } : {}),
        },
      };
    });
  };

  const handleResetLocalOverrides = () => {
    if (!activeTemplate) return;
    const slug = activeTemplate.meta.slug;
    setOverridesBySlug((prev) => {
      if (!(slug in prev)) return prev;
      const next = { ...prev };
      delete next[slug];
      return next;
    });
  };

  const handleResetAll = () => {
    setGlobalSchemeId('default');
    if (!activeTemplate) return;
    const slug = activeTemplate.meta.slug;
    setOverridesBySlug((prev) => {
      if (!(slug in prev)) return prev;
      const next = { ...prev };
      delete next[slug];
      return next;
    });
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const container = mobileDrawerRef.current;
    const focusables = container
      ? Array.from(
          container.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        )
      : [];
    focusables[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        return;
      }
      if (event.key === 'Tab' && focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      (mobileMenuTriggerRef.current ?? prevFocus)?.focus();
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!customizeOpen) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const container = customizeDrawerRef.current;
    const focusables = container
      ? Array.from(
          container.querySelectorAll<HTMLElement>(
            'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
          ),
        )
      : [];
    focusables[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCustomizeOpen(false);
        return;
      }
      if (event.key === 'Tab' && focusables.length > 0 && container?.offsetParent !== null) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus();
    };
  }, [customizeOpen]);

  useEffect(() => {
    if (!themeDropdownOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setThemeDropdownOpen(false);
        themeTriggerRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (
        themeDropdownRef.current &&
        !themeDropdownRef.current.contains(event.target as Node)
      ) {
        setThemeDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [themeDropdownOpen]);

  useEffect(() => {
    if (!schemeUndoSnapshot) return;
    const timer = window.setTimeout(() => setSchemeUndoSnapshot(null), 6000);
    return () => window.clearTimeout(timer);
  }, [schemeUndoSnapshot]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlSlug = params.get('template');
    if (urlSlug && templates.some((t) => t.meta.slug === urlSlug)) {
      setSelectedSlug(urlSlug);
    }
    const urlTab = params.get('tab');
    if (
      urlTab === 'preview' ||
      urlTab === 'design' ||
      urlTab === 'raw' ||
      urlTab === 'prompt'
    ) {
      setActiveTab(urlTab);
    }
    const urlViewport = params.get('viewport');
    if (
      urlViewport === 'desktop' ||
      urlViewport === 'tablet' ||
      urlViewport === 'mobile'
    ) {
      setViewport(urlViewport);
    }
    const urlScheme = params.get('scheme');
    if (urlScheme && getThemeSchemeById(urlScheme)) {
      setGlobalSchemeId(urlScheme);
    }
  }, [templates]);

  useEffect(() => {
    if (typeof window === 'undefined' || !activeTemplate) return;
    const params = new URLSearchParams(window.location.search);
    params.set('template', activeTemplate.meta.slug);
    params.set('tab', activeTab);
    params.set('viewport', viewport);
    if (globalSchemeId !== 'default') {
      params.set('scheme', globalSchemeId);
    } else {
      params.delete('scheme');
    }
    const nextUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', nextUrl);
  }, [activeTemplate?.meta.slug, activeTab, viewport, globalSchemeId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const autoBase = `${window.location.origin}${BASE_PATH}`;
    setDetectedOrigin(autoBase);
    if (!ENV_BASE_URL) {
      setBaseUrl((current) => current || autoBase);
    }
  }, []);

  const postInspectToIframe = (nextInspect: boolean) => {
    if (typeof window === 'undefined') return;
    previewIframeRef.current?.contentWindow?.postMessage(
      { type: 'ui-hub:set-inspect', inspect: nextInspect },
      window.location.origin,
    );
  };

  const postCustomizationToIframe = (
    nextCustomization: TemplateCustomization,
  ) => {
    if (typeof window === 'undefined') return;
    previewIframeRef.current?.contentWindow?.postMessage(
      {
        type: 'ui-hub:set-customization',
        customization: nextCustomization,
      },
      window.location.origin,
    );
  };

  useEffect(() => {
    if (activeTab !== 'preview' || !activeTemplate) return;
    postInspectToIframe(inspect);
  }, [inspect, activeTemplate?.meta.slug, activeTab]);

  useEffect(() => {
    if (activeTab !== 'preview' || !activeTemplate) return;
    postCustomizationToIframe(activeCustomization);
  }, [activeCustomization, activeTemplate?.meta.slug, activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (
        event.data &&
        typeof event.data === 'object' &&
        event.data.type === 'ui-hub:preview-ready'
      ) {
        postInspectToIframe(inspect);
        postCustomizationToIframe(activeCustomization);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [inspect, activeCustomization]);

  const cleanBaseUrl = useMemo(
    () =>
      resolveBaseUrl({
        baseUrl,
        envBaseUrl: ENV_BASE_URL,
        detectedOrigin,
        fallbackOrigin:
          typeof window !== 'undefined'
            ? `${window.location.origin}${BASE_PATH}`
            : '',
      }),
    [baseUrl, detectedOrigin],
  );

  const baseUrlInvalid = useMemo(() => {
    const trimmed = baseUrl.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol !== 'http:' && parsed.protocol !== 'https:';
    } catch {
      return true;
    }
  }, [baseUrl]);

  const rawManifestUrl = activeTemplate
    ? buildRawManifestUrl(cleanBaseUrl, activeTemplate.meta.slug)
    : '';

  const designGuideUrl = activeTemplate
    ? buildDesignGuideUrl(cleanBaseUrl, activeTemplate.meta.slug)
    : '';

  const fullPageHref = useMemo(
    () =>
      buildPreviewHref({
        basePath: BASE_PATH,
        slug: activeTemplate?.meta.slug,
        customization: activeCustomization,
        meta: activeTemplate?.meta,
      }),
    [activeTemplate, activeCustomization],
  );

  const displayDesignGuide = useMemo(() => {
    if (!activeTemplate) return '';
    return isCustomized
      ? generateDesignGuideMarkdown(activeTemplate.meta, activeCustomization)
      : activeTemplate.designGuide;
  }, [activeTemplate, isCustomized, activeCustomization]);

  const effectiveDesignSchema = useMemo(() => {
    if (!activeTemplate) return null;
    return resolveEffectiveDesignSchema(
      activeTemplate.meta,
      activeCustomization,
    );
  }, [activeTemplate, activeCustomization]);

  const displayMarkdown = useMemo(() => {
    if (!activeTemplate) return '';
    return isCustomized || designGuideTarget !== 'root'
      ? generateTemplateMarkdown(
          activeTemplate.meta,
          activeTemplate.files,
          activeCustomization,
          { designGuideTarget },
        )
      : activeTemplate.markdown;
  }, [activeTemplate, isCustomized, designGuideTarget, activeCustomization]);

  const oneLinePrompt = useMemo(() => {
    if (!activeTemplate) return '';
    const customClause = isCustomized
      ? buildCustomizationPromptClause(activeCustomization, activeTemplate.meta)
      : '';

    return buildOneLinePrompt({
      rawManifestUrl,
      targetDir,
      defaultTargetDir: activeTemplate.meta.targetDir,
      instruction,
      defaultInstruction: activeTemplate.meta.defaultInstruction,
      strictVerbatim,
      bearerAuth: bearerAuthAvailable && bearerAuth,
      customClause,
      designGuideTarget,
    });
  }, [
    activeTemplate,
    activeCustomization,
    isCustomized,
    bearerAuth,
    bearerAuthAvailable,
    designGuideTarget,
    instruction,
    rawManifestUrl,
    strictVerbatim,
    targetDir,
  ]);

  const handleDownloadDesignGuide = () => {
    if (!displayDesignGuide || typeof document === 'undefined') return;
    const blob = new Blob([displayDesignGuide], {
      type: 'text/markdown;charset=utf-8',
    });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'DESIGN.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  };

  const buildCurlCommand = (url: string, outputFlag?: string) => {
    const authPart =
      bearerAuthAvailable && bearerAuth
        ? ' -H "Authorization: Bearer $UI_HUB_TOKEN"'
        : '';
    return `curl -s${authPart} ${url}${outputFlag ? ` ${outputFlag}` : ''}`;
  };

  const triggerCopy = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (!ok) {
      setCopyErrorKey(key);
      setCopyStatusMessage('Copy failed — please copy manually.');
      window.setTimeout(() => {
        setCopyErrorKey((current) => (current === key ? null : current));
      }, 3000);
      return;
    }
    setCopyErrorKey((current) => (current === key ? null : current));
    setCopiedKey(key);
    setCopyStatusMessage('Copied to clipboard.');
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  };

  const handleSelectTemplate = (slug: string) => {
    setSelectedSlug(slug);
    setMobileMenuOpen(false);
  };

  const renderSidebarList = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3">
        <span className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
          Templates ({filteredTemplates.length})
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 lg:hidden"
          aria-label="Close template drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav
        aria-label="Template catalog"
        className="flex-1 space-y-1.5 overflow-y-auto p-3"
      >
        {filteredTemplates.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-400">
            No templates in {activeCategory}.
          </div>
        ) : (
          filteredTemplates.map((entry) => {
            const isSelected = activeTemplate?.meta.slug === entry.meta.slug;
            return (
              <button
                key={entry.meta.slug}
                type="button"
                onClick={() => handleSelectTemplate(entry.meta.slug)}
                className={`group w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? 'border-zinc-600 bg-zinc-900/95 shadow-sm'
                    : 'border-zinc-800/70 bg-zinc-950/50 hover:border-zinc-700 hover:bg-zinc-900/60'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
                    style={{
                      backgroundColor: entry.meta.swatchBg,
                      borderColor: entry.meta.swatchBorder,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: entry.meta.swatchAccent }}
                    />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-sm font-medium ${
                          isSelected ? 'text-zinc-50' : 'text-zinc-200'
                        }`}
                      >
                        {entry.meta.name}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                        {entry.meta.styleTag}
                      </span>
                      <span className="rounded-md bg-zinc-800/80 px-1.5 py-0.5 text-[10px] text-zinc-400">
                        {entry.meta.category}
                      </span>
                    </div>

                    <div className="mt-2 truncate font-mono text-[11px] text-zinc-400 group-hover:text-zinc-300">
                      /r/{entry.meta.slug}.md
                    </div>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </nav>
    </div>
  );

  const viewportWidthStyle =
    viewport === 'desktop'
      ? '100%'
      : viewport === 'tablet'
        ? '768px'
        : '390px';

  return (
    <div className="flex min-h-screen flex-col bg-[#0A0A0B] text-zinc-100">
      <span role="status" aria-live="polite" className="sr-only">
        {copyStatusMessage}
      </span>
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-[#0A0A0B]/90 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              ref={mobileMenuTriggerRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 lg:hidden"
              aria-label="Open templates menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-900 text-zinc-100 shadow-inner">
                <Layers className="h-4 w-4 text-sky-400" />
              </div>
              <div>
                <h1 className="text-sm font-semibold tracking-tight text-zinc-100">
                  UI Template Hub
                </h1>
                <p className="hidden text-[11px] text-zinc-400 sm:block">
                  Live multi-viewport previews &amp; agent manifests
                </p>
              </div>
            </div>
          </div>

          {/* Base URL input & repo link */}
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <label
              htmlFor="hub-base-url"
              className="flex items-center gap-1.5 text-xs text-zinc-400"
            >
              <Globe className="h-3.5 w-3.5 text-zinc-500" />
              <span className="hidden sm:inline">Base URL</span>
            </label>
            <input
              id="hub-base-url"
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              aria-invalid={baseUrlInvalid}
              aria-describedby={baseUrlInvalid ? 'hub-base-url-error' : undefined}
              placeholder={
                ENV_BASE_URL ||
                detectedOrigin ||
                'Auto-detected from current host'
              }
              spellCheck={false}
              className={`h-9 min-w-0 flex-1 rounded-lg border bg-zinc-950 px-2.5 font-mono text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 sm:w-64 sm:flex-initial ${
                baseUrlInvalid
                  ? 'border-rose-500/70 focus:border-rose-400 focus-visible:ring-rose-500/60'
                  : 'border-zinc-800 focus:border-zinc-600 focus-visible:ring-sky-500/60'
              }`}
            />
            {baseUrlInvalid && (
              <span
                id="hub-base-url-error"
                className="text-[11px] font-medium text-rose-300"
              >
                Enter a valid http(s) URL
              </span>
            )}
            <span
              aria-hidden="true"
              className="hidden h-4 w-px bg-zinc-800 sm:inline-block"
            />
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="View source repository on GitHub"
              title="andymarthin/ui-registry on GitHub"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500/70 md:w-auto md:px-2.5"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0"
              >
                <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
              </svg>
              <span className="hidden md:inline">GitHub</span>
              <ExternalLink className="hidden h-3 w-3 text-zinc-500 md:inline" />
            </a>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-zinc-900 px-4 py-2 lg:px-6">
          {CATEGORIES.map((category) => {
            const count = categoryCounts[category];
            const active = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setActiveCategory(category)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-zinc-600 bg-zinc-100 text-zinc-950'
                    : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <span>{category}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                    active
                      ? 'bg-zinc-900/15 text-zinc-900'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Desktop Persistent Sidebar */}
        <aside className="hidden w-72 shrink-0 border-r border-zinc-800/80 bg-[#0A0A0B] lg:block xl:w-80">
          {renderSidebarList()}
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Template catalog"
            className="fixed inset-0 z-50 flex lg:hidden"
          >
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside
              ref={mobileDrawerRef}
              className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r border-zinc-800 bg-[#0A0A0B] shadow-2xl"
            >
              {renderSidebarList()}
            </aside>
          </div>
        )}

        {/* Right Workspace */}
        <main className="flex min-w-0 flex-1 flex-col">
          {!activeTemplate ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-zinc-500">
              Select a template to inspect its preview and agent manifest.
            </div>
          ) : (
            <>
              {/* Workspace Header */}
              <div className="border-b border-zinc-800/80 bg-zinc-950/60 px-4 py-4 lg:px-6">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full border"
                        style={{
                          backgroundColor: activeTemplate.meta.swatchBg,
                          borderColor: activeTemplate.meta.swatchBorder,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: activeTemplate.meta.swatchAccent,
                          }}
                        />
                      </span>
                      <h2 className="text-lg font-semibold tracking-tight text-zinc-100">
                        {activeTemplate.meta.name}
                      </h2>
                      <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-xs font-medium text-zinc-300">
                        {activeTemplate.meta.styleFull}
                      </span>
                    </div>

                    <p className="max-w-3xl text-sm leading-relaxed text-zinc-400">
                      {activeTemplate.meta.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] font-medium text-zinc-400">
                        Dependencies:
                      </span>
                      {activeTemplate.meta.dependencies.length > 0 ? (
                        activeTemplate.meta.dependencies.map((dep) => (
                          <span
                            key={dep}
                            className="rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-0.5 font-mono text-[11px] text-zinc-300"
                          >
                            {dep}
                          </span>
                        ))
                      ) : (
                        <span className="font-mono text-[11px] text-zinc-400">
                          None
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Universal Theme Schema Switcher + 4 Workspace Tabs */}
                  <div className="flex flex-col items-stretch gap-2.5 xl:items-end">
                    <div
                      ref={themeDropdownRef}
                      className="relative flex flex-wrap items-center justify-between gap-2 xl:justify-end"
                    >
                      <button
                        ref={themeTriggerRef}
                        type="button"
                        aria-haspopup="listbox"
                        aria-expanded={themeDropdownOpen}
                        onClick={() => setThemeDropdownOpen((prev) => !prev)}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                          globalSchemeId !== 'default'
                            ? 'border-sky-500/45 bg-sky-950/35 text-sky-100 hover:border-sky-400/60 hover:bg-sky-950/50'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border"
                          style={{
                            backgroundColor:
                              globalSchemeId === 'default'
                                ? activeTemplate.meta.swatchBg ||
                                  activeSchemePreset.swatchBg
                                : (activeSchemePreset.palette?.canvas ??
                                  activeSchemePreset.swatchBg),
                            borderColor:
                              globalSchemeId === 'default'
                                ? activeTemplate.meta.swatchBorder ||
                                  activeSchemePreset.swatchBorder
                                : (activeSchemePreset.palette?.border ??
                                  activeSchemePreset.swatchBorder),
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor:
                                globalSchemeId === 'default'
                                  ? activeTemplate.meta.swatchAccent ||
                                    activeSchemePreset.swatchAccent
                                  : (activeSchemePreset.palette?.accent ??
                                    activeSchemePreset.swatchAccent),
                            }}
                          />
                        </span>
                        <span className="truncate">
                          Theme: {activeSchemePreset.name}
                        </span>
                        {localOverrideCount > 0 && (
                          <span className="rounded-full border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.2 font-mono text-[10px] text-amber-200">
                            +{localOverrideCount} local
                          </span>
                        )}
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform motion-reduce:transition-none ${
                            themeDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {themeDropdownOpen && (
                        <div
                          role="listbox"
                          aria-label="Universal Theme Schema"
                          onKeyDown={(e) => {
                            const buttons = Array.from(
                              e.currentTarget.querySelectorAll<HTMLButtonElement>(
                                '[role="option"]',
                              ),
                            );
                            if (buttons.length === 0) return;
                            const activeIdx = buttons.indexOf(
                              document.activeElement as HTMLButtonElement,
                            );
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              buttons[(activeIdx + 1) % buttons.length]?.focus();
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              buttons[
                                (activeIdx - 1 + buttons.length) %
                                  buttons.length
                              ]?.focus();
                            } else if (e.key === 'Home') {
                              e.preventDefault();
                              buttons[0]?.focus();
                            } else if (e.key === 'End') {
                              e.preventDefault();
                              buttons[buttons.length - 1]?.focus();
                            }
                          }}
                          className="absolute top-full left-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-zinc-800 bg-[#0A0A0B] p-2 shadow-2xl ring-1 ring-white/5 sm:right-0 sm:left-auto"
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2 px-2 py-1">
                            <div className="flex items-center gap-1.5">
                              <Palette className="h-3.5 w-3.5 text-sky-400" />
                              <span className="text-[11px] font-semibold tracking-wider text-zinc-300 uppercase">
                                Universal Theme Schema
                              </span>
                            </div>
                            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-medium text-sky-300">
                              All templates
                            </span>
                          </div>

                          <div className="space-y-1">
                            {THEME_SCHEMES.map((preset) => {
                              const selected =
                                activeSchemePreset.id === preset.id;
                              const swatchBg =
                                preset.id === 'default'
                                  ? activeTemplate.meta.swatchBg ||
                                    preset.swatchBg
                                  : (preset.palette?.canvas ?? preset.swatchBg);
                              const swatchBorder =
                                preset.id === 'default'
                                  ? activeTemplate.meta.swatchBorder ||
                                    preset.swatchBorder
                                  : (preset.palette?.border ??
                                    preset.swatchBorder);
                              const swatchAccent =
                                preset.id === 'default'
                                  ? activeTemplate.meta.swatchAccent ||
                                    preset.swatchAccent
                                  : (preset.palette?.accent ??
                                    preset.swatchAccent);
                              const modeLabel =
                                preset.mode === 'light'
                                  ? 'Light'
                                  : preset.mode === 'dark'
                                    ? 'Dark'
                                    : activeTemplate.meta.design?.mode ===
                                        'light'
                                      ? 'Light'
                                      : 'Dark';

                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  onClick={() => {
                                    handleSelectGlobalScheme(preset.id);
                                    setThemeDropdownOpen(false);
                                  }}
                                  className={`flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition ${
                                    selected
                                      ? 'border-sky-500/60 bg-sky-950/35 text-zinc-100'
                                      : 'border-transparent bg-zinc-950/60 text-zinc-300 hover:border-zinc-800 hover:bg-zinc-900 hover:text-zinc-100'
                                  }`}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border"
                                    style={{
                                      backgroundColor: swatchBg,
                                      borderColor: swatchBorder,
                                    }}
                                  >
                                    <span
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: swatchAccent }}
                                    />
                                  </span>

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate text-xs font-medium">
                                        {preset.name}
                                      </span>
                                      <span
                                        className={`shrink-0 rounded px-1 py-0.2 font-mono text-[9px] uppercase ${
                                          modeLabel === 'Light'
                                            ? 'bg-zinc-200/15 text-amber-200'
                                            : 'bg-zinc-800 text-zinc-400'
                                        }`}
                                      >
                                        {modeLabel}
                                      </span>
                                    </div>
                                    <div className="mt-0.5 line-clamp-1 text-[11px] text-zinc-500">
                                      {preset.description}
                                    </div>
                                  </div>

                                  {selected && (
                                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {schemeUndoSnapshot && (
                        <div className="flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-950/35 px-2.5 py-1 text-[11px] text-amber-200">
                          <span>Local token overrides cleared.</span>
                          <button
                            type="button"
                            onClick={handleUndoSchemeSwitch}
                            className="font-semibold text-amber-100 underline hover:text-white"
                          >
                            Undo
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 4 Workspace Tabs */}
                    <div
                      role="tablist"
                      aria-label="Workspace views"
                      onKeyDown={(e) => {
                        const order: WorkspaceTab[] = [
                          'preview',
                          'design',
                          'raw',
                          'prompt',
                        ];
                        const idx = order.indexOf(activeTab);
                        if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          const nextTab = order[(idx + 1) % order.length];
                          setActiveTab(nextTab);
                          tabRefs.current[nextTab]?.focus();
                        } else if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          const prevTab =
                            order[(idx - 1 + order.length) % order.length];
                          setActiveTab(prevTab);
                          tabRefs.current[prevTab]?.focus();
                        }
                      }}
                      className="inline-flex w-full shrink-0 flex-wrap rounded-xl border border-zinc-800 bg-zinc-950 p-1 sm:w-auto sm:flex-nowrap"
                    >
                      <button
                        ref={(el) => {
                          tabRefs.current.preview = el;
                        }}
                        id="tab-preview"
                        type="button"
                        role="tab"
                        tabIndex={activeTab === 'preview' ? 0 : -1}
                        aria-selected={activeTab === 'preview'}
                        aria-controls="panel-preview"
                        onClick={() => setActiveTab('preview')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition sm:flex-initial ${
                          activeTab === 'preview'
                            ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Live Preview
                      </button>
                      <button
                        ref={(el) => {
                          tabRefs.current.design = el;
                        }}
                        id="tab-design"
                        type="button"
                        role="tab"
                        tabIndex={activeTab === 'design' ? 0 : -1}
                        aria-selected={activeTab === 'design'}
                        aria-controls="panel-design"
                        onClick={() => setActiveTab('design')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition sm:flex-initial ${
                          activeTab === 'design'
                            ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        Design Guide
                      </button>
                      <button
                        ref={(el) => {
                          tabRefs.current.raw = el;
                        }}
                        id="tab-raw"
                        type="button"
                        role="tab"
                        tabIndex={activeTab === 'raw' ? 0 : -1}
                        aria-selected={activeTab === 'raw'}
                        aria-controls="panel-raw"
                        onClick={() => setActiveTab('raw')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition sm:flex-initial ${
                          activeTab === 'raw'
                            ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Agent Raw
                      </button>
                      <button
                        ref={(el) => {
                          tabRefs.current.prompt = el;
                        }}
                        id="tab-prompt"
                        type="button"
                        role="tab"
                        tabIndex={activeTab === 'prompt' ? 0 : -1}
                        aria-selected={activeTab === 'prompt'}
                        aria-controls="panel-prompt"
                        onClick={() => setActiveTab('prompt')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition sm:flex-initial ${
                          activeTab === 'prompt'
                            ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <Terminal className="h-3.5 w-3.5" />
                        1-Line Prompt
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tab 1: Live Preview */}
              {activeTab === 'preview' && (
                <div
                  id="panel-preview"
                  role="tabpanel"
                  aria-labelledby="tab-preview"
                  className="flex flex-1 flex-col"
                >
                  {/* Preview Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#0A0A0B] px-4 py-2.5 lg:px-6">
                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5">
                        <button
                          type="button"
                          onClick={() => setViewport('desktop')}
                          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                            viewport === 'desktop'
                              ? 'bg-zinc-800 text-zinc-100'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <Monitor className="h-3.5 w-3.5" />
                          <span>Desktop</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewport('tablet')}
                          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                            viewport === 'tablet'
                              ? 'bg-zinc-800 text-zinc-100'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <Tablet className="h-3.5 w-3.5" />
                          <span>Tablet</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setViewport('mobile')}
                          className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                            viewport === 'mobile'
                              ? 'bg-zinc-800 text-zinc-100'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          <Smartphone className="h-3.5 w-3.5" />
                          <span>Mobile</span>
                        </button>
                      </div>

                      <span className="hidden font-mono text-[11px] text-zinc-400 sm:inline">
                        {viewportWidthStyle}
                      </span>
                    </div>

                    {/* Right Toolbar Actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        aria-expanded={customizeOpen}
                        onClick={() => setCustomizeOpen((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          customizeOpen || isCustomized
                            ? 'border-sky-500/50 bg-sky-950/50 text-sky-300'
                            : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100'
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>Customize</span>
                        {activeCustomizationCount > 0 && (
                          <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-sky-500/20 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-sky-300">
                            {activeCustomizationCount}
                          </span>
                        )}
                      </button>

                      <a
                        href={fullPageHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open Full Page</span>
                      </a>

                      {/* Inspect Templates Toggle */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={inspect}
                        onClick={() => setInspect((prev) => !prev)}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                          inspect
                            ? 'border-sky-500/50 bg-sky-950/50 text-sky-300'
                            : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                        }`}
                      >
                        <Scan className="h-3.5 w-3.5" />
                        <span>Inspect Templates</span>
                        <span
                          aria-hidden="true"
                          className={`ml-0.5 inline-flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                            inspect ? 'bg-sky-500' : 'bg-zinc-700'
                          }`}
                        >
                          <span
                            className={`h-3 w-3 rounded-full bg-white transition-transform motion-reduce:transition-none ${
                              inspect ? 'translate-x-3' : 'translate-x-0'
                            }`}
                          />
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Preview Stage + Customize Panel */}
                  <div className="relative flex min-h-0 flex-1">
                    <div className="min-w-0 flex-1 overflow-auto bg-[#0E0E11] p-3 sm:p-5 lg:p-6">
                      <div
                        style={{ width: viewportWidthStyle, maxWidth: '100%' }}
                        className={`mx-auto overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none ${
                          viewport === 'desktop'
                            ? 'rounded-xl border border-zinc-800/80 shadow-xl'
                            : 'rounded-2xl border-2 border-zinc-700/80 shadow-2xl ring-1 ring-white/5'
                        }`}
                      >
                        <iframe
                          ref={previewIframeRef}
                          key={activeTemplate.meta.slug}
                          src={`${BASE_PATH}/preview/${activeTemplate.meta.slug}/?embedded=1`}
                          title={`${activeTemplate.meta.name} live preview`}
                          onLoad={() => {
                            postInspectToIframe(inspect);
                            postCustomizationToIframe(activeCustomization);
                          }}
                          className={`block w-full border-0 bg-[#0A0A0B] ${
                            viewport === 'mobile'
                              ? 'h-[780px]'
                              : viewport === 'tablet'
                                ? 'h-[820px]'
                                : 'h-[calc(100vh-14.5rem)] min-h-[640px]'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Desktop / Large Side Panel */}
                    {customizeOpen && (
                      <aside className="hidden w-80 shrink-0 border-l border-zinc-800/80 bg-[#0A0A0B] lg:flex lg:flex-col xl:w-96">
                        <CustomizeMenu
                          template={activeTemplate}
                          customization={activeCustomization}
                          globalSchemeId={globalSchemeId}
                          activeCount={activeCustomizationCount}
                          localOverrideCount={localOverrideCount}
                          onSelectGlobalScheme={handleSelectGlobalScheme}
                          onUpdateToken={handleUpdateLocalToken}
                          onUpdateCopy={handleUpdateCopyField}
                          onResetLocal={handleResetLocalOverrides}
                          onResetAll={handleResetAll}
                          onClose={() => setCustomizeOpen(false)}
                          onJumpToTab={(tab) => setActiveTab(tab)}
                        />
                      </aside>
                    )}

                    {/* Smaller Screen Slide-Over Drawer */}
                    {customizeOpen && (
                      <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Customize template"
                        className="fixed inset-0 z-50 flex justify-end lg:hidden"
                      >
                        <div
                          className="fixed inset-0 bg-black/70 backdrop-blur-xs"
                          onClick={() => setCustomizeOpen(false)}
                          aria-hidden="true"
                        />
                        <aside
                          ref={customizeDrawerRef}
                          className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col border-l border-zinc-800 bg-[#0A0A0B] shadow-2xl"
                        >
                          <CustomizeMenu
                            template={activeTemplate}
                            customization={activeCustomization}
                            globalSchemeId={globalSchemeId}
                            activeCount={activeCustomizationCount}
                            localOverrideCount={localOverrideCount}
                            onSelectGlobalScheme={handleSelectGlobalScheme}
                            onUpdateToken={handleUpdateLocalToken}
                            onUpdateCopy={handleUpdateCopyField}
                            onResetLocal={handleResetLocalOverrides}
                            onResetAll={handleResetAll}
                            onClose={() => setCustomizeOpen(false)}
                            onJumpToTab={(tab) => {
                              setCustomizeOpen(false);
                              setActiveTab(tab);
                            }}
                          />
                        </aside>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 2: Design Guide */}
              {activeTab === 'design' && effectiveDesignSchema && (
                <div
                  id="panel-design"
                  role="tabpanel"
                  aria-labelledby="tab-design"
                  className="flex-1 space-y-4 overflow-y-auto p-4 lg:p-6"
                >
                  {isCustomized && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-sky-500/30 bg-sky-950/25 px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 font-medium text-sky-300">
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Customized ({activeCustomizationCount})</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 font-mono text-[11px] text-zinc-200">
                          Universal Theme: {activeSchemePreset.name}
                        </span>
                        <span className="text-zinc-300">
                          {localOverrideCount}{' '}
                          {localOverrideCount === 1
                            ? 'local override'
                            : 'local overrides'}{' '}
                          &middot; reflected in DESIGN.md
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('preview');
                            setCustomizeOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Customize</span>
                        </button>
                        {localOverrideCount > 0 && globalSchemeId !== 'default' && (
                          <button
                            type="button"
                            onClick={handleResetLocalOverrides}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reset local</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleResetAll}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Design Schema Overview */}
                  <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                              effectiveDesignSchema.mode === 'dark'
                                ? 'border-zinc-700 bg-zinc-900 text-zinc-200'
                                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                            }`}
                          >
                            {effectiveDesignSchema.mode === 'dark'
                              ? 'Dark Mode'
                              : 'Light Mode'}
                          </span>
                          <span className="rounded-md border border-zinc-800 bg-[#0A0A0B] px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                            {effectiveDesignSchema.id} &middot; v
                            {effectiveDesignSchema.version}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-zinc-300 sm:text-sm">
                          {effectiveDesignSchema.summary}
                        </p>
                      </div>
                    </div>

                    {/* Swatch Strip */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                      {[
                        {
                          label: 'Canvas',
                          value: effectiveDesignSchema.palette.canvas,
                        },
                        {
                          label: 'Surface',
                          value: effectiveDesignSchema.palette.surface,
                        },
                        {
                          label: 'Elevated',
                          value: effectiveDesignSchema.palette.surfaceElevated,
                        },
                        {
                          label: 'Text',
                          value: effectiveDesignSchema.palette.text,
                        },
                        {
                          label: 'Border',
                          value: effectiveDesignSchema.palette.border,
                        },
                        {
                          label: 'Accent',
                          value: effectiveDesignSchema.palette.accent,
                        },
                      ].map((swatch) => (
                        <div
                          key={swatch.label}
                          className="flex items-center gap-2.5 rounded-lg border border-zinc-800/80 bg-[#0A0A0B] px-2.5 py-2"
                        >
                          <span
                            aria-hidden="true"
                            className="h-5 w-5 shrink-0 rounded-md border border-zinc-700/70"
                            style={{ backgroundColor: swatch.value }}
                          />
                          <div className="min-w-0">
                            <div className="text-[10px] font-medium text-zinc-400">
                              {swatch.label}
                            </div>
                            <div className="truncate font-mono text-[11px] text-zinc-200">
                              {swatch.value}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* 3 Metadata Cards */}
                    <div className="grid gap-3 md:grid-cols-3">
                      <div className="rounded-lg border border-zinc-800/80 bg-[#0A0A0B] p-3">
                        <div className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                          Typography
                        </div>
                        <div className="mt-2 space-y-1 text-xs">
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Display: </span>
                            <span>{effectiveDesignSchema.typography.display}</span>
                          </div>
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Mono: </span>
                            <span className="font-mono text-[11px]">
                              {effectiveDesignSchema.typography.mono}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg border border-zinc-800/80 bg-[#0A0A0B] p-3">
                        <div className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                          Geometry
                        </div>
                        <div className="mt-2 space-y-1 text-xs">
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Radius: </span>
                            <span>{effectiveDesignSchema.geometry.radius}</span>
                          </div>
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Border: </span>
                            <span>
                              {effectiveDesignSchema.geometry.borderStyle}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg border border-zinc-800/80 bg-[#0A0A0B] p-3">
                        <div className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                          Elevation &amp; Motion
                        </div>
                        <div className="mt-2 space-y-1 text-xs">
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Elevation: </span>
                            <span>{effectiveDesignSchema.elevation}</span>
                          </div>
                          <div className="text-zinc-300">
                            <span className="text-zinc-500">Motion: </span>
                            <span>{effectiveDesignSchema.motion}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Raw Design Guide Endpoint Bar */}
                  <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                        Design Guide Endpoint
                      </div>
                      <div className="mt-1 truncate font-mono text-xs text-zinc-200 sm:text-sm">
                        {designGuideUrl}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {!isCustomized && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('preview');
                            setCustomizeOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
                          <span>Customize</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          triggerCopy(
                            'design-curl',
                            buildCurlCommand(designGuideUrl, '-o DESIGN.md'),
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
                      >
                        {copiedKey === 'design-curl' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Copied curl</span>
                          </>
                        ) : copyErrorKey === 'design-curl' ? (
                          <span className="text-rose-300">Copy Failed</span>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-zinc-400" />
                            <span>Copy curl -o DESIGN.md</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadDesignGuide}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
                      >
                        <Download className="h-3.5 w-3.5 text-zinc-400" />
                        <span>Download DESIGN.md</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          triggerCopy('design-md', displayDesignGuide)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
                      >
                        {copiedKey === 'design-md' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Copied Markdown</span>
                          </>
                        ) : copyErrorKey === 'design-md' ? (
                          <span className="text-rose-700">Copy Failed</span>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Markdown</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Scrollable DESIGN.md Content */}
                  <MarkdownViewer
                    markdown={displayDesignGuide}
                    title={`/r/${activeTemplate.meta.slug}.design.md`}
                    metaLabel={`${effectiveDesignSchema.components.length} pattern(s)`}
                    mode={designViewMode}
                    onModeChange={setDesignViewMode}
                    maxHeightClass=""
                  />
                </div>
              )}

              {/* Tab 3: Agent Raw */}
              {activeTab === 'raw' && (
                <div
                  id="panel-raw"
                  role="tabpanel"
                  aria-labelledby="tab-raw"
                  className="flex-1 space-y-4 overflow-y-auto p-4 lg:p-6"
                >
                  {isCustomized && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-sky-500/30 bg-sky-950/25 px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 font-medium text-sky-300">
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Customized ({activeCustomizationCount})</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 font-mono text-[11px] text-zinc-200">
                          Universal Theme: {activeSchemePreset.name}
                        </span>
                        <span className="text-zinc-300">
                          Showing customized manifest &middot;{' '}
                          {localOverrideCount}{' '}
                          {localOverrideCount === 1
                            ? 'local override'
                            : 'local overrides'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('preview');
                            setCustomizeOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Customize</span>
                        </button>
                        {localOverrideCount > 0 && globalSchemeId !== 'default' && (
                          <button
                            type="button"
                            onClick={handleResetLocalOverrides}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reset local</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleResetAll}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
                        Raw Endpoint
                      </div>
                      <div className="mt-1 truncate font-mono text-xs text-zinc-200 sm:text-sm">
                        {rawManifestUrl}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {!isCustomized && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('preview');
                            setCustomizeOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
                          <span>Customize</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          triggerCopy(
                            'raw-url',
                            buildCurlCommand(rawManifestUrl),
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
                      >
                        {copiedKey === 'raw-url' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Copied curl</span>
                          </>
                        ) : copyErrorKey === 'raw-url' ? (
                          <span className="text-rose-300">Copy Failed</span>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-zinc-400" />
                            <span>Copy curl</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerCopy('raw-md', displayMarkdown)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
                      >
                        {copiedKey === 'raw-md' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Copied Markdown</span>
                          </>
                        ) : copyErrorKey === 'raw-md' ? (
                          <span className="text-rose-700">Copy Failed</span>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy Markdown</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <MarkdownViewer
                    markdown={displayMarkdown}
                    title={`/r/${activeTemplate.meta.slug}.md`}
                    metaLabel={`${activeTemplate.files.length} deliverable file(s)`}
                    mode={rawViewMode}
                    onModeChange={setRawViewMode}
                    maxHeightClass=""
                  />
                </div>
              )}

              {/* Tab 4: 1-Line Prompt */}
              {activeTab === 'prompt' && (
                <div
                  id="panel-prompt"
                  role="tabpanel"
                  aria-labelledby="tab-prompt"
                  className="flex-1 overflow-y-auto p-4 lg:p-6"
                >
                  <div className="mx-auto max-w-4xl space-y-5">
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-5">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-sky-400" />
                          <h3 className="text-sm font-medium text-zinc-100">
                            Agent Prompt Builder
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {isCustomized && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-sky-300">
                              <SlidersHorizontal className="h-3 w-3" />
                              <span>
                                Customized ({activeCustomizationCount})
                              </span>
                            </span>
                          )}
                          {globalSchemeId !== 'default' && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 font-mono text-[11px] text-zinc-200">
                              Universal Theme: {activeSchemePreset.name}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('preview');
                              setCustomizeOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            <span>Customize</span>
                          </button>
                          {isCustomized && (
                            <button
                              type="button"
                              onClick={handleResetAll}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#0A0A0B] px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Reset</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <label
                              htmlFor="prompt-target-dir"
                              className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                            >
                              <Folder className="h-3.5 w-3.5 text-zinc-500" />
                              Target Directory
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setTargetDir(
                                  targetDir.trim() === ''
                                    ? activeTemplate.meta.targetDir
                                    : '',
                                )
                              }
                              className="rounded-md border border-zinc-800 bg-[#0A0A0B] px-2 py-0.5 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                            >
                              {targetDir.trim() === ''
                                ? 'Use default'
                                : 'Auto-detect'}
                            </button>
                          </div>
                          <input
                            id="prompt-target-dir"
                            type="text"
                            value={targetDir}
                            onChange={(e) => {
                              targetDirDirtyRef.current = true;
                              setTargetDir(e.target.value);
                            }}
                            placeholder={`Auto-detect project structure (default: ${activeTemplate.meta.targetDir})`}
                            className="w-full rounded-lg border border-zinc-800 bg-[#0A0A0B] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
                          />
                          <p className="mt-1.5 text-[11px] text-zinc-400">
                            {targetDir.trim() === ''
                              ? "Auto-detect active — the agent will place files using your repository's existing folder structure."
                              : 'Edit to match your project structure, or click Auto-detect to let the agent choose.'}
                          </p>
                        </div>

                        <div>
                          <label
                            htmlFor="prompt-instruction"
                            className="mb-1.5 block text-xs font-medium text-zinc-300"
                          >
                            API / Data Instruction
                          </label>
                          <textarea
                            id="prompt-instruction"
                            rows={3}
                            value={instruction}
                            onChange={(e) => {
                              instructionDirtyRef.current = true;
                              setInstruction(e.target.value);
                            }}
                            className="w-full rounded-lg border border-zinc-800 bg-[#0A0A0B] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
                          />
                        </div>

                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                              <BookOpen className="h-3.5 w-3.5 text-zinc-500" />
                              Design Guide (DESIGN.md)
                            </span>
                            <span className="font-mono text-[11px] text-zinc-400">
                              {designGuideTarget === 'root'
                                ? 'DESIGN.md'
                                : designGuideTarget === 'targetDir'
                                  ? targetDir.trim()
                                    ? `${targetDir.trim().replace(/\/+$/, '')}/DESIGN.md`
                                    : 'DESIGN.md'
                                  : 'Skipped'}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-zinc-800/80 bg-[#0A0A0B] p-1">
                            {(
                              [
                                { value: 'root', label: 'Project Root' },
                                { value: 'targetDir', label: 'Target Dir' },
                                { value: 'none', label: 'Skip' },
                              ] as const
                            ).map((option) => {
                              const active = designGuideTarget === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    setDesignGuideTarget(option.value)
                                  }
                                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                                    active
                                      ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                                  }`}
                                >
                                  {option.label}
                                </button>
                              );
                            })}
                          </div>
                          <p className="mt-1.5 text-[11px] text-zinc-400">
                            Writes <code className="font-mono text-zinc-300">DESIGN.md</code> as the persistent design reference after install so future pages, modals, and forms match this template.
                          </p>
                        </div>

                        <div
                          className={`grid gap-3 pt-1 ${
                            bearerAuthAvailable ? 'sm:grid-cols-2' : ''
                          }`}
                        >
                          <button
                            type="button"
                            role="switch"
                            aria-checked={strictVerbatim}
                            onClick={() => setStrictVerbatim((v) => !v)}
                            className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                              strictVerbatim
                                ? 'border-zinc-700 bg-zinc-900'
                                : 'border-zinc-800/80 bg-[#0A0A0B]'
                            }`}
                          >
                            <div>
                              <div className="text-xs font-medium text-zinc-100">
                                Strict Verbatim Mode
                              </div>
                              <div className="mt-0.5 text-[11px] text-zinc-400">
                                Preserve exact colors, fonts, radius, and layout
                              </div>
                            </div>
                            <span
                              aria-hidden="true"
                              className={`ml-3 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
                                strictVerbatim ? 'bg-sky-500' : 'bg-zinc-700'
                              }`}
                            >
                              <span
                                className={`h-4 w-4 rounded-full bg-white transition-transform ${
                                  strictVerbatim
                                    ? 'translate-x-4'
                                    : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </button>

                          {bearerAuthAvailable && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={bearerAuth}
                              onClick={() => setBearerAuth((v) => !v)}
                              className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                                bearerAuth
                                  ? 'border-zinc-700 bg-zinc-900'
                                  : 'border-zinc-800/80 bg-[#0A0A0B]'
                              }`}
                            >
                              <div>
                                <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-100">
                                  <Lock className="h-3 w-3 text-zinc-400" />
                                  Bearer Auth Header
                                </div>
                                <div className="mt-0.5 font-mono text-[11px] text-zinc-400">
                                  Authorization: Bearer $UI_HUB_TOKEN
                                </div>
                              </div>
                              <span
                                aria-hidden="true"
                                className={`ml-3 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
                                  bearerAuth ? 'bg-sky-500' : 'bg-zinc-700'
                                }`}
                              >
                                <span
                                  className={`h-4 w-4 rounded-full bg-white transition-transform ${
                                    bearerAuth
                                      ? 'translate-x-4'
                                      : 'translate-x-0'
                                  }`}
                                />
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Generated 1-Line Prompt Output */}
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-medium text-zinc-200">
                            Ready-to-Paste 1-Line Prompt
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Paste directly into Claude Code, Codex, Cursor, or
                            any terminal agent
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => triggerCopy('prompt', oneLinePrompt)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-950 transition hover:bg-white"
                        >
                          {copiedKey === 'prompt' ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span>Copied Prompt</span>
                            </>
                          ) : copyErrorKey === 'prompt' ? (
                            <span className="text-rose-700">Copy Failed</span>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy Prompt</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="rounded-lg border border-zinc-800 bg-[#0A0A0B] p-3.5 font-mono text-xs leading-relaxed break-words text-zinc-200">
                        {oneLinePrompt}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
