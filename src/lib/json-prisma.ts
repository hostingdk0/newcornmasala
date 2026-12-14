import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { DEFAULT_POLICIES } from "@/lib/legal-defaults";
import { supabaseAdmin } from "@/lib/supabase";

type Row = Record<string, unknown>;
type TableName =
  | "adminUsers"
  | "customers"
  | "categories"
  | "appSequences"
  | "shortIdLedgers"
  | "videos"
  | "videoRelations"
  | "videoAssets"
  | "orders"
  | "payments"
  | "purchaseEntitlements"
  | "videoAnalytics"
  | "websiteSettings"
  | "contentReports"
  | "auditLogs"
  | "visitorEvents";

type Store = Record<TableName, Row[]>;

const STATE_BUCKET = "app-data";
const STATE_KEY = "state.json";

const MODEL_TABLE: Record<string, TableName> = {
  adminUser: "adminUsers",
  customer: "customers",
  category: "categories",
  appSequence: "appSequences",
  shortIdLedger: "shortIdLedgers",
  video: "videos",
  videoRelation: "videoRelations",
  videoAsset: "videoAssets",
  order: "orders",
  payment: "payments",
  purchaseEntitlement: "purchaseEntitlements",
  videoAnalytics: "videoAnalytics",
  websiteSettings: "websiteSettings",
  contentReport: "contentReports",
  auditLog: "auditLogs",
  visitorEvent: "visitorEvents",
};

const RELATIONS: Record<
  string,
  Record<string, { table: TableName; fk?: string; local?: string; many?: boolean }>
> = {
  video: {
    assets: { table: "videoAssets", fk: "videoId", many: true },
    category: { table: "categories", local: "categoryId", many: false },
    entitlements: { table: "purchaseEntitlements", fk: "videoId", many: true },
    analytics: { table: "videoAnalytics", fk: "videoId", many: true },
    orders: { table: "orders", fk: "videoId", many: true },
    relatedFrom: { table: "videoRelations", fk: "fromId", many: true },
    relatedTo: { table: "videoRelations", fk: "toId", many: true },
  },
  videoRelation: {
    from: { table: "videos", local: "fromId" },
    to: { table: "videos", local: "toId" },
  },
  videoAsset: {
    video: { table: "videos", local: "videoId" },
  },
  order: {
    customer: { table: "customers", local: "customerId" },
    video: { table: "videos", local: "videoId" },
    payment: { table: "payments", fk: "orderId" },
    entitlement: { table: "purchaseEntitlements", fk: "orderId" },
  },
  payment: {
    order: { table: "orders", local: "orderId" },
  },
  purchaseEntitlement: {
    customer: { table: "customers", local: "customerId" },
    video: { table: "videos", local: "videoId" },
    order: { table: "orders", local: "orderId" },
  },
  videoAnalytics: {
    video: { table: "videos", local: "videoId" },
  },
  auditLog: {
    admin: { table: "adminUsers", local: "adminId" },
  },
  customer: {
    orders: { table: "orders", fk: "customerId", many: true },
    entitlements: { table: "purchaseEntitlements", fk: "customerId", many: true },
  },
  category: {
    videos: { table: "videos", fk: "categoryId", many: true },
  },
};

const CASCADES: Partial<Record<TableName, { table: TableName; fk: string }[]>> = {
  videos: [
    { table: "videoAssets", fk: "videoId" },
    { table: "videoRelations", fk: "fromId" },
    { table: "videoRelations", fk: "toId" },
    { table: "videoAnalytics", fk: "videoId" },
    { table: "orders", fk: "videoId" },
    { table: "purchaseEntitlements", fk: "videoId" },
  ],
};

function nowIso() {
  return new Date().toISOString();
}

