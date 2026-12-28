import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  buildMenuTree,
  cardLayoutOf,
  containerWidthOf,
  CATALOG_TAG,
  STOREFRONT_CHROME_TAG,
  createPrismaMenuStore,
  DEFAULT_THEME_CONTENT,
  footerVariantOf,
  formatCompanyAddress,
  headerVariantOf,
  resolvePageImages,
  settingGroups,
  storefrontThemeOf,
  type CardLayout,
  type ContainerWidth,
  type FooterVariant,
  type HeaderVariant,
  type MenuNode,
  type PageImage,
  type StorefrontTheme,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { ANPC_URL, SAL_URL } from "@ecom/shared/legal";
import {
  chromeAnnouncement,
  type ChromeAnnouncement,
} from "@/components/storefront/announcement-slot";
import { getActiveBanner } from "./banners";
import { defaultMenus, getStorefrontMenus, type StorefrontMenus } from "./cms";
import { getPublishedLegalLinks } from "./legal-public";
import { getStorage } from "./media";
import {
  THIRD_PARTY_SCRIPTS,
  activeScripts,
  googleAnalyticsScripts,
  type ThirdPartyScript,
} from "./third-party-scripts";
import { getBranding, getFeatureFlags, getSettings } from "./services";
import {
  STOREFRONT_READINESS,
  headerSlots,
  publishedLegalHref,
  withLegalLinks,
  type HeaderSlots,
} from "./storefront-chrome-rules";

/** Nivelurile de categorii din meniu: rădăcini, subcategorii, sub-subcategorii (mai adânc nu se afișează în meniu). */
const MENU_LEVELS = 3;

/** Antetul și subsolul temelor de aspect (tema implicită nu le folosește). */
export interface ThemeChrome {
  logo: PageImage | null;
  logoOnDark: PageImage | null;
  headerCta: { label: string; href: string };
  footerIntro: string;
  footerNavTitle: string;
  footerInfoTitle: string;
  footerLegalTitle: string;
}

export interface StorefrontChrome {
  /** Tema de aspect aleasă în «Aspect». */
  theme: StorefrontTheme;
  themeChrome: ThemeChrome;
  storeName: string;
  tagline: string;
  logoUrl: string | null;
  menu: MenuNode[];
  slots: HeaderSlots;
  /** Flag-ul `newsletter`: formularul de înscriere din subsol (Faza 17c). */
  newsletter: boolean;
  container: ContainerWidth;
  headerVariant: HeaderVariant;
  footerVariant: FooterVariant;
  /** Layout-ul cardului de produs (îl folosesc listele din Faza 7; aici ajunge pe carcasă ca `data-card-layout`). */
  cardLayout: CardLayout;
  /** Bara de anunț: bannerul de anunț activ sau anunțul din setări; `null` când nu e niciunul. */
  announcement: ChromeAnnouncement | null;
  company: {
    legalName: string;
    vatId: string;
    tradeRegisterNo: string;
    address: string;
    phone: string;
    email: string;
  };
  legal: { anpcUrl: string; salUrl: string };
  /** Meniurile editabile din admin (Faza 16a): subsolul și legăturile din meniul mare, după categorii. */
  menus: StorefrontMenus;
  /** Adresa politicii de cookie-uri, doar când e publicată (Faza 16d): bannerul leagă spre ea numai atunci. */
  cookiePolicyHref: string | null;
  /** Politica de confidențialitate, doar când e publicată: «Contact» și «Anunță-mă» leagă spre ea numai atunci. */
  privacyPolicyHref: string | null;
  /** Scripturile altor firme pornite din setări; le pune în pagină doar poarta consimțământului. */
  thirdPartyScripts: ThirdPartyScript[];
  /** Analytics (Faza 17d): prezent DOAR cu funcția pornită și cu un ID de măsurare valid; moneda pentru evenimente. Fără el, nimic nu se trimite. */
  analytics: { currency: string } | null;
}

type ChromeBase = Omit<
  StorefrontChrome,
  "menus" | "cookiePolicyHref" | "privacyPolicyHref" | "thirdPartyScripts" | "analytics"
>;

const themeChrome = (
  content: typeof DEFAULT_THEME_CONTENT,
  images: Record<string, PageImage>,
): ThemeChrome => ({
  logo: content.logoMediaId ? (images[content.logoMediaId] ?? null) : null,
  logoOnDark: content.logoOnDarkMediaId ? (images[content.logoOnDarkMediaId] ?? null) : null,
  headerCta: { label: content.headerCtaLabel, href: content.headerCtaHref },
  footerIntro: content.footerIntro,
  footerNavTitle: content.footerNavTitle,
  footerInfoTitle: content.footerInfoTitle,
  footerLegalTitle: content.footerLegalTitle,
});

const defaults = (): ChromeBase => ({
  theme: "default",
  themeChrome: themeChrome(DEFAULT_THEME_CONTENT, {}),
  storeName: settingGroups.general.storeName.parse(undefined),
  tagline: "",
  logoUrl: null,
  menu: [],
  slots: headerSlots({ wishlistFlag: false, readiness: STOREFRONT_READINESS }),
  newsletter: false,
  container: "xl",
  headerVariant: "default",
  footerVariant: "default",
  cardLayout: "vertical",
  announcement: null,
  company: { legalName: "", vatId: "", tradeRegisterNo: "", address: "", phone: "", email: "" },
  legal: { anpcUrl: ANPC_URL, salUrl: SAL_URL },
});

/**
 * Datele cadrului vitrinei (header și footer), din setări, `Branding`, steaguri și categorii. Fără baza de date sau Redis pagina
 * rămâne afișabilă, cu valorile implicite din registru (la fel ca tema).
 */
