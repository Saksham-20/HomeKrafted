import Link from "next/link";
import clsx from "clsx";
import { ProductGridCard } from "@/components/product/ProductGridCard";
import { MakerPortrait } from "@/components/vendor/MakerPortrait";
import type { Product, Vendor } from "@/lib/types";
import { SectionHead } from "./SectionHead";
import sheet from "./Sheet.module.css";
import styles from "./MakerOfWeekBand.module.css";

export interface MakerOfWeekBandProps {
  vendor: Vendor;
  blurb: string;
  /** Their buyable listings, best first; up to four are shown. */
  products: Product[];
}

/**
 * "Maker of the week" (2026-12-13): the HomeKrafter an admin picked
 * (`/admin/collections/maker`), with their words and a few of their things.
 * The same pick is the week's social post.
 */
export function MakerOfWeekBand({ vendor, blurb, products }: MakerOfWeekBandProps) {
  const shop = `/storefront/${vendor.slug}`;
  return (
    <section className={clsx("container", "container-wide")} aria-labelledby="hp-maker-title">
      <div className={clsx(sheet.sheet, sheet.cinnamon)}>
        <SectionHead id="hp-maker-title" title="Maker of the week" more={{ label: "Visit their shop", href: shop }} />
        <div className={styles.layout}>
          <div className={styles.maker}>
            <MakerPortrait vendor={vendor} size={96} alt="" />
            <div className={styles.words}>
              <Link href={shop} className={styles.name}>
                {vendor.name}
              </Link>
              {vendor.location ? <span className={styles.place}>{vendor.location}</span> : null}
              <p className={styles.blurb}>{blurb}</p>
            </div>
          </div>
          {products.length > 0 ? (
            <ul className={styles.products}>
              {products.slice(0, 4).map((product) => (
                <li key={product.id}>
                  <ProductGridCard product={product} makerName={vendor.name} href={`/product/${product.slug}`} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}