function normalizeLegacyRows(store: Store) {
  for (const row of store.customers) {
    if (!row.username) {
      const email = String(row.email || "user");
      const prefix = email.includes("@") ? email.split("@")[0] : email;
      row.username = `${prefix}-${String(row.id || "user").slice(0, 6)}`;
    }
    if (!row.passwordHash) {
      row.passwordHash = "$2a$12$invalidplaceholderhashinvalidplaceholderhashinv";
    }
  }
  for (const row of store.videos) {
    if (row.showRelated === undefined) row.showRelated = true;
    if (row.width === undefined) row.width = 0;
    if (row.height === undefined) row.height = 0;
    if (row.processingStage === undefined) row.processingStage = "";
    if (row.processingLog === undefined) row.processingLog = "";
  }
  for (const row of store.categories) {
    if (row.sortOrder === undefined) row.sortOrder = 0;
    if (row.active === undefined) row.active = true;
  }
  for (const row of store.videoAssets) {
    if (row.atSec === undefined) row.atSec = null;
  }
}

function emptyStore(): Store {
  const createdAt = nowIso();
  return {
    adminUsers: [],
    customers: [],
    categories: [],
    appSequences: [{ name: "video_public_id", value: 1000 }],
    shortIdLedgers: [],
    videos: [],
    videoRelations: [],
    videoAssets: [],
    orders: [],
    payments: [],
    purchaseEntitlements: [],
    videoAnalytics: [],
    websiteSettings: [
      {
        id: "default",
        websiteName: "MasalaCorn",
        logoPath: null,
        faviconPath: null,
        accentColor: "#FF7A00",
        defaultPricePaise: 900,
        defaultPreviewDuration: 5,
        supportEmail: "support@masalacorn.com",
        homepageMode: "catalogue",
        showRelatedVideos: true,
        downloadsEnabled: true,
        maintenanceMode: false,
        legalNotice: "",
        privacyPolicy: DEFAULT_POLICIES.privacyPolicy,
        terms: DEFAULT_POLICIES.terms,
        refundPolicy: DEFAULT_POLICIES.refundPolicy,
        indexingEnabled: true,
        ageRestrictionEnabled: true,
        ageRestrictionLabel: "18+",
        paymentProvider: "sandbox",
        updatedAt: createdAt,
      },
    ],
    contentReports: [],
    auditLogs: [],
    visitorEvents: [],
  };
}

function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive);
  if (!value || typeof value !== "object") return value;
  const out: Row = {};
  for (const [key, item] of Object.entries(value as Row)) {
    if (
      typeof item === "string" &&
      (key.endsWith("At") || key === "recoveryTokenExpires") &&
      /^\d{4}-\d{2}-\d{2}/.test(item)
    ) {
      out[key] = new Date(item);
    } else {
      out[key] = revive(item) as never;
    }
  }
  return out;
}

function serialize(store: Store) {
  return JSON.stringify(store);
}

let queue: Promise<unknown> = Promise.resolve();
let cached: Store | null = null;

function locked<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function loadStore(): Promise<Store> {
  if (cached) return cached;
  const { data, error } = await supabaseAdmin().storage.from(STATE_BUCKET).download(STATE_KEY);
  if (error || !data) {
    cached = emptyStore();
    return cached;
  }
  try {
    const parsed = JSON.parse(await data.text()) as Store;
    const base = emptyStore();
    for (const key of Object.keys(base) as TableName[]) {
      base[key] = Array.isArray(parsed[key]) ? parsed[key] : base[key];
    }
    cached = revive(base) as Store;
    normalizeLegacyRows(cached);
    return cached;
  } catch {
    cached = emptyStore();
    return cached;
  }
}

async function saveStore(store: Store) {
  cached = store;
  const { error } = await supabaseAdmin()
    .storage.from(STATE_BUCKET)
    .upload(STATE_KEY, serialize(store), {
      contentType: "application/json",
      upsert: true,
    });
  if (error) throw new Error(error.message);
}

