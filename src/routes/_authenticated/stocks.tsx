import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Loader2, Package, Plus, Pencil, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { STATUS_LABEL, forecastStock, stockStatus } from "@/lib/stock";

const db = supabase as any;

export const Route = createFileRoute("/_authenticated/stocks")({
  head: () => ({ meta: [{ title: "Stocks et fournitures — MBGEduGuinée" }] }),
  component: StocksPage,
});

const fmt = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n);
const KIND_LABEL: Record<string, string> = { entree: "Entrée", sortie: "Sortie", ajustement: "Ajustement" };
const todayISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Conakry" });

function StocksPage() {
  const qc = useQueryClient();
  const refresh = () => { qc.invalidateQueries({ queryKey: ["stock-levels"] }); qc.invalidateQueries({ queryKey: ["stock-moves"] }); };
  const levels = useQuery({
    queryKey: ["stock-levels"],
    queryFn: async () => fetchAll<any>((from, to) => db.from("stock_levels").select("*").order("name").order("id").range(from, to)),
  });
  const moves = useQuery({
    queryKey: ["stock-moves"],
    queryFn: async () => fetchAll<any>((from, to) => db.from("stock_movements").select("*, stock_items(name, unit)").order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, to)),
  });
  const [q, setQ] = useState("");
  const [itemDlg, setItemDlg] = useState<{ item?: any } | null>(null);
  const [moveDlg, setMoveDlg] = useState<{ item: any; kind: string } | null>(null);

  const today = todayISO();
  const rows = useMemo(() => {
    const byItem = new Map<string, any[]>();
    (moves.data ?? []).forEach((m: any) => { const a = byItem.get(m.item_id) ?? []; a.push(m); byItem.set(m.item_id, a); });
    return (levels.data ?? []).map((i: any) => {
      const qty = Number(i.quantity);
      return { ...i, qty, status: stockStatus(qty, Number(i.min_quantity)), forecast: forecastStock(qty, byItem.get(i.id) ?? [], today) };
    });
  }, [levels.data, moves.data, today]);
  const active = rows.filter((r: any) => r.active);
  const filtered = active.filter((r: any) => !q.trim() || `${r.name} ${r.category ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  const alerts = active.filter((r: any) => r.status !== "ok");
  const value = active.reduce((a: number, r: any) => a + Math.max(Number(r.qty) || 0, 0) * Number(r.unit_cost ?? 0), 0);

  if (levels.isError) return <p className="text-destructive">Impossible de charger les stocks.</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Stocks et fournitures</h1>
          <p className="text-muted-foreground mt-1">Suivez les entrées, les sorties et les ruptures de fournitures, produits d'entretien et matériel.</p>
        </div>
        <Button className="gap-2" onClick={() => setItemDlg({})}><Plus className="size-4" />Nouvel article</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Articles suivis" value={String(active.length)} />
        <Stat label="En rupture" value={String(active.filter((r: any) => r.status === "rupture").length)} tone={active.some((r: any) => r.status === "rupture") ? "bad" : undefined} />
        <Stat label="Stock bas" value={String(active.filter((r: any) => r.status === "bas").length)} tone={active.some((r: any) => r.status === "bas") ? "warn" : undefined} />
        <Stat label="Valeur du stock (GNF)" value={fmt(Math.round(value))} hint="Articles dont le coût unitaire est renseigné" />
      </div>

      {alerts.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <div><b>À réapprovisionner :</b> {alerts.map((a: any) => `${a.name} (${fmt(a.qty)} ${a.unit})`).join(", ")}.</div>
        </div>
      )}

      <Tabs defaultValue="articles">
        <TabsList><TabsTrigger value="articles"><Package className="size-4 mr-1" />Articles</TabsTrigger><TabsTrigger value="mouvements">Mouvements</TabsTrigger></TabsList>

        <TabsContent value="articles" className="space-y-3 mt-3">
          <Input placeholder="Rechercher un article ou une catégorie…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
          {levels.isLoading ? <p className="text-muted-foreground">Chargement…</p> : filtered.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">{active.length === 0 ? "Aucun article. Créez votre premier article, puis enregistrez une entrée de stock." : "Aucun résultat."}</CardContent></Card>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left"><tr>
                  <th className="p-2">Article</th><th className="p-2">Catégorie</th><th className="p-2 text-right">En stock</th><th className="p-2 text-right">Seuil</th><th className="p-2">État</th><th className="p-2">Prévision de rupture</th><th className="p-2"></th>
                </tr></thead>
                <tbody>
                  {filtered.map((r: any) => (
                    <tr key={r.id} className="border-t">
                      <td className="p-2 font-medium">{r.name}{r.location && <div className="text-xs text-muted-foreground">{r.location}</div>}</td>
                      <td className="p-2">{r.category ?? "—"}</td>
                      <td className="p-2 text-right">{fmt(r.qty)} {r.unit}</td>
                      <td className="p-2 text-right">{fmt(Number(r.min_quantity))}</td>
                      <td className="p-2"><Badge variant={r.status === "ok" ? "secondary" : r.status === "bas" ? "outline" : "destructive"}>{STATUS_LABEL[r.status as keyof typeof STATUS_LABEL]}</Badge></td>
                      <td className="p-2 text-xs">
                        {r.forecast.daysLeft !== null ? <>≈ <b>{r.forecast.daysLeft}</b> jour(s) <span className="text-muted-foreground">({fmt(r.forecast.perDay)} {r.unit}/jour)</span></>
                          : <span className="text-muted-foreground" title={r.forecast.reason}>{r.forecast.reason ?? "—"}</span>}
                      </td>
                      <td className="p-2 whitespace-nowrap text-right">
                        <Button size="icon" variant="ghost" title="Entrée" onClick={() => setMoveDlg({ item: r, kind: "entree" })}><ArrowDownToLine className="size-4" /></Button>
                        <Button size="icon" variant="ghost" title="Sortie" onClick={() => setMoveDlg({ item: r, kind: "sortie" })}><ArrowUpFromLine className="size-4" /></Button>
                        <Button size="icon" variant="ghost" title="Ajustement (inventaire)" onClick={() => setMoveDlg({ item: r, kind: "ajustement" })}><SlidersHorizontal className="size-4" /></Button>
                        <Button size="icon" variant="ghost" title="Modifier" onClick={() => setItemDlg({ item: r })}><Pencil className="size-4" /></Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">La prévision n'apparaît qu'après 30 jours de suivi et au moins 3 sorties : elle divise la consommation des 90 derniers jours par la durée suivie. C'est une estimation, pas une garantie.</p>
        </TabsContent>

        <TabsContent value="mouvements" className="mt-3">
          {moves.isLoading ? <p className="text-muted-foreground">Chargement…</p> : (moves.data ?? []).length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">Aucun mouvement enregistré.</CardContent></Card>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left"><tr><th className="p-2">Date</th><th className="p-2">Article</th><th className="p-2">Type</th><th className="p-2 text-right">Quantité</th><th className="p-2">Détail</th></tr></thead>
                <tbody>
                  {(moves.data ?? []).slice(0, 500).map((m: any) => (
                    <tr key={m.id} className="border-t">
                      <td className="p-2 whitespace-nowrap">{new Date(m.occurred_on + "T00:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC" })}</td>
                      <td className="p-2">{m.stock_items?.name ?? "—"}</td>
                      <td className="p-2"><Badge variant={m.kind === "sortie" ? "outline" : "secondary"}>{KIND_LABEL[m.kind]}</Badge></td>
                      <td className="p-2 text-right">{Number(m.qty_delta) > 0 ? "+" : ""}{fmt(Number(m.qty_delta))} {m.stock_items?.unit}</td>
                      <td className="p-2 text-xs text-muted-foreground">{[m.supplier, m.reason, m.reference, m.note, m.unit_cost != null ? `${fmt(Number(m.unit_cost))} GNF/unité` : null].filter(Boolean).join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-2">Le journal ne se modifie pas : pour corriger une erreur, enregistrez un ajustement.</p>
        </TabsContent>
      </Tabs>

      {itemDlg && <ItemDialog item={itemDlg.item} onClose={() => setItemDlg(null)} onDone={() => { setItemDlg(null); refresh(); }} />}
      {moveDlg && <MoveDialog item={moveDlg.item} kind={moveDlg.kind} onClose={() => setMoveDlg(null)} onDone={() => { setMoveDlg(null); refresh(); }} />}
    </div>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: string; tone?: "bad" | "warn"; hint?: string }) {
  return (
    <Card><CardContent className="py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold ${tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-600" : ""}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </CardContent></Card>
  );
}

function ItemDialog({ item, onClose, onDone }: { item?: any; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    name: item?.name ?? "", category: item?.category ?? "", unit: item?.unit ?? "pièce", min_quantity: String(item?.min_quantity ?? 0),
    unit_cost: item?.unit_cost != null ? String(item.unit_cost) : "", location: item?.location ?? "", notes: item?.notes ?? "", active: item?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const min = Number(f.min_quantity.replace(",", ".")); const cost = f.unit_cost.trim() === "" ? null : Number(f.unit_cost.replace(",", "."));
    if (!Number.isFinite(min) || min < 0) return toast.error("Seuil d'alerte invalide.");
    if (cost !== null && (!Number.isFinite(cost) || cost < 0)) return toast.error("Coût unitaire invalide.");
    setBusy(true);
    const payload = { name: f.name.trim(), category: f.category.trim() || null, unit: f.unit.trim() || "pièce", min_quantity: min, unit_cost: cost, location: f.location.trim() || null, notes: f.notes.trim() || null, active: f.active };
    const { error } = item ? await db.from("stock_items").update(payload).eq("id", item.id) : await db.from("stock_items").insert(payload);
    setBusy(false);
    if (error) return toast.error(/stock_items_school_name_uq|duplicate/i.test(error.message) ? "Un article porte déjà ce nom." : error.message);
    toast.success(item ? "Article modifié." : "Article créé.");
    onDone();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{item ? "Modifier l'article" : "Nouvel article"}</DialogTitle><DialogDescription>La quantité en stock se modifie par des entrées et des sorties, pas ici.</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div><Label>Nom</Label><Input required maxLength={150} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Catégorie</Label><Input maxLength={80} placeholder="Papeterie, entretien…" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></div>
            <div><Label>Unité</Label><Input maxLength={30} placeholder="pièce, boîte, rame…" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></div>
            <div><Label>Seuil d'alerte</Label><Input inputMode="decimal" value={f.min_quantity} onChange={(e) => setF({ ...f, min_quantity: e.target.value })} /></div>
            <div><Label>Coût unitaire (GNF)</Label><Input inputMode="decimal" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} /></div>
          </div>
          <div><Label>Emplacement</Label><Input maxLength={100} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></div>
          <div><Label>Notes</Label><Textarea rows={2} maxLength={2000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
          {item && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Article actif (décochez pour le retirer de la liste)</label>}
          <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="size-4 mr-1 animate-spin" />}Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MoveDialog({ item, kind, onClose, onDone }: { item: any; kind: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ qty: "", unit_cost: item.unit_cost != null ? String(item.unit_cost) : "", supplier: "", reason: "", reference: "", note: "", occurred_on: todayISO(), sign: "+" });
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(f.qty.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return toast.error("Quantité invalide.");
    const delta = kind === "entree" ? n : kind === "sortie" ? -n : f.sign === "-" ? -n : n;
    if (delta < 0 && -delta > item.qty) return toast.error(`Stock insuffisant : ${fmt(item.qty)} ${item.unit} disponible(s).`);
    const cost = f.unit_cost.trim() === "" ? null : Number(f.unit_cost.replace(",", "."));
    if (kind === "entree" && cost !== null && (!Number.isFinite(cost) || cost < 0)) return toast.error("Coût unitaire invalide.");
    if (f.occurred_on > todayISO()) return toast.error("La date ne peut pas être dans le futur.");
    if (kind === "ajustement" && !f.reason.trim()) return toast.error("Indiquez le motif de l'ajustement (inventaire, casse, erreur…).");
    setBusy(true);
    const { error } = await db.from("stock_movements").insert({
      item_id: item.id, kind, qty_delta: delta, unit_cost: kind === "entree" ? cost : null, supplier: f.supplier.trim() || null,
      reason: f.reason.trim() || null, reference: f.reference.trim() || null, note: f.note.trim() || null, occurred_on: f.occurred_on,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`${KIND_LABEL[kind]} enregistrée.`);
    onDone();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{KIND_LABEL[kind]} — {item.name}</DialogTitle><DialogDescription>En stock actuellement : {fmt(item.qty)} {item.unit}</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {kind === "ajustement" && (
              <div><Label>Sens</Label>
                <Select value={f.sign} onValueChange={(v) => setF({ ...f, sign: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="+">Ajouter au stock</SelectItem><SelectItem value="-">Retirer du stock</SelectItem></SelectContent>
                </Select>
              </div>
            )}
            <div><Label>Quantité ({item.unit})</Label><Input required inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></div>
            <div><Label>Date</Label><Input type="date" max={todayISO()} value={f.occurred_on} onChange={(e) => setF({ ...f, occurred_on: e.target.value })} /></div>
            {kind === "entree" && <div><Label>Coût unitaire (GNF)</Label><Input inputMode="decimal" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} /></div>}
          </div>
          {kind === "entree" && <div><Label>Fournisseur</Label><Input maxLength={150} value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} /></div>}
          <div><Label>{kind === "sortie" ? "Destinataire / motif" : kind === "ajustement" ? "Motif (obligatoire)" : "Motif"}</Label><Input maxLength={150} placeholder={kind === "sortie" ? "Classe CM2, secrétariat, perte…" : kind === "ajustement" ? "Inventaire, casse, erreur de saisie…" : "Achat, don…"} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Référence (facture, bon)</Label><Input maxLength={100} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div>
            <div><Label>Remarque</Label><Input maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
          </div>
          <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="size-4 mr-1 animate-spin" />}Enregistrer</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
