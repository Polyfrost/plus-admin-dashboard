import { useSupportAccess } from "@/lib/support/access";
import { Page, PageHeader } from "@/components/page";
import { MyStatusForm } from "@/components/support/me/MyStatusSheet";

export function MyStatusPage() {
    const access = useSupportAccess();

    if (!access.view && !access.dev) {
        return (
            <Page className="max-w-xl">
                <PageHeader title="My status" />
                <p className="text-sm text-muted-foreground">You need support access to set a status.</p>
            </Page>
        );
    }

    return (
        <Page className="max-w-xl">
            <PageHeader title="My status" description="Visible to other staff in assign menus and on your tickets." />
            <MyStatusForm />
        </Page>
    );
}