function matchesWhere(row: Row, where: unknown, store: Store, model?: string): boolean {
  if (!where || typeof where !== "object") return true;
  const w = where as Row;
  if (Array.isArray(w.OR)) return w.OR.some((part) => matchesWhere(row, part, store, model));
  if (Array.isArray(w.AND)) return w.AND.every((part) => matchesWhere(row, part, store, model));
  if (w.NOT) return !matchesWhere(row, w.NOT, store, model);

  for (const [key, raw] of Object.entries(w)) {
    if (key === "OR" || key === "AND" || key === "NOT") continue;
    if (raw === undefined) continue;

    const rel = model ? RELATIONS[model]?.[key] : undefined;
    if (rel && raw && typeof raw === "object") {
      const related = rel.many
        ? store[rel.table].filter((item) => item[rel.fk || "id"] === row.id)
        : store[rel.table].find((item) => item.id === row[rel.local || "id"]);
      if (rel.many) {
        if (!(related as Row[]).some((item) => matchesWhere(item, raw, store))) return false;
      } else if (!related || !matchesWhere(related as Row, raw, store)) {
        return false;
      }
      continue;
    }

    const value = row[key];
    if (raw && typeof raw === "object" && !Array.isArray(raw) && !(raw instanceof Date)) {
      const cond = raw as Row;
      if ("contains" in cond) {
        const hay = String(value ?? "").toLowerCase();
        const needle = String(cond.contains ?? "").toLowerCase();
        if (!hay.includes(needle)) return false;
        continue;
      }
      if ("in" in cond) {
        if (!(cond.in as unknown[]).includes(value)) return false;
        continue;
      }
      if ("notIn" in cond) {
        if ((cond.notIn as unknown[]).includes(value)) return false;
        continue;
      }
      if ("not" in cond) {
        if (value === cond.not) return false;
        continue;
      }
      if ("gte" in cond || "lte" in cond || "gt" in cond || "lt" in cond) {
        const t = value instanceof Date ? value.getTime() : Number(value);
        if (cond.gte != null && t < toTime(cond.gte)) return false;
        if (cond.lte != null && t > toTime(cond.lte)) return false;
        if (cond.gt != null && t <= toTime(cond.gt)) return false;
        if (cond.lt != null && t >= toTime(cond.lt)) return false;
        continue;
      }
      if (key.includes("_")) {
        if (!Object.entries(cond).every(([k, v]) => row[k] === v)) return false;
        continue;
      }
    }
    if (value instanceof Date && (raw instanceof Date || typeof raw === "string")) {
      if (value.getTime() !== toTime(raw)) return false;
      continue;
    }
    if (value !== raw) return false;
  }
  return true;
}

function toTime(value: unknown) {
  if (value instanceof Date) return value.getTime();
  return new Date(String(value)).getTime();
}

function sortRows(rows: Row[], orderBy: unknown) {
  if (!orderBy) return rows;
  const orders = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const order of orders as Row[]) {
      const [key, dir] = Object.entries(order)[0] || [];
      if (!key) continue;
      const av = a[key];
      const bv = b[key];
      const an = av instanceof Date ? av.getTime() : (av as number);
      const bn = bv instanceof Date ? bv.getTime() : (bv as number);
      if (an < bn) return dir === "desc" ? 1 : -1;
      if (an > bn) return dir === "desc" ? -1 : 1;
    }
    return 0;
  });
}

function includeRow(row: Row, include: unknown, store: Store, model: string, depth = 0): Row {
  if (!include || depth > 4) return { ...row };
  const out = { ...row };
  if (include === true) return out;
  for (const [key, spec] of Object.entries(include as Row)) {
    if (key === "_count" && spec && typeof spec === "object") {
      const select = ((spec as Row).select || spec) as Row;
      const counts: Row = {};
      for (const [relName, on] of Object.entries(select)) {
        if (!on) continue;
        const rel = RELATIONS[model]?.[relName];
        if (!rel) continue;
        counts[relName] = store[rel.table].filter((item) => item[rel.fk || "id"] === row.id).length;
      }
      out._count = counts;
      continue;
    }
    const rel = RELATIONS[model]?.[key];
    if (!rel) continue;
    const nestedInclude = spec && typeof spec === "object" && "include" in (spec as Row) ? (spec as Row).include : spec === true ? false : spec;
    if (rel.many) {
      out[key] = store[rel.table]
        .filter((item) => item[rel.fk || "id"] === row.id)
        .map((item) =>
          nestedInclude
            ? includeRow(item, nestedInclude, store, tableToModel(rel.table), depth + 1)
            : { ...item },
        );
    } else if (rel.local) {
      const related = store[rel.table].find((item) => item.id === row[rel.local!]) || null;
      out[key] = related
        ? nestedInclude
          ? includeRow(related, nestedInclude, store, tableToModel(rel.table), depth + 1)
          : { ...related }
        : null;
    } else {
      const related = store[rel.table].find((item) => item[rel.fk || "id"] === row.id) || null;
      out[key] = related
        ? nestedInclude
          ? includeRow(related, nestedInclude, store, tableToModel(rel.table), depth + 1)
          : { ...related }
        : null;
    }
  }
  return out;
}

