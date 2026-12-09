import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getHomepageBannerUrl, saveHomepageBannerUrl } from "./site-settings.server";

export const getHomepageBanner = createServerFn({ method: "GET" }).handler(async () =>
  getHomepageBannerUrl(),
);

export const saveHomepageBanner = createServerFn({ method: "POST" })
  .validator(z.object({ url: z.string().max(2048).nullable().optional().default(null) }))
  .handler(async ({ data }) => saveHomepageBannerUrl(data.url));
