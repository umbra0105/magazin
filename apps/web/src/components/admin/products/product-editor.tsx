"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Tabs, useIsPhone, type TabItem } from "@ecom/ui";
import { PhoneHeaderActions } from "@/components/admin/phone/phone-kit";
import { formatMoney } from "@/lib/money-input";
import { getMessages } from "@/messages";
import { AttributesTab } from "./attributes-tab";
import { CategoriesTab, type CategoryOption } from "./categories-tab";
import { ConformityTab } from "./conformity-tab";
import { DocumentsTab } from "./documents-tab";
import type {
  EditorAttribute,
  EditorCaps,
  EditorDocument,
  EditorMediaItem,
  EditorOption,
  EditorProduct,
  EditorRelation,
  EditorVariant,
  PickOption,
} from "./editor-types";
import { GeneralTab } from "./general-tab";
import { ProductLifecycleBar } from "./product-lifecycle-bar";
import { statusVariant } from "./status-variant";
import { MediaTab } from "./media-tab";
import { PricingTab } from "./pricing-tab";
import { RelationsTab } from "./relations-tab";
import { SeoTab } from "./seo-tab";
import { SparePartsTab, type SparePartsDiagram } from "./spare-parts-tab";
import { SaleTab } from "./sale-tab";
import { formatStepInput, type SaleUnit } from "./sale-form";
import type { LeadTimeContext } from "./stock-form";
import { StockTab } from "./stock-tab";
import { UnsavedChangesProvider, useDirtyKeys } from "./unsaved-changes";
import { VariantsTab } from "./variants-tab";

const m = getMessages().admin.products;
const e = m.editor;

export interface ProductEditorProps {
  product: EditorProduct;
  variants: readonly EditorVariant[];
  /** Unitățile de măsură (toate; cele dezactivate nu se pot alege pe alte produse). */
  units: readonly SaleUnit[];
  brands: readonly PickOption[];
  categoryOptions: readonly CategoryOption[];
  assigned: { ids: string[]; primaryId: string | null };
  media: readonly EditorMediaItem[];
  variantOptions: readonly EditorOption[];
  attributes: readonly EditorAttribute[];
  relations: readonly EditorRelation[];
  documents: readonly EditorDocument[];
  /** Mărimea maximă a unui document, în MB (din setări; serverul o aplică oricum). */
  documentMaxMb: number;
  /** Fișele explodate; `null` cu flag-ul `partsDiagrams` oprit (tabul nu apare deloc). */
  spareParts: {
    attached: readonly SparePartsDiagram[];
    available: readonly SparePartsDiagram[];
  } | null;
  caps: EditorCaps;
  pricing: {
    vatRateBps: number;
    vatRateLabel: string;
    currency: string;
    locale: string;
    timezone: string;
    defaultWarrantyMonths: number;
  };
  storeManagesStock: boolean;
  /** Termenul «La comandă» al brandului și cel global, pentru textul «Se aplică acum». */
  stockLeadTime: LeadTimeContext;
  /** Cantitățile pe variante (componentă de server, cu «Ajustează» și «Istoric»). */
  stockSlot: ReactNode;
  /** Descrierea salvată, randată pe server (`RichText`), pentru previzualizarea din tabul General. */
  descriptionPreviewSlot?: ReactNode;
  /** Conținutul de pornire al editorului vizual al descrierii (HTML re-sanitizat, cu imaginile arătate prin previzualizare). */
  descriptionEditorHtml?: string;
  defaultTab: string;
  /** Panoul prețului de achiziție, randat pe server; `null` fără permisiunea de vizualizare. */
  purchaseSlot: ReactNode;
  /** Tabul «Conținut digital» (Faza 14b): doar la produsele digitale și cu `digital.view`; altfel tabul nu există. */
  digitalSlot?: ReactNode;
}

