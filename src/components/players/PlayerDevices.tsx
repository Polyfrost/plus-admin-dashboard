import { formatTime, usePlayerResource, type PlayerDevice, type PlayerDevices, type RelatedPlayer } from "@/lib/players-api";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, Block, ErrorBanner, Muted, PlayerLink, Table } from "@/components/store/shared";

const STRENGTH = {
    strong: { tone: "red", label: "Strong" },
    medium: { tone: "amber", label: "Medium" },
    weak: { tone: "gray", label: "Weak" },
} as const;

const specs = (device: PlayerDevice) =>
    [device.gpu, device.cpu_cores && `${device.cpu_cores} threads`, device.ram_gb && `${device.ram_gb} GB RAM`].filter(Boolean).join(" · ");

function Hardware({ device }: { device: PlayerDevice }) {
    return (
        <>
            <div>{device.cpu ?? <Muted>Unknown CPU</Muted>}</div>
            <div className="text-xs text-muted-foreground">{specs(device)}</div>
        </>
    );
}

function Reasons({ row }: { row: RelatedPlayer }) {
    return (
        <>
            {row.shared_addresses > 0 && <div>{row.shared_addresses === 1 ? "Same IP address" : `${row.shared_addresses} IP addresses in common`}</div>}
            {row.shared_devices.map((device, index) => (
                <div key={index}>
                    Identical hardware
                    <div className="text-xs text-muted-foreground">
                        {device.cpu} · {specs(device)}
                    </div>
                </div>
            ))}
        </>
    );
}

export function PlayerDevicesTab({ uuid }: { uuid: string }) {
    const query = usePlayerResource<PlayerDevices>(uuid, "devices");
    if (query.isPending) return <Skeleton className="h-64" />;
    if (!query.data) return <ErrorBanner error={query.error} />;
    const { devices, possibly_related: related } = query.data;

    return (
        <div className="flex flex-col gap-6">
            <Block
                title="Possibly related accounts"
                count={related.length}
                note="Hints, not proof: households share IP addresses, and two people can own the same PC. IP addresses count for 90 days, and anything seen on more than 10 accounts is ignored."
            >
                <Table headers={["Player", "Match", "Why", "Last seen on it"]} empty={related.length === 0} emptyText="No possibly related accounts.">
                    {related.map((row) => (
                        <tr key={row.player.uuid}>
                            <td>
                                <PlayerLink player={row.player} />
                            </td>
                            <td>
                                <Badge tone={STRENGTH[row.strength].tone}>{STRENGTH[row.strength].label}</Badge>
                            </td>
                            <td className="whitespace-normal">
                                <Reasons row={row} />
                            </td>
                            <td>{formatTime(row.last_seen_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>

            <Block
                title="Devices"
                count={devices.length}
                note="Told apart by hardware, from performance reports. Players who turned those off have none, and an upgraded PC shows as a new device."
            >
                <Table headers={["Hardware", "OS", "First seen", "Last seen"]} empty={devices.length === 0} emptyText="No devices reported.">
                    {devices.map((device, index) => (
                        <tr key={index}>
                            <td className="whitespace-normal">
                                <Hardware device={device} />
                            </td>
                            <td>{device.os ?? <Muted>—</Muted>}</td>
                            <td>{formatTime(device.first_seen_at)}</td>
                            <td>{formatTime(device.last_seen_at)}</td>
                        </tr>
                    ))}
                </Table>
            </Block>
        </div>
    );
}
