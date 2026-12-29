import { renderCard, OG_SIZE } from "@/app/og/card";
import { HOME_PREVIEW } from "@/lib/preview";

export const alt = "splicd: split the bill by what everyone had";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return renderCard(HOME_PREVIEW);
}
