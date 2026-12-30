import { toast } from "sonner";
import { errorText, supportRequest, useSupportMutation, useSupportQuery } from "@/lib/support/api";
import { languageLabel } from "@/lib/support/copy";
import type { MyLanguages } from "@/lib/support/types";
import { Button } from "@/components/ui/button";

const PATH = "/admin/support/me/languages";
const COMMON = ["es", "pt", "de", "fr", "it", "nl", "pl", "ru", "uk", "tr", "ar", "hi", "id", "vi", "zh", "ja", "ko"];

export function toggled(picked: string[], code: string): string[] {
    return picked.includes(code) ? picked.filter((item) => item !== code) : [...picked, code];
}

export function LanguagesCard() {
    const mine = useSupportQuery<MyLanguages>(["me", "languages"], PATH, { staleTime: 5 * 60_000, retry: false });
    const save = useSupportMutation<string[], MyLanguages>(
        (session, languages) => supportRequest<MyLanguages>(session, "PUT", PATH, { languages }),
        [["me", "languages"], ["translations"]],
    );
    if (!mine.data) return null;
    const picked = save.isPending ? save.variables : mine.data.languages;
    const codes = [...COMMON, ...picked.filter((code) => !COMMON.includes(code))];
    return (
        <section className="flex flex-col gap-2 rounded-[10px] border p-3" aria-labelledby="my-languages">
            <div className="flex flex-col gap-0.5">
                <h3 id="my-languages" className="text-sm font-medium">
                    Languages you speak
                </h3>
                <p className="text-xs text-muted-foreground">
                    Messages in other languages get an English translation under them. English and the ones you pick are never translated.
                </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
                {codes.map((code) => {
                    const on = picked.includes(code);
                    return (
                        <Button
                            key={code}
                            type="button"
                            size="xs"
                            variant={on ? "default" : "outline"}
                            aria-pressed={on}
                            disabled={save.isPending}
                            onClick={() => save.mutate(toggled(picked, code), { onError: (error) => toast.error(errorText(error)) })}
                        >
                            {languageLabel(code)}
                        </Button>
                    );
                })}
            </div>
        </section>
    );
}
