# Peraia Brand Guidelines

> **Primary line:** A little closer.  
> **Product description:** A thoughtful AI companion that remembers what matters.

This guide follows the current web redesign on `feature/peraia-reference-ui`. It is the reference for new brand and web UI work.

## 1. Brand foundation

Peraia is a personal AI companion. The identity should feel thoughtful, close, reassuring and intelligent—not childish, clinical or overly romantic.

**Voice:** warm, attentive, calm, clear, respectful, emotionally aware and honest. Use short plain-language sentences. Explain memory, privacy, consent and user controls clearly. Avoid exaggerated claims, guilt or pressure, infantilising language, and claims that AI replaces human support.

## 2. Logo and mascot

- **Web lockup:** multicolour petal mark followed by the Peraia wordmark in Sora Semibold (600). Keep the mark and wordmark together; do not substitute a letter monogram.
- **Web logo asset:** `web/public/assets/peraia-logo.svg`. Preserve its aspect ratio and original gradient colours. The current SVG is a web-ready recreation of the HTML prototype mark.
- **Native logo asset:** `assets/peraia-logo.png` (Expo splash screen and native top bar). Keep the native artwork separate until the mobile app is aligned to the web identity.
- **Mascot body:** `web/public/assets/peraia-companion.webp`.
- **Mascot eyes overlay:** `web/public/assets/peraia-eyes.svg`; its layer is rendered by `web/src/PeraiaMascot.tsx` with pointer tracking, blink and expression states.
- **Clear space (recommended):** leave at least one icon-width around the logo. Keep text and controls outside this area.

## 3. Colour palette

| Token | HEX | Use |
|---|---|---|
| Primary blue | `#3D57D9` | Main actions, active states, links and emphasis |
| Primary / active | `#3D57D9` | Main actions, active tabs, selected states and links |
| Hover / pressed | `#3147BD` | Hover and pressed primary actions |
| Ink | `#171A3D` | Headings and primary text |
| Muted | `#555A7A` | Supporting text and helper copy |
| Page background | `#F5F6FB` | Main canvas |
| Surface / field | `#FFFFFF` | Panels, cards and form fields |
| Selection tint | `#EEF0FB` | Selected chips and soft highlights |
| Border | `#E2E4F0` | Dividers and subtle outlines |
| Input edge | `#858AAE` | Default form borders |
| Mascot disc | `#E4E7FB` | Circular background behind the robot |
| Error | `#B4233F` | Validation feedback |

Use blue as a deliberate accent, not as a full-screen fill. Keep backgrounds light, surfaces white and status colours limited to their semantic purpose.

## 4. Typography

- **Primary UI / body:** Plus Jakarta Sans, weights 400, 500, 600 and 700.
- **Display / headings / wordmark:** Sora, weights 600 and 700.
- **Reference base:** 15 px / 1.55 line-height. H1 is 28 px; H2 scales from 22 to 32 px; labels are 13 px / 600; inputs and buttons use a 16 px base.
- **Geometry:** primary radius 12 px; chat bubbles 14 px; mobile lower panel 24 px top corners; desktop chat frame 16 px.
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
| `web/public/assets/peraia-companion.webp` | Web mascot body layer |
| `web/public/assets/peraia-eyes.svg` | Mascot neon eye layer |
| `web/public/assets/peraia-logo.svg` | Web petal mark |
| `web/src/PeraiaMascot.tsx` | Mascot movement, blink and expressions |
| `web/src/styles-reference.css` | Reference-matched responsive UI, colour, type and component rules |
| `src/theme/colors.ts` | Native theme tokens, radii and shadows |
| `src/components/PeraiaSvgIcon.tsx`, `src/components/Icon.tsx` | Native icon components; not master logo artwork |

## 7. Consistency and known gaps

The repository currently contains two visual generations. The redesigned web experience uses the blue-lavender palette and Plus Jakarta Sans / Sora. The older Expo-native theme in `src/theme/colors.ts` uses midnight, periwinkle, lavender, coral and sage tokens. Treat this guide's web system as the current reference for new work; align the native theme in a separate, tested UI pass rather than mixing both systems on new screens.

The reviewed project does not include local font binaries. Google Fonts supplies Sora and Plus Jakarta Sans at runtime. The web mark is currently an SVG recreation; the original HTML also carried a WebP logo image. Before formal external brand handoff, approve a master vector logo and export matching transparent PNG, favicon and app-icon variants.

---

*Source review: 27 December 2026 · UI reference: supplied `peraia` HTML prototype · Branch: `feature/peraia-reference-ui`.*
