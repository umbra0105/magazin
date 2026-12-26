import type { Metadata } from "next";
import {
  ANNOUNCEMENT_MAX_LENGTH,
  ANNOUNCEMENT_TONES,
  BUTTON_SHAPES,
  CARD_LAYOUTS,
  CARD_RADII,
  COLOR_TOKENS,
  CONTAINER_WIDTHS,
  CUSTOM_CSS_MAX_LENGTH,
  EXTRA_COLOR_TOKENS,
  FONT_FAMILIES,
  FOOTER_VARIANTS,
  HEADER_VARIANTS,
  KITS,
  KIT_TEXTS,
  PRESETS,
  RADIUS_KEYS,
  STANDARD_PRESET_KEYS,
  can,
  configFromPreset,
  type BrandingConfig,
} from "@ecom/core";
import {
  AppearanceEditor,
  type AppearanceOptions,
} from "@/components/admin/appearance/appearance-editor";
import { KitPanel } from "@/components/admin/appearance/kit-panel";
import type { BrandingForm } from "@/components/admin/appearance/appearance-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getBranding, getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.appearance;

export const metadata: Metadata = { title: m.title };

const toForm = (config: BrandingConfig): BrandingForm => ({
  preset: config.preset,
  colors: {
    light: { ...config.colors.light },
    dark: { ...config.colors.dark },
    ...(config.colors.extra && { extra: { ...config.colors.extra } }),
  },
  ...(config.shape && { shape: { ...config.shape } }),
  fonts: { ...config.fonts },
  radius: config.radius,
  darkMode: config.darkMode,
  logoUrl: config.logoUrl ?? "",
  faviconUrl: config.faviconUrl ?? "",
  ogImageUrl: config.ogImageUrl ?? "",
  customCss: config.customCss,
});

/** Editorul de temă (Nivel 2). Cere `settings.read`; salvarea cere `settings.write` (verificat și în acțiune). */
export default async function AppearancePage() {
  const subject = await requireAdmin({ permission: "settings.read" });
  const [config, appearance, general, kit] = await Promise.all([
    getBranding().getConfig(),
    getSettings().getGroup("appearance"),
    getSettings().getGroup("general"),
    getSettings().getGroup("kit"),
  ]);
  const canSave = can(subject, "settings.write");
  // kitul scrie și conținut, deci cere ambele drepturi
  const canUseKit = canSave && can(subject, "content.write");

  const options: AppearanceOptions = {
    colorTokens: [...COLOR_TOKENS],
    fonts: Object.entries(FONT_FAMILIES).map(([key, font]) => ({
      key: key as keyof typeof FONT_FAMILIES,
      label: font.label,
    })),
    radii: [...RADIUS_KEYS],
    // presetele unui kit se aleg prin kit; cel curent apare și în listă, ca să poată fi refăcut
    presets: [
      ...STANDARD_PRESET_KEYS,
      ...(STANDARD_PRESET_KEYS.some((key) => key === config.preset) ? [] : [config.preset]),
    ].map((key) => ({
      key,
      label: PRESETS[key].label,
      form: toForm(configFromPreset(key)),
    })),
    extraColorTokens: [...EXTRA_COLOR_TOKENS],
    buttonShapes: Object.keys(BUTTON_SHAPES) as (keyof typeof BUTTON_SHAPES)[],
    cardRadii: Object.keys(CARD_RADII) as (keyof typeof CARD_RADII)[],
    shape: PRESETS[config.preset].shape,
    headerVariants: [...HEADER_VARIANTS],
    footerVariants: [...FOOTER_VARIANTS],
    containerWidths: [...CONTAINER_WIDTHS],
    cardLayouts: [...CARD_LAYOUTS],
    announcementTones: [...ANNOUNCEMENT_TONES],
    announcementMaxLength: ANNOUNCEMENT_MAX_LENGTH,
    customCssMaxLength: CUSTOM_CSS_MAX_LENGTH,
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} notes={canSave ? [] : [m.readOnly]} />
      {canUseKit
        ? KITS.map((entry) => (
            <KitPanel
              key={entry.id}
              kit={{ id: entry.id, name: entry.name, description: entry.description }}
              active={kit.active === entry.id}
              texts={KIT_TEXTS.map((texts) => ({
                id: texts.id,
                name: texts.name,
                description: texts.description,
                pages: texts.pages.map((item) => item.title),
                shopTitle: texts.shopTitle,
              }))}
              activeTextsId={kit.textsId}
              values={{
                serviceArea: kit.serviceArea,
                quoteLabel: kit.quoteLabel,
                shopTitle: kit.shopTitle,
                shopDescription: kit.shopDescription,
              }}
            />
          ))
        : null}
      <AppearanceEditor
        // aplicarea sau scoaterea kitului schimbă tema de pe server: formularul pornește din nou de la ea
        key={kit.active}
        canSave={canSave}
        storeName={general.storeName}
        options={options}
        initial={{
          branding: toForm(config),
          settings: {
            headerVariant: appearance.headerVariant,
            footerVariant: appearance.footerVariant,
            containerWidth: appearance.containerWidth,
            cardLayout: appearance.cardLayout,
            announcementEnabled: appearance.announcementEnabled,
            announcementText: appearance.announcementText,
            announcementHref: appearance.announcementHref,
            announcementTone: appearance.announcementTone,
          },
        }}
      />
    </div>
  );
}
