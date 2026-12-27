# Peraia Brand Guidelines

> **Primary line:** A little closer.  
> **Product description:** A thoughtful AI companion that remembers what matters.

This guide follows the current web redesign on `feature/peraia-reference-ui`. It is the reference for new brand and web UI work.

## 1. Brand foundation

Peraia is a personal AI companion. The identity should feel thoughtful, close, reassuring and intelligent—not childish, clinical or overly romantic.

**Voice:** warm, attentive, calm, clear, respectful, emotionally aware and honest. Use short plain-language sentences. Explain memory, privacy, consent and user controls clearly. Avoid exaggerated claims, guilt or pressure, infantilising language, and claims that AI replaces human support.

## 2. Logo and mascot

- **Web wordmark:** lowercase `peraia` in Sora Bold (700), paired with a rounded-square lowercase `p` monogram.
- **Monogram:** approximately 36–37 px square, 12 px corner radius, white glyph on a gradient from `#7084EE` to `#3D57D9`.
- **Native logo asset:** `assets/peraia-logo.png` (Expo splash screen and native top bar). Preserve its proportions; do not stretch, recolour or add effects.
- **Web mascot:** `web/public/assets/peraia-companion.webp`, rendered by `web/src/PeraiaMascot.tsx`. Reuse the supplied artwork; the component provides gentle drag interaction.
- **Clear space (recommended):** leave at least one monogram-width around the logo. Keep text and controls outside this area.

## 3. Colour palette

| Token | HEX | Use |
|---|---|---|
| Primary blue | `#3D57D9` | Main actions, active states, links and emphasis |
| Hover blue | `#3048C1` | Hover and pressed primary actions |
| Brand blue light | `#7084EE` | Gradient start, avatars and soft emphasis |
| Ink | `#171A3D` | Headings and primary text |
| Muted text | `#626786` | Supporting text |
| Page background | `#F5F6FB` | Main web canvas |
| Surface | `#FFFFFF` | Cards, panels and form surfaces |
| Tint | `#EEF0FB` | Selected rows and soft highlights |
| Border | `#E2E4F0` | Dividers and subtle borders |
| Input edge | `#C6C9DC` | Default form outlines |
| Success | `#55AA85` | Positive / connected status |
| Error | `#B4233F` | Validation and destructive feedback |

Use blue as a deliberate accent, not as a full-screen fill. Keep backgrounds light, surfaces white and status colours limited to their semantic purpose.

## 4. Typography

- **Primary UI / body:** Plus Jakarta Sans, weights 400–800.
- **Display / headings / wordmark:** Sora, weights 500–700.
- **Recommended scale:** display 32–46 px; page or section heading 20–30 px; body 13–16 px; helper text 10–12 px. Prioritise readable line-height.
- **Legacy CSS:** `web/src/styles.css` still imports DM Sans and Manrope, while the newer `web/src/styles-reference.css` defines Plus Jakarta Sans and Sora. Use the latter pair for new design work; consolidate old declarations in a separate tested CSS cleanup.

## 5. Interface and graphic language

- **Feel:** light, calm, spacious and human; use a soft lavender-blue atmosphere, white surfaces and restrained blue accents.
- **Geometry:** monogram corners around 12 px; controls around 10–13 px; cards around 14–22 px. Keep radii consistent within a screen.
- **Depth:** fine `#E2E4F0` borders and subtle low-opacity shadows. Avoid heavy outlines and hard shadows.
- **Actions:** one clear primary action per area in `#3D57D9`; use `#3048C1` for hover. Keep secondary actions neutral.
- **Selection:** pale tint `#EEF0FB` with a restrained border or text change. Do not communicate state through colour alone.
- **Icons:** web uses `lucide-react` (version range in `web/package.json`). Native icon components are `src/components/Icon.tsx` and `src/components/PeraiaSvgIcon.tsx`; the latter defaults to a 2.2 px outline. Keep icon weights and sizes consistent.

## 6. Asset inventory

| File | Role |
|---|---|
| `assets/peraia-logo.png` | Native app logo |
| `web/public/assets/peraia-companion.webp` | Web mascot |
| `web/src/styles-reference.css` | Current web colour, typography and component rules |
| `src/theme/colors.ts` | Native theme tokens, radii and shadows |
| `src/components/PeraiaSvgIcon.tsx`, `src/components/Icon.tsx` | Native icon components; not master logo artwork |

## 7. Consistency and known gaps

The repository currently contains two visual generations. The redesigned web experience uses the blue-lavender palette and Plus Jakarta Sans / Sora. The older Expo-native theme in `src/theme/colors.ts` uses midnight, periwinkle, lavender, coral and sage tokens. Treat this guide's web system as the current reference for new work; align the native theme in a separate, tested UI pass rather than mixing both systems on new screens.

The reviewed asset inventory contains no local font files or standalone vector master logo. The web monogram and wordmark are CSS-rendered, and `web/index.html` does not declare a dedicated favicon link. A future asset handoff should include approved SVG and transparent PNG logo variants, favicon/app-icon exports, and licensed local font files if self-hosting is required.

---

*Source review: 27 December 2026 · Branch: `feature/peraia-reference-ui`. Values explicitly described as recommended are proposed usage rules where the repository does not define a token.*
