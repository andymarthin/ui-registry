# Creating Theme Schemas

UI Template Hub uses a two-layer **Theme Schema** system from a single source of truth:

1. **Universal Theme Presets (`THEME_SCHEMES`)** in `src/templates/design-schema.ts` — Hub-wide themes that re-skin *any* template live on the preview stage and merge into generated `DESIGN.md` guides.
2. **Per-Template Design Schema (`meta.design`)** in `src/templates/<slug>/meta.ts` — each template's baseline `TemplateDesignSchema`, validated at test/build time and emitted to `/r/<slug>.design.md` and `/r/<slug>.md`.

---

## 1. Adding a Universal `THEME_SCHEMES` Preset

Universal presets are defined in `THEME_SCHEMES` (`src/templates/design-schema.ts`) and typed as `ThemeSchemePreset` (`src/templates/types.ts`).

### `ThemeSchemePreset` Fields

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Unique kebab-case identifier (used in `?scheme=<id>` and Customize) |
| `name` | `string` | Human-readable preset name shown in the Theme dropdown and Customize grid |
| `description` | `string` | Concise 1-line summary of palette, radius, typography, and density |
| `swatchBg` | `string` | 6-digit hex (`#RRGGBB`) for the preset's canvas swatch dot |
| `swatchAccent` | `string` | 6-digit hex (`#RRGGBB`) for the preset's accent swatch dot |
| `swatchBorder` | `string` | 6-digit hex (`#RRGGBB`) for the preset's border swatch ring |
| `mode` | `'dark' \| 'light'` | Optional surface polarity (`omit` only for `'default'`) |
| `palette` | `ThemeSchemeSurfacePalette` | Full surface palette applied to the stage and merged into `DESIGN.md` |
| `tokens` | `TemplateThemeTokens` | Default `accentColor`, `radiusScale`, `fontFamily`, and `density` tokens |

### `ThemeSchemeSurfacePalette`

Every non-`default` preset should provide all 8 palette tokens:

- `canvas`: Page background hex (should match `swatchBg`)
- `surface`: Primary card/panel background hex
- `surfaceElevated`: Raised container / hover / table header background hex
- `text`: Primary foreground text hex (target ≥ 4.5:1 contrast against `canvas` and `surface`)
- `textMuted`: Secondary/helper text hex (target ≥ 4.5:1 contrast against `canvas` and `surface`)
- `border`: Hairline border/divider hex (should match `swatchBorder`)
- `accent`: Primary interactive accent hex (should match `swatchAccent`)
- `accentForeground`: Text/icon hex rendered on solid `accent` fills (e.g., `#FFFFFF` or `#05060D`)

### `TemplateThemeTokens`

- `accentColor`: `'default'` or a 6-digit hex (`#RRGGBB`, typically matching `palette.accent`)
- `radiusScale`: `'default' | 'sharp' | 'balanced' | 'rounded' | 'pill'`
- `fontFamily`: `'default' | 'sans' | 'serif' | 'mono'`
- `density`: `'default' | 'compact' | 'comfortable' | 'spacious'`

### Example: Adding a Preset to `src/templates/design-schema.ts`

```ts
{
  id: 'forest-terminal',
  name: 'Forest Terminal',
  description: 'Deep moss slate with mint accents, balanced corners, and crisp sans-serif type.',
  swatchBg: '#07110D',
  swatchAccent: '#34D399',
  swatchBorder: '#163026',
  mode: 'dark',
  palette: {
    canvas: '#07110D',
    surface: '#0D1C16',
    surfaceElevated: '#132820',
    text: '#ECFDF5',
    textMuted: '#86B8A3',
    border: '#163026',
    accent: '#34D399',
    accentForeground: '#052E16',
  },
  tokens: {
    accentColor: '#34D399',
    radiusScale: 'balanced',
    fontFamily: 'sans',
    density: 'comfortable',
  },
}
```

Once added to `THEME_SCHEMES`, the preset automatically appears in:
- The Hub's **Universal Theme Schema** header dropdown and **Customize** drawer (`src/components/HubApp.tsx`, `src/components/CustomizeMenu.tsx`)
- Full-page preview URLs via `?scheme=forest-terminal` (`src/components/TemplateFullscreenPreview.tsx`)
- Generated `DESIGN.md` output via `resolveEffectiveDesignSchema` (`src/templates/design-guide.ts`)

---

## 2. How the Full-Surface CSS Stage Engine Works

When a preset or custom token is active, `buildStageStyleAndAttrs` (`src/templates/customize.ts`) sets CSS custom properties and `data-*` attributes on the stage wrapper (`[data-template-stage="true"]`):

- **Surface & Theme Variables:** `--ui-theme-canvas`, `--ui-theme-surface`, `--ui-theme-surface-elevated`, `--ui-theme-text`, `--ui-theme-text-muted`, `--ui-theme-border`, `--ui-theme-accent`, `--ui-theme-accent-fg`
- **Stage Attributes:** `data-theme-scheme`, `data-base-mode` (`light | dark`), `data-theme-mode` (`light | dark`), `data-custom-accent`, `data-accent-family`, `data-custom-radius`, `data-custom-font`, `data-custom-density`

`src/styles/global.css` remaps Tailwind v4 neutral scales (`slate-*`, `zinc-*`, `neutral-*`, `stone-*`, `gray-*`) and semantic chips onto those `--ui-theme-*` variables so light templates can render in dark schemes (and dark templates in light schemes) without modifying any deliverable `.tsx` component.

---

## 3. Authoring a Template's Baseline `meta.design`

Every template in `src/templates/<slug>/meta.ts` must export `design: TemplateDesignSchema` (and optionally `accentFamily`) so its baseline identity is documented and validated.

### Validation Rules (`validateDesignSchema`)

`tests/templates-contract.test.mjs` and `validateDesignSchema` (`src/templates/design-schema.ts`) enforce:

1. `design.id`, `design.version`, `design.summary`, `design.elevation`, `design.motion` are non-empty strings.
2. `design.mode` is `'dark'` or `'light'`.
3. `design.palette.canvas` matches `meta.swatchBg` (case-insensitive `#RRGGBB`).
4. `design.palette.accent` matches `meta.swatchAccent` (case-insensitive `#RRGGBB`).
5. All palette colors (`canvas`, `surface`, `surfaceElevated`, `text`, `textMuted`, `border`, `accent`, `accentForeground`, and any `semantic` entries) are valid `#RRGGBB` hex colors.
6. `design.components`, `design.doRules`, and `design.dontRules` are non-empty string arrays.

### `accentFamily` Mapping

Set `meta.accentFamily` (`'sky' | 'orange' | 'amber' | 'emerald' | 'violet' | 'blue'`) to match the primary Tailwind color family used in your template's `.tsx` files. When a user overrides `Accent Color` or selects a `THEME_SCHEMES` preset, `src/styles/global.css` derives a full `50–950` shade ramp from `--ui-custom-accent` and maps it onto that Tailwind family.

---

## 4. Verification Checklist

After adding or updating a theme schema:

1. Run typechecking and contract tests:
   ```bash
   pnpm check && pnpm test
   ```
2. Run the static build to verify `/r/<slug>.md` and `/r/<slug>.design.md` output:
   ```bash
   pnpm build
   ```
3. Smoke-test the preset across both a native-light template (such as `admin-dashboard` or `saas-landing`) and a native-dark template (such as `glass-portfolio` or `homelab-ops`) using `?scheme=<your-preset-id>` in `/preview/<slug>/`.
