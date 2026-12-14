"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink } from "lucide-react";
import { ThumbImage } from "@/components/media/thumb-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInrFromPaise } from "@/lib/utils";
import { processingLabel } from "@/lib/processing-label";
import { toast } from "sonner";

export type AdminVideoRow = {
  id: string;
  publicId: number;
  title: string;
  pricePaise: number;
  previewDurationSec: number;
  status: string;
  processingStatus: string;
  processingStage?: string | null;
  processingProgress: number;
  createdAt: string;
  thumbnailUrl?: string | null;
  views: number;
  purchases: number;
  revenuePaise: number;
};

function openPublic(publicId: number) {
  window.open(`/${publicId}`, "_blank", "noopener,noreferrer");
}

export function VideoTable({ videos }: { videos: AdminVideoRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkConfirm, setBulkConfirm] = useState("");

  async function act(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    const res = await fetch(`/api/admin/videos/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) toast.error("Action failed");
    else router.refresh();
    setBusyId(null);
  }

  async function remove(id: string, publicId: number) {
    if (!confirm(`Delete video ${publicId}? The numeric ID will never be reused.`)) return;
    setBusyId(id);
    const res = await fetch(`/api/admin/videos/${id}`, { method: "DELETE" });
    if (!res.ok) toast.error("Delete failed");
    else router.refresh();
    setBusyId(null);
  }

  function Actions({ v }: { v: AdminVideoRow }) {
    return (
      <div className="flex flex-wrap gap-1">
        <Button size="sm" asChild>
          <Link href={`/admin/videos/${v.id}`}>Edit</Link>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            navigator.clipboard.writeText(`${window.location.origin}/${v.publicId}`);
            toast.success("Link copied");
          }}
        >
          <Copy />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => openPublic(v.publicId)}>
          <ExternalLink />
        </Button>
        {v.processingStatus === "FAILED" ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busyId === v.id}
            onClick={() => act(v.id, { action: "retry-processing" })}
          >
            Retry Processing
          </Button>
        ) : null}
        {!v.thumbnailUrl || v.processingStatus === "FAILED" ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={busyId === v.id}
            onClick={() => act(v.id, { action: "regenerate-thumbnails" })}
          >
            Regenerate thumbnails
          </Button>
        ) : null}
        {v.status === "PUBLISHED" ? (
          <Button size="sm" variant="ghost" disabled={busyId === v.id} onClick={() => act(v.id, { status: "UNPUBLISHED" })}>
            Unpublish
          </Button>
        ) : (
          <Button size="sm" variant="ghost" disabled={busyId === v.id} onClick={() => act(v.id, { status: "PUBLISHED" })}>
            Publish
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busyId === v.id} onClick={() => act(v.id, { status: "ARCHIVED" })}>
          Archive
        </Button>
        <Button size="sm" variant="destructive" disabled={busyId === v.id} onClick={() => remove(v.id, v.publicId)}>
          Delete
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {videos.map((v) => (
          <article key={v.id} className="overflow-hidden rounded-xl border border-border bg-card p-3">
            <div className="flex gap-3">
              <label className="mt-1 shrink-0">
                <input
                  type="checkbox"
                  checked={selected.includes(v.id)}
                  onChange={(event) => {
                    setSelected((current) =>
                      event.target.checked ? [...current, v.id] : current.filter((id) => id !== v.id),
                    );
                  }}
                />
              </label>
              <ThumbImage src={v.thumbnailUrl} alt="" className="h-16 w-16 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{v.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  /{v.publicId} · {formatInrFromPaise(v.pricePaise)}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  <Badge variant={v.status === "PUBLISHED" ? "success" : "secondary"}>{v.status}</Badge>
                  <Badge variant={v.processingStatus === "READY" ? "success" : v.processingStatus === "FAILED" ? "destructive" : "warning"}>
                    {processingLabel(v.processingStatus, v.processingStage)}
                    {v.processingStatus === "PROCESSING" ? ` ${v.processingProgress}%` : ""}
                  </Badge>
                </div>
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {v.views} views · {v.purchases} purchases · {formatInrFromPaise(v.revenuePaise)}
            </p>
            <div className="mt-3">
              <Actions v={v} />
            </div>
          </article>
        ))}
        {videos.length === 0 ? <p className="text-sm text-muted-foreground">No videos yet.</p> : null}
      </div>

      <div className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8"></TableHead>
              <TableHead>Thumb</TableHead>
              <TableHead>ID</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Preview</TableHead>
              <TableHead>Views</TableHead>
              <TableHead>Purchases</TableHead>
              <TableHead>Revenue</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Processing</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {videos.map((v) => (
              <TableRow key={v.id}>
                <TableCell>
                  <input
                    type="checkbox"
                    checked={selected.includes(v.id)}
                    onChange={(event) => {
                      setSelected((current) =>
                        event.target.checked ? [...current, v.id] : current.filter((id) => id !== v.id),
                      );
                    }}
                  />
                </TableCell>
                <TableCell>
                  <ThumbImage src={v.thumbnailUrl} alt="" className="h-12 w-20 rounded" />
                </TableCell>
                <TableCell>{v.publicId}</TableCell>
                <TableCell className="max-w-[180px] truncate">{v.title}</TableCell>
                <TableCell>{formatInrFromPaise(v.pricePaise)}</TableCell>
                <TableCell>{v.previewDurationSec}s</TableCell>
                <TableCell>{v.views}</TableCell>
                <TableCell>{v.purchases}</TableCell>
                <TableCell>{formatInrFromPaise(v.revenuePaise)}</TableCell>
                <TableCell>
                  <Badge variant={v.status === "PUBLISHED" ? "success" : "secondary"}>{v.status}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={v.processingStatus === "READY" ? "success" : v.processingStatus === "FAILED" ? "destructive" : "warning"}>
                    {processingLabel(v.processingStatus, v.processingStage)}
                    {v.processingStatus === "PROCESSING" ? ` ${v.processingProgress}%` : ""}
                  </Badge>
                </TableCell>
                <TableCell>{new Date(v.createdAt).toLocaleDateString("en-IN")}</TableCell>
                <TableCell>
                  <Actions v={v} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-medium">Bulk delete</p>
        <p className="mt-1 text-xs text-[#A1A1AA]">
          Deletes only the selected videos. Type DELETE SELECTED VIDEOS to confirm. Purchases tied
          to those videos are removed with the records. This does not run automatically.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            value={bulkConfirm}
            onChange={(event) => setBulkConfirm(event.target.value)}
            placeholder="DELETE SELECTED VIDEOS"
          />
          <Button
            type="button"
            variant="destructive"
            disabled={selected.length === 0 || busyId === "bulk"}
            onClick={async () => {
              if (bulkConfirm !== "DELETE SELECTED VIDEOS") {
                toast.error("Type DELETE SELECTED VIDEOS to confirm.");
                return;
              }
              if (!confirm(`Permanently delete ${selected.length} selected video(s)?`)) return;
              setBusyId("bulk");
              const res = await fetch("/api/admin/videos/bulk-delete", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ ids: selected, confirm: bulkConfirm }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) toast.error(data.error || "Bulk delete failed");
              else {
                toast.success(`Deleted ${data.removed} video(s)`);
                setSelected([]);
                setBulkConfirm("");
                router.refresh();
              }
              setBusyId(null);
            }}
          >
            Delete selected
          </Button>
        </div>
      </div>
    </>
  );
}
