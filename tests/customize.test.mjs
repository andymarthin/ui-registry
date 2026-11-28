import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_THEME_TOKENS,
  buildCustomizationPromptClause,
  buildStageStyleAndAttrs,
  countActiveCustomizations,
  countTemplateLocalOverrides,
  createDefaultCustomization,
  getEffectiveCopyOverrides,
  hasActiveCustomization,
  parseCustomizationParams,
  resolveTemplateCustomization,
  serializeCustomizationParams,
} from '../src/templates/customize.ts';

function makeMeta(overrides = {}) {
  return {
    slug: 'sample-template',
    name: 'Sample Template',
    category: 'Web',
    styleTag: 'Minimal',
    styleFull: 'Minimal Studio Grid',
    swatchBg: '#09090B',
    swatchAccent: '#38BDF8',
    swatchBorder: '#27272A',
    description: 'A sample template for unit tests.',
    dependencies: ['lucide-react'],
    targetDir: 'src/components/sample',
    defaultInstruction: 'Install sample template',
    accentFamily: 'sky',
    customFields: [
      { key: 'brandName', label: 'Brand Name', defaultValue: 'Acme Studio' },
      { key: 'headline', label: 'Headline', defaultValue: 'Build faster' },
      { key: 'ctaLabel', label: 'CTA Label', defaultValue: 'Get Started' },
    ],
    ...overrides,
  };
}

describe('createDefaultCustomization', () => {
  it('returns default tokens and populates copy from meta.customFields', () => {
    const meta = makeMeta();
    const custom = createDefaultCustomization(meta);

    assert.deepEqual(custom.tokens, {
      accentColor: 'default',
      radiusScale: 'default',
      fontFamily: 'default',
      density: 'default',
    });
    assert.deepEqual(custom.copy, {
      brandName: 'Acme Studio',
      headline: 'Build faster',
      ctaLabel: 'Get Started',
    });
  });

  it('handles missing meta or missing customFields', () => {
    assert.deepEqual(createDefaultCustomization(), {
      tokens: { ...DEFAULT_THEME_TOKENS },
      copy: {},
    });
    assert.deepEqual(createDefaultCustomization(makeMeta({ customFields: undefined })), {
      tokens: { ...DEFAULT_THEME_TOKENS },
      copy: {},
    });
  });

  it('returns fresh object instances on each call', () => {
    const meta = makeMeta();
    const first = createDefaultCustomization(meta);
    const second = createDefaultCustomization(meta);

    assert.notEqual(first, second);
    assert.notEqual(first.tokens, second.tokens);
    assert.notEqual(first.tokens, DEFAULT_THEME_TOKENS);
    assert.notEqual(first.copy, second.copy);

    first.tokens.accentColor = '#FF4500';
    first.copy.brandName = 'Mutated';

    assert.equal(second.tokens.accentColor, 'default');
    assert.equal(second.copy.brandName, 'Acme Studio');
    assert.equal(DEFAULT_THEME_TOKENS.accentColor, 'default');
  });
});

