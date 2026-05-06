import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useNavigate } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  ResourceList,
  ResourceItem,
  Text,
  EmptyState,
  Button,
  Filters,
  ChoiceList,
  Badge,
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import { getSupabaseClient } from "~/utils/supabase.server";
import { getShopFromRequest } from "~/middleware/auth.server";
import { enrichBarsWithStatus, type BarWithStatus } from "~/utils/scheduling.server";
import { BarStatusBadge } from "~/components/BarStatusBadge";

/**
 * Bars list with optimized queries.
 * - Select only needed columns (no access_token, no large text blobs)
 * - Pre-compute status server-side to avoid client-side date math
 * - Sorted by updated_at desc for most-relevant-first
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const shopDomain = getShopFromRequest(request);
  const supabase = getSupabaseClient();

  // Select only columns needed for the list view — avoids transferring unnecessary data
  const { data: bars, error } = await supabase
    .from("announcement_bars")
    .select(
      "id, title, text, background_color, text_color, is_active, start_date, end_date, position, is_sticky, link_url, link_text, created_at, updated_at, shop_domain"
    )
    .eq("shop_domain", shopDomain)
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("[bars._index] Query error:", error);
    throw new Response("Failed to load bars", { status: 500 });
  }

  const barsWithStatus = enrichBarsWithStatus(bars || []);

  return json({ bars: barsWithStatus, shopDomain });
}

export default function BarsIndex() {
  const { bars } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<string[]>([]);

  const handleFilterChange = useCallback((value: string[]) => {
    setStatusFilter(value);
  }, []);

  const handleFilterClear = useCallback(() => {
    setStatusFilter([]);
  }, []);

  const filteredBars = statusFilter.length > 0
    ? bars.filter((bar: BarWithStatus) => statusFilter.includes(bar.computed_status))
    : bars;

  if (bars.length === 0) {
    return (
      <Page title="Announcement Bars">
        <Layout>
          <Layout.Section>
            <Card>
              <EmptyState
                heading="Create your first announcement bar"
                action={{
                  content: "Create bar",
                  onAction: () => navigate("/app/bars/new"),
                }}
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
              >
                <p>
                  Announcement bars help you communicate important messages to
                  your customers — sales, shipping updates, promotions, and more.
                </p>
              </EmptyState>
            </Card>
          </Layout.Section>
        </Layout>
      </Page>
    );
  }

  const filters = [
    {
      key: "status",
      label: "Status",
      filter: (
        <ChoiceList
          title="Status"
          titleHidden
          choices={[
            { label: "Active", value: "active" },
            { label: "Scheduled", value: "scheduled" },
            { label: "Expired", value: "expired" },
            { label: "Draft", value: "draft" },
          ]}
          selected={statusFilter}
          onChange={handleFilterChange}
          allowMultiple
        />
      ),
      shortcut: true,
    },
  ];

  const appliedFilters = statusFilter.length > 0
    ? [
        {
          key: "status",
          label: `Status: ${statusFilter.join(", ")}`,
          onRemove: handleFilterClear,
        },
      ]
    : [];

  return (
    <Page
      title="Announcement Bars"
      primaryAction={{
        content: "Create bar",
        onAction: () => navigate("/app/bars/new"),
      }}
    >
      <Layout>
        <Layout.Section>
          <Card>
            <ResourceList
              resourceName={{ singular: "bar", plural: "bars" }}
              items={filteredBars}
              filterControl={
                <Filters
                  queryValue=""
                  filters={filters}
                  appliedFilters={appliedFilters}
                  onQueryChange={() => {}}
                  onQueryClear={() => {}}
                  onClearAll={handleFilterClear}
                />
              }
              renderItem={(bar: BarWithStatus) => (
                <ResourceItem
                  id={bar.id}
                  onClick={() => navigate(`/app/bars/${bar.id}`)}
                  accessibilityLabel={`Edit ${bar.title}`}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <div
                      style={{
                        width: 40,
                        height: 24,
                        backgroundColor: bar.background_color,
                        borderRadius: 4,
                        border: "1px solid #ddd",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <Text variant="bodyMd" fontWeight="bold" as="span">
                        {bar.title}
                      </Text>
                      <div>
                        <Text variant="bodySm" as="span" tone="subdued">
                          {bar.text.length > 80
                            ? bar.text.slice(0, 80) + "..."
                            : bar.text}
                        </Text>
                      </div>
                    </div>
                    <BarStatusBadge status={bar.computed_status} />
                  </div>
                </ResourceItem>
              )}
            />
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