function tableToModel(table: TableName) {
  return (Object.entries(MODEL_TABLE).find(([, t]) => t === table)?.[0] || "") as string;
}

function applyCreateNested(store: Store, model: string, parentId: string, data: Row) {
  const rels = RELATIONS[model] || {};
  for (const [key, spec] of Object.entries(data)) {
    const rel = rels[key];
    if (!rel || !spec || typeof spec !== "object") continue;
    const create = (spec as Row).create;
    if (!create) continue;
    const items = Array.isArray(create) ? create : [create];
    for (const item of items) {
      createRow(store, tableToModel(rel.table), {
        ...(item as Row),
        [rel.fk || "id"]: parentId,
      });
    }
  }
}

function stripRelations(model: string, data: Row) {
  const rels = RELATIONS[model] || {};
  const out: Row = {};
  for (const [key, value] of Object.entries(data)) {
    if (rels[key]) continue;
    out[key] = value;
  }
  return out;
}

function createRow(store: Store, model: string, data: Row) {
  const table = MODEL_TABLE[model];
  const id = (data.id as string) || (model === "appSequence" || model === "shortIdLedger" ? undefined : randomUUID());
  const row: Row = {
    ...stripRelations(model, data),
    ...(id ? { id } : {}),
    createdAt: data.createdAt || new Date(),
    updatedAt: data.updatedAt || new Date(),
  };
  if (model === "shortIdLedger") {
    delete row.id;
    row.createdAt = data.createdAt || new Date();
  }
  if (model === "appSequence") {
    store[table].push({ name: data.name, value: data.value });
    return store[table][store[table].length - 1];
  }
  store[table].push(row);
  if (id) applyCreateNested(store, model, id, data);
  return row;
}

function updateRow(store: Store, model: string, where: unknown, data: Row) {
  const table = MODEL_TABLE[model];
  const row = store[table].find((item) => matchesWhere(item, where, store, model));
  if (!row) throw new Error(`${model} not found`);
  Object.assign(row, stripRelations(model, data), { updatedAt: new Date() });
  return row;
}

