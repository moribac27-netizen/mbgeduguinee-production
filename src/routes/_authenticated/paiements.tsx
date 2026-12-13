import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import QRCode from "qrcode";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Plus, Printer, AlertTriangle, CheckCircle2, XCircle, Clock, Search, FileSpreadsheet, FileText, Landmark, Send, MessageCircle, MessageSquareText, Undo2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { adjustmentsByStudent, feeStatus, isLate } from "@/lib/fees";
import { FeeAdjustmentDialog } from "@/components/FeeAdjustmentDialog";
import { StudentPicker } from "@/components/SearchSelect";
import { matchesSearch } from "@/lib/search";
import { fetchAll } from "@/lib/fetch-all";
import { smsLink } from "@/lib/sms-link";
import { getCurrentAcademicYear } from "@/lib/academic-year";
import { withPrintMode } from "@/lib/print-mode";
import { PrintModeSwitch } from "@/components/PrintModeSwitch";

export const Route = createFileRoute("/_authenticated/paiements")({
  head: () => ({ meta: [{ title: "Paiements — MBGEduGuinée" }] }),
  component: PaymentsPage,
});

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
const METHODS = ["espèces", "Orange Money", "MTN MoMo", "PayPal", "Stripe", "virement", "chèque"] as const;
const METHOD_NEEDS_REF = new Set(["Orange Money", "MTN MoMo", "PayPal", "Stripe", "virement"]);

type PaymentRow = any;

function PaymentsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"pending" | "validated" | "late">("pending");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());


  const { data: payments = [] } = useQuery({
    queryKey: ["payments"],
    queryFn: async () =>
      fetchAll<any>((from, to) =>
        supabase.from("payments").select("*, students(full_name, matricule, class_id, classes(name, annual_fee))")
          .order("paid_at", { ascending: false }).order("id").range(from, to) as any),
  });
  const { data: students = [] } = useQuery({
    queryKey: ["students-payments"],
    queryFn: async () =>
      fetchAll<any>((from, to) =>
        supabase.from("students").select("id, full_name, matricule, parent_phone, classes(name, annual_fee), payments(amount, validation_status, payment_type, paid_at)")
          .order("full_name").order("id").range(from, to) as any),
  });
  const { data: adjustmentRows = [], isError: adjustmentsError } = useQuery({
    queryKey: ["fee-adjustments", getCurrentAcademicYear()],
    // Réductions non annulées de l'année scolaire en cours (visibles par la direction et la comptabilité seulement).
    // Une erreur est remontée (et non transformée en liste vide) pour ne pas afficher des dus au plein tarif.
    queryFn: () => fetchAll<any>((from, to) => (supabase as any).from("fee_adjustments").select("student_id, amount").eq("academic_year", getCurrentAcademicYear()).is("voided_at", null).order("id").range(from, to)),
  });
  const adjustmentMap = useMemo(() => adjustmentsByStudent(adjustmentRows), [adjustmentRows]);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const { data: reminders = [] } = useQuery({
    queryKey: ["payment-reminders"],
    queryFn: async () => {
      try {
        return await fetchAll<any>((from, to) => (supabase as any).from("payment_reminders").select("student_id, sent_at").order("sent_at", { ascending: false }).order("id").range(from, to));
      } catch {
        return [] as any[]; // avant l'installation du SQL : pas de relances connues
      }
    },
  });
  const lastReminder = useMemo(() => {
    const m = new Map<string, { last: string; count: number }>();
    for (const r of reminders as any[]) {
      const cur = m.get(r.student_id);
      if (!cur) m.set(r.student_id, { last: r.sent_at, count: 1 }); else cur.count += 1;
    }
    return m;
  }, [reminders]);
  const [remindOpen, setRemindOpen] = useState(false);

  const { data: school } = useQuery({
    queryKey: ["current-school-full"],
    queryFn: async () => {
      const { data: uid } = await supabase.auth.getUser();
      const { data: profile } = await supabase.from("profiles").select("school_id").eq("id", uid.user!.id).maybeSingle();
      if (!profile?.school_id) return null;
      return (await supabase.from("schools").select("*").eq("id", profile.school_id).maybeSingle()).data;
    },
  });

  // Liaison avec la Comptabilité (réservée à l'administration/direction/comptabilité : en cas d'erreur d'accès, la colonne est masquée).
  const { data: postedIds, isError: noAccounting } = useQuery({
    queryKey: ["payments-posted"],
    retry: false,
    queryFn: async () => {
      const rows = await fetchAll<any>((from, to) => (supabase as any).from("revenues").select("payment_id").not("payment_id", "is", null).is("voided_at", null).order("id").range(from, to));
      return new Set<string>(rows.map((r: any) => r.payment_id));
    },
  });
  const { data: accounts = [] } = useQuery({
    queryKey: ["payments-accounts"],
    retry: false,
    enabled: !noAccounting,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("accounting_balances");
      if (error) throw error;
      return (data ?? []) as Array<{ account_id: string; name: string; type: string; is_active?: boolean }>;
    },
  });
  // Remboursements (table créée par le SQL « remboursement » ; avant son installation : aucun remboursement connu).
  const { data: refunds = [] } = useQuery({
    queryKey: ["payment-refunds"],
    retry: false,
    queryFn: async () => {
      try {
        return await fetchAll<any>((from, to) => (supabase as any).from("payment_refunds").select("payment_id, refund_payment_id, amount, reason").order("id").range(from, to));
      } catch {
        return [] as any[];
      }
    },
  });
  const refundedOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of refunds as any[]) m.set(r.payment_id, (m.get(r.payment_id) ?? 0) + Number(r.amount));
    return m;
  }, [refunds]);
  const refundRowIds = useMemo(() => new Set((refunds as any[]).map((r) => r.refund_payment_id).filter(Boolean)), [refunds]);
  const [refundTarget, setRefundTarget] = useState<PaymentRow | null>(null);
  const [postTarget, setPostTarget] = useState<PaymentRow | null>(null);
  const showAccounting = !noAccounting && !!postedIds;
  const isPosted = (id: string) => !!postedIds?.has(id);

  const pending = payments.filter((p: PaymentRow) => p.validation_status === "en_attente");
  const validated = payments.filter((p: PaymentRow) => p.validation_status === "validé");
  const totalRevenue = validated.reduce((s: number, p: PaymentRow) => s + Number(p.amount), 0);
  const toPost = validated.filter((p: PaymentRow) => Number(p.amount) > 0 && !isPosted(p.id));
  const toPostTotal = toPost.reduce((s: number, p: PaymentRow) => s + Number(p.amount), 0);
  const pendingTotal = pending.reduce((s: number, p: PaymentRow) => s + Number(p.amount), 0);

  const lateStudents = useMemo(
    () =>
      students
        .map((s: any) => ({ ...s, ...feeStatus(s.classes?.annual_fee, s.payments, undefined, adjustmentMap.get(s.id)) }))
        .filter((s: any) => isLate(s)),
    [students, adjustmentMap],
  );

  const lateShown = useMemo(
    () => lateStudents.filter((s: any) => matchesSearch(search, s.full_name, s.matricule, s.classes?.name)),
    [lateStudents, search],
  );

  const rows = (tab === "pending" ? pending : validated).filter((p: PaymentRow) => {
    if (!search.trim()) return true;
    return matchesSearch(search, p.receipt_number, p.students?.full_name, p.students?.matricule, p.students?.classes?.name, p.transaction_reference);
  });

  async function validatePayment(p: PaymentRow) {
    const { data: uid } = await supabase.auth.getUser();
    const patch: any = { validation_status: "validé", validated_by: uid.user?.id, validated_at: new Date().toISOString() };
    if (!p.receipt_number) {
      const { data: rn, error: rnErr } = await supabase.rpc("next_receipt_number", { _school_id: p.school_id });
      if (rnErr) return toast.error(rnErr.message);
      patch.receipt_number = rn;
    }
    const { data: updated, error } = await supabase.from("payments").update(patch).eq("id", p.id).eq("validation_status", "en_attente").select("id");
    if (error) return toast.error(error.message);
    if (!updated || updated.length === 0) {
      qc.invalidateQueries({ queryKey: ["payments"] });
      return toast.error("Ce paiement a déjà été traité par un autre utilisateur. La liste a été actualisée.");
    }
    toast.success("Paiement validé", showAccounting ? { action: { label: "Comptabiliser", onClick: () => setPostTarget({ ...p, ...patch }) } } : undefined);
    qc.invalidateQueries({ queryKey: ["payments"] });
    qc.invalidateQueries({ queryKey: ["students-payments"] });
  }

  async function rejectPayment(p: PaymentRow) {
    const reason = window.prompt("Motif du rejet ?");
    if (!reason) return;
    const { data: uid } = await supabase.auth.getUser();
    const { data: updated, error } = await supabase
      .from("payments")
      .update({ validation_status: "rejeté", rejection_reason: reason, validated_by: uid.user?.id, validated_at: new Date().toISOString() })
      .eq("id", p.id)
      .eq("validation_status", "en_attente")
      .select("id");
    if (error) return toast.error(error.message);
    if (!updated || updated.length === 0) {
      qc.invalidateQueries({ queryKey: ["payments"] });
      return toast.error("Ce paiement a déjà été traité. La liste a été actualisée.");
    }
    toast.success("Paiement rejeté");
    qc.invalidateQueries({ queryKey: ["payments"] });
  }

  return (
    <div className="space-y-6">
      {adjustmentsError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Les réductions et bourses n'ont pas pu être chargées : les montants dus affichés peuvent être incomplets (élèves exonérés signalés en retard). Actualisez la page avant de relancer des familles.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Paiements</h1>
          <p className="text-muted-foreground mt-1">
            Revenus validés : <span className="font-semibold text-foreground">{fmt(totalRevenue)} GNF</span>
            {pending.length > 0 && (
              <span className="ml-3 text-amber-600">
                • En attente : <span className="font-semibold">{fmt(pendingTotal)} GNF</span> ({pending.length})
              </span>
            )}
            {showAccounting && toPost.length > 0 && (
              <span className="ml-3 text-sky-700">
                • À comptabiliser : <span className="font-semibold">{fmt(toPostTotal)} GNF</span> ({toPost.length}){" "}
                <Link to="/comptabilite" className="underline">Ouvrir la comptabilité</Link>
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selected.size > 0 && (
            <>
              <Badge variant="secondary" className="self-center">{selected.size} sélectionné(s)</Badge>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Effacer</Button>
              {tab === "validated" && (
                <PrintModeSwitch compact />
              )}
              {tab === "validated" && (
                <Button variant="outline" className="gap-2" onClick={() => printSelectedReceipts(rows.filter((p: PaymentRow) => selected.has(p.id)), school)}>
                  <Printer className="size-4" /> Imprimer reçus
                </Button>
              )}
            </>
          )}
          {tab === "late" && (
            <Button className="gap-2" onClick={() => setRemindOpen(true)} disabled={lateStudents.length === 0}>
              <Send className="size-4" /> Relancer les parents{selected.size > 0 ? ` (${selected.size})` : ""}
            </Button>
          )}
          <Button variant="outline" className="gap-2" onClick={() => {
            const src = tab === "late" ? lateStudents : rows;
            const subset = selected.size > 0 ? src.filter((r: any) => selected.has(r.id)) : src;
            exportExcel(subset, tab);
          }} disabled={(tab === "late" ? lateStudents.length : rows.length) === 0}>
            <FileSpreadsheet className="size-4" /> Excel{selected.size > 0 ? ` (${selected.size})` : ""}
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => {
            const subset = selected.size > 0 ? rows.filter((p: PaymentRow) => selected.has(p.id)) : rows;
            const lateSubset = selected.size > 0 ? lateStudents.filter((s: any) => selected.has(s.id)) : lateStudents;
            exportPdf(subset, tab, school, lateSubset);
          }} disabled={(tab === "late" ? lateStudents.length : rows.length) === 0}>
            <FileText className="size-4" /> PDF{selected.size > 0 ? ` (${selected.size})` : ""}
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => setAdjustOpen(true)} title="Enregistrer une réduction, une bourse ou une gratuité totale">
            Réduction / gratuité
          </Button>
          <FeeAdjustmentDialog open={adjustOpen} onOpenChange={setAdjustOpen} students={students as any[]} />
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2">
                <Plus className="size-4" />
                Nouveau paiement
              </Button>
            </DialogTrigger>
            <PaymentDialog students={students} onClose={() => { setOpen(false); qc.invalidateQueries(); }} />
          </Dialog>
        </div>
      </div>


      <div className="flex gap-2 border-b">
        <TabBtn active={tab === "pending"} onClick={() => { setTab("pending"); setSelected(new Set()); }} label={`En attente (${pending.length})`} icon={<Clock className="size-4" />} />
        <TabBtn active={tab === "validated"} onClick={() => { setTab("validated"); setSelected(new Set()); }} label={`Validés (${validated.length})`} icon={<CheckCircle2 className="size-4" />} />
        <TabBtn active={tab === "late"} onClick={() => { setTab("late"); setSelected(new Set()); }} label={`Retards (${lateStudents.length})`} icon={<AlertTriangle className="size-4" />} />
      </div>


      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input placeholder={tab === "late" ? "Rechercher un élève (nom, matricule, classe)…" : "Rechercher (élève, matricule, reçu, référence)…"} className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {remindOpen && (
        <ReminderDialog
          students={selected.size > 0 ? lateStudents.filter((s: any) => selected.has(s.id)) : lateStudents}
          onClose={() => setRemindOpen(false)}
          onDone={() => { setRemindOpen(false); setSelected(new Set()); void qc.invalidateQueries({ queryKey: ["payment-reminders"] }); }}
        />
      )}

      <Card>
        <CardContent className="p-4 overflow-x-auto">
          {tab === "late" ? (
            <Table>
              <TableHeader><TableRow>
                <TableHead className="w-10"><input type="checkbox" checked={lateShown.length > 0 && lateShown.every((s: any) => selected.has(s.id))} onChange={(e) => setSelected(e.target.checked ? new Set(lateShown.map((s: any) => s.id)) : new Set())} /></TableHead>
                <TableHead>Élève</TableHead><TableHead>Classe</TableHead><TableHead>À payer après réduction</TableHead><TableHead>Payé</TableHead><TableHead>Reste</TableHead><TableHead>Progression</TableHead><TableHead>Dernière relance</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {lateShown.length === 0 && <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">{lateStudents.length === 0 ? "Aucun retard" : "Aucun élève en retard ne correspond à la recherche"}</TableCell></TableRow>}
                {lateShown.map((s: any) => (
                  <TableRow key={s.id} data-state={selected.has(s.id) ? "selected" : undefined}>
                    <TableCell><input type="checkbox" checked={selected.has(s.id)} onChange={(e) => { const n = new Set(selected); e.target.checked ? n.add(s.id) : n.delete(s.id); setSelected(n); }} /></TableCell>
                    <TableCell><div className="flex items-center gap-2"><AlertTriangle className="size-4 text-destructive" /><div><span className="font-medium">{s.full_name}</span>{s.matricule && <div className="text-xs text-muted-foreground">{s.matricule}</div>}</div></div></TableCell>
                    <TableCell>{s.classes?.name ?? "—"}</TableCell>
                    <TableCell>{fmt(s.due)} GNF{s.adjustment > 0 && <div className="text-xs text-muted-foreground">dont réduction {fmt(s.adjustment)}</div>}</TableCell>
                    <TableCell>{fmt(s.paid)} GNF</TableCell>
                    <TableCell className="font-semibold text-destructive">{fmt(s.remaining)} GNF</TableCell>
                    <TableCell>
                      <div className="h-2 bg-muted rounded-full overflow-hidden w-32">
                        <div className="h-full bg-destructive" style={{ width: `${Math.min(100, s.pct)}%` }} />
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">{s.pct.toFixed(0)}%</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {lastReminder.get(s.id) ? <>{new Date(lastReminder.get(s.id)!.last).toLocaleDateString("fr-FR")}<div>{lastReminder.get(s.id)!.count} relance(s)</div></> : "—"}
                    </TableCell>
                    <TableCell className="text-right space-x-1 whitespace-nowrap">
                      {s.parent_phone && (
                        <Button asChild variant="ghost" size="icon" title="Relancer par WhatsApp">
                          <a href={whatsappLink(s.parent_phone, defaultReminderText(s.full_name, s.remaining))} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4 text-green-600" /></a>
                        </Button>
                      )}
                      {smsLink(s.parent_phone, defaultReminderText(s.full_name, s.remaining)) && (
                        <Button asChild variant="ghost" size="icon" title="Relancer par SMS (ouvre l'application SMS du téléphone)">
                          <a href={smsLink(s.parent_phone, defaultReminderText(s.full_name, s.remaining))!}><MessageSquareText className="size-4 text-sky-600" /></a>
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" title="Imprimer" onClick={() => exportPdf([], "late", school, [s])}><Printer className="size-4" /></Button>
                      <Button variant="ghost" size="icon" title="Télécharger Excel" onClick={() => exportExcel([s], "late")}><FileSpreadsheet className="size-4" /></Button>
                      <Button variant="ghost" size="icon" title="Télécharger PDF" onClick={() => exportPdf([], "late", school, [s])}><FileText className="size-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10"><input type="checkbox" checked={rows.length > 0 && rows.every((p: PaymentRow) => selected.has(p.id))} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((p: PaymentRow) => p.id)) : new Set())} /></TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Reçu</TableHead>
                  <TableHead>Élève</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Méthode</TableHead>
                  <TableHead>Référence</TableHead>
                  <TableHead>Montant</TableHead>
                  {showAccounting && <TableHead>Comptabilité</TableHead>}
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && <TableRow><TableCell colSpan={10} className="text-center py-8 text-muted-foreground">Aucun paiement</TableCell></TableRow>}
                {rows.map((p: PaymentRow) => (
                  <TableRow key={p.id} data-state={selected.has(p.id) ? "selected" : undefined}>
                    <TableCell><input type="checkbox" checked={selected.has(p.id)} onChange={(e) => { const n = new Set(selected); e.target.checked ? n.add(p.id) : n.delete(p.id); setSelected(n); }} /></TableCell>
                    <TableCell className="text-sm">{new Date(p.paid_at).toLocaleDateString("fr-FR")}</TableCell>
                    <TableCell className="font-mono text-xs">{p.receipt_number ?? <span className="text-muted-foreground italic">à générer</span>}</TableCell>
                    <TableCell><div className="font-medium">{p.students?.full_name}</div><div className="text-xs text-muted-foreground">{p.students?.classes?.name}</div></TableCell>
                    <TableCell><Badge variant="outline" className="capitalize">{p.payment_type}</Badge></TableCell>
                    <TableCell className="text-sm">{p.payment_method}</TableCell>
                    <TableCell className="font-mono text-xs">{p.transaction_reference ?? "—"}</TableCell>
                    <TableCell className={"font-semibold " + (Number(p.amount) < 0 ? "text-destructive" : "")}>
                      {fmt(p.amount)} GNF
                      {refundedOf.get(p.id) ? <div className="text-xs font-normal text-muted-foreground">dont {fmt(refundedOf.get(p.id)!)} remboursés</div> : null}
                    </TableCell>
                    {showAccounting && (
                      <TableCell className="whitespace-nowrap">
                        {Number(p.amount) < 0 ? <Badge variant="outline" className="gap-1 text-destructive"><Undo2 className="size-3" />Remboursement</Badge>
                          : p.validation_status !== "validé" ? <span className="text-xs text-muted-foreground">Après validation</span>
                          : isPosted(p.id) ? <Badge variant="outline" className="gap-1 text-emerald-700"><Landmark className="size-3" />Comptabilisé</Badge>
                          : <Button size="sm" variant="outline" className="gap-1" onClick={() => setPostTarget(p)}><Landmark className="size-3.5" />Comptabiliser</Button>}
                      </TableCell>
                    )}
                    <TableCell className="text-right space-x-1 whitespace-nowrap">
                      {p.validation_status === "en_attente" ? (
                        <>
                          <Button size="sm" variant="default" className="gap-1" onClick={() => validatePayment(p)}><CheckCircle2 className="size-3.5" />Valider</Button>
                          <Button size="sm" variant="outline" className="gap-1 text-destructive" onClick={() => rejectPayment(p)}><XCircle className="size-3.5" />Rejeter</Button>
                        </>
                      ) : null}
                      {showAccounting && p.validation_status === "validé" && Number(p.amount) > 0 && !refundRowIds.has(p.id) && Number(p.amount) - (refundedOf.get(p.id) ?? 0) > 0 && (
                        <Button size="sm" variant="outline" className="gap-1" title="Rembourser tout ou partie de ce paiement" onClick={() => setRefundTarget(p)}><Undo2 className="size-3.5" />Rembourser</Button>
                      )}
                      <Button variant="ghost" size="icon" title="Imprimer le reçu" onClick={() => p.receipt_number ? printReceipt(p, school) : exportPdf([p], tab, school, [])}><Printer className="size-4" /></Button>
                      <Button variant="ghost" size="icon" title="Télécharger Excel" onClick={() => exportExcel([p], tab)}><FileSpreadsheet className="size-4" /></Button>
                      <Button variant="ghost" size="icon" title="Télécharger PDF" onClick={() => exportPdf([p], tab, school, [])}><FileText className="size-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

        </CardContent>
      </Card>
      <RefundDialog
        payment={refundTarget}
        posted={refundTarget ? isPosted(refundTarget.id) : false}
        left={refundTarget ? Number(refundTarget.amount) - (refundedOf.get(refundTarget.id) ?? 0) : 0}
        accounts={accounts}
        onClose={() => setRefundTarget(null)}
        onDone={() => {
          setRefundTarget(null);
          for (const k of ["payments", "payment-refunds", "students-payments", "payments-posted", "acc"]) void qc.invalidateQueries({ queryKey: [k] });
        }}
      />
      <PostPaymentDialog payment={postTarget} accounts={accounts} onClose={() => setPostTarget(null)} onDone={() => { setPostTarget(null); qc.invalidateQueries({ queryKey: ["payments-posted"] }); qc.invalidateQueries({ queryKey: ["acc"] }); }} />
    </div>
  );
}

/** Choix du compte puis écriture de la recette correspondante en Comptabilité (une seule fois par paiement). */
function defaultAccountFor(method: string, accounts: Array<{ account_id: string; name: string; type: string; is_active?: boolean }>) {
  const wanted: Record<string, string[]> = {
    "espèces": ["caisse"], "Orange Money": ["orange_money", "mobile_money"], "MTN MoMo": ["mtn_momo", "mobile_money"],
    "virement": ["banque"], "chèque": ["banque", "caisse"], "PayPal": ["banque"], "Stripe": ["banque"],
  };
  const list = accounts.filter((a) => a.is_active !== false);
  for (const t of wanted[method] ?? []) { const a = list.find((x) => x.type === t); if (a) return a.account_id; }
  return list[0]?.account_id ?? "";
}
function PostPaymentDialog({ payment, accounts, onClose, onDone }: { payment: PaymentRow | null; accounts: Array<{ account_id: string; name: string; type: string; is_active?: boolean }>; onClose: () => void; onDone: () => void }) {
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState(false);
  const open = !!payment;
  const chosen = accountId || (payment ? defaultAccountFor(payment.payment_method, accounts) : "");
  async function post() {
    if (!payment || !chosen || busy) return;
    setBusy(true);
    const { error } = await (supabase as any).rpc("post_payment_to_revenue", { _payment_id: payment.id, _account_id: chosen });
    setBusy(false);
    if (error) return void toast.error(error.message === "ALREADY_POSTED" ? "Ce paiement est déjà comptabilisé." : error.message === "PAYMENT_NOT_VALIDATED" ? "Le paiement doit d'abord être validé." : error.message);
    toast.success("Paiement comptabilisé"); setAccountId(""); onDone();
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { setAccountId(""); onClose(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Comptabiliser ce paiement</DialogTitle>
          <DialogDescription>{payment ? `${payment.students?.full_name ?? "Élève"} — ${fmt(Number(payment.amount))} GNF (${payment.payment_method})` : ""}. Une recette sera créée dans le compte choisi ; son solde augmentera.</DialogDescription>
        </DialogHeader>
        {accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun compte financier. Créez d'abord vos comptes dans <Link to="/comptabilite" className="underline">Comptabilité</Link> (bouton « Comptes usuels »).</p>
        ) : (
          <div><Label>Compte qui reçoit l'argent</Label>
            <Select value={chosen} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
              <SelectContent>{accounts.filter((a) => a.is_active !== false).map((a) => <SelectItem key={a.account_id} value={a.account_id}>{a.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <DialogFooter><Button onClick={post} disabled={busy || !chosen}>Comptabiliser</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Remboursement total ou partiel d'un paiement validé : paiement négatif + (si comptabilisé) dépense sur le compte. */
function RefundDialog({ payment, posted, left, accounts, onClose, onDone }: { payment: PaymentRow | null; posted: boolean; left: number; accounts: Array<{ account_id: string; name: string; type: string; is_active?: boolean }>; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState<string>("");
  const [reason, setReason] = useState("");
  const [accountId, setAccountId] = useState("origin");
  const [busy, setBusy] = useState(false);
  const value = amount === "" ? left : Number(amount);
  const invalid = !payment || !(value > 0) || value > left || reason.trim().length < 3;
  function reset() { setAmount(""); setReason(""); setAccountId("origin"); }
  async function submit() {
    if (!payment || invalid || busy) return;
    setBusy(true);
    const { error } = await (supabase as any).rpc("refund_payment", {
      _payment_id: payment.id, _amount: value, _reason: reason.trim(), _account_id: accountId === "origin" ? null : accountId,
    });
    setBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(`${fmt(value)} GNF remboursés${posted ? " — dépense enregistrée en Comptabilité" : ""}`);
    reset(); onDone();
  }
  return (
    <Dialog open={!!payment} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rembourser ce paiement</DialogTitle>
          <DialogDescription>
            {payment ? `${payment.students?.full_name ?? "Élève"} — ${fmt(Number(payment.amount))} GNF${payment.receipt_number ? ` (reçu ${payment.receipt_number})` : ""}. Reste remboursable : ${fmt(left)} GNF.` : ""}
            {" "}Le paiement d'origine reste visible ; le reste à payer de l'élève augmente du montant remboursé.
            {posted ? " Une dépense du même montant sera créée en Comptabilité (le solde du compte baisse)." : " Ce paiement n'est pas en Comptabilité : aucune dépense ne sera créée."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Montant à rembourser (GNF)</Label>
            <Input type="number" min={1} max={left} value={amount === "" ? String(left) : amount} onChange={(e) => setAmount(e.target.value)} />
            {value > left && <p className="text-xs text-destructive mt-1">Maximum : {fmt(left)} GNF.</p>}
          </div>
          <div>
            <Label>Motif (obligatoire)</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. : paiement en double, départ de l'élève…" />
          </div>
          {posted && accounts.length > 0 && (
            <div>
              <Label>Compte qui rend l'argent</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="origin">Le compte qui avait reçu le paiement</SelectItem>
                  {accounts.filter((a) => a.is_active !== false).map((a) => <SelectItem key={a.account_id} value={a.account_id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter><Button onClick={submit} disabled={invalid || busy}>{busy ? "Remboursement…" : "Confirmer le remboursement"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TabBtn({ active, onClick, label, icon }: { active: boolean; onClick: () => void; label: string; icon: React.ReactNode }) {
  return (
    <button onClick={onClick} className={"flex items-center gap-2 px-4 py-2 text-sm border-b-2 -mb-px transition " + (active ? "border-primary text-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
      {icon}
      {label}
    </button>
  );
}

function PaymentDialog({ students, onClose }: any) {
  const [form, setForm] = useState({
    student_id: "",
    amount: 0,
    payment_type: "scolarite",
    period: "",
    payment_method: "espèces",
    transaction_reference: "",
    notes: "",
    validation_status: "validé" as "validé" | "en_attente",
  });
  const [saving, setSaving] = useState(false);
  const needsRef = METHOD_NEEDS_REF.has(form.payment_method);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.student_id || form.amount <= 0) return toast.error("Élève et montant obligatoires");
    if (needsRef && !form.transaction_reference.trim()) return toast.error("Référence de transaction requise pour ce moyen de paiement");
    setSaving(true);
    try {
      const { data: uid } = await supabase.auth.getUser();
      const { data: profile } = await supabase.from("profiles").select("school_id").eq("id", uid.user!.id).maybeSingle();
      const school_id = profile?.school_id;
      if (!school_id) return toast.error("École introuvable");

      const payload: any = {
        student_id: form.student_id,
        amount: form.amount,
        payment_type: form.payment_type,
        period: form.period || null,
        payment_method: form.payment_method,
        transaction_reference: form.transaction_reference || null,
        notes: form.notes || null,
        validation_status: form.validation_status,
        status: form.validation_status === "validé" ? "payé" : "en_attente",
      };
      if (form.validation_status === "validé") {
        const { data: rn, error: rnErr } = await supabase.rpc("next_receipt_number", { _school_id: school_id });
        if (rnErr) throw rnErr;
        payload.receipt_number = rn;
        payload.validated_by = uid.user?.id;
        payload.validated_at = new Date().toISOString();
      }
      const { error } = await supabase.from("payments").insert(payload);
      if (error) throw error;
      toast.success(form.validation_status === "validé" ? "Paiement enregistré et validé" : "Paiement soumis pour validation");
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>Enregistrer un paiement</DialogTitle>
        <DialogDescription>Le numéro de reçu est généré automatiquement à la validation.</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <Label>Élève *</Label>
          <StudentPicker students={students} value={form.student_id} onChange={(v) => setForm({ ...form, student_id: v })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Montant (GNF) *</Label><Input type="number" required min={1} value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></div>
          <div>
            <Label>Type</Label>
            <Select value={form.payment_type} onValueChange={(v) => setForm({ ...form, payment_type: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{["inscription", "scolarite", "cantine", "transport", "autre"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Période</Label><Input value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })} placeholder="ex. Octobre 2025" /></div>
          <div>
            <Label>Moyen de paiement</Label>
            <Select value={form.payment_method} onValueChange={(v) => setForm({ ...form, payment_method: v, transaction_reference: METHOD_NEEDS_REF.has(v) ? form.transaction_reference : "" })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        {needsRef && (
          <div>
            <Label>Référence de transaction *</Label>
            <Input required value={form.transaction_reference} onChange={(e) => setForm({ ...form, transaction_reference: e.target.value })} placeholder="ex. OM-8734512 ou ID PayPal" />
            <p className="text-xs text-muted-foreground mt-1">Numéro fourni par {form.payment_method} pour vérification.</p>
          </div>
        )}
        <div>
          <Label>Notes</Label>
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </div>
        <div>
          <Label>Statut initial</Label>
          <Select value={form.validation_status} onValueChange={(v: any) => setForm({ ...form, validation_status: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="validé">Validé immédiatement (paiement confirmé)</SelectItem>
              <SelectItem value="en_attente">En attente de validation par le comptable</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

async function printReceipt(p: any, school: any) {
  if (!school) { toast.error("Établissement introuvable : le reçu ne peut pas être imprimé sans l'identité de l'école."); return; }
  if (!p.receipt_number) return toast.error("Le reçu n'est pas encore validé");
  const verifyUrl = `${window.location.origin}/verifier-recu/${encodeURIComponent(p.receipt_number)}`;
  let qrDataUrl = "";
  try {
    qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 140, margin: 1 });
  } catch { /* ignore */ }

  // Validator name
  let validatorName = "—";
  if (p.validated_by) {
    const { data } = await supabase.from("profiles").select("full_name").eq("id", p.validated_by).maybeSingle();
    validatorName = data?.full_name ?? "—";
  }

  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  const schoolName = school?.name ?? "Établissement scolaire";
  const schoolAddress = school?.address ?? "";
  const schoolPhone = school?.phone ?? "";
  const schoolEmail = school?.email ?? "";
  const logo = await signIfPath(school?.logo_url);
  const stamp = await signIfPath(school?.school_stamp_url);
  const signature = await signIfPath(school?.director_signature_url);
  const directorName = school?.director_name ?? "Le Directeur";
  const accent = school?.receipt_accent_color || "#2a5a3e";
  const receiptTitle = school?.receipt_title || "REÇU DE PAIEMENT";
  const receiptHeader = school?.receipt_header || "";
  const legalNotice = school?.receipt_legal_notice || "";
  const footerNote = school?.receipt_footer_note || "Reçu généré électroniquement — vérifiable en ligne via QR code.";

  w.document.write(withPrintMode(`
<!DOCTYPE html><html><head><meta charset="utf-8"><title>Reçu ${p.receipt_number}</title>
<style>
  @page { size: A5; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; color: #1f2937; margin: 0; padding: 24px; }
  .header { display: flex; align-items: center; gap: 16px; border-bottom: 3px double ${accent}; padding-bottom: 12px; }
  .header img.logo { height: 64px; width: 64px; object-fit: contain; }
  .header .school { flex: 1; }
  .header h1 { margin: 0; color: ${accent}; font-size: 20px; }
  .header .addr { font-size: 11px; color: #555; margin-top: 2px; }
  .title { text-align: center; margin: 18px 0 8px; font-weight: 700; font-size: 15px; letter-spacing: 3px; color: ${accent}; }
  .subtitle { text-align: center; font-family: monospace; font-size: 13px; margin-bottom: 12px; color: #555; }
  .box { border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 18px; }
  .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #e5e7eb; font-size: 13px; }
  .row:last-child { border: none; }
  .row strong { color: #444; }
  .total { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; padding: 12px 18px; background: ${accent}14; border-radius: 8px; }
  .total .label { font-weight: 600; }
  .total .value { font-size: 20px; font-weight: 700; color: ${accent}; }
  .footer { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 26px; gap: 16px; }
  .sig { text-align: center; flex: 1; }
  .sig .name { font-size: 11px; color: #555; }
  .sig img { max-height: 55px; max-width: 140px; object-fit: contain; margin-bottom: 4px; }
  .sig .line { border-top: 1px solid #333; margin-top: 40px; padding-top: 3px; font-size: 11px; font-weight: 600; }
  .qr { text-align: center; }
  .qr img { width: 90px; height: 90px; }
  .qr .cap { font-size: 9px; color: #666; margin-top: 3px; max-width: 100px; }
  .stamp { position: absolute; opacity: .55; }
  .note { margin-top: 14px; font-size: 10px; color: #888; text-align: center; font-style: italic; }
  @media print { .no-print { display: none; } }
  .toolbar { position: fixed; top: 0; left: 0; right: 0; background: ${accent}; color: #fff; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; z-index: 9999; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
  .toolbar .title { font-size: 13px; font-weight: 600; }
  .toolbar button { background: #fff; color: ${accent}; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px; }
  .toolbar button.secondary { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,.5); }
  .toolbar button:hover { opacity: .9; }
  .rheader { text-align: center; font-size: 10px; color: #666; text-transform: uppercase; letter-spacing: 2px; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px dashed #ddd; }
  .legal { margin-top: 10px; font-size: 9.5px; color: #666; text-align: center; font-style: italic; border-top: 1px solid #eee; padding-top: 6px; }
  body { padding-top: 70px !important; }
  @media print { .no-print, .toolbar { display: none !important; } body { padding-top: 24px !important; } }
</style>
</head><body>
  <div class="toolbar no-print">
    <span class="title">Aperçu du reçu — vérifiez avant d'imprimer</span>
    <div>
      <button class="secondary" onclick="window.close()">Fermer</button>
      <button onclick="window.print()">🖨️ Imprimer</button>
    </div>
  </div>
  ${receiptHeader ? `<div class="rheader">${escapeHtml(receiptHeader)}</div>` : ""}
  <div class="header">
    ${logo ? `<img class="logo" src="${logo}" alt="Logo" />` : ""}
    <div class="school">
      <h1>${escapeHtml(schoolName)}</h1>
      ${schoolAddress ? `<div class="addr">${escapeHtml(schoolAddress)}</div>` : ""}
      <div class="addr">${[schoolPhone, schoolEmail].filter(Boolean).map(escapeHtml).join(" • ")}</div>
    </div>
  </div>

  <div class="title">${escapeHtml(receiptTitle)}</div>
  <div class="subtitle">N° ${escapeHtml(p.receipt_number)}</div>


  <div class="box">
    <div class="row"><strong>Date</strong><span>${new Date(p.paid_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}</span></div>
    <div class="row"><strong>Élève</strong><span>${escapeHtml(p.students?.full_name ?? "")}</span></div>
    <div class="row"><strong>Matricule</strong><span>${escapeHtml(p.students?.matricule ?? "—")}</span></div>
    <div class="row"><strong>Classe</strong><span>${escapeHtml(p.students?.classes?.name ?? "—")}</span></div>
    <div class="row"><strong>Type de paiement</strong><span style="text-transform:capitalize">${escapeHtml(p.payment_type)}</span></div>
    ${p.period ? `<div class="row"><strong>Période</strong><span>${escapeHtml(p.period)}</span></div>` : ""}
    <div class="row"><strong>Moyen de paiement</strong><span>${escapeHtml(p.payment_method ?? "—")}</span></div>
    ${p.transaction_reference ? `<div class="row"><strong>Référence transaction</strong><span style="font-family:monospace">${escapeHtml(p.transaction_reference)}</span></div>` : ""}
  </div>

  <div class="total">
    <span class="label">Montant total payé</span>
    <span class="value">${fmt(Number(p.amount))} GNF</span>
  </div>

  <div class="footer">
    <div class="sig">
      ${qrDataUrl ? `<div class="qr"><img src="${qrDataUrl}" alt="QR" /><div class="cap">Scannez pour vérifier l'authenticité</div></div>` : ""}
    </div>
    <div class="sig">
      ${stamp ? `<img src="${stamp}" alt="Cachet" />` : ""}
      <div class="line">Cachet de l'école</div>
    </div>
    <div class="sig">
      ${signature ? `<img src="${signature}" alt="Signature" />` : ""}
      <div class="line">${escapeHtml(directorName)}</div>
      <div class="name">Validé par : ${escapeHtml(validatorName)}</div>
    </div>
  </div>

  ${legalNotice ? `<div class="legal">${escapeHtml(legalNotice)}</div>` : ""}
  <div class="note">${escapeHtml(footerNote)}</div>

</body></html>
  `));
  w.document.close();
}

function escapeHtml(s: string): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

async function signIfPath(val?: string | null): Promise<string> {
  if (!val) return "";
  if (val.startsWith("http") || val.startsWith("data:") || val.startsWith("blob:")) return val;
  const { data } = await supabase.storage.from("school-assets").createSignedUrl(val, 3600);
  return data?.signedUrl ?? "";
}

function exportExcel(rows: any[], tab: "pending" | "validated" | "late") {
  const today = new Date().toISOString().slice(0, 10);
  let sheetData: any[];
  let sheetName: string;
  if (tab === "late") {
    sheetData = rows.map((s: any) => ({
      Élève: s.full_name,
      Matricule: s.matricule,
      Classe: s.classes?.name ?? "",
      "Frais annuels (GNF)": s.due,
      "Payé (GNF)": s.paid,
      "Reste (GNF)": s.remaining,
      "Progression %": Number(s.pct.toFixed(1)),
    }));
    sheetName = "Retards";
  } else {
    sheetData = rows.map((p: any) => ({
      Date: new Date(p.paid_at).toLocaleDateString("fr-FR"),
      "N° Reçu": p.receipt_number ?? "",
      Élève: p.students?.full_name ?? "",
      Matricule: p.students?.matricule ?? "",
      Classe: p.students?.classes?.name ?? "",
      Type: p.payment_type,
      Période: p.period ?? "",
      Méthode: p.payment_method ?? "",
      Référence: p.transaction_reference ?? "",
      "Montant (GNF)": Number(p.amount),
      Statut: p.validation_status,
    }));
    sheetName = tab === "pending" ? "En attente" : "Validés";
  }
  const ws = XLSX.utils.json_to_sheet(sheetData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `paiements-${sheetName.toLowerCase().replace(/\s+/g, "-")}-${today}.xlsx`);
}

async function exportPdf(rows: any[], tab: "pending" | "validated" | "late", school: any, lateStudents: any[]) {
  if (!school) { toast.error("Établissement introuvable : export impossible sans l'identité de l'école."); return; }
  const signedLogo = await signIfPath(school?.logo_url);
  const w = window.open("", "_blank", "width=1000,height=800");
  if (!w) return;
  const title = tab === "late" ? "Liste des retards de paiement" : tab === "pending" ? "Paiements en attente" : "Registre des paiements validés";
  const schoolName = school?.name ?? "Établissement scolaire";
  const schoolAddress = school?.address ?? "";
  const logo = signedLogo || "";
  const today = new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

  let head = "";
  let body = "";
  let totalRow = "";
  if (tab === "late") {
    head = `<tr><th>Élève</th><th>Matricule</th><th>Classe</th><th>Frais</th><th>Payé</th><th>Reste</th><th>%</th></tr>`;
    body = lateStudents.map((s: any) => `<tr>
      <td>${escapeHtml(s.full_name)}</td>
      <td>${escapeHtml(s.matricule ?? "")}</td>
      <td>${escapeHtml(s.classes?.name ?? "")}</td>
      <td class="num">${fmt(s.due)}</td>
      <td class="num">${fmt(s.paid)}</td>
      <td class="num" style="color:#b91c1c;font-weight:600">${fmt(s.remaining)}</td>
      <td class="num">${s.pct.toFixed(0)}%</td>
    </tr>`).join("");
  } else {
    head = `<tr><th>Date</th><th>Reçu</th><th>Élève</th><th>Classe</th><th>Type</th><th>Méthode</th><th>Référence</th><th class="num">Montant (GNF)</th></tr>`;
    const total = rows.reduce((s: number, p: any) => s + Number(p.amount), 0);
    body = rows.map((p: any) => `<tr>
      <td>${new Date(p.paid_at).toLocaleDateString("fr-FR")}</td>
      <td class="mono">${escapeHtml(p.receipt_number ?? "—")}</td>
      <td>${escapeHtml(p.students?.full_name ?? "")}</td>
      <td>${escapeHtml(p.students?.classes?.name ?? "")}</td>
      <td>${escapeHtml(p.payment_type)}</td>
      <td>${escapeHtml(p.payment_method ?? "")}</td>
      <td class="mono">${escapeHtml(p.transaction_reference ?? "—")}</td>
      <td class="num">${fmt(Number(p.amount))}</td>
    </tr>`).join("");
    totalRow = `<tr class="total"><td colspan="7" style="text-align:right">TOTAL</td><td class="num">${fmt(total)} GNF</td></tr>`;
  }

  w.document.write(withPrintMode(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: system-ui, sans-serif; color: #1f2937; margin: 0; padding: 20px; }
  .header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #2a5a3e; padding-bottom: 10px; margin-bottom: 14px; }
  .header img { height: 56px; width: 56px; object-fit: contain; }
  .header h1 { margin: 0; color: #2a5a3e; font-size: 18px; }
  .header .sub { font-size: 11px; color: #555; }
  .title { text-align: center; font-size: 15px; font-weight: 700; margin: 10px 0 14px; color: #2a5a3e; letter-spacing: 1px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
  th { background: #f0f9f4; color: #2a5a3e; font-weight: 600; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .mono { font-family: ui-monospace, monospace; font-size: 10px; }
  .total td { background: #f0f9f4; font-weight: 700; font-size: 12px; }
  .watermark { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
  .watermark img { width: 45%; max-width: 340px; opacity: .06; }
  .content { position: relative; z-index: 1; }
  .foot { margin-top: 16px; font-size: 10px; color: #666; display: flex; justify-content: space-between; }
  .toolbar { position: fixed; top: 0; left: 0; right: 0; background: #2a5a3e; color: #fff; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; z-index: 9999; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
  .toolbar .t-title { font-size: 13px; font-weight: 600; }
  .toolbar button { background: #fff; color: #2a5a3e; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px; margin-left: 8px; }
  .toolbar button.secondary { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,.5); }
  body { padding-top: 70px; }
  @media print { .toolbar { display: none !important; } body { padding-top: 20px; } }
</style></head><body>
  <div class="toolbar">
    <span class="t-title">Aperçu avant impression — vérifiez avant d'imprimer</span>
    <div>
      <button class="secondary" onclick="window.close()">Fermer</button>
      <button onclick="window.print()">🖨️ Imprimer</button>
    </div>
  </div>
  ${logo ? `<div class="watermark"><img src="${logo}" alt="" /></div>` : ""}
  <div class="content">
  <div class="header">
    ${logo ? `<img src="${logo}" />` : ""}
    <div>
      <h1>${escapeHtml(schoolName)}</h1>
      <div class="sub">${escapeHtml(schoolAddress)}</div>
    </div>
  </div>
  <div class="title">${escapeHtml(title.toUpperCase())}</div>
  <table><thead>${head}</thead><tbody>${body || `<tr><td colspan="8" style="text-align:center;padding:20px;color:#888">Aucune donnée</td></tr>`}${totalRow}</tbody></table>
  <div class="foot"><span>Édité le ${today}</span><span>${escapeHtml(schoolName)}${schoolAddress ? " — " + escapeHtml(schoolAddress) : ""}</span></div>
  </div>
</body></html>`));
  w.document.close();
}

async function printSelectedReceipts(payments: any[], school: any) {
  const printable = payments.filter((p) => p.receipt_number);
  if (printable.length === 0) return toast.error("Aucun reçu validé à imprimer");
  if (printable.length < payments.length) toast.warning(`${payments.length - printable.length} paiement(s) sans numéro de reçu ignoré(s)`);
  for (const p of printable) {
    await printReceipt(p, school);
    await new Promise((r) => setTimeout(r, 400));
  }
}


const defaultReminderText = (name: string, remaining: number) =>
  `Bonjour, sauf erreur de notre part, il reste ${new Intl.NumberFormat("fr-FR").format(Math.round(remaining)).replace(/[\u202f\u00a0]/g, " ")} GNF à régler pour la scolarité de ${name}. Merci de passer à l'administration ou de régulariser dès que possible. Si vous avez déjà payé, veuillez ignorer ce message.`;

/** Lien WhatsApp : numéros guinéens à 9 chiffres complétés par l'indicatif 224. */
function whatsappLink(phone: string, text: string) {
  let d = String(phone).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 9) d = "224" + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

/** Relance des parents : message dans leur messagerie + notification. {eleve} et {reste} sont remplacés pour chaque élève. */
function ReminderDialog({ students, onClose, onDone }: { students: any[]; onClose: () => void; onDone: () => void }) {
  const [message, setMessage] = useState("Bonjour, sauf erreur de notre part, il reste {reste} GNF à régler pour la scolarité de {eleve}. Merci de passer à l'administration ou de régulariser dès que possible. Si vous avez déjà payé, veuillez ignorer ce message.");
  const [busy, setBusy] = useState(false);
  const total = students.reduce((sum, s) => sum + Math.max(0, Number(s.remaining) || 0), 0);
  const personalize = (s: any) =>
    message.replace(/\{eleve\}/g, s.full_name).replace(/\{reste\}/g, new Intl.NumberFormat("fr-FR").format(Math.round(Number(s.remaining) || 0)).replace(/[\u202f\u00a0]/g, " "));
  const withPhone = students.filter((s) => smsLink(s.parent_phone, "x"));
  async function send() {
    setBusy(true);
    const { data, error } = await (supabase as any).rpc("send_payment_reminders", { _student_ids: students.map((s) => s.id), _message: message.trim() || null });
    setBusy(false);
    if (error) return void toast.error("Envoi impossible", { description: error.message });
    const r = data ?? {};
    const parts = [`${r.sent ?? 0} relance(s) envoyée(s)`];
    if (r.skipped_recent) parts.push(`${r.skipped_recent} déjà relancé(s) il y a moins de 7 jours`);
    if (r.skipped_no_parent) parts.push(`${r.skipped_no_parent} sans compte parent (utilisez WhatsApp)`);
    if (r.skipped_paid) parts.push(`${r.skipped_paid} déjà soldé(s)`);
    toast.success(parts.join(" · "));
    onDone();
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Relancer les parents</DialogTitle>
          <DialogDescription>{students.length} élève(s) en retard · {fmt(total)} GNF restants. Le message arrive dans la messagerie du parent, avec une notification. Un même élève n'est pas relancé deux fois en 7 jours.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label>Message ({"{eleve}"} et {"{reste}"} sont remplacés pour chaque élève)</Label>
          <Textarea rows={6} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        {withPhone.length > 0 && (
          <div className="space-y-2 rounded-md border p-3">
            <div className="text-sm font-medium">Relance directe par SMS ({withPhone.length} parent(s) avec numéro)</div>
            <p className="text-xs text-muted-foreground">Chaque bouton ouvre l'application SMS de votre téléphone avec le message prêt, adressé au numéro du parent. Vous validez l'envoi vous-même ; les SMS sont facturés par votre opérateur.</p>
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {withPhone.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{s.full_name} <span className="text-xs text-muted-foreground">· {s.parent_phone}</span></span>
                  <Button asChild size="sm" variant="outline" className="gap-1"><a href={smsLink(s.parent_phone, personalize(s))!}><MessageSquareText className="size-3.5" />SMS</a></Button>
                </div>
              ))}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Annuler</Button>
          <Button onClick={() => void send()} disabled={busy || students.length === 0} className="gap-2"><Send className="size-4" />{busy ? "Envoi…" : `Envoyer à ${students.length} élève(s)`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
