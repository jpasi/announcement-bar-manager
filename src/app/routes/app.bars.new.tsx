import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { useLoaderData, useActionData, useSubmit, useNavigation } from "@remix-run/react";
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
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import sanitizeHtml from "sanitize-html";
import { getSupabaseClient } from "~/utils/supabase.server";
import { getShopFromRequest } from "~/middleware/auth.server";
import { invalidateShopCache } from "~/utils/cache.server";
import { BarPreview } from "~/components/BarPreview";

export async function loader({ request }: LoaderFunctionArgs) {
  const shopDomain = getShopFromRequest(request);
  return json({ shopDomain });
}

/**
 * Create bar action with input validation + sanitization.
 * All text inputs are sanitized to prevent XSS.
 * Colors are validated as hex. URLs are validated.
 */
export async function action({ request }: ActionFunctionArgs) {
  const shopDomain = getShopFromRequest(request);
  const formData = await request.formData();

  // Extract and sanitize inputs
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

  // Validation
  const errors: Record<string, string> = {};

  if (!title || title.length < 1) {
    errors.title = "Title is required";
  }
  if (title.length > 200) {
    errors.title = "Title must be 200 characters or fewer";
  }
  if (!text || text.length < 1) {
    errors.text = "Announcement text is required";
  }
  if (text.length > 500) {
    errors.text = "Text must be 500 characters or fewer";
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(backgroundColor)) {
    errors.background_color = "Invalid background color (use hex format #RRGGBB)";
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(textColor)) {
    errors.text_color = "Invalid text color (use hex format #RRGGBB)";
  }
  if (linkUrl && !/^https?:\/\/.+/.test(linkUrl)) {
    errors.link_url = "Link URL must start with http:// or https://";
  }
  if (startDate && endDate && new Date(startDate) >= new Date(endDate)) {
    errors.end_date = "End date must be after start date";
  }
  if (!["top", "bottom"].includes(position)) {
    errors.position = "Position must be 'top' or 'bottom'";
  }

  if (Object.keys(errors).length > 0) {
    return json({ errors }, { status: 400 });
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("announcement_bars")
    .insert({
      shop_domain: shopDomain,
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
    })
    .select("id")
    .single();

  if (error) {
    console.error("[bars.new] Insert error:", error);
    return json(
      { errors: { _form: "Failed to create bar. Please try again." } },
      { status: 500 }
    );
  }

  // Invalidate storefront cache for this shop
  invalidateShopCache(shopDomain);

  return redirect(`/app/bars/${data.id}?shop=${shopDomain}`);
}

export default function NewBar() {
  const { shopDomain } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [backgroundColor, setBackgroundColor] = useState("#1A1A2E");
  const [textColor, setTextColor] = useState("#FFFFFF");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [position, setPosition] = useState("top");
  const [isSticky, setIsSticky] = useState(false);

  const handleSubmit = useCallback(() => {
    const formData = new FormData();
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

  const errors = (actionData as { errors?: Record<string, string> })?.errors || {};

  return (
    <Page
      title="Create Announcement Bar"
      backAction={{ content: "Bars", url: `/app/bars?shop=${shopDomain}` }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {errors._form && (
              <Banner tone="critical">
                <p>{errors._form}</p>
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
                    helpText="Internal name for this bar (not shown to customers)"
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
                      type="text"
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
                      type="text"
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
                  <TextField
                    label="Link URL"
                    value={linkUrl}
                    onChange={setLinkUrl}
                    error={errors.link_url}
                    type="url"
                    autoComplete="off"
                    placeholder="https://example.com/sale"
                  />
                  <TextField
                    label="Link text"
                    value={linkText}
                    onChange={setLinkText}
                    autoComplete="off"
                    placeholder="Shop now"
                  />
                  <InlineStack gap="400">
                    <Select
                      label="Position"
                      options={[
                        { label: "Top", value: "top" },
                        { label: "Bottom", value: "bottom" },
                      ]}
                      value={position}
                      onChange={setPosition}
                    />
                  </InlineStack>
                  <Checkbox
                    label="Sticky (stays visible on scroll)"
                    checked={isSticky}
                    onChange={setIsSticky}
                  />
                </FormLayout>
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="400">
                <Text variant="headingSm" as="h3">Schedule</Text>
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
                    helpText="When active and within schedule, this bar will be displayed on your storefront"
                  />
                </FormLayout>
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="400">
              <Text variant="headingSm" as="h3">Preview</Text>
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
              Create bar
            </Button>
          </div>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
