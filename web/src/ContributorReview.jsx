import { useCallback, useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { supabase } from "./supabase";

const PERSON = "full_name, email";

const formatLength = (meters) => (meters == null ? "Unknown" : `${(meters / 1000).toFixed(2)} km`);

// One entry per kind of submission: how to load it, show it and review it.
const KINDS = {
    applications: {
        label: "Applications",
        table: "contributor_applications",
        select: "*, region:region_interest(name)",
        date: "submitted_at",
        title: (item) => item.full_name,
        subtitle: (item) => item.email,
        details: (item) => [
            ["Email", item.email],
            ["Phone", item.phone],
            ["Region", item.region?.name],
            ["Reason", item.reason],
        ],
        approveNote: "Approving lets this person suggest routes and places in the app.",
        review: (item) => ["review_contributor_application", { p_application_id: item.id }],
    },
    routes: {
        label: "Route suggestions",
        table: "route_suggestions",
        select: `*, person:contributor_id(${PERSON}), region:proposed_region_id(name), current:suggested_route_id(route_code, geometry, length_meters)`,
        date: "submitted_at",
        title: (item) => item.route_code || "Unnamed route",
        subtitle: (item) => (item.change_type === "edit" ? "Change to an existing route" : "New route"),
        details: (item) => [
            ["Suggested by", item.person?.full_name || item.person?.email],
            ["Region", item.region?.name],
            ["Length", formatLength(item.length_meters)],
            ["Current length", item.current && formatLength(item.current.length_meters)],
            ["Description", item.description],
        ],
        geometry: (item) => item.raw_geometry,
        currentGeometry: (item) => (item.status === "pending" ? item.current?.geometry : null),
        approveNote: (item) =>
            item.change_type === "edit"
                ? "Approving replaces the line of the current route right away. If the route is active, passengers see the change."
                : "Approving adds this as a draft in Route Overview. Passengers can't use it until you publish it there.",
        review: (item) => ["review_route_suggestion", { p_suggestion_id: item.id }],
    },
    places: {
        label: "Place suggestions",
        table: "points_of_interest",
        select: `*, person:submitted_by(${PERSON}), region:region_id(name)`,
        date: "created_at",
        onlySubmitted: true,
        title: (item) => item.name,
        subtitle: (item) => item.type,
        details: (item) => [
            ["Suggested by", item.person?.full_name || item.person?.email],
            ["Type", item.type],
            ["Region", item.region?.name],
            ["Description", item.metadata?.description],
        ],
        geometry: (item) => item.geometry,
        approveNote: "Approving shows this place to passengers right away.",
        review: (item) => ["review_poi", { p_poi_id: item.id }],
    },
};

const STATUSES = ["pending", "approved", "rejected"];
const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";

function queryFor(kind, status, select, options) {
    let query = supabase.from(kind.table).select(select, options).eq("status", status);
    if (kind.onlySubmitted) query = query.not("submitted_by", "is", null);
    return query;
}

export function ContributorReview() {
    const [kindId, setKindId] = useState("applications");
    const [status, setStatus] = useState("pending");
    const [items, setItems] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [counts, setCounts] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [message, setMessage] = useState(null);
    const latest = useRef(0);

    const kind = KINDS[kindId];
    const selected = items.find((item) => item.id === selectedId);

    const load = useCallback(async () => {
        const request = ++latest.current;
        setLoading(true);
        setError(null);
        const [list, ...pending] = await Promise.all([
            queryFor(KINDS[kindId], status, KINDS[kindId].select)
                .order(KINDS[kindId].date, { ascending: status === "pending" })
                .limit(200),
            ...Object.values(KINDS).map((k) => queryFor(k, "pending", "id", { count: "exact", head: true })),
        ]);
        if (request !== latest.current) return; // another tab was opened meanwhile

        setItems(list.data || []);
        setSelectedId(list.data?.[0]?.id ?? null);
        setError(list.error ? list.error.message : null);
        setCounts(Object.fromEntries(Object.keys(KINDS).map((id, i) => [id, pending[i].count])));
        setLoading(false);
    }, [kindId, status]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        load();
    }, [load]);

    const open = (nextKind, nextStatus) => {
        setMessage(null);
        setItems([]);
        setKindId(nextKind);
        setStatus(nextStatus);
    };

    return (
        <div style={styles.page}>
            <div style={styles.toolbar}>
                <div role="tablist" aria-label="Submission type" style={styles.tabs}>
                    {Object.entries(KINDS).map(([id, k]) => (
                        <button
                            key={id}
                            role="tab"
                            aria-selected={id === kindId}
                            style={{ ...styles.tab, ...(id === kindId ? styles.tabActive : {}) }}
                            onClick={() => open(id, status)}
                        >
                            {k.label}
                            {counts[id] > 0 && <span style={styles.count}>{counts[id]}</span>}
                        </button>
                    ))}
                </div>
                <select aria-label="Status" style={styles.select} value={status} onChange={(e) => open(kindId, e.target.value)}>
                    {STATUSES.map((s) => (
                        <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>
                    ))}
                </select>
            </div>

            {message && <p role="status" style={styles.message}>{message}</p>}

            {loading && items.length === 0 ? (
                <p style={styles.empty}>Loading submissions...</p>
            ) : error ? (
                <div style={styles.empty}>
                    <p>Couldn't load submissions: {error}</p>
                    <button style={styles.secondaryButton} onClick={load}>Try again</button>
                </div>
            ) : items.length === 0 ? (
                <p style={styles.empty}>
                    {status === "pending" ? "Nothing is waiting for review here." : `No ${status} submissions yet.`}
                </p>
            ) : (
                <div style={styles.columns}>
                    <ul style={styles.list}>
                        {items.map((item) => (
                            <li key={item.id}>
                                <button
                                    aria-pressed={item.id === selectedId}
                                    style={{ ...styles.row, ...(item.id === selectedId ? styles.rowActive : {}) }}
                                    onClick={() => setSelectedId(item.id)}
                                >
                                    <strong>{kind.title(item)}</strong>
                                    <span style={styles.muted}>{kind.subtitle(item)}</span>
                                    <span style={styles.muted}>{formatDate(item[kind.date])}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    {selected && (
                        <Detail
                            key={selected.id}
                            kind={kind}
                            item={selected}
                            onReviewed={(text) => {
                                setMessage(text);
                                load();
                            }}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

function Detail({ kind, item, onReviewed }) {
    const [notes, setNotes] = useState("");
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState(null);
    const approveNote = typeof kind.approveNote === "function" ? kind.approveNote(item) : kind.approveNote;
    const geometry = kind.geometry?.(item);

    const review = async (decision) => {
        setBusy(decision);
        setError(null);
        const [name, args] = kind.review(item);
        const { error: reviewError } = await supabase.rpc(name, {
            ...args,
            p_status: decision,
            p_reviewer_notes: notes.trim() || null,
        });
        if (reviewError) {
            setError(reviewError.message);
            setBusy(null);
            return;
        }
        onReviewed(`${kind.title(item)} was ${decision}.`);
    };

    return (
        <section style={styles.detail} aria-label={kind.title(item)}>
            <h3 style={styles.title}>{kind.title(item)}</h3>
            <dl style={styles.facts}>
                {kind.details(item).filter(([, value]) => value).map(([label, value]) => (
                    <div key={label}>
                        <dt style={styles.label}>{label}</dt>
                        <dd style={styles.value}>{value}</dd>
                    </div>
                ))}
            </dl>

            {geometry && <SubmissionMap geometry={geometry} current={kind.currentGeometry?.(item)} />}

            {item.status === "pending" ? (
                <>
                    <label style={styles.label} htmlFor="review-notes">Notes (optional)</label>
                    <textarea
                        id="review-notes"
                        style={styles.textarea}
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                    <p style={styles.muted}>{approveNote}</p>
                    {error && <p role="alert" style={styles.error}>{error}</p>}
                    <div style={styles.actions}>
                        <button style={styles.primaryButton} disabled={!!busy} onClick={() => review("approved")}>
                            {busy === "approved" ? "Approving..." : "Approve"}
                        </button>
                        <button style={styles.dangerButton} disabled={!!busy} onClick={() => review("rejected")}>
                            {busy === "rejected" ? "Rejecting..." : "Reject"}
                        </button>
                    </div>
                </>
            ) : (
                <p style={styles.muted}>
                    {item.status === "approved" ? "Approved" : "Rejected"}
                    {item.reviewed_at ? ` on ${formatDate(item.reviewed_at)}` : ""}
                    {item.reviewer_notes ? `. Notes: ${item.reviewer_notes}` : ""}
                </p>
            )}
        </section>
    );
}

function SubmissionMap({ geometry, current }) {
    const container = useRef(null);

    useEffect(() => {
        const points = geometry.type === "Point" ? [geometry.coordinates] : geometry.coordinates;
        if (!points?.length) return;
        const bounds = new mapboxgl.LngLatBounds();
        [...points, ...(current?.coordinates || [])].forEach((point) => bounds.extend(point));

        const map = new mapboxgl.Map({
            container: container.current,
            style: "mapbox://styles/mapbox/light-v11",
            bounds,
            fitBoundsOptions: { padding: 40, maxZoom: 16 },
            dragRotate: false,
        });
        if (geometry.type === "Point") {
            new mapboxgl.Marker({ color: SUGGESTED }).setLngLat(geometry.coordinates).addTo(map);
        } else {
            map.on("load", () => {
                const addLine = (id, line, color) => {
                    map.addSource(id, { type: "geojson", data: { type: "Feature", properties: {}, geometry: line } });
                    map.addLayer({ id, type: "line", source: id, paint: { "line-color": color, "line-width": 4 } });
                };
                if (current?.coordinates?.length) {
                    addLine("current", { type: "LineString", coordinates: current.coordinates }, CURRENT);
                }
                addLine("suggested", geometry, SUGGESTED);
            });
        }
        return () => map.remove();
    }, [geometry, current]);

    return (
        <>
            <div ref={container} style={styles.map} />
            {current && (
                <p style={styles.legend}>
                    <span><i style={{ ...styles.key, backgroundColor: SUGGESTED }} /> Suggested</span>
                    <span><i style={{ ...styles.key, backgroundColor: CURRENT }} /> Current route</span>
                </p>
            )}
        </>
    );
}

const SUGGESTED = "#1d4ed8";
const CURRENT = "#9ca3af";

const button = { padding: "8px 16px", borderRadius: "6px", fontSize: "0.875rem", fontWeight: 600, cursor: "pointer" };
const styles = {
    page: { height: "100%", display: "flex", flexDirection: "column", color: "#1f2937", fontSize: "0.875rem", textAlign: "left" },
    toolbar: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", padding: "0.75rem 1.25rem", borderBottom: "1px solid #e5e7eb" },
    tabs: { display: "flex", gap: "0.5rem" },
    tab: { ...button, fontWeight: 500, border: "1px solid transparent", backgroundColor: "transparent", color: "#4b5563" },
    tabActive: { backgroundColor: "#eff6ff", color: "#1d4ed8", fontWeight: 600 },
    count: { marginLeft: "0.5rem", padding: "1px 7px", borderRadius: "10px", backgroundColor: "#1d4ed8", color: "#ffffff", fontSize: "0.75rem" },
    select: { padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", color: "#1f2937", backgroundColor: "#ffffff" },
    message: { margin: 0, padding: "0.75rem 1.25rem", backgroundColor: "#ecfdf5", color: "#065f46" },
    empty: { padding: "3rem 1.25rem", textAlign: "center", color: "#6b7280" },
    columns: { flex: 1, display: "flex", minHeight: 0 },
    list: { width: "300px", flexShrink: 0, margin: 0, padding: 0, listStyle: "none", overflowY: "auto", borderRight: "1px solid #e5e7eb" },
    row: { width: "100%", display: "flex", flexDirection: "column", gap: "2px", padding: "0.75rem 1.25rem", textAlign: "left", border: "none", borderBottom: "1px solid #e5e7eb", borderRadius: 0, backgroundColor: "#ffffff", color: "#1f2937", fontSize: "0.875rem", cursor: "pointer" },
    rowActive: { backgroundColor: "#eff6ff" },
    muted: { color: "#6b7280", fontSize: "0.8125rem" },
    detail: { flex: 1, minWidth: 0, padding: "1.25rem", overflowY: "auto" },
    title: { margin: "0 0 1rem", fontSize: "1.125rem", color: "#1f2937" },
    facts: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "0.75rem 1.5rem", margin: "0 0 1.25rem" },
    label: { display: "block", marginBottom: "4px", color: "#6b7280", fontSize: "0.75rem", fontWeight: 500 },
    value: { margin: 0, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
    map: { height: "320px", marginBottom: "0.75rem", borderRadius: "8px", backgroundColor: "#f3f4f6" },
    legend: { display: "flex", gap: "1.25rem", margin: "0 0 1.25rem", color: "#4b5563", fontSize: "0.8125rem" },
    key: { display: "inline-block", width: "18px", height: "4px", marginRight: "4px", borderRadius: "2px", verticalAlign: "middle" },
    textarea: { width: "100%", boxSizing: "border-box", padding: "8px 12px", border: "1px solid #d1d5db", borderRadius: "6px", font: "inherit", color: "#1f2937", backgroundColor: "#ffffff", resize: "vertical" },
    error: { padding: "0.75rem", borderRadius: "6px", backgroundColor: "#fef2f2", color: "#b91c1c" },
    actions: { display: "flex", gap: "0.75rem" },
    primaryButton: { ...button, border: "1px solid #1d4ed8", backgroundColor: "#1d4ed8", color: "#ffffff" },
    secondaryButton: { ...button, border: "1px solid #d1d5db", backgroundColor: "#ffffff", color: "#1f2937" },
    dangerButton: { ...button, border: "1px solid #fca5a5", backgroundColor: "#ffffff", color: "#b91c1c" },
};