describe('getEffectiveCopyOverrides', () => {
  it('returns [] when customization is undefined, no customFields exist, or nothing changed', () => {
    const meta = makeMeta();
    assert.deepEqual(getEffectiveCopyOverrides(undefined, meta), []);
    assert.deepEqual(
      getEffectiveCopyOverrides(createDefaultCustomization(meta), meta),
      [],
    );
    assert.deepEqual(
      getEffectiveCopyOverrides(
        { tokens: { ...DEFAULT_THEME_TOKENS }, copy: { brandName: 'Changed' } },
        makeMeta({ customFields: [] }),
      ),
      [],
    );
    assert.deepEqual(
      getEffectiveCopyOverrides(
        { tokens: { ...DEFAULT_THEME_TOKENS }, copy: { brandName: 'Changed' } },
        makeMeta({ customFields: undefined }),
      ),
      [],
    );
  });

  it('ignores unchanged defaults with whitespace, empty/whitespace strings, and unknown keys', () => {
    const meta = makeMeta({
      customFields: [
        { key: 'brandName', label: 'Brand Name', defaultValue: '  Acme Studio  ' },
        { key: 'headline', label: 'Headline', defaultValue: 'Build faster' },
        { key: 'ctaLabel', label: 'CTA Label', defaultValue: 'Get Started' },
      ],
    });

    const overrides = getEffectiveCopyOverrides(
      {
        tokens: { ...DEFAULT_THEME_TOKENS },
        copy: {
          brandName: 'Acme Studio',
          headline: '   \t\n ',
          ctaLabel: '  Get Started  ',
          unknownKey: 'Should be ignored',
        },
      },
      meta,
    );

    assert.deepEqual(overrides, []);
  });

  it('returns trimmed { key, label, value } for changed fields', () => {
    const meta = makeMeta();
    const overrides = getEffectiveCopyOverrides(
      {
        tokens: { ...DEFAULT_THEME_TOKENS },
        copy: {
          brandName: '  Nova Labs  ',
          headline: 'Build faster',
          ctaLabel: ' Launch Now ',
          extra: 'Ignored',
        },
      },
      meta,
    );

    assert.deepEqual(overrides, [
      { key: 'brandName', label: 'Brand Name', value: 'Nova Labs' },
      { key: 'ctaLabel', label: 'CTA Label', value: 'Launch Now' },
    ]);
  });
});

describe('countActiveCustomizations & hasActiveCustomization', () => {
  it('returns 0 and false when undefined or at defaults', () => {
    const meta = makeMeta();
    assert.equal(countActiveCustomizations(undefined, meta), 0);
    assert.equal(hasActiveCustomization(undefined, meta), false);

    const defaults = createDefaultCustomization(meta);
    assert.equal(countActiveCustomizations(defaults, meta), 0);
    assert.equal(hasActiveCustomization(defaults, meta), false);
  });

  it('counts valid 6-digit hex, non-default radius/font/density, active copy overrides, and scheme-only state', () => {
    const meta = makeMeta();
    const custom = {
      tokens: {
        accentColor: '#38bdf8',
        radiusScale: 'rounded',
        fontFamily: 'mono',
        density: 'compact',
      },
      copy: {
        brandName: 'Orbit UI',
        headline: 'Ship clean UI',
        ctaLabel: 'Get Started',
      },
    };

    assert.equal(countActiveCustomizations(custom, meta), 6);
    assert.equal(hasActiveCustomization(custom, meta), true);

    const schemeWithDefaultTokens = {
      tokens: {
        schemeId: 'midnight-glass',
        accentColor: 'default',
        radiusScale: 'default',
        fontFamily: 'default',
        density: 'default',
      },
      copy: {},
    };
    assert.equal(countActiveCustomizations(schemeWithDefaultTokens, meta), 1);
    assert.equal(hasActiveCustomization(schemeWithDefaultTokens, meta), true);
  });

  it('ignores invalid hex colors and invalid enum values', () => {
    const meta = makeMeta();

    for (const invalidHex of ['#fff', 'blue', '#12345g', '38BDF8', '#1234567', '']) {
      const custom = {
        tokens: {
          accentColor: invalidHex,
          radiusScale: 'huge',
          fontFamily: 'comic',
          density: 'ultra',
        },
        copy: {
          brandName: '   ',
          unknown: 'Value',
        },
      };

      assert.equal(countActiveCustomizations(custom, meta), 0, `hex=${invalidHex}`);
      assert.equal(hasActiveCustomization(custom, meta), false, `hex=${invalidHex}`);
    }
  });
});

