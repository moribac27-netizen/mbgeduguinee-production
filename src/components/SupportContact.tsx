import { Mail, MapPin, Phone } from "lucide-react";
import { COMPANY, companyAddress, companyMailto, companyMapUrl, companyTel } from "@/lib/company";

/** Assistance MBGEduGuinée (plateforme). Ne pas utiliser pour les coordonnées d'un établissement. */
export function SupportContact({ className = "" }: { className?: string }) {
  return (
    <div className={`text-center text-xs text-muted-foreground ${className}`}>
      <div className="font-medium text-foreground">Besoin d'aide ? Assistance {COMPANY.name}</div>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <a href={companyMailto("Assistance MBGEduGuinée")} className="inline-flex items-center gap-1 hover:text-foreground hover:underline"><Mail className="size-3.5" />{COMPANY.email}</a>
        <a href={companyTel()} className="inline-flex items-center gap-1 hover:text-foreground hover:underline"><Phone className="size-3.5" />{COMPANY.phoneDisplay}</a>
        <a href={companyMapUrl()} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline"><MapPin className="size-3.5" />{companyAddress()}</a>
      </div>
    </div>
  );
}
