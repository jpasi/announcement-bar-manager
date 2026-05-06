import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import {
  useLoaderData,
  useActionData,
  useSubmit,
  useNavigation,
} from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  FormLayout,
  TextField,
  Select,
  Checkbox,
  Button,
  Banner,
  InlineStack,
  BlockStack,
  Text,
  Modal,
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import sanitizeHtml from "sanitize-html";
import { getSupabaseClient } from "~/utils/supabase.server";
import { getShopFromRequest } from "~/middleware/auth.server";
import { computeBarStatus } from "~/utils/scheduling.server";
import { invalidateShopCache } from "~/utils/cache.server";
import { BarPreview } from "~/components/BarPreview";
import { BarStatusBadge } from "~/components/BarStatusBadge";

function hexToLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = hexToLuminance(hex1);
  const l2 = hexToLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export async function loader({ request, params }: LoaderFunctionArgs) {
  const shopDomain = getShopFromRequest(request);
  const barId = params.id;

  if (!barId) {
    throw new Response("Missing bar ID", { status: 400 });
  }

  const supabase = getSupabaseClient();
  const { data: bar, error } = await supabase
    .from("announcement_bars")
    .select("*")
    .eq("id", barId)
    .eq("shop_domain", shopDomain) // Multi-tenant isolation
    .single();

  if (error || !bar) {
    throw new Response("Bar not found", { status: 404 });
  }

  const status = computeBarStatus(bar);

  return json({ bar, status, shopDomain });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const shopDomain = getShopFromRequest(request);
  const barId = params.id;
  const formData = await request.formData();
  const intent = formData.get("intent");

  const supabase = getSupabaseClient();

  // DELETE action
  if (intent === "delete") {
    const { error } = await supabase
      .from("announcement_bars")
      .delete()
      .eq("id", barId)
      .eq("shop_domain", shopDomain);

    if (error) {
      return json(
        { errors: { _form: "Failed to delete bar" } },
        { status: 500 }
      );
    }

    invalidateShopCache(shopDomain);
    return redirect(`/app/bars?shop=${shopDomain}`);
  }

  // UPDATE action — same validation as create
  const title = sanitizeHtml(String(formData.get("title") || ""), {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();
  const text = sanitizeHtml(String(formData.get("text") || ""), {
    allowedTags: [],
    allowedAttributes: {},
  }).trim();
  const backgroundColor = String(formData.get("background_color") || "#000000");
  const textColor = String(formData.get("text_color") || "#FFFFFF");
  const linkUrl = String(formData.get("link_url") || "").trim() || null;
  const linkText = String(formData.get("link_text") || "").trim() || null;
  const isActive = formData.get("is_active") === "true";
  const startDate = String(formData.get("start_date") || "").trim() || null;
  const endDate = String(formData.get("end_date") || "").trim() || null;
  const position = String(formData.get("position") || "top");
  const isSticky = formData.get("is_sticky") === "true";

  const errors: Record<string, string> = {};
  if (!title || title.length < 1) errors.title = "Title is required";
  if (title.length > 200) errors.title = "Title must be 200 characters or fewer";
  if (!text || text.length < 1) errors.text = "Announcement text is required";
  if (text.length > 500) errors.text = "Text must be 500 characters or fewer";
  if (!/^#[0-9A-Fa-f]{6}$/.test(backgroundColor))
    errors.background_color = "Invalid background color";
  if (!/^#[0-9A-Fa-f]{6}$/.test(textColor))
    errors.text_color = "Invalid text color";
  if (!errors.background_color && !errors.text_color) {
    const ratio = getContrastRatio(backgroundColor, textColor);
    if (ratio < 4.5) {
      errors.text_color = `Contrast ratio ${ratio.toFixed(1)}:1 is below WCAG AA minimum (4.5:1). Choose colors with more contrast.`;
    }
  }
  if (linkUrl && !/^https?:\/\/.+/.test(linkUrl))
    errors.link_url = "Link URL must start with http:// or https://";
  if (startDate && endDate && new Date(startDate) >= new Date(endDate))
    errors.end_date = "End date must be after start date";

  if (Object.keys(errors).length > 0) {
    return json({ errors }, { status: 400 });
  }

  const { error } = await supabase
    .from("announcement_bars")
    .update({
      title,
      text,
      background_color: backgroundColor,
      text_color: textColor,
      link_url: linkUrl,
      link_text: linkText,
      is_active: isActive,
      start_date: startDate,
      end_date: endDate,
      position,
      is_sticky: isSticky,
      updated_at: new Date().toISOString(),
    })
    .eq("id", barId)
    .eq("shop_domain", shopDomain); // Multi-tenant isolation

  if (error) {
    console.error("[bars.$id] Update error:", error);
    return json(
      { errors: { _form: "Failed to update bar. Please try again." } },
      { status: 500 }
    );
  }

  invalidateShopCache(shopDomain);

  return json({ success: true });
}

export default function EditBar() {
  const { bar, status, shopDomain } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  // Optimistic UI: use local state initialized from server data
  const [title, setTitle] = useState(bar.title);
  const [text, setText] = useState(bar.text);
  const [backgroundColor, setBackgroundColor] = useState(bar.background_color);
  const [textColor, setTextColor] = useState(bar.text_color);
  const [linkUrl, setLinkUrl] = useState(bar.link_url || "");
  const [linkText, setLinkText] = useState(bar.link_text || "");
  const [isActive, setIsActive] = useState(bar.is_active);
  const [startDate, setStartDate] = useState(bar.start_date || "");
  const [endDate, setEndDate] = useState(bar.end_date || "");
  const [position, setPosition] = useState(bar.position);
  const [isSticky, setIsSticky] = useState(bar.is_sticky);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const contrastWarning = (() => {
    if (!/^#[0-9A-Fa-f]{6}$/.test(backgroundColor) || !/^#[0-9A-Fa-f]{6}$/.test(textColor)) return null;
    const r1 = parseInt(backgroundColor.slice(1, 3), 16) / 255;
    const g1 = parseInt(backgroundColor.slice(3, 5), 16) / 255;
    const b1 = parseInt(backgroundColor.slice(5, 7), 16) / 255;
    const r2 = parseInt(textColor.slice(1, 3), 16) / 255;
    const g2 = parseInt(textColor.slice(3, 5), 16) / 255;
    const b2 = parseInt(textColor.slice(5, 7), 16) / 255;
    const toL = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const l1 = 0.2126 * toL(r1) + 0.7152 * toL(g1) + 0.0722 * toL(b1);
    const l2 = 0.2126 * toL(r2) + 0.7152 * toL(g2) + 0.0722 * toL(b2);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return ratio < 4.5 ? `Contrast ratio ${ratio.toFixed(1)}:1 — below WCAG AA minimum (4.5:1)` : null;
  })();

  const handleSubmit = useCallback(() => {
    const formData = new FormData();
    formData.set("intent", "update");
    formData.set("title", title);
    formData.set("text", text);
    formData.set("background_color", backgroundColor);
    formData.set("text_color", textColor);
    formData.set("link_url", linkUrl);
    formData.set("link_text", linkText);
    formData.set("is_active", String(isActive));
    formData.set("start_date", startDate);
    formData.set("end_date", endDate);
    formData.set("position", position);
    formData.set("is_sticky", String(isSticky));
    submit(formData, { method: "post" });
  }, [title, text, backgroundColor, textColor, linkUrl, linkText, isActive, startDate, endDate, position, isSticky, submit]);

  const handleDelete = useCallback(() => {
    const formData = new FormData();
    formData.set("intent", "delete");
    submit(formData, { method: "post" });
  }, [submit]);

  const errors =
    (actionData as { errors?: Record<string, string> })?.errors || {};
  const success = (actionData as { success?: boolean })?.success;

  return (
    <Page
      title={bar.title}
      backAction={{ content: "Bars", url: `/app/bars?shop=${shopDomain}` }}
      titleMetadata={<BarStatusBadge status={status} />}
      secondaryActions={[
        {
          content: "Delete",
          destructive: true,
          onAction: () => setShowDeleteModal(true),
        },
      ]}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {errors._form && (
              <Banner tone="critical">
                <p>{errors._form}</p>
              </Banner>
            )}
            {success && (
              <Banner tone="success" onDismiss={() => {}}>
                <p>Bar updated successfully.</p>
              </Banner>
            )}
            <Card>
              <BlockStack gap="400">
                <FormLayout>
                  <TextField
                    label="Title"
                    value={title}
                    onChange={setTitle}
                    error={errors.title}
                    autoComplete="off"
                    maxLength={200}
                    showCharacterCount
                  />
                  <TextField
                    label="Announcement text"
                    value={text}
                    onChange={setText}
                    error={errors.text}
                    multiline={2}
                    autoComplete="off"
                    maxLength={500}
                    showCharacterCount
                  />
                  <InlineStack gap="400">
                    <TextField
                      label="Background color"
                      value={backgroundColor}
                      onChange={setBackgroundColor}
                      error={errors.background_color}
                      autoComplete="off"
                      prefix={
                        <div
                          style={{
                            width: 20,
                            height: 20,
                            backgroundColor,
                            borderRadius: 4,
                            border: "1px solid #ccc",
                          }}
                        />
                      }
                    />
                    <TextField
                      label="Text color"
                      value={textColor}
                      onChange={setTextColor}
                      error={errors.text_color}
                      autoComplete="off"
                      prefix={
                        <div
                          style={{
                            width: 20,
                            height: 20,
                            backgroundColor: textColor,
                            borderRadius: 4,
                            border: "1px solid #ccc",
                          }}
                        />
                      }
                    />
                  </InlineStack>
                  {contrastWarning && (
                    <Banner tone="warning">
                      <p>{contrastWarning}</p>
                    </Banner>
                  )}
                  <TextField
                    label="Link URL"
                    value={linkUrl}
                    onChange={setLinkUrl}
                    error={errors.link_url}
                    type="url"
                    autoComplete="off"
                  />
                  <TextField
                    label="Link text"
                    value={linkText}
                    onChange={setLinkText}
                    autoComplete="off"
                  />
                  <Select
                    label="Position"
                    options={[
                      { label: "Top", value: "top" },
                      { label: "Bottom", value: "bottom" },
                    ]}
                    value={position}
                    onChange={setPosition}
                  />
                  <Checkbox
                    label="Sticky"
                    checked={isSticky}
                    onChange={setIsSticky}
                  />
                </FormLayout>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="400">
                <Text variant="headingSm" as="h3">
                  Schedule
                </Text>
                <FormLayout>
                  <FormLayout.Group>
                    <TextField
                      label="Start date"
                      value={startDate}
                      onChange={setStartDate}
                      type="datetime-local"
                      autoComplete="off"
                    />
                    <TextField
                      label="End date"
                      value={endDate}
                      onChange={setEndDate}
                      error={errors.end_date}
                      type="datetime-local"
                      autoComplete="off"
                    />
                  </FormLayout.Group>
                  <Checkbox
                    label="Active"
                    checked={isActive}
                    onChange={setIsActive}
                  />
                </FormLayout>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="400">
              <Text variant="headingSm" as="h3">
                Preview
              </Text>
              <BarPreview
                text={text || "Your announcement text here"}
                backgroundColor={backgroundColor}
                textColor={textColor}
                linkUrl={linkUrl}
                linkText={linkText}
                position={position}
              />
            </BlockStack>
          </Card>
          <div style={{ marginTop: 16 }}>
            <Button
              variant="primary"
              onClick={handleSubmit}
              loading={isSubmitting}
              fullWidth
            >
              Save changes
            </Button>
          </div>
        </Layout.Section>
      </Layout>
      <Modal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete announcement bar?"
        primaryAction={{
          content: "Delete",
          destructive: true,
          onAction: handleDelete,
        }}
        secondaryActions={[
          { content: "Cancel", onAction: () => setShowDeleteModal(false) },
        ]}
      >
        <Modal.Section>
          <Text as="p">
            This will permanently delete &quot;{bar.title}&quot;. This action
            cannot be undone.
          </Text>
        </Modal.Section>
      </Modal>
    </Page>
  );
}