describe('buildCustomizationPromptClause', () => {
  it('returns empty string when customization is undefined or default', () => {
    const meta = makeMeta();
    assert.equal(buildCustomizationPromptClause(undefined, meta), '');
    assert.equal(buildCustomizationPromptClause(createDefaultCustomization(meta), meta), '');
  });

  it('formats uppercased accent, tokens, and JSON-escaped props joined by "; "', () => {
    const meta = makeMeta();
    const clause = buildCustomizationPromptClause(
      {
        tokens: {
          accentColor: '#38bdf8',
          radiusScale: 'pill',
          fontFamily: 'serif',
          density: 'spacious',
        },
        copy: {
          brandName: '  Acme "Pro" \\ Studio  ',
          headline: 'Line 1\nLine 2',
          ctaLabel: 'Get Started',
        },
      },
      meta,
    );

    assert.equal(
      clause,
      'accent=#38BDF8, radius=pill, font=serif, density=spacious; props={ brandName: "Acme \\"Pro\\" \\\\ Studio", headline: "Line 1\\nLine 2" }',
    );
  });

  it('formats tokens-only and props-only clauses without stray separators', () => {
    const meta = makeMeta();

    const tokensOnly = buildCustomizationPromptClause(
      {
        tokens: {
          accentColor: '#ff4500',
          radiusScale: 'default',
          fontFamily: 'sans',
          density: 'default',
        },
        copy: {},
      },
      meta,
    );
    assert.equal(tokensOnly, 'accent=#FF4500, font=sans');

    const propsOnly = buildCustomizationPromptClause(
      {
        tokens: { ...DEFAULT_THEME_TOKENS },
        copy: { brandName: 'Relay' },
      },
      meta,
    );
    assert.equal(propsOnly, 'props={ brandName: "Relay" }');

    const withScheme = buildCustomizationPromptClause(
      {
        tokens: {
          schemeId: 'midnight-glass',
          accentColor: '#ff4500',
          radiusScale: 'rounded',
          fontFamily: 'sans',
          density: 'comfortable',
        },
        copy: {},
      },
      meta,
    );
    assert.equal(
      withScheme,
      'scheme=midnight-glass, accent=#FF4500, radius=rounded, font=sans, density=comfortable',
    );
  });
});

