import type { BlockType } from "@ecom/core";
import { BannerBlock } from "./banner-block";
import { BenefitsBlock } from "./benefits-block";
import { BlogPostsBlock } from "./blog-posts-block";
import type { BlockComponent } from "./block-context";
import { BrandsBlock } from "./brands-block";
import { CategoriesBlock } from "./categories-block";
import { HeroBlock } from "./hero-block";
import { MediaTextBlock } from "./media-text-block";
import { ProductsBlock } from "./products-block";
import { RichTextBlock } from "./rich-text-block";
import { FeatureBandBlock } from "./showcase-band-block";
import { BeforeAfterBlock } from "./showcase-compare-block";
import { GalleryBlock } from "./showcase-gallery-block";
import { SlideshowHeroBlock } from "./showcase-hero-block";
import { QuoteFormBlock } from "./showcase-quote-block";
import { ServiceRingBlock } from "./showcase-ring-block";
import { ProcessStepsBlock } from "./showcase-steps-block";

/**
 * Componenta de randare a fiecărui bloc. Tipul cere o intrare pentru FIECARE bloc din registrul nucleului: un bloc nou fără
 * componentă nu compilează.
 */
export const BLOCK_RENDERERS: { readonly [T in BlockType]: BlockComponent<T> } = {
  hero: HeroBlock,
  featuredCategories: CategoriesBlock,
  products: ProductsBlock,
  benefitsBar: BenefitsBlock,
  brands: BrandsBlock,
  campaignBanner: BannerBlock,
  textWithImage: MediaTextBlock,
  richText: RichTextBlock,
  blogPosts: BlogPostsBlock,
  slideshowHero: SlideshowHeroBlock,
  serviceRing: ServiceRingBlock,
  beforeAfter: BeforeAfterBlock,
  gallery: GalleryBlock,
  featureBand: FeatureBandBlock,
  processSteps: ProcessStepsBlock,
  quoteForm: QuoteFormBlock,
};

/** Blocurile care ocupă toată lățimea; restul stau în containerul comun, cu spațiu între ele. */
export const FULL_WIDTH_BLOCKS: ReadonlySet<BlockType> = new Set<BlockType>([
  "hero",
  "slideshowHero",
  "serviceRing",
  "beforeAfter",
  "gallery",
  "featureBand",
  "processSteps",
  "quoteForm",
]);
