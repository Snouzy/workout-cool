"use client";

import { createI18nClient } from "next-international/client";

import en from "./en";

import type { TypedLocales } from "./types";

// NOTE: Also update middleware.ts to support locale
export const languages = ["en", "fr", "es", "zh-CN", "ru", "pt"];

const clientLocales = {
    en: async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return import("./en");
    },
    fr: async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return import("./fr");
    },
    es: async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return import("./es");
    },
    "zh-CN": async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return import("./zh-CN");
    },
    ru: async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return import("./ru");
    },
    pt: async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return import("./pt");
    },
};

// TypedLocales hands next-international a pre-flattened locale type: see locales/types.ts.
export const { useI18n, useScopedI18n, I18nProviderClient, useChangeLocale, defineLocale, useCurrentLocale } = createI18nClient<
  typeof clientLocales,
  TypedLocales
>(clientLocales, {
    // Uncomment to set base path
    // basePath: '/base',
    // Uncomment to use custom segment name
    // segmentName: 'locale',
    // Missing keys in other locales fall back to English instead of rendering the raw key path.
    fallbackLocale: en,
});

export type TFunction = Awaited<ReturnType<typeof useI18n>>;