describe('serializeCustomizationParams & parseCustomizationParams', () => {
  it('round-trips tokens and copy overrides and uppercases hex colors', () => {
    const meta = makeMeta();
    const input = {
      tokens: {
        accentColor: '#8b5cf6',
        radiusScale: 'balanced',
        fontFamily: 'mono',
        density: 'comfortable',
      },
      copy: {
        brandName: '  Vektor  ',
        headline: 'Build faster',
        ctaLabel: 'Deploy Now',
      },
    };

    const params = serializeCustomizationParams(input, meta);
    assert.equal(params.get('accent'), '#8B5CF6');
    assert.equal(params.get('radius'), 'balanced');
    assert.equal(params.get('font'), 'mono');
    assert.equal(params.get('density'), 'comfortable');
    assert.equal(params.get('copy.brandName'), 'Vektor');
    assert.equal(params.get('copy.headline'), null);
    assert.equal(params.get('copy.ctaLabel'), 'Deploy Now');

    const parsed = parseCustomizationParams(params.toString(), meta);
    assert.deepEqual(parsed, {
      tokens: {
        accentColor: '#8B5CF6',
        radiusScale: 'balanced',
        fontFamily: 'mono',
        density: 'comfortable',
      },
      copy: {
        brandName: 'Vektor',
        headline: 'Build faster',
        ctaLabel: 'Deploy Now',
      },
    });
  });

  it('rejects invalid hex/enum params and normalizes lowercase hex on parse', () => {
    const meta = makeMeta();

    const validLower = parseCustomizationParams('?accent=%2306b6d4&radius=sharp&font=sans&density=compact', meta);
    assert.deepEqual(validLower.tokens, {
      accentColor: '#06B6D4',
      radiusScale: 'sharp',
      fontFamily: 'sans',
      density: 'compact',
    });

    for (const badAccent of ['#fff', 'blue', '#12345g', '06b6d4']) {
      const search = new URLSearchParams({
        accent: badAccent,
        radius: 'invalid-radius',
        font: 'invalid-font',
        density: 'invalid-density',
      }).toString();
      const parsed = parseCustomizationParams(search, meta);
      assert.deepEqual(parsed.tokens, DEFAULT_THEME_TOKENS, `badAccent=${badAccent}`);
    }
  });

  it('ignores unknown copy.* keys when meta has customFields and ignores blank copy values', () => {
    const meta = makeMeta();
    const search = new URLSearchParams({
      'copy.brandName': 'Northstar',
      'copy.headline': '   ',
      'copy.unknownField': 'Malicious',
      'copy.': 'EmptyKey',
    }).toString();

    const parsed = parseCustomizationParams(search, meta);
    assert.deepEqual(parsed.copy, {
      brandName: 'Northstar',
      headline: 'Build faster',
      ctaLabel: 'Get Started',
    });
  });

  it('enforces /^[a-zA-Z0-9_.-]+$/ on copy.* keys when meta is omitted', () => {
    const search = new URLSearchParams({
      'copy.brand_Name-1.title': 'Valid Value',
      'copy.bad key': 'Invalid space',
      'copy.bad$key': 'Invalid dollar',
      'copy.bad/key': 'Invalid slash',
      'copy.blank': '   \t  ',
      'copy.': 'Empty key',
    }).toString();

    const parsed = parseCustomizationParams(search);
    assert.deepEqual(parsed.copy, {
      'brand_Name-1.title': 'Valid Value',
    });
  });

  it('parses ?scheme=<id> presets and gives individual token params precedence over scheme', () => {
    const meta = makeMeta();

    const fromScheme = parseCustomizationParams('?scheme=midnight-glass', meta);
    assert.deepEqual(fromScheme.tokens, {
      schemeId: 'midnight-glass',
      accentColor: '#38BDF8',
      radiusScale: 'rounded',
      fontFamily: 'sans',
      density: 'comfortable',
    });

    const roundTrippedParams = serializeCustomizationParams(fromScheme, meta);
    assert.equal(Array.from(roundTrippedParams.keys())[0], 'scheme');
    assert.equal(roundTrippedParams.get('scheme'), 'midnight-glass');
    assert.deepEqual(parseCustomizationParams(roundTrippedParams.toString(), meta), fromScheme);

    const caseInsensitive = parseCustomizationParams('?scheme=PHOSPHOR-NOC', meta);
    assert.deepEqual(caseInsensitive.tokens, {
      schemeId: 'phosphor-noc',
      accentColor: '#22C55E',
      radiusScale: 'sharp',
      fontFamily: 'mono',
      density: 'compact',
    });

    const overridden = parseCustomizationParams(
      '?scheme=midnight-glass&accent=%23ff4500&density=compact&copy.brandName=Orbit',
      meta,
    );
    assert.deepEqual(overridden, {
      tokens: {
        schemeId: 'midnight-glass',
        accentColor: '#FF4500',
        radiusScale: 'rounded',
        fontFamily: 'sans',
        density: 'compact',
      },
      copy: {
        brandName: 'Orbit',
        headline: 'Build faster',
        ctaLabel: 'Get Started',
      },
    });

    const accentDefaultOverride = parseCustomizationParams(
      '?scheme=midnight-glass&accent=default',
      meta,
    );
    assert.equal(accentDefaultOverride.tokens.schemeId, 'midnight-glass');
    assert.equal(accentDefaultOverride.tokens.accentColor, 'default');

    const invalidOverridesIgnored = parseCustomizationParams(
      '?scheme=phosphor-noc&accent=not-hex&radius=huge&font=comic&density=ultra',
      meta,
    );
    assert.deepEqual(invalidOverridesIgnored.tokens, {
      schemeId: 'phosphor-noc',
      accentColor: '#22C55E',
      radiusScale: 'sharp',
      fontFamily: 'mono',
      density: 'compact',
    });

    const unknownScheme = parseCustomizationParams('?scheme=unknown-preset', meta);
    assert.deepEqual(unknownScheme.tokens, DEFAULT_THEME_TOKENS);
  });
});