/**
 * Editorul de produs pe taburi. Fiecare tab are formularul și salvarea lui; starea „modificat” a
 * fiecăruia alimentează avertismentul la părăsirea paginii. Taburile Variante, Atribute, Asociate,
 * Documente, GPSR și Fișa explodată vin în blocurile următoare (11b, 11c).
 */
export function ProductEditor(props: ProductEditorProps) {
  return (
    <UnsavedChangesProvider message={e.unsavedConfirm}>
      <EditorBody {...props} />
    </UnsavedChangesProvider>
  );
}

function EditorBody({
  product,
  variants,
  units,
  brands,
  categoryOptions,
  assigned,
  media,
  variantOptions,
  attributes,
  relations,
  documents,
  documentMaxMb,
  spareParts,
  caps,
  pricing,
  storeManagesStock,
  stockLeadTime,
  stockSlot,
  descriptionPreviewSlot,
  descriptionEditorHtml,
  defaultTab,
  purchaseSlot,
  digitalSlot,
}: ProductEditorProps) {
  const dirty = useDirtyKeys();
  const badge = (key: string) =>
    dirty.includes(key) ? (
      <span>
        <span aria-hidden className="text-link">
          ●
        </span>
        <span className="sr-only"> ({e.unsavedMark})</span>
      </span>
    ) : undefined;

  const phone = useIsPhone();
  const mainVariant = variants.find((variant) => variant.isDefault) ?? variants[0];
  const unitSymbol = units.find((unit) => unit.id === product.measureUnitId)?.symbol ?? "buc";
  const stockStatuses = m.stock as Record<string, string>;
  /** Valoarea principală a fiecărei secțiuni (telefon: se vede fără să o deschizi). */
  const summaries: Record<string, string | undefined> = {
    general: brands.find((brand) => brand.id === product.brandId)?.label,
    preturi: mainVariant
      ? formatMoney(mainVariant.price, pricing.currency, pricing.locale)
      : undefined,
    vanzare: `${unitSymbol} · ${e.phone.step(formatStepInput(product.saleStep) || "1")}`,
    variante: variants.length > 1 ? String(variants.length) : undefined,
    stoc: product.manageStock ? e.phone.managed : stockStatuses[product.stockStatus],
    categorii: assigned.ids.length > 0 ? e.phone.chosen(assigned.ids.length) : undefined,
    asociate: relations.length > 0 ? String(relations.length) : undefined,
    documente: documents.length > 0 ? String(documents.length) : undefined,
    conformitate: product.energyClass ?? undefined,
    media: media.length > 0 ? String(media.length) : undefined,
  };

  const tabs: TabItem[] = [
    {
      id: "general",
      label: e.tabs.general,
      badge: badge("general"),
      panel: (
        <GeneralTab
          product={product}
          brands={brands}
          caps={caps}
          preview={descriptionPreviewSlot}
          editorHtml={descriptionEditorHtml ?? ""}
        />
      ),
    },
    {
      id: "preturi",
      label: e.tabs.pricing,
      badge: badge("pricing"),
      panel: (
        <PricingTab
          variants={variants}
          caps={caps}
          context={pricing}
          sale={{ product, units }}
          purchaseSlot={purchaseSlot}
        />
      ),
    },
    {
      id: "vanzare",
      label: e.tabs.sale,
      badge: badge("sale"),
      panel: <SaleTab product={product} units={units} caps={caps} />,
    },
    {
      id: "variante",
      label: e.tabs.variants,
      badge: badge("variants"),
      panel: (
        <VariantsTab
          productId={product.id}
          variants={variants}
          options={variantOptions}
          sale={{ product, units }}
          caps={caps}
          context={{
            currency: pricing.currency,
            locale: pricing.locale,
            timezone: pricing.timezone,
            vatRateBps: pricing.vatRateBps,
          }}
        />
      ),
    },
    {
      id: "stoc",
      label: e.tabs.stock,
      badge: badge("stock") ?? badge("stock-variants"),
      panel: (
        <StockTab
          product={product}
          variants={variants}
          caps={caps}
          storeManagesStock={storeManagesStock}
          leadTime={stockLeadTime}
          quantitiesSlot={stockSlot}
        />
      ),
    },
    {
      id: "categorii",
      label: e.tabs.categories,
      badge: badge("categories"),
      panel: (
        <CategoriesTab
          productId={product.id}
          options={categoryOptions}
          initial={assigned}
          caps={caps}
        />
      ),
    },
    {
      id: "atribute",
      label: e.tabs.attributes,
      badge: badge("attributes"),
      panel: <AttributesTab productId={product.id} attributes={attributes} caps={caps} />,
    },
    {
      id: "asociate",
      label: e.tabs.related,
      badge: undefined,
      panel: <RelationsTab productId={product.id} initial={relations} caps={caps} />,
    },
    ...(spareParts
      ? [
          {
            id: "piese",
            label: e.tabs.spareParts,
            badge: undefined,
            panel: (
              <SparePartsTab
                productId={product.id}
                initialAttached={spareParts.attached}
                initialAvailable={spareParts.available}
                caps={caps}
              />
            ),
          },
        ]
      : []),
    {
      id: "documente",
      label: e.tabs.documents,
      badge: undefined,
      panel: (
        <DocumentsTab
          productId={product.id}
          initial={documents}
          maxUploadMb={documentMaxMb}
          caps={caps}
        />
      ),
    },
    ...(digitalSlot
      ? [
          {
            id: "digital",
            label: e.tabs.digital,
            badge: undefined,
            panel: digitalSlot,
          },
        ]
      : []),
    {
      id: "conformitate",
      label: e.tabs.conformity,
      badge: badge("conformity"),
      panel: <ConformityTab product={product} caps={caps} />,
    },
    {
      id: "media",
      label: e.tabs.media,
      badge: badge("media"),
      panel: <MediaTab productId={product.id} initial={media} caps={caps} />,
    },
    {
      id: "seo",
      label: e.tabs.seo,
      badge: badge("seo"),
      panel: <SeoTab product={product} caps={caps} />,
    },
  ];

  const lifecycle = (
    <ProductLifecycleBar productId={product.id} title={product.title} status={product.status} />
  );

  return (
    <div className="flex flex-col gap-5 max-md:gap-2">
      <header className="flex flex-col gap-3 max-md:gap-1">
        {/* telefon: săgeata înapoi, titlul pe un rând și «⋯» (duplică, arhivează, șterge) */}
        <div className="flex flex-wrap items-center gap-3 max-md:flex-nowrap max-md:gap-1">
          <Link
            href="/admin/produse"
            className="text-body text-link underline-offset-2 hover:underline max-md:-ml-2 max-md:inline-flex max-md:size-11 max-md:shrink-0 max-md:items-center max-md:justify-center md:basis-full"
          >
            <ArrowLeft aria-hidden="true" className="size-5 md:hidden" />
            <span className="max-md:sr-only">{e.back}</span>
          </Link>
          <h1 className="text-title max-md:min-w-0 max-md:flex-1 max-md:truncate max-md:text-section">
            {e.editTitle(product.title)}
          </h1>
          <Badge variant={statusVariant(product.status)} dot data-status-pill>
            {(m.statuses as Record<string, string>)[product.status] ?? product.status}
          </Badge>
          {caps.canWrite && <PhoneHeaderActions more={lifecycle} />}
        </div>
        {caps.canWrite && !phone && lifecycle}
        {!caps.canWrite && caps.canContent && (
          <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
            {e.notices.contentOnly}
          </p>
        )}
        {!caps.canWrite && !caps.canContent && (
          <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
            {e.notices.readOnly}
          </p>
        )}
      </header>
      <Tabs
        label={e.tabsLabel}
        tabs={tabs.map((tab) => ({ ...tab, summary: summaries[tab.id] }))}
        defaultTab={defaultTab}
        scrollable
        phoneAccordion
      />
    </div>
  );
}
