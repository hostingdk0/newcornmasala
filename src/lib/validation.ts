import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(8).max(200),
});

export const customerUsernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[a-zA-Z0-9_]+$/, "Use letters, numbers, or underscores only.");

export const customerRegisterSchema = z
  .object({
    username: customerUsernameSchema,
    password: z.string().min(8).max(200),
    confirmPassword: z.string().min(8).max(200),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const customerLoginSchema = z.object({
  username: customerUsernameSchema,
  password: z.string().min(1).max(200),
});

export const customerPasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    password: z.string().min(8).max(200),
    confirmPassword: z.string().min(8).max(200),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const customerRecoverSchema = z.object({
  username: customerUsernameSchema,
  code: z.string().trim().min(8).max(20),
});

export const videoFormSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().max(4000).optional().default(""),
  categoryId: z.string().optional().nullable(),
  priceRupees: z.coerce.number().min(1).max(100000),
  previewStartSec: z.coerce.number().min(0).max(36000).default(0),
  previewDurationSec: z.coerce.number().min(1).max(120).default(5),
  customPublicId: z.coerce.number().int().min(1000).optional().nullable(),
  allowDownload: z.coerce.boolean().default(true),
  showOnHomepage: z.coerce.boolean().default(true),
  featured: z.coerce.boolean().default(false),
  status: z.enum(["DRAFT", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"]).default("DRAFT"),
  rightsConfirmed: z.coerce.boolean(),
  generatePreview: z.coerce.boolean().default(true),
  generateThumbnail: z.coerce.boolean().default(true),
  showRelated: z.coerce.boolean().default(true),
  relatedVideoIds: z.array(z.string()).optional().default([]),
});

export const settingsSchema = z.object({
  websiteName: z.string().min(2).max(80),
  accentColor: z.string().regex(/^#([0-9a-fA-F]{6})$/),
  defaultPricePaise: z.coerce.number().int().min(100).max(10_000_000),
  defaultPreviewDuration: z.coerce.number().int().min(1).max(120),
  supportEmail: z.string().email(),
  homepageMode: z.enum(["catalogue", "landing"]),
  showRelatedVideos: z.coerce.boolean(),
  downloadsEnabled: z.coerce.boolean(),
  maintenanceMode: z.coerce.boolean(),
  indexingEnabled: z.coerce.boolean(),
  ageRestrictionEnabled: z.coerce.boolean(),
  ageRestrictionLabel: z.string().min(1).max(20),
  legalNotice: z.string().max(4000).optional().default(""),
  privacyPolicy: z.string().min(20),
  terms: z.string().min(20),
  refundPolicy: z.string().min(20),
});

export const reportSchema = z.object({
  publicId: z.coerce.number().int().optional().nullable(),
  email: z.string().email(),
  reason: z.enum([
    "copyright",
    "privacy",
    "illegal",
    "age-inappropriate",
    "other",
  ]),
  details: z.string().min(10).max(4000),
});

export const checkoutSchema = z.object({
  publicId: z.coerce.number().int().min(1000),
  email: z.string().email().optional(),
});

export const recoverSchema = z.object({
  email: z.string().email(),
});

export const recoverConfirmSchema = z.object({
  email: z.string().email(),
  token: z.string().min(16),
});

export const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
]);

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
  "image/webp",
]);
