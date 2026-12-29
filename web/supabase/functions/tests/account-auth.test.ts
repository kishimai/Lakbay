// Run from this directory with: deno task test
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import { ANON_KEY, startFakeSupabase } from "./fakeSupabase.ts";

const fake = await startFakeSupabase();
const operator = fake.addUser("operator", "operator");
const callers = {
    administration: fake.addUser("admin", "administration"),
    driver: fake.addUser("driver", "driver"),
    passenger: fake.addUser("passenger", "passenger"),
    // Neither of these is proof of being an operator on its own.
    "passenger whose own metadata says operator": fake.addUser("meta", "passenger", { metadata: { role: "operator" } }),
    "operator role with no operators row": fake.addUser("norow", "operator", { profileRow: false }),
};
const target = fake.addUser("target", "passenger");
const deleted = fake.addUser("deleted", "operator");
fake.authUsers.delete(deleted.id);

const requests: Record<string, unknown> = {
    "create-account": { email: "new@example.test", full_name: "New", role: "administration" },
    "delete-account": { user_id: target.id },
    "edit-account": { user_id: target.id, full_name: "Changed", role: "operator" },
    "reset-password": { user_id: target.id },
};

const snapshot = () => structuredClone({ auth: [...fake.authUsers], tables: fake.tables });
async function call(name: string, authorization?: string, body: unknown = requests[name]) {
    const res = await fetch(`${fake.url}/functions/v1/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(authorization ? { Authorization: authorization } : {}) },
        body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
}
const test = (name: string, fn: () => Promise<void>) =>
    Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });

for (const name of Object.keys(requests)) {
    const rejects = (who: string, status: number, authorization?: string) =>
        test(`${name}: ${status} for ${who}`, async () => {
            const before = snapshot();
            const res = await call(name, authorization);
            assertEquals(res.status, status);
            assertEquals(res.data.success, false);
            assertEquals(Object.keys(res.data).sort(), ["error", "success"]);
            assertEquals(snapshot(), before, "a rejected call must not change anything");
        });

    rejects("no Authorization header", 401);
    rejects("the public anon key", 401, `Bearer ${ANON_KEY}`);
    rejects("a made-up token", 401, "Bearer nonsense");
    rejects("a deleted user's session", 401, `Bearer ${deleted.token}`);
    for (const [who, user] of Object.entries(callers)) rejects(who, 403, `Bearer ${user.token}`);

    test(`${name}: fails closed when the role lookup fails`, async () => {
        const before = snapshot();
        fake.state.failTables = true;
        try {
            assertEquals((await call(name, `Bearer ${operator.token}`)).status, 500);
        } finally {
            fake.state.failTables = false;
        }
        assertEquals(snapshot(), before);
    });

    test(`${name}: still answers the browser's preflight request`, async () => {
        const res = await fetch(`${fake.url}/functions/v1/${name}`, { method: "OPTIONS" });
        await res.body?.cancel();
        assertEquals(res.status, 200);
        assert(res.headers.get("Access-Control-Allow-Headers")?.includes("authorization"));
    });
}

test("an operator can create, edit, reset and delete an account", async () => {
    const as = `Bearer ${operator.token}`;

    const created = await call("create-account", as);
    assertEquals(created.status, 200);
    assert(created.data.password && created.data.staff_id);
    const rows = fake.tables.users.filter((u) => u.email === "new@example.test");
    assertEquals(rows.length, 1);
    assertEquals(rows[0].role, "administration");
    const id = rows[0].id;
    assert(fake.tables.administration.some((r) => r.id === id));

    const edited = await call("edit-account", as, { user_id: id, full_name: "Renamed", role: "operator", role_variant: "x" });
    assertEquals(edited.data, { success: true });
    assertEquals(fake.tables.users.find((u) => u.id === id)!.full_name, "Renamed");
    assert(fake.tables.operators.some((r) => r.id === id));

    const reset = await call("reset-password", as, { user_id: id });
    assertEquals(reset.status, 200);
    assertEquals(fake.authUsers.get(id)!.password, reset.data.password);

    const removed = await call("delete-account", as, { user_id: id });
    assertEquals(removed.data, { success: true });
    assert(!fake.authUsers.has(id) && !fake.tables.users.some((u) => u.id === id));
});