function delegate(model: string, storeRef?: { current: Store }) {
  const run = async <T,>(write: boolean, fn: (store: Store) => T | Promise<T>) => {
    if (storeRef) return fn(storeRef.current);
    return locked(async () => {
      const store = await loadStore();
      const result = await fn(store);
      if (write) await saveStore(store);
      return result;
    });
  };

  return {
    async findMany(args: { where?: unknown; include?: unknown; orderBy?: unknown; take?: number; skip?: number } = {}) {
      return run(false, (store) => {
        let rows = store[MODEL_TABLE[model]].filter((row) => matchesWhere(row, args.where, store, model));
        rows = sortRows(rows, args.orderBy);
        if (args.skip) rows = rows.slice(args.skip);
        if (args.take != null) rows = rows.slice(0, args.take);
        return rows.map((row) => includeRow(row, args.include, store, model));
      });
    },
    async findFirst(args: { where?: unknown; include?: unknown; orderBy?: unknown } = {}) {
      const rows = await this.findMany({ ...args, take: 1 });
      return rows[0] || null;
    },
    async findUnique(args: { where: unknown; include?: unknown }) {
      return run(false, (store) => {
        const row = store[MODEL_TABLE[model]].find((item) => matchesWhere(item, args.where, store, model));
        return row ? includeRow(row, args.include, store, model) : null;
      });
    },
    async create(args: { data: Row; include?: unknown }) {
      return run(true, (store) => {
        const row = createRow(store, model, args.data);
        return includeRow(row, args.include, store, model);
      });
    },
    async update(args: { where: unknown; data: Row; include?: unknown }) {
      return run(true, (store) => {
        const row = updateRow(store, model, args.where, args.data);
        return includeRow(row, args.include, store, model);
      });
    },
    async upsert(args: { where: unknown; create: Row; update: Row; include?: unknown }) {
      return run(true, (store) => {
        const existing = store[MODEL_TABLE[model]].find((item) => matchesWhere(item, args.where, store, model));
        const row = existing
          ? updateRow(store, model, args.where, args.update)
          : createRow(store, model, args.create);
        return includeRow(row, args.include, store, model);
      });
    },
    async delete(args: { where: unknown }) {
      return run(true, (store) => {
        const table = MODEL_TABLE[model];
        const index = store[table].findIndex((item) => matchesWhere(item, args.where, store, model));
        if (index < 0) throw new Error(`${model} not found`);
        const [row] = store[table].splice(index, 1);
        for (const cascade of CASCADES[table] || []) {
          store[cascade.table] = store[cascade.table].filter((item) => item[cascade.fk] !== row.id);
        }
        return row;
      });
    },
    async deleteMany(args: { where?: unknown } = {}) {
      return run(true, (store) => {
        const table = MODEL_TABLE[model];
        const before = store[table].length;
        store[table] = store[table].filter((item) => !matchesWhere(item, args.where, store, model));
        return { count: before - store[table].length };
      });
    },
    async count(args: { where?: unknown } = {}) {
      return run(false, (store) =>
        store[MODEL_TABLE[model]].filter((row) => matchesWhere(row, args.where, store, model)).length,
      );
    },
    async aggregate(args: { _sum?: Row; where?: unknown } = {}) {
      return run(false, (store) => {
        const rows = store[MODEL_TABLE[model]].filter((row) => matchesWhere(row, args.where, store, model));
        const sums: Row = {};
        for (const key of Object.keys(args._sum || {})) {
          sums[key] = rows.reduce((acc, row) => acc + Number(row[key] || 0), 0);
        }
        return { _sum: sums };
      });
    },
    async groupBy(args: {
      by: string[];
      where?: unknown;
      _count?: Row | true;
      orderBy?: unknown;
      take?: number;
    }) {
      return run(false, (store) => {
        const rows = store[MODEL_TABLE[model]].filter((row) => matchesWhere(row, args.where, store, model));
        const groups = new Map<string, { key: Row; rows: Row[] }>();
        for (const row of rows) {
          const key: Row = {};
          for (const field of args.by) key[field] = row[field];
          const id = JSON.stringify(key);
          const group = groups.get(id) || { key, rows: [] };
          group.rows.push(row);
          groups.set(id, group);
        }
        let result = [...groups.values()].map((group) => {
          const out: Row = { ...group.key };
          if (args._count) {
            if (args._count === true) out._count = group.rows.length;
            else {
              const counts: Row = {};
              for (const field of Object.keys(args._count)) counts[field] = group.rows.length;
              out._count = counts;
            }
          }
          return out;
        });
        if (args.orderBy) {
          const order = Array.isArray(args.orderBy) ? args.orderBy[0] : args.orderBy;
          const countOrder = (order as Row)?._count as Row | undefined;
          if (countOrder) {
            const field = Object.keys(countOrder)[0];
            const dir = countOrder[field];
            result.sort((a, b) => {
              const av = Number((a._count as Row)?.[field] || 0);
              const bv = Number((b._count as Row)?.[field] || 0);
              return dir === "desc" ? bv - av : av - bv;
            });
          }
        }
        if (args.take != null) result = result.slice(0, args.take);
        return result;
      });
    },
  };
}

export function createJsonPrisma(): PrismaClient {
  const models = Object.keys(MODEL_TABLE);
  const client: Record<string, unknown> = {
    async $transaction<T>(fn: (tx: PrismaClient) => Promise<T>) {
      return locked(async () => {
        const store = await loadStore();
        const tx = makeClient({ current: store });
        const result = await fn(tx);
        await saveStore(store);
        return result;
      });
    },
  };

  function makeClient(storeRef?: { current: Store }) {
    const next: Record<string, unknown> = {
      $transaction: client.$transaction,
    };
    for (const model of models) {
      next[model] = delegate(model, storeRef);
    }
    return next as unknown as PrismaClient;
  }

  for (const model of models) {
    client[model] = delegate(model);
  }
  return client as unknown as PrismaClient;
}
