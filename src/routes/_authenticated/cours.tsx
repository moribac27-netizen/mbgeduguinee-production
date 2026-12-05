import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { useScopedClassOptions } from "@/hooks/useOptions";
import { StaffElearning } from "@/components/elearning/StaffElearning";

export const Route = createFileRoute("/_authenticated/cours")({
  head: () => ({ meta: [{ title: "Cours en ligne — MBGEduGuinée" }] }),
  component: CoursPage,
});

function CoursPage() {
  const { classes } = useScopedClassOptions();
  const [classId, setClassId] = useState("");
  useEffect(() => {
    if (!classId && classes.length > 0) setClassId(classes[0].id);
  }, [classes, classId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Cours en ligne</h1>
        <p className="text-muted-foreground mt-1">Partagez des supports de cours et des devoirs avec vos élèves ; ils les retrouvent dans leur espace (et leurs parents aussi).</p>
      </div>
      <div className="max-w-sm">
        <Label>Classe</Label>
        <Select value={classId} onValueChange={setClassId}>
          <SelectTrigger><SelectValue placeholder="Choisir une classe" /></SelectTrigger>
          <SelectContent>{classes.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {classId ? <StaffElearning key={classId} classId={classId} /> : <Card><CardContent className="py-8 text-center text-muted-foreground">Aucune classe disponible.</CardContent></Card>}
    </div>
  );
}