describe('resolveTemplateCustomization & countTemplateLocalOverrides', () => {
  it('resolves default and global schemes and counts local overrides accurately', () => {
    const meta = makeMeta();

    const defaultResolved = resolveTemplateCustomization('default', undefined, meta);
    assert.deepEqual(defaultResolved, createDefaultCustomization(meta));
    assert.equal('schemeId' in defaultResolved.tokens, false);
    assert.equal(countTemplateLocalOverrides('default', undefined, meta), 0);

    const schemeResolved = resolveTemplateCustomization('midnight-glass', undefined, meta);
    assert.deepEqual(schemeResolved.tokens, {
      schemeId: 'midnight-glass',
      accentColor: '#38BDF8',
      radiusScale: 'rounded',
      fontFamily: 'sans',
      density: 'comfortable',
    });
    assert.equal(countTemplateLocalOverrides('midnight-glass', undefined, meta), 0);

    // Same-as-scheme override yields 0 local overrides
    assert.equal(
      countTemplateLocalOverrides(
        'midnight-glass',
        { tokens: { accentColor: '#38bdf8' } },
        meta,
      ),
      0,
    );

    // Local token + copy overrides layer on top of global scheme without losing schemeId
    const override = {
      tokens: {
        accentColor: '#ff4500',
        density: 'compact',
      },
      copy: {
        brandName: 'Custom Brand',
        ignoredEmpty: '   ',
      },
    };
    const layered = resolveTemplateCustomization('midnight-glass', override, meta);
    assert.deepEqual(layered.tokens, {
      schemeId: 'midnight-glass',
      accentColor: '#FF4500',
      radiusScale: 'rounded',
      fontFamily: 'sans',
      density: 'compact',
    });
    assert.equal(layered.copy.brandName, 'Custom Brand');
    assert.equal(layered.copy.headline, 'Build faster');
    assert.equal(countTemplateLocalOverrides('midnight-glass', override, meta), 3);

    // Explicit local 'default' reverts that token while preserving schemeId & counts as 1 override
    const localDefault = resolveTemplateCustomization(
      'midnight-glass',
      { tokens: { accentColor: 'default' } },
      meta,
    );
    assert.deepEqual(localDefault.tokens, {
      schemeId: 'midnight-glass',
      accentColor: 'default',
      radiusScale: 'rounded',
      fontFamily: 'sans',
      density: 'comfortable',
    });
    assert.equal(
      countTemplateLocalOverrides('midnight-glass', { tokens: { accentColor: 'default' } }, meta),
      1,
    );
  });
});

