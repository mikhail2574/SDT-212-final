import posthog from "posthog-js";

const POSTHOG_KEY = "phc_TEST_KEY_REPLACE_ME";

if (POSTHOG_KEY && !POSTHOG_KEY.includes("TEST_KEY_REPLACE_ME")) {
  posthog.init(POSTHOG_KEY, {
    api_host: "https://us.i.posthog.com",
    persistence: "localStorage",
    autocapture: false,
    capture_pageview: false
  });
} else {
  console.info("[SocraticCoach] PostHog disabled (no real key provided)");
}

export const trackEvent = (event: string, properties: Record<string, unknown> = {}) => {
  try {
    if (POSTHOG_KEY && !POSTHOG_KEY.includes("TEST_KEY_REPLACE_ME")) {
      posthog.capture(event, properties);
    }
  } catch (e) {
    console.warn("PostHog track failed", e);
  }
};
