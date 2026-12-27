import type { BlockType, StorefrontTheme } from "@ecom/core";
import { stoneWaterRenderers } from "@/themes/stone-water/renderers";
import { BannerBlock } from "./banner-block";
import { BeforeAfterBlock } from "./before-after-block";
import { BenefitsBlock } from "./benefits-block";
import { BlogPostsBlock } from "./blog-posts-block";
import type { BlockRenderers } from "./block-context";
import { BrandsBlock } from "./brands-block";
import { CategoriesBlock } from "./categories-block";
import { ContactBlock } from "./contact-block";
import {
  CallToActionBlock,
  CardsBlock,
  FeatureBandBlock,
  IntroBlock,
  PageContentBlock,
  PhotoGroupBlock,
  PointListBlock,
  QuestionsBlock,
  StepsBlock,
  TitledTextBlock,
} from "./content-sections";
import { HeroBlock } from "./hero-block";
import { MediaTextBlock } from "./media-text-block";
import { ProductsBlock } from "./products-block";
import { RichTextBlock } from "./rich-text-block";
import { WorksBlock } from "./works-block";

/**
 * Componenta de randare a fiecărui bloc. Tipul cere o intrare pentru FIECARE bloc din registrul nucleului: un bloc nou fără
 * componentă nu compilează.
 */
export const BLOCK_RENDERERS: BlockRenderers = {
  hero: HeroBlock,
  featuredCategories: CategoriesBlock,
  products: ProductsBlock,
  benefitsBar: BenefitsBlock,
  brands: BrandsBlock,
  campaignBanner: BannerBlock,
  textWithImage: MediaTextBlock,
  richText: RichTextBlock,
  blogPosts: BlogPostsBlock,
  intro: IntroBlock,
  cards: CardsBlock,
  beforeAfter: BeforeAfterBlock,
  featureBand: FeatureBandBlock,
  callToAction: CallToActionBlock,
  steps: StepsBlock,
  pointList: PointListBlock,
  titledText: TitledTextBlock,
  questions: QuestionsBlock,
  photoGroup: PhotoGroupBlock,
  portfolioWorks: WorksBlock,
  contactForm: ContactBlock,
  pageContent: PageContentBlock,
};

/**
 * Suprascrierile unei teme: doar blocurile pe care le desenează altfel; restul folosesc componentele de mai sus, îmbrăcate
 * de foaia de stil a temei. O temă nouă adaugă aici un rând.
 */
export const THEME_RENDERERS: Readonly<Partial<Record<StorefrontTheme, Partial<BlockRenderers>>>> =
  {
    "stone-water": stoneWaterRenderers,
  };

/** Blocurile care ocupă toată lățimea; restul stau în containerul comun, cu spațiu între ele. */
export const FULL_WIDTH_BLOCKS: ReadonlySet<BlockType> = new Set<BlockType>([
  "hero",
  "intro",
  "cards",
  "beforeAfter",
  "featureBand",
  "callToAction",
  "steps",
  "pointList",
  "titledText",
  "questions",
  "photoGroup",
  "portfolioWorks",
  "contactForm",
  "pageContent",
]);