export async function loadStorefrontChrome(): Promise<StorefrontChrome> {
  const [base, menus, banner, legalPages, scripts, analytics] = await Promise.all([
    loadChromeBase(),
    getStorefrontMenus(),
    getActiveBanner("announcement"),
    getPublishedLegalLinks(),
    loadThirdPartyScripts(),
    loadAnalytics(),
  ]);
  return {
    ...base,
    announcement: chromeAnnouncement(base.announcement, banner),
    menus: { ...menus, "footer-legal": withLegalLinks(menus["footer-legal"], legalPages) },
    cookiePolicyHref: publishedLegalHref(legalPages, "cookies"),
    privacyPolicyHref: publishedLegalHref(legalPages, "privacy"),
    thirdPartyScripts: [...scripts, ...analytics.scripts],
    analytics: analytics.config,
  };
}

/** Cadrul cu valorile implicite din registru, fără bază de date. */
export const fallbackStorefrontChrome = (): StorefrontChrome => ({
  ...defaults(),
  menus: defaultMenus(),
  cookiePolicyHref: null,
  privacyPolicyHref: null,
  thirdPartyScripts: [],
  analytics: null,
});

/** La o eroare de citire nu pornește niciun script. */
async function loadThirdPartyScripts(): Promise<ThirdPartyScript[]> {
  try {
    return await activeScripts(THIRD_PARTY_SCRIPTS, getSettings());
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi scripturile active, nu pornește niciunul");
    return [];
  }
}

/**
 * Google Analytics 4 (Faza 17d): pornit DOAR cu flag-ul `analytics` și un ID de măsurare valid din setări; altfel nimic. La o eroare
 * de citire nu pornește nimic. Scripturile intră tot prin poarta consimțământului (`ConsentGate`), nu direct în pagină.
 */
async function loadAnalytics(): Promise<{
  scripts: ThirdPartyScript[];
  config: { currency: string } | null;
}> {
  try {
    if (!(await getFeatureFlags().isEnabled("analytics"))) return { scripts: [], config: null };
    const settings = getSettings();
    const [analytics, regional] = await Promise.all([
      settings.getGroup("analytics"),
      settings.getGroup("regional"),
    ]);
    const scripts = googleAnalyticsScripts(analytics.measurementId);
    return scripts.length === 0
      ? { scripts: [], config: null }
      : { scripts, config: { currency: regional.currency } };
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi setările de analytics, nu pornește nimic");
    return { scripts: [], config: null };
  }
}

async function loadChromeBase(): Promise<ChromeBase> {
  try {
    return await readStorefrontChromeCached();
  } catch (error) {
    getLogger().warn(
      { err: error },
      "nu pot citi datele cadrului vitrinei, folosesc valorile implicite",
    );
    return defaults();
  }
}

/**
 * Citirea propriu-zisă, FĂRĂ valori implicite la eroare: o eroare aruncată nu intră în cache (`unstable_cache` nu memorează
 * excepțiile), deci o pană scurtă a bazei de date nu se păstrează 5 minute. Cache-ul se invalidează cu `storefront-chrome`
 * (setări, branding, flag-uri: `AdminWrites`) și cu `catalog` (categoriile din meniu), din aplicație sau din worker.
 */
async function readStorefrontChrome(): Promise<ChromeBase> {
  {
    const settings = getSettings();
    const [
      general,
      company,
      legal,
      appearance,
      branding,
      wishlistFlag,
      newsletterFlag,
      categories,
      themeContent,
    ] = await Promise.all([
      settings.getGroup("general"),
      settings.getGroup("company"),
      settings.getGroup("legal"),
      settings.getGroup("appearance"),
      getBranding().getConfig(),
      getFeatureFlags().isEnabled("wishlist"),
      getFeatureFlags().isEnabled("newsletter"),
      createPrismaMenuStore(getDb(), { storage: getStorage() }).listCategories(),
      settings.getGroup("themeContent"),
    ]);
    const theme = storefrontThemeOf(appearance.theme);
    const content = themeContent.values;
    const logos =
      theme === "default"
        ? {}
        : await resolvePageImages(
            getDb(),
            getStorage(),
            [content.logoMediaId, content.logoOnDarkMediaId].filter((id) => id !== null),
          );
    return {
      theme,
      themeChrome: themeChrome(content, logos),
      storeName: general.storeName,
      tagline: general.storeTagline,
      logoUrl: branding.logoUrl,
      menu: buildMenuTree(categories, { maxLevels: MENU_LEVELS }),
      slots: headerSlots({ wishlistFlag, readiness: STOREFRONT_READINESS }),
      newsletter: newsletterFlag,
      container: containerWidthOf(appearance.containerWidth),
      headerVariant: headerVariantOf(appearance.headerVariant),
      footerVariant: footerVariantOf(appearance.footerVariant),
      cardLayout: cardLayoutOf(appearance.cardLayout),
      announcement:
        appearance.announcementEnabled && appearance.announcementText
          ? {
              text: appearance.announcementText,
              href: appearance.announcementHref,
              tone: appearance.announcementTone,
            }
          : null,
      company: {
        legalName: company.legalName,
        vatId: company.vatId,
        tradeRegisterNo: company.tradeRegisterNo,
        address: formatCompanyAddress(company.address),
        phone: company.phone,
        email: company.email,
      },
      legal: { anpcUrl: legal.anpcUrl, salUrl: legal.salUrl },
    };
  }
}

const readStorefrontChromeCached = unstable_cache(readStorefrontChrome, ["storefront-chrome"], {
  tags: [STOREFRONT_CHROME_TAG, CATALOG_TAG],
  revalidate: 300,
});

/** O singură încărcare pe cerere: layout-ul și pagina cer aceleași date. */
export const getStorefrontChrome = cache(loadStorefrontChrome);
