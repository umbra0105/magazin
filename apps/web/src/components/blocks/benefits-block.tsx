import {
  Award,
  Clock,
  Headset,
  Leaf,
  Mail,
  Package,
  Phone,
  RefreshCw,
  ShieldCheck,
  Truck,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { BenefitIcon } from "@ecom/core";
import { TrustBar } from "@ecom/ui";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { itemAt, marked } from "./edit-mark";

/** Pictogramele din lista fixă a blocului. */
export const BENEFIT_ICON_COMPONENTS: Readonly<Record<BenefitIcon, LucideIcon>> = {
  truck: Truck,
  shield: ShieldCheck,
  wallet: Wallet,
  headset: Headset,
  package: Package,
  clock: Clock,
  wrench: Wrench,
  phone: Phone,
  mail: Mail,
  leaf: Leaf,
  award: Award,
  refresh: RefreshCw,
};

export function BenefitsBlock({ data, context }: BlockProps<"benefitsBar">) {
  return (
    <TrustBar
      label={blockText(data.label, context) ?? context.chrome.storeName}
      items={data.items.map((item, index) => {
        const Icon = BENEFIT_ICON_COMPONENTS[item.icon];
        const at = `items.${itemAt(context, item, index)}`;
        return {
          title: marked(context, `${at}.title`, blockText(item.title, context) ?? ""),
          text: marked(context, `${at}.text`, blockText(item.text, context)),
          icon: <Icon aria-hidden="true" className="size-7" />,
        };
      })}
    />
  );
}
