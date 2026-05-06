import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useActionData, useSubmit, useNavigation } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  FormLayout,
  TextField,
  Button,
  Banner,
  BlockStack,
  Text,
  Checkbox,
} from "@shopify/polaris";
import { useState, useCallback } from "react";
import { getSupabaseClient } from "~/utils/supabase.server";
import { getShopFromRequest } from "~/middleware/auth.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const shopDomain = getShopFromRequest(request);
  const supabase = getSupabaseClient();

  const { data: shop } = await supabase
    .from("shops")
    .select("settings")
    .eq("shop_domain", shopDomain)
    .single();

  const settings = (shop?.settings as Record<string, unknown>) || {};

  return json({
    shopDomain,
    settings: {
      defaultBackgroundColor:
        (settings.default_background_color as string) || "#1A1A2E",
      defaultTextColor: (settings.default_text_color as string) || "#FFFFFF",
      maxActiveBars: (settings.max_active_bars as number) || 3,
      scriptEnabled: settings.script_enabled !== false,
    },
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const shopDomain = getShopFromRequest(request);
  const formData = await request.formData();

  const defaultBackgroundColor = String(
    formData.get("default_background_color") || "#1A1A2E"
  );
  const defaultTextColor = String(
    formData.get("default_text_color") || "#FFFFFF"
  );
  const maxActiveBars = Math.min(
    Math.max(parseInt(String(formData.get("max_active_bars") || "3"), 10), 1),
    10
  );
  const scriptEnabled = formData.get("script_enabled") === "true";

  // Validate colors
  if (!/^#[0-9A-Fa-f]{6}$/.test(defaultBackgroundColor)) {
    return json({ error: "Invalid background color" }, { status: 400 });
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(defaultTextColor)) {
    return json({ error: "Invalid text color" }, { status: 400 });
  }

  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("shops")
    .update({
      settings: {
        default_background_color: defaultBackgroundColor,
        default_text_color: defaultTextColor,
        max_active_bars: maxActiveBars,
        script_enabled: scriptEnabled,
      },
    })
    .eq("shop_domain", shopDomain);

  if (error) {
    console.error("[settings] Update error:", error);
    return json({ error: "Failed to save settings" }, { status: 500 });
  }

  return json({ success: true });
}

export default function Settings() {
  const { shopDomain, settings } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  const [bgColor, setBgColor] = useState(settings.defaultBackgroundColor);
  const [textColor, setTextColor] = useState(settings.defaultTextColor);
  const [maxBars, setMaxBars] = useState(String(settings.maxActiveBars));
  const [scriptEnabled, setScriptEnabled] = useState(settings.scriptEnabled);

  const handleSubmit = useCallback(() => {
    const formData = new FormData();
    formData.set("default_background_color", bgColor);
    formData.set("default_text_color", textColor);
    formData.set("max_active_bars", maxBars);
    formData.set("script_enabled", String(scriptEnabled));
    submit(formData, { method: "post" });
  }, [bgColor, textColor, maxBars, scriptEnabled, submit]);

  const error = (actionData as { error?: string })?.error;
  const success = (actionData as { success?: boolean })?.success;

  return (
    <Page title="Settings">
      <Layout>
        <Layout.AnnotatedSection
          title="Default colors"
          description="Set default colors for new announcement bars"
        >
          <Card>
            <BlockStack gap="400">
              {error && (
                <Banner tone="critical">
                  <p>{error}</p>
                </Banner>
              )}
              {success && (
                <Banner tone="success" onDismiss={() => {}}>
                  <p>Settings saved.</p>
                </Banner>
              )}
              <FormLayout>
                <TextField
                  label="Default background color"
                  value={bgColor}
                  onChange={setBgColor}
                  autoComplete="off"
                  prefix={
                    <div
                      style={{
                        width: 20,
                        height: 20,
                        backgroundColor: bgColor,
                        borderRadius: 4,
                        border: "1px solid #ccc",
                      }}
                    />
                  }
                />
                <TextField
                  label="Default text color"
                  value={textColor}
                  onChange={setTextColor}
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
              </FormLayout>
            </BlockStack>
          </Card>
        </Layout.AnnotatedSection>

        <Layout.AnnotatedSection
          title="Display settings"
          description="Control how announcement bars behave on your storefront"
        >
          <Card>
            <BlockStack gap="400">
              <FormLayout>
                <TextField
                  label="Maximum active bars"
                  value={maxBars}
                  onChange={setMaxBars}
                  type="number"
                  min={1}
                  max={10}
                  autoComplete="off"
                  helpText="Maximum number of bars that can be active at the same time (1-10)"
                />
                <Checkbox
                  label="Enable storefront script"
                  checked={scriptEnabled}
                  onChange={setScriptEnabled}
                  helpText="When disabled, no bars will appear on your storefront"
                />
              </FormLayout>
            </BlockStack>
          </Card>
        </Layout.AnnotatedSection>

        <Layout.Section>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button variant="primary" onClick={handleSubmit} loading={isSubmitting}>
              Save settings
            </Button>
          </div>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
