import { Lock } from "lucide-react";
import { ago } from "@/lib/support/format";
import { useTicket } from "@/components/support/ticket/context";
import { Block, Fields, Hint, Row, projectName, useProjects } from "@/components/support/ticket/sidebar/common";
import { ActionsSection } from "@/components/support/ticket/sidebar/ActionsSection";
import { LinkedIssues } from "@/components/support/ticket/sidebar/LinkedIssues";
import { OwnerSection } from "@/components/support/ticket/sidebar/OwnerSection";
import { PlayerSection, clientInfoText } from "@/components/support/ticket/sidebar/PlayerSection";
import { ReleaseWatches } from "@/components/support/ticket/sidebar/ReleaseWatches";
import { ScreeningSection } from "@/components/support/ticket/sidebar/ScreeningSection";
import { TestBuilds } from "@/components/support/ticket/sidebar/TestBuilds";
import { TicketFields } from "@/components/support/ticket/sidebar/TicketFields";
import { StaffAvatar } from "@/components/support/ticket/ui";
import { PhoneSheetProvider, SidebarDialogsProvider } from "@/components/support/ticket/sidebar/ui";

function MaintainerOwner() {
    const { ticket } = useTicket();
    const projects = useProjects();
    const owner = ticket.assignee_name;
    const persona = ticket.persona ?? "Frost";
    const ownerLine =
        ticket.ownership === "agent" ? `${persona} owns this ticket` : owner ? `${owner} owns this ticket` : "Nobody owns this ticket yet";
    const project = projectName(projects.data, ticket.project_ids[0]);
    return (
        <Block title={ticket.escalated_at ? "Escalation" : "Owner"}>
            <div className="flex min-w-0 items-center gap-2.5">
                <StaffAvatar name={ticket.ownership === "agent" ? persona : owner ?? "?"} />
                <div className="flex min-w-0 flex-col leading-[18px]">
                    <b className="truncate text-sm font-medium">{ownerLine}</b>
                    <span className="text-xs text-muted-foreground">
                        {ticket.escalated_at ? `Escalated to ${project} ${ago(ticket.escalated_at)}` : `Linked to a ${project} issue`}
                    </span>
                </div>
            </div>
        </Block>
    );
}

function MaintainerPlayer() {
    const { ticket } = useTicket();
    const game = ticket.client_info ? clientInfoText(ticket.client_info) : "";
    return (
        <Block title="Player">
            <Fields>
                <Row label="Name">
                    <span className="truncate">{ticket.contact_name ?? "Player"}</span>
                </Row>
                <Row label="Game">
                    <span className={game ? "min-w-0 break-words" : "text-muted-foreground"}>{game || "No game info on this ticket"}</span>
                </Row>
            </Fields>
            <Hint>Discord ID, UUID, linked accounts, orders and other tickets are hidden.</Hint>
        </Block>
    );
}

export function TicketSidebar({ phone = false }: { phone?: boolean }) {
    const { ticket, access } = useTicket();
    const shell = phone ? "flex min-w-0 flex-col gap-3 overflow-x-hidden px-4 pb-[max(1rem,env(safe-area-inset-bottom))]" : "flex min-w-0 flex-col gap-3.5 overflow-x-hidden px-4 py-3.5";

    if (ticket.view !== "full") {
        return (
            <PhoneSheetProvider phone={phone}>
                <div className={shell}>
                    <MaintainerOwner />
                    <MaintainerPlayer />
                    <TicketFields />
                    <ReleaseWatches />
                    <TestBuilds />
                    <LinkedIssues />
                </div>
            </PhoneSheetProvider>
        );
    }

    const readOnly = !ticket.can_manage || !access.manage;

    return (
        <PhoneSheetProvider phone={phone}>
            <SidebarDialogsProvider>
                <div className={shell}>
                    {!(phone && readOnly) && <OwnerSection />}
                    {ticket.contact && <PlayerSection />}
                    <ScreeningSection />
                    <TicketFields />
                    <ActionsSection />
                    <ReleaseWatches />
                    <TestBuilds />
                    <LinkedIssues />
                    {phone && readOnly && (
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Lock className="size-3 shrink-0" />
                            Read only: replies and changes need Manage support.
                        </p>
                    )}
                </div>
            </SidebarDialogsProvider>
        </PhoneSheetProvider>
    );
}
