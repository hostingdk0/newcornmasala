"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  videoCount: number;
};

export function CategoriesManager({ categories }: { categories: AdminCategory[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const sorted = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [categories],
  );

  async function createCategory() {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Enter a category name.");
      return;
    }
    setBusy(true);
    const res = await fetch("/api/admin/categories", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Could not create category.");
    } else {
      setName("");
      toast.success("Category created");
      router.refresh();
    }
    setBusy(false);
  }

  async function patch(id: string, body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch(`/api/admin/categories/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Update failed");
    } else {
      setEditingId(null);
      router.refresh();
    }
    setBusy(false);
  }

  async function remove(category: AdminCategory) {
    if (
      !confirm(
        category.videoCount
          ? `Delete “${category.name}”? ${category.videoCount} video(s) will become uncategorized.`
          : `Delete “${category.name}”?`,
      )
    ) {
      return;
    }
    setBusy(true);
    const res = await fetch(`/api/admin/categories/${category.id}`, { method: "DELETE" });
    if (!res.ok) toast.error("Delete failed");
    else {
      toast.success("Category deleted");
      router.refresh();
    }
    setBusy(false);
  }

  async function move(category: AdminCategory, direction: -1 | 1) {
    const index = sorted.findIndex((item) => item.id === category.id);
    const swap = sorted[index + direction];
    if (!swap) return;
    setBusy(true);
    await Promise.all([
      fetch(`/api/admin/categories/${category.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sortOrder: swap.sortOrder }),
      }),
      fetch(`/api/admin/categories/${swap.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sortOrder: category.sortOrder }),
      }),
    ]);
    router.refresh();
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <form
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          createCategory();
        }}
      >
        <div className="min-w-0 flex-1 space-y-2">
          <Label htmlFor="category-name">New category</Label>
          <Input
            id="category-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Category name"
            maxLength={80}
          />
        </div>
        <Button type="submit" disabled={busy} className="min-h-11">
          Create
        </Button>
      </form>

      <div className="space-y-3">
        {sorted.map((category, index) => (
          <article key={category.id} className="rounded-xl border border-border bg-card p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                {editingId === category.id ? (
                  <Input
                    value={editName}
                    onChange={(event) => setEditName(event.target.value)}
                    maxLength={80}
                  />
                ) : (
                  <>
                    <p className="truncate font-medium">{category.name}</p>
                    <p className="mt-0.5 text-xs text-[#A1A1AA]">
                      /{category.slug} · {category.videoCount} video
                      {category.videoCount === 1 ? "" : "s"} ·{" "}
                      {new Date(category.createdAt).toLocaleDateString("en-IN")}
                    </p>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Switch
                  checked={category.active}
                  disabled={busy}
                  onCheckedChange={(active) => patch(category.id, { active })}
                />
                <span className="text-xs text-[#A1A1AA]">{category.active ? "Active" : "Inactive"}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy || index === 0}
                  onClick={() => move(category, -1)}
                >
                  Up
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy || index === sorted.length - 1}
                  onClick={() => move(category, 1)}
                >
                  Down
                </Button>
                {editingId === category.id ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => patch(category.id, { name: editName })}
                  >
                    Save
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingId(category.id);
                      setEditName(category.name);
                    }}
                  >
                    <Pencil />
                    Edit
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => remove(category)}
                >
                  <Trash2 />
                  Delete
                </Button>
              </div>
            </div>
          </article>
        ))}
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">No categories yet. Create one to show homepage filters.</p>
        ) : null}
      </div>
    </div>
  );
}
