import type { LoaderFunctionArgs } from "@remix-run/node";
import { redirect } from "@remix-run/node";

/**
 * App index — redirects to the bars list.
 * Preserves shop and host query params for App Bridge context.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const shop = url.searchParams.get("shop") || "";
  const host = url.searchParams.get("host") || "";

  return redirect(`/app/bars?shop=${shop}&host=${host}`);
}