describe('buildStageStyleAndAttrs', () => {
  it('returns default stage attrs without custom style or theme keys when inactive/invalid', () => {
    const fromUndefined = buildStageStyleAndAttrs(undefined);
    assert.deepEqual(fromUndefined.style, {});
    assert.deepEqual(fromUndefined.dataAttrs, {
      'data-template-stage': 'true',
      'data-accent-family': undefined,
      'data-custom-accent': undefined,
      'data-custom-radius': undefined,
      'data-custom-font': undefined,
      'data-custom-density': undefined,
    });
    assert.equal('data-theme-scheme' in fromUndefined.dataAttrs, false);
    assert.equal('data-theme-mode' in fromUndefined.dataAttrs, false);
    assert.equal('data-base-mode' in fromUndefined.dataAttrs, false);

    const fromInvalid = buildStageStyleAndAttrs(
      {
        tokens: {
          accentColor: '#fff',
          radiusScale: 'invalid',
          fontFamily: 'default',
          density: 'invalid',
        },
        copy: {},
      },
      'violet',
    );
    assert.deepEqual(fromInvalid.style, {});
    assert.deepEqual(fromInvalid.dataAttrs, {
      'data-template-stage': 'true',
      'data-accent-family': 'violet',
      'data-custom-accent': undefined,
      'data-custom-radius': undefined,
      'data-custom-font': undefined,
      'data-custom-density': undefined,
    });
    assert.equal('data-theme-scheme' in fromInvalid.dataAttrs, false);
  });

  it('sets --ui-custom-accent (uppercased) and active data-custom-* attributes without theme keys when no scheme is active', () => {
    const result = buildStageStyleAndAttrs(
      {
        tokens: {
          accentColor: '#f43f5e',
          radiusScale: 'rounded',
          fontFamily: 'mono',
          density: 'spacious',
        },
        copy: {},
      },
      'emerald',
    );

    assert.deepEqual(result.style, {
      '--ui-custom-accent': '#F43F5E',
    });
    assert.deepEqual(result.dataAttrs, {
      'data-template-stage': 'true',
      'data-accent-family': 'emerald',
      'data-custom-accent': 'true',
      'data-custom-radius': 'rounded',
      'data-custom-font': 'mono',
      'data-custom-density': 'spacious',
    });
  });

  it('emits surface CSS vars, data-theme-scheme/mode/base-mode, and contrast accent-fg for active theme schemes', () => {
    const withPreset = buildStageStyleAndAttrs(
      {
        tokens: {
          schemeId: 'midnight-glass',
          accentColor: '#38BDF8',
          radiusScale: 'rounded',
          fontFamily: 'sans',
          density: 'comfortable',
        },
        copy: {},
      },
      'sky',
      'light',
    );

    assert.deepEqual(withPreset.style, {
      '--ui-custom-accent': '#38BDF8',
      '--ui-theme-canvas': '#05060D',
      '--ui-theme-surface': '#0B1020',
      '--ui-theme-surface-elevated': '#111830',
      '--ui-theme-text': '#F1F5F9',
      '--ui-theme-text-muted': '#94A3B8',
      '--ui-theme-border': '#1E293B',
      '--ui-theme-accent-fg': '#05060D',
    });
    assert.deepEqual(withPreset.dataAttrs, {
      'data-template-stage': 'true',
      'data-accent-family': 'sky',
      'data-custom-accent': 'true',
      'data-custom-radius': 'rounded',
      'data-custom-font': 'sans',
      'data-custom-density': 'comfortable',
      'data-theme-scheme': 'midnight-glass',
      'data-theme-mode': 'dark',
      'data-base-mode': 'light',
    });

    // Recomputes --ui-theme-accent-fg when custom accent overrides scheme accent, and omits data-base-mode when omitted
    const overriddenDarkAccent = buildStageStyleAndAttrs(
      {
        tokens: {
          schemeId: 'swiss-brutalist',
          accentColor: '#8B5CF6',
          radiusScale: 'sharp',
          fontFamily: 'mono',
          density: 'compact',
        },
        copy: {},
      },
      'orange',
    );
    assert.equal(overriddenDarkAccent.style['--ui-theme-accent-fg'], '#FFFFFF');
    assert.equal(overriddenDarkAccent.dataAttrs['data-theme-scheme'], 'swiss-brutalist');
    assert.equal(overriddenDarkAccent.dataAttrs['data-theme-mode'], 'light');
    assert.equal('data-base-mode' in overriddenDarkAccent.dataAttrs, false);

    const overriddenLightAccent = buildStageStyleAndAttrs({
      tokens: {
        schemeId: 'swiss-brutalist',
        accentColor: '#F59E0B',
        radiusScale: 'sharp',
        fontFamily: 'mono',
        density: 'compact',
      },
      copy: {},
    });
    assert.equal(overriddenLightAccent.style['--ui-theme-accent-fg'], '#09090B');
  });
});
