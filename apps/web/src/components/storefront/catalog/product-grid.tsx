import { EnergyLabel, ProductCard as BaseProductCard, Rating, StoreImage } from "@ecom/ui";
import { cardPurchaseAction, type CardLayout, type ListedProduct } from "@ecom/core";
import { resolveOverride } from "@/extensions-map/resolve";
import { formatTenths } from "@/lib/review-format";
import { readCardRatings, type CardRating } from "@/lib/review-ratings";
import { formatPrice, type StorefrontFormat } from "@/lib/storefront-catalog";
import { productHref } from "@/lib/storefront-urls";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";
import { WishlistButton } from "../account/wishlist-button";
import { cardCtaClass } from "../cart/card-cta-class";
import { QuickAddButton } from "../cart/quick-add-button";
import { availabilityText } from "./availability";
import { CardPrice, CardPriceExtra } from "./group-price";

const m = getMessages().storefront.catalog;

type Format = Pick<StorefrontFormat, "currency" | "locale">;

/**
 * Acțiunea de sub preț. Ce primește produsul hotărăște nucleul (`cardPurchaseAction`); aici doar se desenează. Butonul primește
 * doar varianta și texte, niciodată prețuri: lista vine din cache, iar prețul de grup rămâne în componentele lui dinamice.
 */
function purchaseControl(product: ListedProduct) {
  const action = cardPurchaseAction(product);
  if (action.kind === "add") {
    return (
      <QuickAddButton
        variantId={action.variantId}
        title={product.title}
        label={m.card.add}
        ariaLabel={m.card.addLabel(product.title)}
        presentation="card"
      />
    );
  }
  if (action.kind === "choose") {
    return (
      <a
        href={productHref(product.slug)}
        aria-label={m.card.chooseLabel(product.title)}
        data-card-choose
        className={cardCtaClass("secondary")}
      >
        {m.card.choose}
      </a>
    );
  }
  return null;
}

/**
 * Cardul de produs din liste: leagă datele publice ale produsului de componenta din `@ecom/ui`. Prețul vine gata calculat din
 * câmpurile existente (fără motor de prețuri); cu `isRange` arată «de la». Prima imagine din ecran primește `priority` (LCP).
 */
export function ProductCardView({
  product,
  format,
  layout,
  headingLevel = 3,
  priority = false,
  wishlist = false,
  purchaseButton,
  rating,
}: {
  product: ListedProduct;
  format: Format;
  layout: CardLayout;
  headingLevel?: 2 | 3;
  priority?: boolean;
  /** Arată butonul «Favorite» (flag-ul `wishlist` pornit), pentru produsele cu o singură variantă. */
  wishlist?: boolean;
  /** Acțiunea de cumpărare de sub preț. Obligatoriu: fiecare loc hotărăște explicit («Favorite» din cont: `false`). */
  purchaseButton: boolean;
  /** Evaluarea din recenziile aprobate (funcția `reviews` pornită și numărul peste prag); lipsă = cardul nu arată stele. */
  rating?: CardRating | undefined;
}) {
  const price = product.price;
  const amount = price ? formatPrice(price.amount, format) : m.card.noPrice;
  const { label, detail, tone } = availabilityText(product.availability);
  // cardul poate fi înlocuit de o extensie de interfață (Faza 19), cu aceleași proprietăți; fără ea, e cel de bază
  const ProductCard = resolveOverride("ProductCard", BaseProductCard);
  return (
    <ProductCard
      href={productHref(product.slug)}
      name={product.title}
      brand={product.brandName ?? undefined}
      rating={
        rating ? (
          <Rating
            tenths={rating.tenths}
            size="sm"
            label={getMessages().reviews.ratingLabel(
              formatTenths(rating.tenths, format.locale),
              rating.count,
            )}
          >
            <span className="tabular-nums">
              {formatTenths(rating.tenths, format.locale)} ({rating.count})
            </span>
          </Rating>
        ) : undefined
      }
      media={
        product.image ? (
          <StoreImage
            src={product.image.src}
            alt={product.image.alt}
            width={product.image.width}
            height={product.image.height}
            sizes="(min-width: 64rem) 25vw, (min-width: 40rem) 33vw, 50vw"
            priority={priority}
          />
        ) : null
      }
      price={
        price ? (
          <CardPrice
            productId={product.id}
            fallback={price.isRange ? m.card.from(amount) : amount}
          />
        ) : (
          amount
        )
      }
      oldPrice={price?.compareAt ? formatPrice(price.compareAt, format) : undefined}
      priceExtra={price ? <CardPriceExtra productId={product.id} /> : undefined}
      status={{
        label,
        ...(detail ? { detail } : {}),
        tone,
      }}
      badge={
        product.energyClass ? (
          <EnergyLabel
            energyClass={product.energyClass}
            label={m.product.energy.label(product.energyClass)}
          />
        ) : undefined
      }
      action={
        wishlist && product.variantId ? (
          <WishlistButton variantId={product.variantId} name={product.title} />
        ) : undefined
      }
      footer={purchaseButton ? purchaseControl(product) : undefined}
      headingLevel={headingLevel}
      layout={layout}
    />
  );
}

/** Grila de carduri: o listă reală (`ul`), 2 coloane pe telefon, mai multe pe ecrane late. Primele două imagini se încarcă cu prioritate. */
export async function ProductGrid({
  products,
  format,
  layout,
  headingLevel = 3,
  label,
  narrow = false,
}: {
  products: readonly ListedProduct[];
  format: Format;
  layout: CardLayout;
  headingLevel?: 2 | 3;
  label: string;
  /** Lista stă lângă panoul de filtre (mai puține coloane). */
  narrow?: boolean;
}) {
  const wishlist = (await getStorefrontChrome()).slots.wishlist === "active";
  // evaluările tuturor cardurilor dintr-o singură interogare (fără N+1); gol cu funcția oprită
  const ratings = await readCardRatings(products.map((product) => product.id));
  return (
    <ul
      aria-label={label}
      className={
        layout === "horizontal"
          ? "grid gap-4"
          : narrow
            ? "grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3"
            : "grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4"
      }
    >
      {products.map((product, index) => (
        <li key={product.id} className="contents">
          <ProductCardView
            product={product}
            format={format}
            layout={layout}
            headingLevel={headingLevel}
            priority={index < 2}
            wishlist={wishlist}
            purchaseButton
            rating={ratings.get(product.id)}
          />
        </li>
      ))}
    </ul>
  );
}
