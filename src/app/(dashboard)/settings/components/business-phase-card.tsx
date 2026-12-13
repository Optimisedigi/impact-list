"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  activateBusinessPhase,
  createBusinessPhase,
  updateBusinessPhase,
} from "@/server/actions/business-phases";
import type { BusinessPhase } from "@/types";
import { Check, Pencil, Plus } from "lucide-react";

function BusinessPhaseDialog({
  phase,
  trigger,
  onSaved,
}: {
  phase?: BusinessPhase;
  trigger: React.ReactNode;
  onSaved?: (saved: BusinessPhase) => void;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(phase?.name ?? "");
  const [description, setDescription] = useState(phase?.description ?? "");
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setName(phase?.name ?? "");
      setDescription(phase?.description ?? "");
      setError(null);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const saved = phase
          ? await updateBusinessPhase(phase.id, { name, description })
          : await createBusinessPhase({ name, description });
        setOpen(false);
        if (saved) onSaved?.(saved);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the phase");
      }
    });
  }

  const idPrefix = phase ? `bp-${phase.id}` : "bp-new";
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{phase ? "Rename phase" : "New business phase"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor={`${idPrefix}-name`}>Name</Label>
            <Input
              id={`${idPrefix}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='e.g. "Phase 2: Growth"'
              maxLength={120}
              required
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-desc`}>What is this phase about?</Label>
            <p className="text-xs text-muted-foreground mb-1">The AI reads this alongside the phase&apos;s goals.</p>
            <Textarea
              id={`${idPrefix}-desc`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder='e.g. "Move from founder-led delivery to a small team, grow retainers"'
            />
          </div>
          {!phase && (
            <p className="text-xs text-muted-foreground">
              Starts with a copy of the active phase&apos;s time targets and no goals. It won&apos;t steer the AI until you make it active.
            </p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={isPending}>{isPending ? "Saving..." : "Save"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function BusinessPhaseCard({
  phases,
  selectedId,
  activeId,
}: {
  phases: BusinessPhase[];
  selectedId: number | null;
  activeId: number | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const selected = phases.find((p) => p.id === selectedId) ?? null;

  function selectPhase(id: number) {
    const params = new URLSearchParams(searchParams.toString());
    if (id === activeId) params.delete("phase");
    else params.set("phase", String(id));
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function makeActive() {
    if (!selected) return;
    setError(null);
    startTransition(async () => {
      try {
        await activateBusinessPhase(selected.id);
        const params = new URLSearchParams(searchParams.toString());
        params.delete("phase");
        const query = params.toString();
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not switch phase");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Business Phase</CardTitle>
          <BusinessPhaseDialog
            onSaved={(saved) => selectPhase(saved.id)}
            trigger={
              <Button size="sm">
                <Plus className="mr-1 h-4 w-4" />
                New phase
              </Button>
            }
          />
        </div>
        <p className="text-sm text-muted-foreground">
          A phase holds its own goals and time targets. Only the <strong>active</strong> phase steers AI scoring, the Focus
          board and Analytics. Older phases stay saved: pick one below to view or edit it, or switch it back on.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {phases.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No business phases yet. Run the 0007 database migration, or add one with &quot;New phase&quot;.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={selected ? String(selected.id) : undefined} onValueChange={(v) => selectPhase(Number(v))}>
              <SelectTrigger className="w-full sm:w-72" aria-label="Business phase to view">
                <SelectValue placeholder="Choose a phase" />
              </SelectTrigger>
              <SelectContent>
                {phases.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                    {p.id === activeId ? " (active)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selected && (
              <>
                {selected.id === activeId ? (
                  <Badge variant="outline" className="border-primary/50 text-primary text-xs">Active</Badge>
                ) : (
                  <Button size="sm" variant="outline" disabled={isPending} onClick={makeActive}>
                    <Check className="mr-1 h-4 w-4" />
                    {isPending ? "Switching..." : "Make active"}
                  </Button>
                )}
                <BusinessPhaseDialog
                  key={selected.id}
                  phase={selected}
                  trigger={
                    <Button size="sm" variant="ghost" aria-label={`Rename ${selected.name}`}>
                      <Pencil className="mr-1 h-4 w-4" />
                      Rename
                    </Button>
                  }
                />
              </>
            )}
          </div>
        )}
        {selected?.description && <p className="text-sm text-muted-foreground">{selected.description}</p>}
        {selected && selected.id !== activeId && (
          <p className="text-sm text-muted-foreground">
            You&apos;re viewing an inactive phase. Changes to its goals and targets below are saved but won&apos;t affect
            scoring until you make it active.
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
