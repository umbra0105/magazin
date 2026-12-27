import Link from "@/components/store-link";
import { withdrawalHref } from "@/lib/withdrawal-path";
import { getStoreMessages } from "@/messages/store";

/** «Retrageți-vă din contract aici»: același text și aceeași destinație oriunde apare legătura. */
export function WithdrawalLink({
  className,
  orderNumber,
}: {
  className: string;
  /** Precompletează numărul comenzii în formular. */
  orderNumber?: string;
}) {
  return (
    <Link href={withdrawalHref(orderNumber)} className={className} data-withdrawal-link>
      {getStoreMessages().storefront.withdrawal.link}
    </Link>
  );
}
